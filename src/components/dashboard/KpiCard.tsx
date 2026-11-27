import { cn } from "@/lib/utils";

type Tone = "pos" | "neg" | "neutral";

export interface KpiLine {
  l: string;
  v: string;
  tone?: Tone;
}

interface KpiCardProps {
  label: string;
  src: string;
  period: string;
  value: string;
  tone?: Tone;
  tag?: { text: string; tone: Tone } | null;
  lines: KpiLine[];
  hero?: boolean;
  title?: string;
}

const toneInk = (t: Tone | undefined, hero: boolean) =>
  hero ? "text-white" : t === "pos" ? "text-success" : t === "neg" ? "text-danger" : "text-foreground";

/** Cartão de KPI do canvas ZORVIA: rótulo + fonte, período, número grande, etiqueta e linhas de comparação. */
export function KpiCard({ label, src, period, value, tone, tag, lines, hero = false, title }: KpiCardProps) {
  return (
    <div
      title={title}
      className={cn(
        "flex flex-col gap-3 rounded-[22px] px-5 pb-[18px] pt-5 animate-fade-in",
        hero ? "bg-hero text-white ring-2 ring-lime/70" : "bg-card shadow-soft",
      )}
    >
      <div className="flex w-full items-baseline justify-between gap-2">
        <span className="leading-tight min-w-0">
          <span className="block text-sm font-bold">{label}</span>
          <span className={cn("block truncate text-xs", hero ? "text-white/70" : "text-muted-foreground")}>{src}</span>
        </span>
        <span className={cn("shrink-0 text-xs font-bold uppercase tracking-[.08em]", hero ? "text-white/70" : "text-muted-foreground")}>
          {period}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        <span className={cn("font-display text-[28px] sm:text-[31px] font-bold leading-none tabular-nums tracking-tight break-all", toneInk(tone, hero))}>
          {value}
        </span>
        {tag && (
          <span
            className={cn(
              "inline-flex h-[22px] items-center whitespace-nowrap rounded-full px-2 text-xs font-semibold",
              hero
                ? "bg-lime text-hero"
                : tag.tone === "pos"
                  ? "bg-success-soft text-success"
                  : tag.tone === "neg"
                    ? "bg-danger-soft text-danger"
                    : "bg-secondary text-muted-foreground",
            )}
          >
            {tag.text}
          </span>
        )}
      </div>
      {lines.length > 0 && (
        <div className={cn("flex w-full flex-col gap-[3px] border-t pt-3", hero ? "border-white/15" : "border-border")}>
          {lines.map((ln) => (
            <span key={ln.l} className="flex justify-between gap-3 text-[13px]">
              <span className={hero ? "text-white/70" : "text-muted-foreground"}>{ln.l}</span>
              <span className={cn("font-display font-bold tabular-nums", toneInk(ln.tone, hero))}>{ln.v}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** Faixa de indicadores menores (um cartão só, dividido em colunas). */
export function MiniStrip({ items }: { items: Array<{ label: string; src?: string; sub: string; value: string }> }) {
  return (
    <div className="grid grid-cols-1 overflow-hidden rounded-[22px] bg-card shadow-soft sm:grid-cols-2 lg:grid-cols-4">
      {items.map((m) => (
        <div
          key={m.label}
          className="flex min-w-0 items-center justify-between gap-3 border-b border-border px-5 py-3.5 last:border-b-0 sm:border-r lg:border-b-0"
        >
          <span className="min-w-0 leading-tight">
            <span className="block text-xs font-semibold">
              {m.label} {m.src && <span className="font-medium text-muted-foreground">{m.src}</span>}
            </span>
            <span className="block truncate text-xs text-muted-foreground">{m.sub}</span>
          </span>
          <span className="whitespace-nowrap font-display text-[19px] font-bold tabular-nums">{m.value}</span>
        </div>
      ))}
    </div>
  );
}
