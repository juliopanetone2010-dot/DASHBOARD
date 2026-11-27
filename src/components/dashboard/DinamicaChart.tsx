import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { fmtCurrency, fmtPercent } from "@/lib/format";

type MetricKey = "revenue" | "spend" | "profit" | "roi";

const TABS: Array<{ key: MetricKey; label: string }> = [
  { key: "revenue", label: "Receita" },
  { key: "spend", label: "Gasto" },
  { key: "profit", label: "Lucro" },
  { key: "roi", label: "ROI" },
];

const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

export interface DinamicaDay {
  date: string; // yyyy-mm-dd
  revenue: number; // BRL líquido
  spend: number; // BRL
}

interface Row extends DinamicaDay {
  profit: number;
  roi: number;
}

const fmtShort = (key: MetricKey, v: number) => {
  if (key === "roi") return `${Math.round(v)}%`;
  const abs = Math.abs(v);
  const s = abs >= 1000 ? `${(abs / 1000).toLocaleString("pt-BR", { maximumFractionDigits: abs >= 10000 ? 0 : 1 })} mil` : `${Math.round(abs)}`;
  return `${v < 0 ? "−" : ""}${s}`;
};
const fmtValue = (key: MetricKey, v: number) => (key === "roi" ? fmtPercent(v) : fmtCurrency(v));

/** "Dinâmica" do canvas: barras por dia sobre trilho, linha da média e balão do dia escolhido. */
export function DinamicaChart({ days }: { days: DinamicaDay[] }) {
  const [metric, setMetric] = useState<MetricKey>("revenue");
  const [picked, setPicked] = useState<string | null>(null);

  const rows = useMemo<Row[]>(
    () =>
      [...days]
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((d) => {
          const profit = d.revenue - d.spend;
          return { ...d, profit, roi: d.spend > 0 ? (profit / d.spend) * 100 : 0 };
        }),
    [days],
  );

  const vals = rows.map((r) => r[metric]);
  const rawMax = Math.max(0, ...vals);
  const rawMin = Math.min(0, ...vals);
  const span = rawMax - rawMin || 1;
  const top = rawMax + span * 0.08;
  const bottom = rawMin < 0 ? rawMin - span * 0.08 : 0;
  const range = top - bottom || 1;
  const pct = (v: number) => ((top - v) / range) * 100; // 0% = topo
  const zero = pct(0);
  const mean = vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : 0;
  const totalSpend = rows.reduce((s, r) => s + r.spend, 0);
  const totalRev = rows.reduce((s, r) => s + r.revenue, 0);
  const meanLabel = metric === "roi" ? fmtPercent(totalSpend > 0 ? ((totalRev - totalSpend) / totalSpend) * 100 : 0) : fmtCurrency(mean);

  const ticks = Array.from({ length: 5 }, (_, i) => bottom + (range * i) / 4);

  const activeDate = picked && rows.some((r) => r.date === picked) ? picked : rows[rows.length - 1]?.date ?? null;
  const activeIdx = rows.findIndex((r) => r.date === activeDate);
  const active = activeIdx >= 0 ? rows[activeIdx] : null;
  const balloonLeft = activeIdx >= 0 && activeIdx < rows.length / 2;
  const many = rows.length > 15;

  const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  const wd = (d: string) => WEEKDAYS[new Date(`${d}T12:00:00`).getDay()];
  const fill = (r: Row, on: boolean) => {
    const v = r[metric];
    if (metric === "spend") return on ? "hsl(var(--foreground))" : "hsl(var(--slate))";
    if (v < 0) return on ? "hsl(var(--danger))" : "hsl(var(--danger) / .6)";
    return on ? "hsl(var(--bar-sel))" : "hsl(var(--bar))";
  };

  return (
    <section aria-label="Dinâmica" className="rounded-[20px] bg-card px-3.5 pb-3.5 pt-4 shadow-soft md:rounded-[22px] md:px-[22px] md:pb-4 md:pt-5">
      <div className="flex flex-wrap items-start gap-x-5 gap-y-3">
        <div className="mr-auto">
          <h2 className="font-display text-xl font-bold">Dinâmica</h2>
          <p className="mb-2.5 mt-0.5 text-xs text-muted-foreground">
            Por dia{rows.length > 0 && ` · ${br(rows[0].date)} a ${br(rows[rows.length - 1].date)}`} · clique numa barra
          </p>
          <div role="tablist" aria-label="Métrica" className="inline-flex gap-0.5 rounded-full bg-raised p-1">
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={metric === t.key}
                onClick={() => setMetric(t.key)}
                className={cn(
                  "h-8 whitespace-nowrap rounded-full px-3.5 text-[13px]",
                  metric === t.key ? "bg-card font-semibold text-foreground shadow-soft" : "font-medium text-muted-foreground hover:text-foreground",
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
        <div className="text-right">
          <div className="flex items-center justify-end gap-2 text-xs text-muted-foreground">
            <span aria-hidden="true" className="h-0.5 w-4 bg-foreground" />
            {metric === "roi" ? "ROI do período" : "Média do período"}
          </div>
          <div className="mt-0.5 font-display text-[22px] font-bold tabular-nums">{meanLabel}</div>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="flex h-[300px] items-center justify-center text-sm text-muted-foreground">Sem dados no período.</div>
      ) : (
        <>
          <div className="relative mt-3.5 h-[170px] md:ml-[58px] md:mt-[18px] md:h-[300px]">
            {ticks.map((t) => (
              <span
                key={t}
                className="absolute -left-[58px] hidden w-[50px] -translate-y-1/2 whitespace-nowrap md:block text-right font-display text-xs tabular-nums text-muted-foreground"
                style={{ top: `${pct(t)}%` }}
              >
                {fmtShort(metric, t)}
              </span>
            ))}
            <div
              className="absolute inset-0 grid"
              style={{ gridTemplateColumns: `repeat(${rows.length}, minmax(0, 1fr))`, gap: many ? 3 : 8 }}
            >
              {rows.map((r) => {
                const on = r.date === activeDate;
                const v = r[metric];
                const y = pct(v);
                const barTop = Math.min(y, zero);
                const barH = Math.max(Math.abs(zero - y), v === 0 ? 0 : 0.8);
                return (
                  <button
                    key={r.date}
                    type="button"
                    aria-pressed={on}
                    aria-label={`${br(r.date)}: ${fmtValue(metric, v)}`}
                    onClick={() => setPicked(r.date)}
                    className={cn("relative h-full overflow-hidden bg-track", many ? "rounded-md" : "rounded-xl")}
                  >
                    <span
                      aria-hidden="true"
                      className={cn("absolute inset-x-0", many ? "rounded" : "rounded-[10px]")}
                      style={{ top: `${barTop}%`, height: `${barH}%`, background: fill(r, on) }}
                    />
                    {metric !== "roi" && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-[18%] -mt-px h-0.5 bg-foreground opacity-75"
                        style={{ top: `${pct(mean)}%` }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
            {active && (
              <div
                role="status"
                className="pointer-events-none absolute top-1.5 z-10 hidden w-[200px] md:flex flex-col gap-[5px] rounded-2xl border border-border bg-card px-3.5 py-3 text-xs shadow-lifted"
                style={balloonLeft ? { left: `calc(${((activeIdx + 1) / rows.length) * 100}% + 8px)` } : { right: `calc(${((rows.length - activeIdx) / rows.length) * 100}% + 8px)` }}
              >
                <b className="text-[13px]">
                  {wd(active.date)}, {br(active.date)}
                </b>
                <span className="flex justify-between">
                  <span className="flex items-center gap-1.5 text-muted-foreground"><span className="h-2 w-2 rounded-sm bg-bar" />Receita</span>
                  <b className="font-display tabular-nums">{fmtCurrency(active.revenue)}</b>
                </span>
                <span className="flex justify-between">
                  <span className="flex items-center gap-1.5 text-muted-foreground"><span className="h-2 w-2 rounded-sm bg-slate" />Gasto</span>
                  <b className="font-display tabular-nums">{fmtCurrency(active.spend)}</b>
                </span>
                <span className="flex justify-between">
                  <span className="pl-3.5 text-muted-foreground">Lucro</span>
                  <b className={cn("font-display tabular-nums", active.profit >= 0 ? "text-success" : "text-danger")}>{fmtCurrency(active.profit)}</b>
                </span>
                <span
                  className={cn(
                    "mt-0.5 inline-flex h-[22px] items-center self-start rounded-full px-2 font-semibold",
                    active.roi >= 0 ? "bg-success-soft text-success" : "bg-danger-soft text-danger",
                  )}
                >
                  {active.roi >= 0 ? "↑" : "↓"} ROI {fmtPercent(active.roi)} no dia
                </span>
              </div>
            )}
          </div>
          <div
            className="mt-1.5 grid md:ml-[58px] md:mt-2"
            style={{ gridTemplateColumns: `repeat(${rows.length}, minmax(0, 1fr))`, gap: many ? 3 : 8 }}
          >
            {rows.map((r, i) => {
              const on = r.date === activeDate;
              const show = !many || i % 3 === 0 || on;
              return (
                <span key={r.date} className={cn("text-center text-xs leading-tight", on ? "font-bold text-foreground" : "text-muted-foreground")}>
                  {show && (
                    <>
                      <span className="block font-display text-[13px]">{r.date.slice(8, 10)}</span>
                      {!many && wd(r.date)}
                    </>
                  )}
                </span>
              );
            })}
          </div>
          {active && (
            <div role="status" className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 rounded-[14px] bg-raised p-3 text-xs md:hidden">
              <b className="col-span-2 text-[13px]">{wd(active.date)}, {br(active.date)}</b>
              <span className="flex justify-between"><span className="text-muted-foreground">Receita</span><b className="font-display tabular-nums">{fmtCurrency(active.revenue)}</b></span>
              <span className="flex justify-between"><span className="text-muted-foreground">Gasto</span><b className="font-display tabular-nums">{fmtCurrency(active.spend)}</b></span>
              <span className="flex justify-between"><span className="text-muted-foreground">Lucro</span><b className={cn("font-display tabular-nums", active.profit >= 0 ? "text-success" : "text-danger")}>{fmtCurrency(active.profit)}</b></span>
              <span className="text-right">
                <span className={cn("inline-flex h-[22px] items-center rounded-full px-2 font-semibold", active.roi >= 0 ? "bg-success-soft text-success" : "bg-danger-soft text-danger")}>
                  {active.roi >= 0 ? "↑" : "↓"} ROI {fmtPercent(active.roi)}
                </span>
              </span>
            </div>
          )}
        </>
      )}
    </section>
  );
}
