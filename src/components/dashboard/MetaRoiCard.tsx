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

  return (
    <div className="rounded-[22px] border border-border bg-card shadow-soft p-5 flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-xl font-bold tracking-tight">Meta de ROI</h2>
        <div className="inline-flex items-center gap-1 rounded-full bg-secondary p-1 text-xs">
          <button
            type="button"
            aria-label="Diminuir meta"
            onClick={() => change(-STEP)}
            className="h-7 w-7 rounded-full flex items-center justify-center hover:bg-card"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <span className="px-1 font-semibold tabular-nums">meta +{goal}%</span>
          <button
            type="button"
            aria-label="Aumentar meta"
            onClick={() => change(STEP)}
            className="h-7 w-7 rounded-full flex items-center justify-center hover:bg-card"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center gap-3">
        <div className="relative h-[150px] w-[150px]">
          <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90" aria-hidden="true">
            <circle cx="70" cy="70" r={R} fill="none" strokeWidth="14" stroke="hsl(var(--secondary))" />
            <circle
              cx="70"
              cy="70"
              r={R}
              fill="none"
              strokeWidth="14"
              strokeLinecap="round"
              stroke={stroke}
              strokeDasharray={`${(C * progress).toFixed(1)} ${C.toFixed(1)}`}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center leading-tight">
            <span className={cn("font-display text-2xl font-bold tabular-nums", roi < 0 ? "text-danger" : reached ? "text-success" : "text-foreground")}>
              {fmtPercent(roi)}
            </span>
            <span className="text-xs text-muted-foreground">ROI do período</span>
          </div>
        </div>
        <p className="text-center text-sm text-muted-foreground max-w-[240px]">
          {roi < 0
            ? "No prejuízo. Corte o que está pior e segure a verba."
            : reached
              ? "Meta batida. Dá para escalar o que está pagando."
              : `Faltam ${gap.toFixed(1).replace(".", ",")} pontos para a meta. Corte o que está pior e segure a verba.`}
        </p>
      </div>
    </div>
  );
}
