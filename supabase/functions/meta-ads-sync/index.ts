// Gasto do Facebook (Meta Ads) por anúncio e por dia → fb_ad_daily.
// Chamado pelo cron (meta-ads-sync-hourly, bearer service_role: todas as contas ativas) e pelo botão
// "Sincronizar" da aba Facebook (JWT do usuário: só as contas dele). Body opcional: { days?: number }.
// Tokens: secrets META_ADS_TOKEN e META_ADS_TOKEN_<NOME>, um usuário do sistema por BM com ads_read. A receita não vem daqui:
// fica em gam_campaign_source_revenue (utm_campaign = ID da campanha do Facebook), ver a migration 20261008120000.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.95.0";
import { corsHeaders } from "../_shared/cors.ts";

const GRAPH = "https://graph.facebook.com/v21.0";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

interface InsightRow {
  date_start: string;
  campaign_id: string;
  campaign_name?: string;
  adset_id?: string;
  adset_name?: string;
  ad_id: string;
  ad_name?: string;
  spend?: string;
  impressions?: string;
  inline_link_clicks?: string;
  actions?: Array<{ action_type: string; value: string }>;
  conversions?: Array<{ action_type: string; value: string }>;
  results?: Array<{ indicator?: string; values?: Array<{ value: string }> }>;
  hourly_stats_aggregated_by_advertiser_time_zone?: string; // "HH:00:00 - HH:59:59"
}

// Resultado de cada conjunto = a conversão em que ele otimiza (promoted_object), igual à coluna Resultados do Gerenciador.
async function fetchResultKeys(adAccountId: string, token: string): Promise<Map<string, { key: string; name: string }>> {
  const out = new Map<string, { key: string; name: string }>();
  const ccNames = new Map<string, string>();
  try {
    const r = await fetch(`${GRAPH}/act_${adAccountId}/customconversions?fields=id,name&limit=200&access_token=${token}`);
    for (const c of ((await r.json()).data ?? [])) ccNames.set(String(c.id), c.name);
  } catch { /* sem nomes */ }
  let url: string | null = `${GRAPH}/act_${adAccountId}/adsets?fields=id,optimization_goal,promoted_object&limit=200&access_token=${token}`;
  for (let page = 0; url && page < 20; page++) {
    const body: any = await (await fetch(url)).json();
    if (body.error) break;
    for (const a of body.data ?? []) {
      const po = a.promoted_object ?? {};
      if (po.custom_conversion_id) out.set(String(a.id), { key: `offsite_conversion.custom.${po.custom_conversion_id}`, name: ccNames.get(String(po.custom_conversion_id)) ?? "conversão personalizada" });
      else if (po.custom_event_str) out.set(String(a.id), { key: `offsite_conversion.fb_pixel_custom.${po.custom_event_str}`, name: po.custom_event_str });
      else if (a.optimization_goal === "LANDING_PAGE_VIEWS") out.set(String(a.id), { key: "landing_page_view", name: "visualização da página" });
      else if (a.optimization_goal === "LINK_CLICKS") out.set(String(a.id), { key: "link_click", name: "clique no link" });
    }
    url = body.paging?.next ?? null;
  }
  return out;
}

// Página de destino de cada campanha (link do 1º anúncio que tiver link), sem query string.
async function fetchCampaignUrls(adAccountId: string, token: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  let url: string | null = `${GRAPH}/act_${adAccountId}/ads?fields=campaign_id,creative{object_story_spec,link_url}&limit=200&access_token=${token}`;
  for (let page = 0; url && page < 20; page++) {
    const body: any = await (await fetch(url)).json();
    if (body.error) break;
    for (const a of body.data ?? []) {
      const cid = String(a.campaign_id ?? "");
      if (!cid || out.has(cid)) continue;
      const s = a.creative?.object_story_spec ?? {};
      const link = s.video_data?.call_to_action?.value?.link ?? s.link_data?.link ?? s.link_data?.call_to_action?.value?.link ?? a.creative?.link_url;
      if (link) out.set(cid, String(link).split("?")[0].split("#")[0]);
    }
    url = body.paging?.next ?? null;
  }
  return out;
}

// Por hora no fuso da conta (as contas ficam em America/Los_Angeles por causa do imposto), para remontar o dia no fuso
// do GAM (Brasília). Sem isso o dia da Meta fecha 4–5 h depois do dia do GAM e o ROI diário fica torto.
async function fetchInsights(adAccountId: string, token: string, since: string, until: string, hourly = true): Promise<InsightRow[]> {
  const params = new URLSearchParams({
    level: "ad",
    time_increment: "1",
    time_range: JSON.stringify({ since, until }),
    ...(hourly ? { breakdowns: "hourly_stats_aggregated_by_advertiser_time_zone" } : {}),
    fields: "campaign_id,campaign_name,adset_id,adset_name,ad_id,ad_name,spend,impressions,inline_link_clicks,actions,conversions,results",
    limit: "500",
    access_token: token,
  });
  let url: string | null = `${GRAPH}/act_${adAccountId}/insights?${params}`;
  const out: InsightRow[] = [];
  for (let page = 0; url && page < 400; page++) {
    const res: Response = await fetch(url);
    const body: any = await res.json();
    if (!res.ok || body.error) throw new Error(body?.error?.message ?? `HTTP ${res.status}`);
    out.push(...(body.data ?? []));
    url = body.paging?.next ?? null;
  }
  return out;
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);

// Fuso do dia do painel = fuso das redes do GAM.
const DASH_TZ = "America/Sao_Paulo";

// Minutos que o fuso `tz` está à frente do UTC no instante `utcMs` (ex.: Los Angeles em outubro = -420).
function tzOffsetMin(tz: string, utcMs: number): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(utcMs)).map((x) => [x.type, x.value]));
  return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - utcMs) / 60_000;
}

// Instante UTC (ms) do início da hora "date + HH" no fuso da conta.
function hourUtcMs(date: string, hour: number, accountTz: string): number {
  const [y, m, d] = date.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d, hour);
  return guess - tzOffsetMin(accountTz, guess - tzOffsetMin(accountTz, guess) * 60_000) * 60_000;
}

// Data (YYYY-MM-DD) no fuso do painel de uma hora "date + HH" no fuso da conta.
function dashDate(date: string, hour: number, accountTz: string): string {
  const utc = hourUtcMs(date, hour, accountTz);
  return ymd(new Date(utc + tzOffsetMin(DASH_TZ, utc) * 60_000));
}

async function fetchAccountTz(adAccountId: string, token: string): Promise<string> {
  const body: any = await (await fetch(`${GRAPH}/act_${adAccountId}?fields=timezone_name&access_token=${token}`)).json();
  if (body.error) throw new Error(body.error.message);
  return body.timezone_name || "America/Los_Angeles";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    // Um token por BM: META_ADS_TOKEN (Zorvia) e META_ADS_TOKEN_<NOME> (ex.: META_ADS_TOKEN_ELISANDRA).
    // Cada conta usa o primeiro token que tiver acesso a ela.
    const tokens = Object.entries(Deno.env.toObject())
      .filter(([k, v]) => /^META_ADS_TOKEN(_[A-Z0-9_]+)?$/.test(k) && v)
      .sort(([a], [b]) => (a === "META_ADS_TOKEN" ? -1 : b === "META_ADS_TOKEN" ? 1 : a.localeCompare(b)))
      .map(([, v]) => v);
    if (!tokens.length) return json({ error: "META_ADS_TOKEN não configurado (supabase secrets set META_ADS_TOKEN=...)" });

    const bearer = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE);
    let userId: string | null = null;
    // o gateway já validou a assinatura do JWT (verify_jwt); o cron manda o service_role do Vault
    let role = "";
    try { role = JSON.parse(atob(bearer.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).role ?? ""; } catch { /* não é JWT */ }
    if (bearer !== SERVICE_ROLE && role !== "service_role") {
      const { data } = await admin.auth.getUser(bearer);
      if (!data?.user) return json({ error: "Login obrigatório" }, 401);
      userId = data.user.id;
    }

    const body = await req.json().catch(() => ({}));
    const days = Math.min(Math.max(Number((body as any)?.days) || 3, 1), 90);
    // Janela em dias do painel (Brasília). Só esses dias são regravados: eles ficam completos porque a consulta à Meta
    // vai 1 dia antes e 1 depois no fuso da conta.
    const now = Date.now();
    const todayDash = ymd(new Date(now + tzOffsetMin(DASH_TZ, now) * 60_000));
    const sinceDash = ymd(new Date(Date.parse(todayDash) - (days - 1) * 86_400_000));
    const until = new Date(Date.parse(todayDash));
    const since = new Date(Date.parse(sinceDash));

    let q = admin.from("fb_ad_accounts").select("id,user_id,ad_account_id,name").eq("active", true);
    if (userId) q = q.eq("user_id", userId);
    const { data: accounts, error } = await q;
    if (error) return json({ error: error.message }, 500);

    const result: Array<{ account: string; rows?: number; error?: string }> = [];
    for (const acc of accounts ?? []) {
      try {
        // 1 dia a mais em cada ponta, no fuso da conta, para cobrir por inteiro os dias de Brasília da janela
        let rows: InsightRow[] | null = null;
        let keys = new Map<string, { key: string; name: string }>();
        let accountTz = "America/Los_Angeles";
        let lastErr: unknown = null;
        for (const token of tokens) {
          try {
            accountTz = await fetchAccountTz(acc.ad_account_id, token);
            rows = await fetchInsights(acc.ad_account_id, token,
              ymd(new Date(since.getTime() - 86_400_000)), ymd(new Date(until.getTime() + 86_400_000)));
            keys = await fetchResultKeys(acc.ad_account_id, token);
            const urls = await fetchCampaignUrls(acc.ad_account_id, token);
            if (urls.size) await admin.from("fb_campaign_urls").upsert([...urls].map(([campaign_id, u]) => ({
              campaign_id, user_id: acc.user_id, ad_account_id: acc.ad_account_id, url: u, updated_at: new Date().toISOString() })), { onConflict: "campaign_id" });
            break;
          } catch (e) { lastErr = e; }
        }
        if (!rows) throw lastErr;
        // 15/11/2026: a quebra por hora da Meta chega atrasada (no dia corrente e às vezes no anterior). O gasto do dia
        // inteiro (sem quebra) já vem completo. A diferença entre os dois vai para a hora atual da conta (dia de hoje)
        // ou para as 23 h (dias passados), para o painel não mostrar gasto 0 com a campanha gastando.
        try {
          let daily: InsightRow[] = [];
          for (const t of tokens) {
            try { daily = await fetchInsights(acc.ad_account_id, t,
              ymd(new Date(since.getTime() - 86_400_000)), ymd(new Date(until.getTime() + 86_400_000)), false); break; } catch { /* próximo token */ }
          }
          // 16/11/2026: a diferença é espalhada pelas horas do dia (na proporção do gasto por hora que já veio, ou por igual
          // quando não veio nenhuma hora). Antes ia toda para as 23 h da conta, que em Los Angeles = 4 h do dia SEGUINTE em
          // Brasília: o dia passado ficava com gasto 0 e o gasto aparecia no dia de hoje (Ligado Shein US 15/11 → 16/11).
          const soma = new Map<string, { s: number; i: number; c: number; h: number[] }>();
          for (const r of rows) {
            const k = `${r.ad_id}|${r.date_start}`; const o = soma.get(k) ?? { s: 0, i: 0, c: 0, h: new Array(24).fill(0) };
            o.s += Number(r.spend ?? 0); o.i += Number(r.impressions ?? 0); o.c += Number(r.inline_link_clicks ?? 0);
            o.h[Number((r.hourly_stats_aggregated_by_advertiser_time_zone ?? "00").slice(0, 2))] += Number(r.spend ?? 0); soma.set(k, o);
          }
          const agoraConta = new Date(Date.now() + tzOffsetMin(accountTz, Date.now()) * 60_000);
          const hojeConta = ymd(agoraConta); const horaConta = agoraConta.getUTCHours();
          for (const d of daily) {
            const o = soma.get(`${d.ad_id}|${d.date_start}`) ?? { s: 0, i: 0, c: 0, h: new Array(24).fill(0) };
            const falta = Number(d.spend ?? 0) - o.s;
            if (falta < 0.01) continue;
            const ultima = d.date_start === hojeConta ? horaConta : 23;
            const horas = Array.from({ length: ultima + 1 }, (_, i) => i);
            const base = horas.reduce((a, h) => a + o.h[h], 0);
            const peso = (h: number) => (base > 0 ? o.h[h] / base : 1 / horas.length);
            const fi = Math.max(0, Number(d.impressions ?? 0) - o.i), fc = Math.max(0, Number(d.inline_link_clicks ?? 0) - o.c);
            let gi = 0, gc = 0;
            for (const h of horas) {
              const w = peso(h); if (w <= 0) continue;
              const last = h === horas[horas.length - 1] || horas.slice(horas.indexOf(h) + 1).every((x) => peso(x) <= 0);
              const im = last ? fi - gi : Math.round(fi * w), cl = last ? fc - gc : Math.round(fc * w);
              gi += im; gc += cl;
              rows.push({ ...d, actions: [], conversions: [], results: [], spend: String(falta * w),
                impressions: String(Math.max(0, im)), inline_link_clicks: String(Math.max(0, cl)),
                hourly_stats_aggregated_by_advertiser_time_zone: `${String(h).padStart(2, "0")}:00:00 - ${String(h).padStart(2, "0")}:59:59` });
            }
          }
        } catch (e) { console.log("complemento diário falhou", acc.ad_account_id, e instanceof Error ? e.message : e); }
        const hourly = rows.map((r) => ({
          user_id: acc.user_id,
          ad_account_id: acc.ad_account_id,
          date: dashDate(r.date_start, Number((r.hourly_stats_aggregated_by_advertiser_time_zone ?? "00").slice(0, 2)), accountTz),
          campaign_id: r.campaign_id,
          campaign_name: r.campaign_name ?? null,
          adset_id: r.adset_id ?? null,
          adset_name: r.adset_name ?? null,
          ad_id: r.ad_id,
          ad_name: r.ad_name ?? null,
          spend: Number(r.spend ?? 0),
          impressions: Number(r.impressions ?? 0),
          link_clicks: Number(r.inline_link_clicks ?? 0),
          landing_page_views: Number(r.actions?.find((a) => a.action_type === "landing_page_view")?.value ?? 0),
          ...(() => {
            const k = r.adset_id ? keys.get(String(r.adset_id)) : undefined;
            // 1º: campo "results" do próprio insights (= coluna Resultados do Gerenciador). Não depende da consulta de
            // conjuntos, que na C1 batia no limite de chamadas ("User request limit reached") e deixava tudo em 0.
            const res = r.results?.[0];
            if (res?.indicator) {
              const ind = res.indicator.replace(/^[a-z_]+:/, "");
              const nome = k?.name
                ?? (ind.startsWith("offsite_conversion.fb_pixel_custom.") ? ind.slice("offsite_conversion.fb_pixel_custom.".length)
                  : ind.startsWith("offsite_conversion.custom.") ? "conversão personalizada"
                  : /landing_page_view/.test(ind) ? "visualização da página"
                  : /link_click/.test(ind) ? "clique no link" : ind);
              return { results: Number(res.values?.[0]?.value ?? 0), result_name: nome };
            }
            if (!k) return { results: 0, result_name: null };
            const v = [...(r.conversions ?? []), ...(r.actions ?? [])].find((a) => a.action_type === k.key)?.value;
            return { results: Number(v ?? 0), result_name: k.name };
          })(),
          updated_at: new Date().toISOString(),
        })).filter((h) => h.date >= sinceDash && h.date <= todayDash);
        // soma as horas de cada anúncio no dia do painel
        const byAdDay = new Map<string, typeof hourly[number]>();
        for (const h of hourly) {
          const k = `${h.ad_id}|${h.date}`;
          const a = byAdDay.get(k);
          if (!a) { byAdDay.set(k, { ...h }); continue; }
          a.spend += h.spend; a.impressions += h.impressions; a.link_clicks += h.link_clicks;
          a.landing_page_views += h.landing_page_views; a.results += h.results;
          a.result_name = a.result_name ?? h.result_name;
        }
        const records = [...byAdDay.values()].map((r) => ({ ...r, spend: Math.round(r.spend * 100) / 100 }));
        // regrava a janela inteira: um anúncio que no fuso antigo tinha linha num dia pode não ter mais nenhuma hora nele
        const { error: delErr } = await admin.from("fb_ad_daily").delete()
          .eq("user_id", acc.user_id).eq("ad_account_id", acc.ad_account_id).gte("date", sinceDash).lte("date", todayDash);
        if (delErr) throw new Error(delErr.message);
        for (let i = 0; i < records.length; i += 500) {
          const { error: upErr } = await admin.from("fb_ad_daily")
            .upsert(records.slice(i, i + 500), { onConflict: "user_id,ad_id,date" });
          if (upErr) throw new Error(upErr.message);
        }
        // Primeira hora com gasto de cada campanha (11/10): a aba Facebook mostra "Gastando há". Só recua no tempo,
        // então uma campanha antiga fica com o início da janela até um sync com mais dias achar o gasto mais antigo.
        const primeira = new Map<string, number>();
        for (const r of rows) {
          if (!(Number(r.spend ?? 0) > 0)) continue;
          const t = hourUtcMs(r.date_start, Number((r.hourly_stats_aggregated_by_advertiser_time_zone ?? "00").slice(0, 2)), accountTz);
          const cid = String(r.campaign_id);
          if (!primeira.has(cid) || t < primeira.get(cid)!) primeira.set(cid, t);
        }
        if (primeira.size) {
          const { data: atuais } = await admin.from("fb_campaign_first_spend").select("campaign_id,first_spend_at").in("campaign_id", [...primeira.keys()]);
          const antes = new Map(((atuais ?? []) as any[]).map((x) => [String(x.campaign_id), Date.parse(x.first_spend_at)]));
          const novos = [...primeira].filter(([cid, t]) => !(antes.get(cid)! <= t))
            .map(([campaign_id, t]) => ({ campaign_id, user_id: acc.user_id, first_spend_at: new Date(t).toISOString(), updated_at: new Date().toISOString() }));
          if (novos.length) await admin.from("fb_campaign_first_spend").upsert(novos, { onConflict: "campaign_id" });
        }
        await admin.from("fb_ad_accounts").update({ last_sync_at: new Date().toISOString(), last_sync_error: null }).eq("id", acc.id);
        result.push({ account: acc.name ?? acc.ad_account_id, rows: records.length });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        await admin.from("fb_ad_accounts").update({ last_sync_error: msg.slice(0, 500) }).eq("id", acc.id);
        result.push({ account: acc.name ?? acc.ad_account_id, error: msg });
      }
    }
    return json({ ok: true, days, result });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
