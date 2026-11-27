import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { fmtBRLShort, fmtCurrency, fmtPercent } from "@/lib/format";

type MetricKey = "profit" | "roi" | "revenue" | "spend";

const TABS: Array<{ key: MetricKey; label: string }> = [
  { key: "profit", label: "Lucro" },
  { key: "roi", label: "ROI" },
  { key: "revenue", label: "Receita" },
  { key: "spend", label: "Gasto" },
];

const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

export interface DinamicaDay {
  date: string; // yyyy-mm-dd
  revenue: number; // BRL líquido
  spend: number; // BRL
}

interface Row extends DinamicaDay {
  profit: number;
  roi: number;
  partial: boolean;
}

const todayBrt = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

/** Marcas "redondas" (1-2-2,5-5 × 10ⁿ) cobrindo [min, max]. */
function niceTicks(min: number, max: number, count = 4) {
  const span = max - min || Math.abs(max) || 1;
  const raw = span / count;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((st) => st >= raw) ?? 10 * pow;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return { lo, hi, ticks };
}

const fmtTick = (key: MetricKey, v: number) => {
  if (key === "roi") return `${Math.round(v)}%`;
  const abs = Math.abs(v);
  const s = abs >= 1000 ? `${(abs / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : `${Math.round(abs)}`;
  return `${v < 0 ? "−" : ""}${s}`;
};
const fmtValue = (key: MetricKey, v: number) => (key === "roi" ? fmtPercent(v) : fmtCurrency(v));

/** "Dinâmica": barras por dia. Lucro/ROI divergem do zero (verde acima, vermelho abaixo). */
export function DinamicaChart({ days }: { days: DinamicaDay[] }) {
  const [metric, setMetric] = useState<MetricKey>("profit");
  const [picked, setPicked] = useState<string | null>(null);
  const today = todayBrt();

  const rows = useMemo<Row[]>(
    () =>
      [...days]
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((d) => {
          const profit = d.revenue - d.spend;
          return { ...d, profit, roi: d.spend > 0 ? (profit / d.spend) * 100 : 0, partial: d.date === today };
        }),
    [days, today],
  );

  const full = rows.filter((r) => !r.partial);
  const vals = rows.map((r) => r[metric]);
  const { lo, hi, ticks } = niceTicks(Math.min(0, ...vals), Math.max(0, ...vals));
  const range = hi - lo || 1;
  const pct = (v: number) => ((hi - v) / range) * 100; // 0% = topo
  const zero = pct(0);
  const totalSpend = full.reduce((s, r) => s + r.spend, 0);
  const totalRev = full.reduce((s, r) => s + r.revenue, 0);
  const mean =
    metric === "roi"
      ? totalSpend > 0 ? ((totalRev - totalSpend) / totalSpend) * 100 : 0
      : full.length ? full.reduce((s, r) => s + r[metric], 0) / full.length : 0;
  const diverging = metric === "profit" || metric === "roi";

  const activeDate = picked && rows.some((r) => r.date === picked) ? picked : rows[rows.length - 1]?.date ?? null;
  const active = rows.find((r) => r.date === activeDate) ?? null;
  const many = rows.length > 15;
  const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  const wd = (d: string) => WEEKDAYS[new Date(`${d}T12:00:00`).getDay()];

  const fill = (r: Row, on: boolean) => {
    const v = r[metric];
    if (!diverging) return on ? "hsl(var(--bar-sel))" : "hsl(var(--bar))";
    return v < 0 ? "hsl(var(--danger))" : "hsl(var(--pos-bar))";
  };

  const totalLabel =
    metric === "roi" ? fmtPercent(mean) : fmtBRLShort(full.reduce((s, r) => s + r[metric], 0));

  return (
    <section aria-label="Dinâmica" className="h-full rounded-[22px] border border-border bg-card px-4 pb-4 pt-5 md:px-[22px]">
      <div className="flex flex-wrap items-start gap-x-5 gap-y-3">
        <div className="mr-auto min-w-0">
          <h2 className="font-display text-xl font-bold">Dinâmica</h2>
          <p className="mb-2.5 mt-0.5 text-xs text-muted-foreground">
            Por dia{rows.length > 0 && ` · ${br(rows[0].date)} a ${br(rows[rows.length - 1].date)}`}
          </p>
          <div role="tablist" aria-label="Métrica" className="inline-flex gap-0.5 rounded-full bg-secondary p-1">
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={metric === t.key}
                onClick={() => setMetric(t.key)}
                className={cn(
                  "h-9 whitespace-nowrap rounded-full px-3.5 text-[13px] md:h-8",
                  metric === t.key ? "bg-hero font-semibold text-white" : "font-medium text-muted-foreground hover:text-foreground",
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
        {/* Dia escolhido (ou total) no canto: não cobre as barras */}
        <div className="min-w-[180px] text-right" role="status">
          {active ? (
            <>
              <div className="text-xs text-muted-foreground">
                {wd(active.date)}, {br(active.date)}{active.partial ? " · parcial" : ""}
              </div>
              <div className={cn("font-display text-[22px] font-bold tabular-nums", diverging && (active[metric] < 0 ? "text-danger" : "text-success"))}>
                {fmtValue(metric, active[metric])}
              </div>
              <div className="text-xs tabular-nums text-muted-foreground">
                Receita {fmtBRLShort(active.revenue)} · Gasto {fmtBRLShort(active.spend)} · ROI {fmtPercent(active.roi)}
              </div>
            </>
          ) : (
            <div className="font-display text-[22px] font-bold tabular-nums">{totalLabel}</div>
          )}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="flex h-[220px] items-center justify-center text-sm text-muted-foreground">Sem dados no período.</div>
      ) : (
        <>
          <div className="relative ml-[40px] mt-4 h-[200px] md:ml-[52px] md:h-[260px]">
            {/* grade + eixo */}
            {ticks.map((t) => (
              <div key={t} className="pointer-events-none absolute inset-x-0" style={{ top: `${pct(t)}%` }}>
                <span className={cn("absolute right-full mr-2 -translate-y-1/2 whitespace-nowrap font-display text-[11px] tabular-nums text-muted-foreground md:text-xs")}>
                  {fmtTick(metric, t)}
                </span>
                <span className={cn("block h-px", t === 0 && diverging ? "bg-foreground/70" : "bg-foreground/[.07]")} />
              </div>
            ))}
            {/* média (linha única tracejada; hoje parcial fica fora) */}
            {metric !== "roi" && full.length > 1 && (
              <div className="pointer-events-none absolute inset-x-0 z-[1] border-t border-dashed border-foreground/50" style={{ top: `${pct(mean)}%` }}>
                <span className="absolute -top-[18px] right-0 rounded bg-card/90 px-1 text-[11px] font-semibold text-muted-foreground">
                  média {fmtBRLShort(mean)}
                </span>
              </div>
            )}
            <div
              className="absolute inset-0 grid"
              style={{ gridTemplateColumns: `repeat(${rows.length}, minmax(0, 1fr))`, gap: many ? 3 : 10 }}
              onPointerMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const i = Math.min(rows.length - 1, Math.max(0, Math.floor(((e.clientX - rect.left) / rect.width) * rows.length)));
                setPicked(rows[i].date);
              }}
            >
              {rows.map((r) => {
                const on = r.date === activeDate;
                const v = r[metric];
                const y = pct(v);
                const top = Math.min(y, zero);
                const h = Math.max(Math.abs(zero - y), v === 0 ? 0 : 0.8);
                return (
                  <button
                    key={r.date}
                    type="button"
                    tabIndex={on ? 0 : -1}
                    aria-pressed={on}
                    aria-label={`${br(r.date)}${r.partial ? " (parcial)" : ""}: ${fmtValue(metric, v)}`}
                    onClick={() => setPicked(r.date)}
                    onKeyDown={(e) => {
                      const i = rows.findIndex((x) => x.date === r.date);
                      if (e.key === "ArrowRight" && i < rows.length - 1) setPicked(rows[i + 1].date);
                      if (e.key === "ArrowLeft" && i > 0) setPicked(rows[i - 1].date);
                    }}
                    className="relative h-full focus-visible:outline-none"
                  >
                    <span
                      aria-hidden="true"
                      className={cn("absolute inset-x-0", many ? "rounded-[3px]" : "rounded-md", on && "outline outline-2 outline-offset-2 outline-foreground")}
                      style={{
                        top: `${top}%`,
                        height: `${h}%`,
                        background: fill(r, on),
                        opacity: on ? 1 : 0.82,
                        backgroundImage: r.partial ? "repeating-linear-gradient(135deg, rgba(255,255,255,.55) 0 3px, transparent 3px 7px)" : undefined,
                      }}
                    />
                  </button>
                );
              })}
            </div>
          </div>
          <div
            className="ml-[40px] mt-1.5 grid md:ml-[52px]"
            style={{ gridTemplateColumns: `repeat(${rows.length}, minmax(0, 1fr))`, gap: many ? 3 : 10 }}
          >
            {rows.map((r, i) => {
              const on = r.date === activeDate;
              const firstOfMonth = r.date.slice(8, 10) === "01" || i === 0;
              const show = !many || i % 4 === 0 || on || firstOfMonth;
              return (
                <span key={r.date} className={cn("text-center text-[11px] leading-tight md:text-xs", on ? "font-bold text-foreground" : "text-muted-foreground")}>
                  {show && (
                    <>
                      <span className="block font-display tabular-nums">{r.date.slice(8, 10)}</span>
                      <span className="block">{many ? (firstOfMonth ? MONTHS[Number(r.date.slice(5, 7)) - 1] : "") : wd(r.date)}</span>
                    </>
                  )}
                </span>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
