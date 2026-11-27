import { useEffect, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmtBRLShort, fmtPercent } from "@/lib/format";

type Tone = "pos" | "neg" | "neutral";

export interface KpiLine {
  l: string;
  v: string;
  tone?: Tone;
}

const toneInk = (t: Tone | undefined) =>
  t === "pos" ? "text-success" : t === "neg" ? "text-danger" : "text-foreground";

interface KpiCardProps {
  label: string;
  src?: string;
  value: string;
  tone?: Tone;
  tag?: { text: string; tone: Tone } | null;
  lines: KpiLine[];
  title?: string;
}

/** Cartão secundário (Receita, Gasto): sempre branco; a cor vai só no número e na etiqueta. */
export function KpiCard({ label, src, value, tone, tag, lines, title }: KpiCardProps) {
  return (
    <div title={title} className="flex min-w-0 flex-col gap-2 rounded-[18px] border border-border bg-card p-4 md:gap-3 md:rounded-[22px] md:p-5">
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0 leading-tight">
          <span className="block text-[13px] font-semibold md:text-sm">{label}</span>
          {src && <span className="hidden truncate text-xs text-muted-foreground md:block">{src}</span>}
        </span>
        {tag && (
          <span
            className={cn(
              "inline-flex h-[22px] shrink-0 items-center whitespace-nowrap rounded-full px-2 text-xs font-semibold",
              tag.tone === "pos" ? "bg-success-soft text-success" : tag.tone === "neg" ? "bg-danger-soft text-danger" : "bg-secondary text-muted-foreground",
            )}
          >
            {tag.text}
          </span>
        )}
      </div>
      <span className={cn("font-display text-[22px] font-bold leading-none tabular-nums tracking-tight md:text-[28px]", toneInk(tone))}>{value}</span>
      {lines.length > 0 && (
        <div className="flex w-full flex-col gap-0.5 border-t border-border pt-2 md:pt-3">
          {lines.map((ln) => (
            <span key={ln.l} className="flex justify-between gap-2 text-xs md:text-[13px]">
              <span className="text-muted-foreground">{ln.l}</span>
              <span className={cn("font-display font-semibold tabular-nums", toneInk(ln.tone))}>{ln.v}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

const GOAL_KEY = "zorvia-meta-roi";
function readGoal(): number {
  try {
    const n = Number(window.localStorage.getItem(GOAL_KEY));
    return Number.isFinite(n) && n >= 5 && n <= 200 ? n : 30;
  } catch {
    return 30;
  }
}

export interface ResultLine {
  l: string;
  profit: number;
  roi: number;
  has: boolean;
}

interface ResultHeroProps {
  period: string;
  roi: number;
  profit: number;
  revenue: number;
  spend: number;
  hasData: boolean;
  tag?: string | null;
  lines: ResultLine[];
  title?: string;
  className?: string;
}

/**
 * Cartão principal: Resultado do período (ROI + Lucro) e a meta de ROI.
 * Lucro → verde-limão com tinta verde-floresta. Prejuízo → vermelho-claro com tinta vinho.
 * Nunca número colorido em cima do limão.
 */
export function ResultHero({ period, roi, profit, revenue, spend, hasData, tag, lines, title, className }: ResultHeroProps) {
  const [goal, setGoal] = useState(30);
  useEffect(() => setGoal(readGoal()), []);
  const changeGoal = (d: number) => {
    const next = Math.min(200, Math.max(5, goal + d));
    setGoal(next);
    try {
      window.localStorage.setItem(GOAL_KEY, String(next));
    } catch {
      /* sem armazenamento */
    }
  };

  const state: "pos" | "neg" | "none" = !hasData ? "none" : profit >= 0 ? "pos" : "neg";
  const colored = state !== "none";
  const ink = colored ? "text-white" : "text-foreground";
  const sub = colored ? "text-white/90" : "text-muted-foreground";
  const line = colored ? "border-white/25" : "border-border";
  const progress = roi <= 0 ? 0 : Math.min(1, roi / goal);
  const reached = roi >= goal;
  const gap = goal - roi;
  const signedBRL = (v: number) => `${v > 0 ? "+" : ""}${fmtBRLShort(v)}`;

  return (
    <section
      aria-label="Resultado do período"
      title={title}
      className={cn(
        "relative flex min-w-0 flex-col gap-3 overflow-hidden rounded-[22px] p-[18px] md:gap-4 md:rounded-[24px] md:p-6",
        state === "pos" ? "bg-win" : state === "neg" ? "bg-danger" : "border border-border bg-card",
        ink,
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold">Resultado · {period}</span>
        <span
          className={cn(
            "inline-flex h-6 items-center whitespace-nowrap rounded-full px-2.5 text-xs font-bold",
            state === "pos" ? "bg-lime text-hero" : state === "neg" ? "bg-white text-danger" : "bg-secondary text-muted-foreground",
          )}
        >
          {state === "pos" ? "▲ no lucro" : state === "neg" ? "▼ no prejuízo" : "sem dados"}
        </span>
      </div>

      <div className="flex flex-wrap items-end gap-x-8 gap-y-2">
        <div className="leading-none">
          <span className={cn("mb-1 block text-xs font-semibold", sub)}>ROI</span>
          <span className="block font-display text-[44px] font-bold tabular-nums tracking-[-0.03em] md:text-[56px]">{fmtPercent(roi)}</span>
        </div>
        <div className="pb-1 leading-none">
          <span className={cn("mb-1 block text-xs font-semibold", sub)}>Lucro</span>
          <span className="block font-display text-[24px] font-bold tabular-nums md:text-[28px]">{signedBRL(profit)}</span>
        </div>
        {tag && <span className={cn("pb-2 text-xs font-semibold", sub)}>{tag}</span>}
      </div>
      <p className={cn("-mt-1 text-[13px]", sub)}>
        Receita {fmtBRLShort(revenue)} · Gasto {fmtBRLShort(spend)}
      </p>

      {/* Meta de ROI */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2 text-xs font-semibold">
          <span className={sub}>
            {reached ? `Meta de +${goal}% batida` : roi < 0 ? `Meta +${goal}% · no prejuízo` : `Meta +${goal}% · faltam ${gap.toFixed(1).replace(".", ",")} p.p.`}
          </span>
          <span className="flex items-center gap-1">
            <button type="button" aria-label="Baixar meta de ROI" onClick={() => changeGoal(-5)} className={cn("flex h-8 w-8 items-center justify-center rounded-full", colored ? "bg-white/15 hover:bg-white/25" : "bg-secondary hover:bg-raised")}>
              <Minus className="h-3.5 w-3.5" />
            </button>
            <output aria-live="polite" className="min-w-[40px] text-center tabular-nums">+{goal}%</output>
            <button type="button" aria-label="Subir meta de ROI" onClick={() => changeGoal(5)} className={cn("flex h-8 w-8 items-center justify-center rounded-full", colored ? "bg-white/15 hover:bg-white/25" : "bg-secondary hover:bg-raised")}>
              <Plus className="h-3.5 w-3.5" />
            </button>
          </span>
        </div>
        <span aria-hidden="true" className={cn("block h-2 overflow-hidden rounded-full", colored ? "bg-white/25" : "bg-track")}>
          <span
            className={cn("block h-2 rounded-full", state === "pos" ? "bg-lime" : state === "neg" ? "bg-white" : "bg-hero")}
            style={{ width: `${state === "neg" ? Math.min(100, Math.abs(roi)) : progress * 100}%` }}
          />
        </span>
      </div>

      {lines.length > 0 && (
        <div className={cn("grid grid-cols-[1fr_auto_auto] gap-x-5 gap-y-0.5 border-t pt-3 text-xs md:text-[13px]", line)}>
          <span className={cn("font-semibold", sub)}>Período</span>
          <span className={cn("text-right font-semibold", sub)}>Lucro</span>
          <span className={cn("text-right font-semibold", sub)}>ROI</span>
          {lines.map((ln) => (
            <div key={ln.l} className="contents">
              <span className={sub}>{ln.l}</span>
              <span className="text-right font-display font-semibold tabular-nums">{ln.has ? `${ln.profit >= 0 ? "▲" : "▼"} ${signedBRL(ln.profit)}` : "—"}</span>
              <span className="text-right font-display font-semibold tabular-nums">{ln.has ? fmtPercent(ln.roi) : "—"}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/** Faixa de indicadores menores (um cartão só, dividido em colunas). */
export function MiniStrip({ items }: { items: Array<{ label: string; src?: string; sub: string; value: string }> }) {
  return (
    <div className="grid overflow-hidden rounded-[18px] border border-border bg-card md:rounded-[22px]" style={{ gridTemplateColumns: `repeat(${Math.min(items.length, 4)}, minmax(0, 1fr))` }}>
      {items.map((m, i) => (
        <div
          key={m.label}
          className={cn("flex min-w-0 flex-col gap-0.5 px-4 py-3 md:flex-row md:items-center md:justify-between md:gap-3 md:px-5 md:py-3.5", i > 0 && "border-l border-border")}
        >
          <span className="min-w-0 leading-tight">
            <span className="block text-xs font-semibold">
              {m.label} {m.src && <span className="font-medium text-muted-foreground">{m.src}</span>}
            </span>
            <span className="hidden truncate text-xs text-muted-foreground md:block">{m.sub}</span>
          </span>
          <span className="truncate whitespace-nowrap font-display text-[17px] font-bold tabular-nums md:text-[19px]">{m.value}</span>
        </div>
      ))}
    </div>
  );
}
