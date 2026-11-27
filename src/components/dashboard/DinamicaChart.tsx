import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { DailyMetric } from "@/types/domain";
import { REV_SHARE_PCT } from "@/engine/rules";
import { cn } from "@/lib/utils";
import { fmtCurrency, fmtPercent } from "@/lib/format";

type MetricKey = "revenue" | "spend" | "profit" | "roi";

const TABS: Array<{ key: MetricKey; label: string }> = [
  { key: "revenue", label: "Receita" },
  { key: "spend", label: "Gasto" },
  { key: "profit", label: "Lucro" },
  { key: "roi", label: "ROI" },
];

interface Props {
  metrics: DailyMetric[];
}

interface DayRow {
  date: string;
  label: string;
  revenue: number;
  spend: number;
  profit: number;
  roi: number;
}

const fmtValue = (key: MetricKey, v: number) => (key === "roi" ? fmtPercent(v) : fmtCurrency(v));
const fmtAxis = (key: MetricKey, v: number) => {
  if (key === "roi") return `${Math.round(v)}%`;
  const abs = Math.abs(v);
  return abs >= 1000 ? `${(v / 1000).toFixed(abs >= 10000 ? 0 : 1)}k` : `${Math.round(v)}`;
};

/** Gráfico de barras por dia (visual "Dinâmica"), com abas Receita / Gasto / Lucro / ROI. */
export function DinamicaChart({ metrics }: Props) {
  const [metric, setMetric] = useState<MetricKey>("profit");
  const [picked, setPicked] = useState<string | null>(null);

  const rows = useMemo<DayRow[]>(() => {
    // m.spend = BRL, m.profit = BRL bruto (receita − gasto). O rev share entra aqui, igual ao ROI por campanha.
    const byDate = new Map<string, { spend: number; grossProfit: number }>();
    for (const m of metrics) {
      const cur = byDate.get(m.date) ?? { spend: 0, grossProfit: 0 };
      cur.spend += Number(m.spend);
      cur.grossProfit += Number(m.profit);
      byDate.set(m.date, cur);
    }
    return [...byDate.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, v]) => {
        const grossRev = v.grossProfit + v.spend;
        const revenue = grossRev * (1 - REV_SHARE_PCT);
        const profit = revenue - v.spend;
        return {
          date,
          label: `${date.slice(8, 10)}/${date.slice(5, 7)}`,
          revenue,
          spend: v.spend,
          profit,
          roi: v.spend > 0 ? (profit / v.spend) * 100 : 0,
        };
      });
  }, [metrics]);

  const activeDate = picked && rows.some((r) => r.date === picked) ? picked : rows[rows.length - 1]?.date ?? null;
  const active = rows.find((r) => r.date === activeDate) ?? null;
  const total = rows.reduce((s, r) => s + (metric === "roi" ? 0 : r[metric]), 0);
  const totalSpend = rows.reduce((s, r) => s + r.spend, 0);
  const totalRevenue = rows.reduce((s, r) => s + r.revenue, 0);
  const headline =
    metric === "roi"
      ? totalSpend > 0 ? ((totalRevenue - totalSpend) / totalSpend) * 100 : 0
      : total;

  const barColor = (r: DayRow, isActive: boolean) => {
    if (metric === "spend") return isActive ? "hsl(215 20% 30%)" : "hsl(215 14% 60%)";
    const v = r[metric];
    if (v < 0) return isActive ? "hsl(var(--danger))" : "hsl(var(--danger) / 0.55)";
    return isActive ? "hsl(var(--hero))" : "hsl(var(--primary) / 0.62)";
  };

  return (
    <div className="rounded-[22px] border border-border bg-card shadow-soft p-5 flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold tracking-tight">Dinâmica</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Por dia · clique numa barra para ver o dia · {rows.length} dia(s)
          </p>
        </div>
        <div role="tablist" aria-label="Métrica do gráfico" className="inline-flex rounded-full bg-secondary p-1 gap-0.5">
          {TABS.map((t) => (
            <button
              key={t.key}
              role="tab"
              aria-selected={metric === t.key}
              type="button"
              onClick={() => setMetric(t.key)}
              className={cn(
                "h-8 rounded-full px-4 text-sm font-medium transition-colors",
                metric === t.key ? "bg-card text-foreground shadow-soft font-semibold" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="text-right">
          <p className="text-xs text-muted-foreground">{metric === "roi" ? "ROI do período" : "Total do período"}</p>
          <p className={cn("font-display text-xl font-bold tabular-nums", metric !== "spend" && headline < 0 && "text-danger", metric !== "spend" && headline > 0 && metric !== "revenue" && "text-success")}>
            {fmtValue(metric, headline)}
          </p>
        </div>
      </div>

      <div className="h-[280px]">
        {rows.length === 0 ? (
          <div className="h-full flex items-center justify-center text-sm text-muted-foreground">Sem dados ainda.</div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barCategoryGap="14%">
              <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} stroke="hsl(var(--muted-foreground))" fontSize={12} />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={48}
                stroke="hsl(var(--muted-foreground))"
                fontSize={12}
                tickFormatter={(v: number) => fmtAxis(metric, v)}
              />
              <Tooltip
                cursor={{ fill: "hsl(var(--secondary))", opacity: 0.6 }}
                content={({ active: on, payload }) => {
                  if (!on || !payload?.length) return null;
                  const r = payload[0].payload as DayRow;
                  return (
                    <div className="rounded-xl bg-hero text-white px-3 py-2 text-xs shadow-lifted min-w-[170px]">
                      <p className="font-semibold mb-1">{r.label}</p>
                      <p className="flex justify-between gap-4"><span className="text-white/70">Receita</span><b className="tabular-nums">{fmtCurrency(r.revenue)}</b></p>
                      <p className="flex justify-between gap-4"><span className="text-white/70">Gasto</span><b className="tabular-nums">{fmtCurrency(r.spend)}</b></p>
                      <p className="flex justify-between gap-4 mt-1 pt-1 border-t border-white/20">
                        <span className="text-white/70">Lucro · ROI</span>
                        <b className="tabular-nums">{r.profit >= 0 ? "▲" : "▼"} {fmtCurrency(r.profit)} · {fmtPercent(r.roi)}</b>
                      </p>
                    </div>
                  );
                }}
              />
              <Bar dataKey={metric} radius={[8, 8, 3, 3]} cursor="pointer" onClick={(d: { date?: string }) => d?.date && setPicked(d.date)}>
                {rows.map((r) => (
                  <Cell key={r.date} fill={barColor(r, r.date === activeDate)} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      {active && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 rounded-2xl bg-secondary px-4 py-3 text-sm">
          <span className="font-semibold">{active.label}</span>
          <span className="text-muted-foreground">Receita <b className="text-foreground tabular-nums">{fmtCurrency(active.revenue)}</b></span>
          <span className="text-muted-foreground">Gasto <b className="text-foreground tabular-nums">{fmtCurrency(active.spend)}</b></span>
          <span className={cn("font-semibold tabular-nums", active.profit >= 0 ? "text-success" : "text-danger")}>
            {active.profit >= 0 ? "▲" : "▼"} Lucro {fmtCurrency(active.profit)} · ROI {fmtPercent(active.roi)}
          </span>
        </div>
      )}
    </div>
  );
}
