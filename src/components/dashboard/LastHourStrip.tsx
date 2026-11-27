import { Clock, Hourglass, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

export interface LastHourInfo {
  lastHour?: number | null;
  lastHourImpressions?: number;
  totalImpressions?: number;
  hours?: Array<{ hour: number; impressions: number }>;
  label?: string;
}

export interface PendingEstimate {
  impressions: number;
  valueBRL: number;
  hours: number;
}

interface Source {
  name: string;
  data?: LastHourInfo | null;
  /** Mesma consulta para ontem (para saber se a hora de hoje já está completa). */
  yesterday?: LastHourInfo | null;
  loading: boolean;
  error: boolean;
}

/** Hora atual em BRT (0–23). */
export const brtHour = () => new Date(Date.now() - 3 * 3600_000).getUTCHours();
const hh = (h: number) => `${String(h).padStart(2, "0")}h`;

export interface HourRow {
  hour: number;
  impressions: number;
  /** % da mesma hora de ontem (null quando ontem não tem dado). */
  vsYesterday: number | null;
  status: "full" | "arriving" | "open";
}

export interface HourSummary {
  /** Última hora fechada DE VERDADE (≥ 85% da mesma hora de ontem). Ex.: 7 = 07h–08h. */
  lastFull: number | null;
  lastFullImpressions: number;
  /** Horas cheias que já deveriam ter entrado e ainda não entraram por completo. */
  delay: number | null;
  totalImpressions: number;
  /** Últimas 3 horas (incluindo a hora em andamento) com impressões e % de ontem. */
  recent: HourRow[];
  /** Impressões que ainda faltam entrar nas horas atrasadas (comparando com ontem, ou com a média). */
  missingImpressions: number;
}

const COMPLETE = 0.85;

/**
 * Lê a quebra por hora (hoje e ontem) e decide até que hora o dado está fechado.
 * Uma hora só conta como cheia quando tem ≥ 85% das impressões da mesma hora de ontem
 * (sem ontem: ≥ 85% da média das 3 horas fechadas anteriores).
 */
export function summarizeHours(data?: LastHourInfo | null, yesterday?: LastHourInfo | null): HourSummary {
  const now = brtHour();
  const lastPossible = now - 1;
  const toMap = (d?: LastHourInfo | null) => {
    const m = new Map<number, number>();
    for (const h of d?.hours ?? []) m.set(Number(h.hour), Number(h.impressions) || 0);
    if (m.size === 0 && typeof d?.lastHour === "number") m.set(d.lastHour, Number(d.lastHourImpressions ?? 0));
    return m;
  };
  const today = toMap(data);
  const yest = toMap(yesterday);
  const total = Number(data?.totalImpressions ?? [...today.values()].reduce((acc, v) => acc + v, 0));

  const reference = (h: number, closedBefore: number[]) => {
    const y = yest.get(h) ?? 0;
    if (y > 0) return y;
    const prev = closedBefore.slice(-3).map((x) => today.get(x) ?? 0);
    return prev.length ? prev.reduce((acc, v) => acc + v, 0) / prev.length : 0;
  };

  const closed: number[] = [];
  for (let h = 0; h <= lastPossible; h++) {
    const v = today.get(h) ?? 0;
    if (v <= 0) continue;
    const ref = reference(h, closed);
    if (ref <= 0 || v >= ref * COMPLETE) closed.push(h);
  }
  const lastFull = closed.length ? closed[closed.length - 1] : null;

  let missing = 0;
  if (lastFull != null) {
    for (let h = lastFull + 1; h <= lastPossible; h++) {
      const ref = reference(h, closed);
      missing += Math.max(0, ref - (today.get(h) ?? 0));
    }
  }

  const recent: HourRow[] = [];
  for (let h = Math.max(0, now - 2); h <= now; h++) {
    const v = today.get(h) ?? 0;
    const y = yest.get(h) ?? 0;
    recent.push({
      hour: h,
      impressions: v,
      vsYesterday: y > 0 ? (v / y) * 100 : null,
      status: h === now ? "open" : closed.includes(h) && lastFull != null && h <= lastFull ? "full" : "arriving",
    });
  }

  return {
    lastFull,
    lastFullImpressions: lastFull != null ? today.get(lastFull) ?? 0 : 0,
    delay: lastFull != null ? Math.max(0, lastPossible - lastFull) : null,
    totalImpressions: total,
    recent,
    missingImpressions: missing,
  };
}

function Row({ s }: { s: Source }) {
  const sum = summarizeHours(s.data, s.yesterday);
  const { lastFull, delay } = sum;
  const tone = delay == null ? "muted" : delay === 0 ? "ok" : delay <= 2 ? "warn" : "bad";

  return (
    <div className="flex min-w-0 flex-col gap-2 px-4 py-3 md:px-5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold">{s.name}</span>
        {s.loading ? (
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
      {s.error ? (
        <span className="text-xs text-danger">Não consegui checar agora.</span>
      ) : s.loading ? null : lastFull == null && sum.totalImpressions <= 0 ? (
        <span className="text-xs text-muted-foreground">Sem dado de hoje ainda.</span>
      ) : (
        <>
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <span className="text-xs text-muted-foreground">Fechado até</span>
            <span className="font-display text-[22px] font-bold leading-none tabular-nums">
              {lastFull != null ? hh((lastFull + 1) % 24) : "—"}
            </span>
            {lastFull != null && (
              <span className="text-xs tabular-nums text-muted-foreground">
                última hora cheia {hh(lastFull)}–{hh((lastFull + 1) % 24)}: <b className="text-[13px] font-bold text-foreground">{sum.lastFullImpressions.toLocaleString("pt-BR")}</b> impr.
              </span>
            )}
          </div>
          {/* Últimas 3 horas: impressões e % da mesma hora de ontem */}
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
                <div className="text-[11px] tabular-nums text-muted-foreground">
                  {r.vsYesterday != null ? `${Math.round(r.vsYesterday)}% de ontem` : "ontem: —"}
                </div>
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

/** "Atualização por hora" do GAM e do Google Ads: hora fechada, impressões, hora chegando e atraso. */
export function LastHourStrip({ siteSelected, gam, ads }: { siteSelected: boolean; gam: Source; ads: Source }) {
  return (
    <section aria-label="Atualização por hora" className="h-full overflow-hidden rounded-[18px] border border-border bg-card md:rounded-[22px]">
      <div className="flex items-center gap-2 border-b border-border px-4 py-2.5 md:px-5">
        <Clock className="h-4 w-4 text-muted-foreground" />
        <h2 className="text-[13px] font-bold">Atualização por hora</h2>
        <span className="text-xs text-muted-foreground">agora {new Date(Date.now() - 3 * 3600_000).toISOString().slice(11, 16)} (Brasília)</span>
      </div>
      {siteSelected ? (
        <div className="grid grid-cols-1 divide-y divide-border sm:grid-cols-2 sm:divide-x sm:divide-y-0">
          <Row s={gam} />
          <Row s={ads} />
        </div>
      ) : (
        <p className="px-4 py-3 text-xs text-muted-foreground md:px-5">Escolha um site no topo para ver a última hora do GAM e do Google Ads.</p>
      )}
    </section>
  );
}

/** Cartão "Falta entrar no GAM": estimativa do que ainda vai entrar nas horas de atraso. */
export function PendingCard({ pending, projection }: {
  pending: PendingEstimate;
  /** Lucro e ROI do período se o que falta entrar entrar (só quando o período inclui hoje). */
  projection?: { profit: number; roi: number } | null;
}) {
  const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
  return (
    <section
      aria-label="Falta entrar no GAM"
      title="Estimativa: impressões que faltam nas horas atrasadas (comparando com a mesma hora de ontem) × eCPM líquido do site"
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
        <span className="mt-1 block text-[13px] text-white/85">
          ≈ {Math.round(pending.impressions).toLocaleString("pt-BR")} impressões ainda vão entrar
        </span>
      </div>
      {projection && (
        <div className="relative mt-auto flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-t border-white/20 pt-2.5 text-xs text-white/85">
          <span>Quando entrar, o período fica</span>
          <span className="font-display text-[15px] font-bold tabular-nums text-lime">
            {projection.profit >= 0 ? "+" : "−"}{brl(Math.abs(projection.profit))} · ROI {projection.roi >= 0 ? "+" : "−"}{Math.abs(projection.roi).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%
          </span>
        </div>
      )}
      <span className="relative text-[11px] text-white/70">Estimativa pela mesma hora de ontem e pelo eCPM do site.</span>
    </section>
  );
}
