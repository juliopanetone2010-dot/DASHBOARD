// Gasto (Google Ads) e receita (Ad Manager) por HORA de um dia, para o ROI "sem delay":
// o Ads costuma estar ~1h na frente do GAM, então comparar o dia inteiro de gasto com a
// receita que ainda não chegou derruba o ROI de hoje. Aqui devolvemos as duas séries por
// hora e o corte (última hora completa do GAM) para somar os dois lados até o mesmo ponto.
// Receita = AD_EXCHANGE_REVENUE por hora (AD_SERVER_REVENUE + HOUR é recusado pelo GAM).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.95.0";
import { corsHeaders } from "../_shared/cors.ts";
import { getAccessTokenFor, devTokenFor } from "../_shared/google_api_set.ts";

const GAM_BASE = "https://admanager.googleapis.com/v1";
const SCOPE = "https://www.googleapis.com/auth/admanager";

// GAM/Ads às vezes recusam por excesso de relatórios simultâneos ou erro passageiro:
// tenta de novo com espera (2s, 6s, 15s) em 429/5xx e falha de rede.
async function fetchRetry(input: string | URL, init?: RequestInit, attempt = 0): Promise<Response> {
  const waits = [2000, 6000, 15000];
  try {
    const res = await fetch(input, init);
    if ((res.status === 429 || res.status >= 500) && attempt < waits.length) {
      const ra = Number(res.headers.get("retry-after")) || 0;
      console.warn(`[roi-hourly] ${res.status} em ${String(input).slice(0, 80)} — nova tentativa ${attempt + 1}`);
      await new Promise((r) => setTimeout(r, ra > 0 ? ra * 1000 : waits[attempt]));
      return fetchRetry(input, init, attempt + 1);
    }
    return res;
  } catch (e) {
    if (attempt < waits.length) {
      await new Promise((r) => setTimeout(r, waits[attempt]));
      return fetchRetry(input, init, attempt + 1);
    }
    throw e;
  }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Login obrigatório" });

    const body = await req.json().catch(() => ({} as any));
    const date: string = typeof body?.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
      ? body.date
      : new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
    const siteId: string | null = typeof body?.site_id === "string" ? body.site_id : null;
    if (!siteId) return json({ error: "site_id obrigatório" });

    const userClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!);
    const { data: claims } = await userClient.auth.getClaims(authHeader.replace("Bearer ", ""));
    const userId = claims?.claims?.sub;
    if (!userId) return json({ error: "Token inválido" });

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const { data: site } = await admin.from("sites").select("id, network_code, gam_currency").eq("user_id", userId).eq("id", siteId).maybeSingle();
    if (!site) return json({ error: "Site não encontrado" });

    const { data: links } = await admin.from("account_site_links").select("google_account_id").eq("user_id", userId).eq("site_id", siteId);
    const accountIds = [...new Set((links ?? []).map((l: any) => l.google_account_id))];
    const { data: accounts } = accountIds.length
      ? await admin.from("google_accounts")
        .select("id, customer_id, refresh_token, login_customer_id, api_set, account_name, is_mcc, sync_enabled")
        .in("id", accountIds)
      : { data: [] as any[] };
    const targets = (accounts ?? []).filter((a: any) => a.refresh_token && a.customer_id && !a.is_mcc && a.sync_enabled !== false);

    const spendByHour = new Map<number, number>();
    const adsDebug: any[] = [];
    await Promise.all(targets.map(async (acc: any) => {
      const label = acc.account_name || acc.customer_id;
      try {
        const apiSet = acc.api_set ?? 1;
        const accessToken = await getAccessTokenFor(acc.refresh_token, apiSet);
        const headers: Record<string, string> = {
          Authorization: `Bearer ${accessToken}`,
          "developer-token": devTokenFor(apiSet),
          "Content-Type": "application/json",
        };
        if (acc.login_customer_id) headers["login-customer-id"] = acc.login_customer_id;
        const query = `SELECT segments.hour, metrics.cost_micros FROM customer WHERE segments.date = '${date}'`;
        const r = await fetchRetry(`https://googleads.googleapis.com/v24/customers/${acc.customer_id}/googleAds:search`, {
          method: "POST", headers, body: JSON.stringify({ query }),
        });
        const j = await r.json();
        if (!r.ok) { adsDebug.push({ account: label, error: j?.error?.message ?? JSON.stringify(j).slice(0, 200) }); return; }
        for (const row of (j.results ?? [])) {
          const h = Number(row.segments?.hour);
          if (!Number.isFinite(h) || h < 0 || h > 23) continue;
          spendByHour.set(h, (spendByHour.get(h) ?? 0) + Number(row.metrics?.costMicros ?? 0) / 1e6);
        }
      } catch (e) {
        adsDebug.push({ account: label, error: String(e instanceof Error ? e.message : e) });
      }
    }));

    const saJsonRaw = Deno.env.get("GAM_SERVICE_ACCOUNT_JSON");
    if (!saJsonRaw) return json({ error: "GAM_SERVICE_ACCOUNT_JSON não configurada" });
    const gamToken = await getGamToken(JSON.parse(saJsonRaw));
    const revByHour = new Map<number, number>();
    const imprByHour = new Map<number, number>();
    // relatório inteiro tenta de novo 1x (operação com erro / timeout do relatório)
    let gamRows: Array<{ hour: number; impressions: number; revenue: number }> = [];
    for (let attempt = 0; ; attempt++) {
      try {
        gamRows = await runHourReport(String(site.network_code).trim(), gamToken, date, String(site.gam_currency ?? "USD").toUpperCase());
        break;
      } catch (e) {
        console.error(`[roi-hourly] relatório GAM falhou (tentativa ${attempt + 1})`, site.network_code, date, String(e));
        if (attempt >= 1) throw e;
        await new Promise((r) => setTimeout(r, 5000));
      }
    }
    for (const r of gamRows) {
      if (!Number.isFinite(r.hour) || r.hour < 0 || r.hour > 23) continue;
      revByHour.set(r.hour, (revByHour.get(r.hour) ?? 0) + r.revenue);
      imprByHour.set(r.hour, (imprByHour.get(r.hour) ?? 0) + r.impressions);
    }

    // Última hora completa do GAM: mesma regra do gam-last-hour (hora recém-aberta com menos
    // de 25% da média das 3 anteriores ainda está chegando).
    const gamHours = [...imprByHour.entries()].filter(([, v]) => v > 0).map(([h]) => h).sort((a, b) => a - b);
    const rawMax = gamHours.length ? gamHours[gamHours.length - 1] : -1;
    const prev = gamHours.filter((h) => h < rawMax && h >= rawMax - 3).map((h) => imprByHour.get(h) ?? 0);
    const prevAvg = prev.length ? prev.reduce((s, v) => s + v, 0) / prev.length : 0;
    const partial = rawMax >= 0 && prevAvg > 0 && (imprByHour.get(rawMax) ?? 0) < prevAvg * 0.25;
    const cutoffHour = partial ? rawMax - 1 : rawMax;

    const sum = (m: Map<number, number>, upTo: number) => {
      let s = 0;
      for (const [h, v] of m) if (h <= upTo) s += v;
      return s;
    };
    return json({
      ok: true,
      date,
      currency: site.gam_currency ?? "USD",
      cutoffHour,
      partialHour: partial ? rawMax : null,
      spendThroughCutoff: cutoffHour >= 0 ? sum(spendByHour, cutoffHour) : 0,
      revenueThroughCutoff: cutoffHour >= 0 ? sum(revByHour, cutoffHour) : 0,
      spendTotal: sum(spendByHour, 23),
      revenueTotal: sum(revByHour, 23),
      spendByHour: Object.fromEntries([...spendByHour.entries()].sort((a, b) => a[0] - b[0]).map(([h, v]) => [h, Math.round(v * 100) / 100])),
      revenueByHour: Object.fromEntries([...revByHour.entries()].sort((a, b) => a[0] - b[0]).map(([h, v]) => [h, Math.round(v * 100) / 100])),
      // impressões AdX por hora (para o eCPM no mesmo horário)
      imprByHour: Object.fromEntries([...imprByHour.entries()].sort((a, b) => a[0] - b[0])),
      adsDebug,
    });
  } catch (e) {
    console.error("[roi-hourly] uncaught", e);
    return json({ error: String(e instanceof Error ? e.message : e) });
  }
});

// Receita por hora: AD_EXCHANGE_REVENUE (AD_SERVER_REVENUE junto com HOUR é recusado pelo GAM com
// INVALID_ARGUMENT). Se a primeira definição for recusada, tenta a mínima (só AdX), que sempre funciona.
async function runHourReport(networkCode: string, accessToken: string, date: string, currency = "USD"): Promise<Array<{ hour: number; impressions: number; revenue: number }>> {
  const [year, month, day] = date.split("-").map(Number);
  const base = {
    reportType: "HISTORICAL",
    dimensions: ["DATE", "HOUR"],
    dateRange: { fixed: { startDate: { year, month, day }, endDate: { year, month, day } } },
  };
  // 1º: exatamente o corpo que funciona no cliente de campanhas (sem campos extras).
  const attempts: Array<{ metrics: string[]; extra: Record<string, unknown> }> = [
    { metrics: ["AD_EXCHANGE_IMPRESSIONS", "AD_EXCHANGE_REVENUE"], extra: {} },
    { metrics: ["AD_EXCHANGE_IMPRESSIONS", "AD_EXCHANGE_REVENUE"], extra: { timeZoneSource: "PUBLISHER" } },
    { metrics: ["AD_EXCHANGE_IMPRESSIONS", "AD_EXCHANGE_REVENUE"], extra: { currencyCode: currency } },
  ];
  const auth = { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" };
  let createJson: any = null;
  const errors: string[] = [];
  for (const a of attempts) {
    const reportDefinition = { ...base, metrics: a.metrics, ...a.extra };
    const createRes = await fetchRetry(`${GAM_BASE}/networks/${networkCode}/reports`, { method: "POST", headers: auth, body: JSON.stringify({ reportDefinition }) });
    const j = await createRes.json();
    if (createRes.ok) { createJson = j; break; }
    const msg = `network ${networkCode} def ${JSON.stringify(reportDefinition)} -> ${createRes.status} ${JSON.stringify(j)}`;
    errors.push(msg);
    console.error("[roi-hourly] create failed", msg);
  }
  if (!createJson) throw new Error(`create failed (${errors.length} tentativas): ${errors.join(" || ")}`);
  const runRes = await fetchRetry(`${GAM_BASE}/${createJson.name}:run`, { method: "POST", headers: auth, body: "{}" });
  const runJson = await runRes.json();
  if (!runRes.ok) throw new Error(`run failed: ${JSON.stringify(runJson)}`);

  let resultName: string | null = null;
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const opJson = await (await fetchRetry(`${GAM_BASE}/${runJson.name}`, { headers: auth })).json();
    if (opJson.done) {
      if (opJson.error) throw new Error(`op error: ${JSON.stringify(opJson.error)}`);
      resultName = opJson.response?.reportResult?.name ?? opJson.response?.reportResult ?? opJson.response?.name;
      break;
    }
  }
  if (!resultName) throw new Error("report timeout");

  const out: Array<{ hour: number; impressions: number; revenue: number }> = [];
  let pageToken: string | undefined;
  do {
    const url = new URL(`${GAM_BASE}/${resultName}:fetchRows`);
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    url.searchParams.set("pageSize", "1000");
    const rowsJson = await (await fetchRetry(url.toString(), { headers: auth })).json();
    if (rowsJson.error) throw new Error(`fetchRows failed: ${JSON.stringify(rowsJson.error)}`);
    for (const r of (rowsJson.rows ?? []) as any[]) {
      const dims = r.dimensionValues ?? [];
      const hour = Number(dims[1]?.intValue ?? dims[1]?.stringValue ?? "");
      const m = r.metricValueGroups?.[0]?.primaryValues ?? [];
      const num = (v: any) => Number(v?.intValue ?? v?.doubleValue ?? 0);
      // [0] = impressões AdX, [1] = receita AdX. Dinheiro: intValue vem em micros; doubleValue já na moeda da rede
      // (mesma regra do gam-sync-revenue). Dividir doubleValue por 1e6 zerava a receita.
      const money = (v: any) => (v?.intValue != null ? Number(v.intValue) / 1e6 : Number(v?.doubleValue ?? 0));
      if (Number.isFinite(hour)) out.push({ hour, impressions: num(m[0]), revenue: money(m[1]) });
    }
    pageToken = rowsJson.nextPageToken;
  } while (pageToken);
  // limpa o relatório criado (não acumula relatórios na rede)
  await fetch(`${GAM_BASE}/${createJson.name}`, { method: "DELETE", headers: auth }).catch(() => {});
  return out;
}

async function getGamToken(sa: { client_email: string; private_key: string }) {
  const now = Math.floor(Date.now() / 1000);
  const enc = (o: unknown) => btoa(JSON.stringify(o)).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
  const unsigned = `${enc({ alg: "RS256", typ: "JWT" })}.${enc({ iss: sa.client_email, scope: SCOPE, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })}`;
  const b64 = sa.private_key.replace(/\\n/g, "\n").replace(/-----BEGIN [^-]+-----/g, "").replace(/-----END [^-]+-----/g, "").replace(/\s+/g, "");
  const bin = atob(b64);
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  const key = await crypto.subtle.importKey("pkcs8", buf.buffer, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned));
  const sigB64 = btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${sigB64}` }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`token exchange failed: ${JSON.stringify(j)}`);
  return j.access_token as string;
}
