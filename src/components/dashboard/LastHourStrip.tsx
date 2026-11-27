import { Clock, Hourglass, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

export interface LastHourInfo {
  lastHour?: number | null;
  lastHourImpressions?: number;
  totalImpressions?: number;
  hours?: Array<{ hour: number; impressions: number; clicks?: number }>;
  label?: string;
}

export interface PendingEstimate {
  impressions: number;
  valueBRL: number;
  hours: number;
}

/** Hora atual em BRT (0–23). */
export const brtHour = () => new Date(Date.now() - 3 * 3600_000).getUTCHours();
const hh = (h: number) => `${String(h).padStart(2, "0")}h`;

export interface HourRow {
  hour: number;
  impressions: number;
  status: "full" | "arriving" | "open";
}

export interface HourSummary {
  /** Última hora fechada (ex.: 7 = 07h–08h). */
  lastFull: number | null;
  lastFullImpressions: number;
  /** Horas cheias que já deveriam estar no relatório e ainda não estão completas. */
  delay: number | null;
  totalImpressions: number;
  /** Últimas 3 horas (incluindo a hora em andamento). */
  recent: HourRow[];
  /** Horas (fechadas) consideradas incompletas, para estimar o que falta entrar. */
  lateHours: number[];
  /** Razão típica impressões GAM ÷ tráfego Ads (cliques, ou impressões do Ads quando não há cliques). */
  typicalRatio: number | null;
}

// Régua da hora cheia: 85% com cliques do Ads; 70% com impressões do Ads (variam mais por hora).
const COMPLETE_CLICKS = 0.85;
const COMPLETE_IMPRESSIONS = 0.7;

const toMap = (d?: LastHourInfo | null, key: "impressions" | "clicks" = "impressions") => {
  const m = new Map<number, number>();
  for (const h of d?.hours ?? []) {
    const v = Number((h as any)[key]);
    if (Number.isFinite(v)) m.set(Number(h.hour), v);
  }
  if (key === "impressions" && m.size === 0 && typeof d?.lastHour === "number") m.set(d.lastHour, Number(d.lastHourImpressions ?? 0));
  return m;
};

const hasClicks = (ads?: LastHourInfo | null) => [...toMap(ads, "clicks").values()].some((v) => v > 0);

/** Tráfego do Ads por hora: cliques quando a função devolve, senão impressões do Ads. */
export function adsTraffic(ads?: LastHourInfo | null): Map<number, number> {
  return hasClicks(ads) ? toMap(ads, "clicks") : toMap(ads, "impressions");
}

const recentRows = (today: Map<number, number>, isFull: (h: number) => boolean): HourRow[] => {
  const now = brtHour();
  const out: HourRow[] = [];
  for (let h = Math.max(0, now - 2); h <= now; h++) {
    out.push({ hour: h, impressions: today.get(h) ?? 0, status: h === now ? "open" : isFull(h) ? "full" : "arriving" });
  }
  return out;
};

/** Google Ads: o relatório por hora não atrasa — toda hora anterior à atual está cheia. */
export function summarizeAds(ads?: LastHourInfo | null): HourSummary {
  const now = brtHour();
  const today = toMap(ads);
  const total = Number(ads?.totalImpressions ?? [...today.values()].reduce((a, v) => a + v, 0));
  const lastFull = now >= 1 && today.size > 0 ? now - 1 : null;
  return {
    lastFull,
    lastFullImpressions: lastFull != null ? today.get(lastFull) ?? 0 : 0,
    delay: lastFull != null ? 0 : null,
    totalImpressions: total,
    recent: recentRows(today, (h) => h < now),
    lateHours: [],
    typicalRatio: null,
  };
}

/**
 * GAM: a hora está cheia quando (impressões GAM ÷ tráfego do Ads) da hora chega a 85% da razão
 * típica. A razão típica vem das horas de hoje com mais de 3 h (já fechadas com folga) e, cedo
 * demais, do dia de ontem inteiro. Assim um dia com menos tráfego que ontem não vira "atraso".
 */
export function summarizeGam(
  gam?: LastHourInfo | null,
  ads?: LastHourInfo | null,
  gamYesterday?: LastHourInfo | null,
  adsYesterday?: LastHourInfo | null,
): HourSummary {
  const now = brtHour();
  const lastPossible = now - 1;
  const today = toMap(gam);
  const traffic = adsTraffic(ads);
  const total = Number(gam?.totalImpressions ?? [...today.values()].reduce((a, v) => a + v, 0));

  // razão típica: mediana das horas de hoje com folga (<= agora − 3) e tráfego relevante
  const ratios: number[] = [];
  for (let h = 0; h <= now - 3; h++) {
    const t = traffic.get(h) ?? 0;
    const g = today.get(h) ?? 0;
    if (t >= 20 && g > 0) ratios.push(g / t);
  }
  let typical: number | null = null;
  if (ratios.length >= 3) {
    const sorted = [...ratios].sort((a, b) => a - b);
    typical = sorted[Math.floor(sorted.length / 2)];
  } else {
    const gy = [...toMap(gamYesterday).values()].reduce((a, v) => a + v, 0);
    const ty = [...adsTraffic(adsYesterday).values()].reduce((a, v) => a + v, 0);
    if (gy > 0 && ty > 0) typical = gy / ty;
  }

  const threshold = hasClicks(ads) ? COMPLETE_CLICKS : COMPLETE_IMPRESSIONS;
  const looksFull = (h: number) => {
    const g = today.get(h) ?? 0;
    const t = traffic.get(h) ?? 0;
    if (g <= 0) return false;
    if (!typical || t < 20) return true; // pouco tráfego (madrugada): não dá para medir, conta como cheia
    return g / t >= typical * threshold;
  };

  // O GAM carrega as horas em ordem: só as 2 horas fechadas mais recentes podem estar "chegando".
  // Hora com 3 h ou mais é sempre cheia. E se uma hora está cheia, todas as anteriores também estão.
  let lastFull: number | null = null;
  if (lastPossible >= 0) {
    if (looksFull(lastPossible)) lastFull = lastPossible;
    else if (lastPossible - 1 >= 0 && looksFull(lastPossible - 1)) lastFull = lastPossible - 1;
    else if (lastPossible - 2 >= 0) lastFull = lastPossible - 2;
  }
  if (lastFull != null && today.size === 0) lastFull = null;
  const lateHours: number[] = [];
  if (lastFull != null) for (let h = lastFull + 1; h <= lastPossible; h++) lateHours.push(h);

  return {
    lastFull,
    lastFullImpressions: lastFull != null ? today.get(lastFull) ?? 0 : 0,
    delay: lastFull != null ? Math.max(0, lastPossible - lastFull) : null,
    totalImpressions: total,
    recent: recentRows(today, (h) => lastFull != null && h <= lastFull),
    lateHours,
    typicalRatio: typical,
  };
}

interface RowProps {
  name: string;
  summary: HourSummary;
  loading: boolean;
  error: boolean;
}

function Row({ name, summary: sum, loading, error }: RowProps) {
  const { lastFull, delay } = sum;
  const tone = delay == null ? "muted" : delay === 0 ? "ok" : delay <= 2 ? "warn" : "bad";
  return (
    <div className="flex min-w-0 flex-col gap-2 px-4 py-3 md:px-5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold">{name}</span>
        {loading ? (
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><RefreshCw className="h-3 w-3 animate-spin" /> checando…</span>
        ) : delay != null ? (
          <span
            className={cn(
              "inline-flex h-6 items-center whitespace-nowrap rounded-full px-2.5 text-xs font-bold",
              tone === "ok" ? "bg-success-soft text-success" : tone === "warn" ? "bg-warning-soft text-warning" : "bg-danger-soft text-danger",
            )}
          >
            {delay === 0 ? "em dia" : `${delay} h de atraso`}
          </span>
        ) : null}
      </div>
      {error ? (
        <span className="text-xs text-danger">Não consegui checar agora.</span>
      ) : loading ? null : lastFull == null && sum.totalImpressions <= 0 ? (
        <span className="text-xs text-muted-foreground">Sem dado de hoje ainda.</span>
      ) : (
        <>
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <span className="text-xs text-muted-foreground">Última hora cheia</span>
            <span className="font-display text-[22px] font-bold leading-none tabular-nums">
              {lastFull != null ? `${hh(lastFull)}–${hh((lastFull + 1) % 24)}` : "—"}
            </span>
            {lastFull != null && (
              <span className="text-xs tabular-nums text-muted-foreground">
                <b className="text-[13px] font-bold text-foreground">{sum.lastFullImpressions.toLocaleString("pt-BR")}</b> impr. nessa hora
              </span>
            )}
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {sum.recent.map((r) => (
              <div
                key={r.hour}
                className={cn(
                  "rounded-xl px-2.5 py-1.5",
                  r.status === "full" ? "bg-success-soft" : r.status === "arriving" ? "bg-warning-soft" : "bg-secondary",
                )}
              >
                <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-muted-foreground">
                  <span>{hh(r.hour)}</span>
                  <span className={r.status === "full" ? "text-success" : r.status === "arriving" ? "text-warning" : ""}>
                    {r.status === "full" ? "cheia" : r.status === "arriving" ? "chegando" : "agora"}
                  </span>
                </div>
                <div className="font-display text-sm font-bold tabular-nums">{r.impressions.toLocaleString("pt-BR")}</div>
                <div className="text-[11px] text-muted-foreground">impressões</div>
              </div>
            ))}
          </div>
          {sum.totalImpressions > 0 && (
            <span className="text-xs tabular-nums text-muted-foreground">{sum.totalImpressions.toLocaleString("pt-BR")} impr. hoje</span>
          )}
        </>
      )}
    </div>
  );
}

/** "Atualização por hora" do GAM e do Google Ads. */
export function LastHourStrip({ siteSelected, gam, ads }: {
  siteSelected: boolean;
  gam: RowProps;
  ads: RowProps;
}) {
  return (
    <section aria-label="Atualização por hora" className="h-full overflow-hidden rounded-[18px] border border-border bg-card md:rounded-[22px]">
      <div className="flex items-center gap-2 border-b border-border px-4 py-2.5 md:px-5">
        <Clock className="h-4 w-4 text-muted-foreground" />
        <h2 className="text-[13px] font-bold">Atualização por hora</h2>
        <span className="text-xs text-muted-foreground">agora {new Date(Date.now() - 3 * 3600_000).toISOString().slice(11, 16)} (Brasília)</span>
      </div>
      {siteSelected ? (
        <div className="grid grid-cols-1 divide-y divide-border sm:grid-cols-2 sm:divide-x sm:divide-y-0">
          <Row {...gam} />
          <Row {...ads} />
        </div>
      ) : (
        <p className="px-4 py-3 text-xs text-muted-foreground md:px-5">Escolha um site no topo para ver a última hora do GAM e do Google Ads.</p>
      )}
    </section>
  );
}

/** Cartão "Falta entrar no GAM": estimativa do que ainda vai entrar nas horas atrasadas. */
export function PendingCard({ pending, projection, basis, projectionLabel = "Quando entrar, o período fica" }: {
  pending: PendingEstimate;
  /** Lucro e ROI do período se o que falta entrar entrar (só quando o período inclui hoje). */
  projection?: { profit: number; roi: number } | null;
  basis: string;
  projectionLabel?: string;
}) {
  const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
  return (
    <section
      aria-label="Falta entrar no GAM"
      title={basis}
      className="relative flex h-full flex-col gap-2 overflow-hidden rounded-[18px] bg-hero p-4 text-white md:rounded-[22px] md:p-5"
    >
      <svg aria-hidden="true" width="180" height="180" viewBox="0 0 180 180" className="pointer-events-none absolute -bottom-20 -right-16 opacity-20">
        <circle cx="90" cy="90" r="62" fill="none" stroke="hsl(var(--lime))" strokeWidth="26" />
      </svg>
      <div className="relative flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-[13px] font-bold">
          <Hourglass className="h-4 w-4 text-lime" /> Falta entrar no GAM
        </span>
        <span className="inline-flex h-6 items-center rounded-full bg-lime px-2.5 text-xs font-bold text-hero">
          {pending.hours} h de atraso
        </span>
      </div>
      <div className="relative">
        <span className="block font-display text-[34px] font-bold leading-none tabular-nums md:text-[40px]">≈ {brl(pending.valueBRL)}</span>
        {pending.impressions > 0 && (
          <span className="mt-1 block text-[13px] text-white/85">
            ≈ {Math.round(pending.impressions).toLocaleString("pt-BR")} impressões ainda vão entrar
          </span>
        )}
      </div>
      {projection && (
        <div className="relative mt-auto flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-t border-white/20 pt-2.5 text-xs text-white/85">
          <span>{projectionLabel}</span>
          <span className="font-display text-[15px] font-bold tabular-nums text-lime">
            {projection.profit >= 0 ? "+" : "−"}{brl(Math.abs(projection.profit))} · ROI {projection.roi >= 0 ? "+" : "−"}{Math.abs(projection.roi).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%
          </span>
        </div>
      )}
      <span className="relative text-[11px] text-white/70">{basis}</span>
    </section>
  );
}
