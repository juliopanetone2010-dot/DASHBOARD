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

// hero: no celular é um cartão branco com contorno verde; no desktop vira o cartão verde-limão do canvas
const toneInk = (t: Tone | undefined, hero: boolean) =>
  hero ? "text-foreground md:text-hero" : t === "pos" ? "text-success" : t === "neg" ? "text-danger" : "text-foreground";
const HERO_MUTED = "text-muted-foreground md:text-hero/75";

/** Cartão de KPI do canvas ZORVIA: rótulo + fonte, período, número grande, etiqueta e linhas de comparação. */
export function KpiCard({ label, src, period, value, tone, tag, lines, hero = false, title }: KpiCardProps) {
  // Lucro / ROI: o cartão inteiro ganha o tom (verde no lucro, vermelho no prejuízo)
  const tinted = !hero && (tone === "pos" || tone === "neg");
  const tagEl = (size: "compact" | "full") =>
    tag ? (
      <span
        className={cn(
          "inline-flex items-center whitespace-nowrap rounded-full text-xs font-semibold",
          size === "compact" ? "h-5 px-1.5" : "h-[22px] px-2",
          hero && size === "full"
            ? "bg-hero text-lime"
            : tag.tone === "pos"
              ? tinted ? "bg-success text-white" : "bg-success-soft text-success"
              : tag.tone === "neg"
                ? tinted ? "bg-danger text-white" : "bg-danger-soft text-danger"
                : "bg-secondary text-muted-foreground",
        )}
      >
        {size === "compact" ? tag.text.replace(/ vs .*$/, "") : tag.text}
      </span>
    ) : null;
  return (
    <div
      title={title}
      className={cn(
        "flex min-w-0 flex-col gap-1.5 rounded-[20px] px-3.5 pb-3.5 pt-3.5 animate-fade-in md:gap-3 md:rounded-[22px] md:px-5 md:pb-[18px] md:pt-5",
        hero
          ? "relative overflow-hidden bg-card shadow-soft ring-2 ring-inset ring-primary md:bg-lime md:text-hero md:ring-0 [&>*:not(svg)]:relative"
          : tone === "pos"
            ? "bg-success-soft/70 shadow-soft ring-1 ring-inset ring-success/25"
            : tone === "neg"
              ? "bg-danger-soft/80 shadow-soft ring-1 ring-inset ring-danger/30"
              : "bg-card shadow-soft",
      )}
    >
      {hero && (
        <svg aria-hidden="true" width="220" height="220" viewBox="0 0 220 220" className="pointer-events-none absolute -bottom-[110px] -right-[70px] hidden opacity-40 md:block">
          <circle cx="110" cy="110" r="80" fill="none" stroke="#7FD653" strokeWidth="34" />
        </svg>
      )}
      <div className="flex w-full items-baseline justify-between gap-2">
        <span className="leading-tight min-w-0">
          <span className="block text-[13px] font-bold md:text-sm">{label}</span>
          <span className={cn("hidden truncate text-xs md:block", hero ? HERO_MUTED : "text-muted-foreground")}>{src}</span>
        </span>
        <span className={cn("hidden shrink-0 text-xs font-bold uppercase tracking-[.08em] md:inline", hero ? HERO_MUTED : "text-muted-foreground")}>
          {period}
        </span>
        {tag && <span className="md:hidden">{tagEl("compact")}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <span className={cn("font-display text-[21px] font-bold leading-none tabular-nums tracking-tight md:text-[31px]", toneInk(tone, hero))}>
          {value}
        </span>
        {tag && <span className="hidden md:inline-flex">{tagEl("full")}</span>}
      </div>
      {lines.length > 0 && (
        <div className={cn("flex w-full flex-col gap-px border-t pt-1.5 md:gap-[3px] md:pt-3", hero ? "border-border md:border-hero/15" : tinted ? (tone === "pos" ? "border-success/20" : "border-danger/20") : "border-border")}>
          {lines.map((ln) => (
            <span key={ln.l} className="flex justify-between gap-2 text-xs md:gap-3 md:text-[13px]">
              <span className={hero ? HERO_MUTED : "text-muted-foreground"}>{ln.l}</span>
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
    <div className="grid grid-cols-2 overflow-hidden rounded-[20px] bg-card shadow-soft md:rounded-[22px] lg:grid-cols-4">
      {items.map((m) => (
        <div
          key={m.label}
          className="-mb-px -mr-px flex min-w-0 flex-col gap-0.5 border-b border-r border-border px-3.5 py-[11px] md:flex-row md:items-center md:justify-between md:gap-3 md:px-5 md:py-3.5"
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
