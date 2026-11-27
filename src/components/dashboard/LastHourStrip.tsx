import { Clock, Hourglass, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

export interface LastHourInfo {
  lastHour?: number | null;
  lastHourImpressions?: number;
  totalImpressions?: number;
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
  loading: boolean;
  error: boolean;
  /** Estimativa do que ainda falta entrar nas horas de atraso (só GAM). */
  pending?: PendingEstimate | null;
}

/** Hora atual em BRT (0–23). */
const brtHour = () => new Date(Date.now() - 3 * 3600_000).getUTCHours();
const hh = (h: number) => `${String(h).padStart(2, "0")}h`;

function Row({ s }: { s: Source }) {
  const last = s.data?.lastHour;
  const has = typeof last === "number";
  // Última hora que já poderia estar fechada = hora atual − 1. Atraso = quantas horas cheias faltam.
  const delay = has ? Math.max(0, brtHour() - 1 - (last as number)) : null;
  const tone = delay == null ? "muted" : delay <= 1 ? "ok" : delay <= 3 ? "warn" : "bad";
  const impr = s.data?.lastHourImpressions;
  const total = s.data?.totalImpressions;

  return (
    <div className="flex min-w-0 flex-col gap-1 px-4 py-3 md:px-5">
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
            {delay === 0 ? "sem atraso" : `${delay} h de atraso`}
          </span>
        ) : null}
      </div>
      {s.error ? (
        <span className="text-xs text-danger">Não consegui checar agora.</span>
      ) : !s.loading && !has ? (
        <span className="text-xs text-muted-foreground">Sem dado de hoje ainda.</span>
      ) : has ? (
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <span className="font-display text-[22px] font-bold leading-none tabular-nums">
            {hh(last as number)}–{hh(((last as number) + 1) % 24)}
          </span>
          {typeof impr === "number" && (
            <span className="text-xs tabular-nums text-muted-foreground">
              <b className="font-semibold text-foreground">{impr.toLocaleString("pt-BR")}</b> impr. nessa hora
            </span>
          )}
          {typeof total === "number" && total > 0 && (
            <span className="text-xs tabular-nums text-muted-foreground">{total.toLocaleString("pt-BR")} hoje</span>
          )}
        </div>
      ) : null}
    </div>
  );
}

/** "Última hora cheia" do GAM e do Google Ads: até que hora já tem dado, impressões e atraso. */
export function LastHourStrip({ siteSelected, gam, ads }: { siteSelected: boolean; gam: Source; ads: Source }) {
  return (
    <section aria-label="Última hora cheia" className="h-full overflow-hidden rounded-[18px] border border-border bg-card md:rounded-[22px]">
      <div className="flex items-center gap-2 border-b border-border px-4 py-2.5 md:px-5">
        <Clock className="h-4 w-4 text-muted-foreground" />
        <h2 className="text-[13px] font-bold">Última hora cheia</h2>
        <span className="text-xs text-muted-foreground">agora {hh(brtHour())} (Brasília)</span>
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
      title="Estimativa: média de impressões por hora de hoje × horas de atraso × eCPM líquido do site"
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
      <span className="relative text-[11px] text-white/70">Estimativa pela média de hoje e pelo eCPM do site.</span>
    </section>
  );
}
