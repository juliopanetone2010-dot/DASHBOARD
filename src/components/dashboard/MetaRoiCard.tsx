import { useEffect, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmtPercent } from "@/lib/format";

const STORAGE_KEY = "zorvia-meta-roi";
const STEP = 5;

function readGoal(): number {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const n = raw == null ? NaN : Number(raw);
    return Number.isFinite(n) && n >= 5 && n <= 200 ? n : 30;
  } catch {
    return 30;
  }
}

/** Meta de ROI do período, com anel de progresso. A meta é só visual e fica salva neste navegador. */
export function MetaRoiCard({ roi }: { roi: number }) {
  const [goal, setGoal] = useState(30);
  useEffect(() => setGoal(readGoal()), []);

  const change = (delta: number) => {
    const next = Math.min(200, Math.max(5, goal + delta));
    setGoal(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, String(next));
    } catch {
      /* sem armazenamento: a meta vale só até recarregar */
    }
  };

  const R = 54;
  const C = 2 * Math.PI * R;
  const progress = roi <= 0 ? 0 : Math.min(1, roi / goal);
  const reached = roi >= goal;
  const stroke = roi < 0 ? "hsl(var(--danger))" : reached ? "hsl(var(--success))" : "hsl(var(--primary))";
  const gap = goal - roi;
  const text =
    roi < 0
      ? "No prejuízo. Corte o que está pior e segure a verba."
      : reached
        ? "Meta batida. Dá para escalar o que está pagando."
        : `Faltam ${gap.toFixed(1).replace(".", ",")} pontos para a meta. Corte o que está pior e segure a verba.`;

  const controls = (
    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <button type="button" aria-label="Baixar meta" onClick={() => change(-STEP)} className="flex h-8 w-8 items-center justify-center rounded-full bg-raised text-foreground md:h-7 md:w-7">
        <Minus className="h-3.5 w-3.5" />
      </button>
      <span className="hidden md:inline">meta</span>
      <b className="min-w-[38px] text-center font-display text-[13px] text-foreground tabular-nums">+{goal}%</b>
      <button type="button" aria-label="Subir meta" onClick={() => change(STEP)} className="flex h-8 w-8 items-center justify-center rounded-full bg-raised text-foreground md:h-7 md:w-7">
        <Plus className="h-3.5 w-3.5" />
      </button>
    </span>
  );

  return (
    <section
      aria-label="Meta de ROI"
      className="flex h-full items-center gap-3.5 rounded-[20px] bg-card p-4 shadow-soft md:flex-col md:gap-3 md:rounded-[22px] md:px-[22px] md:py-5"
    >
      <div className="hidden w-full items-center justify-between md:flex">
        <h2 className="font-display text-xl font-bold">Meta de ROI</h2>
        {controls}
      </div>

      <div className="relative h-[104px] w-[104px] shrink-0 md:h-[150px] md:w-[150px]">
        <svg viewBox="0 0 132 132" className="h-full w-full -rotate-90" aria-hidden="true">
          <circle cx="66" cy="66" r={R} fill="none" strokeWidth="14" stroke="hsl(var(--track))" />
          <circle
            cx="66"
            cy="66"
            r={R}
            fill="none"
            strokeWidth="14"
            strokeLinecap="round"
            stroke={stroke}
            strokeDasharray={`${(C * progress).toFixed(1)} ${C.toFixed(1)}`}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center leading-tight">
          <span className={cn("font-display text-lg font-bold tabular-nums md:text-2xl", roi < 0 ? "text-danger" : reached ? "text-success" : "text-foreground")}>
            {fmtPercent(roi)}
          </span>
          <span className="hidden text-xs text-muted-foreground md:block">ROI do período</span>
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-1.5 md:flex-none md:items-center">
        <div className="flex items-center justify-between gap-2 md:hidden">
          <h2 className="font-display text-[17px] font-bold">Meta de ROI</h2>
          {controls}
        </div>
        <p className="text-xs text-muted-foreground md:max-w-[34ch] md:text-center md:text-[13px]">{text}</p>
      </div>
    </section>
  );
}
