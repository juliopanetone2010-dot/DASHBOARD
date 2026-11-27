import { Timer } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmtBRLShort, fmtPercent } from "@/lib/format";

export interface RoiCut {
  spend: number; // BRL
  revenue: number; // BRL líquida
  profit: number;
  roi: number;
}

interface Props {
  /** Última hora cheia do GAM (o recorte vai de 0h até o fim dela). */
  cutoffHour: number;
  today: RoiCut;
  yesterday?: RoiCut | null;
  weekAgo?: RoiCut | null;
  loading?: boolean;
  /** Quando o cálculo de agora falhou e estamos mostrando o último resultado bom. */
  cachedAt?: string;
}

const hh = (h: number) => `${String(h).padStart(2, "0")}h`;

/**
 * "ROI sem atraso": gasto do Ads e receita do GAM cortados na MESMA hora (a última hora
 * cheia do GAM), comparado com ontem e 7 dias atrás no mesmo horário.
 */
export function RoiNoDelayCard({ cutoffHour, today, yesterday, weekAgo, loading, cachedAt }: Props) {
  const better = yesterday ? today.roi >= yesterday.roi : today.roi >= 0;
  const end = hh((cutoffHour + 1) % 24);
  return (
    <section
      aria-label="ROI sem atraso"
      title="Gasto do Google Ads e receita líquida do GAM somados só até a última hora cheia do GAM"
      className={cn(
        "flex h-full flex-col gap-2 rounded-[18px] p-4 text-white md:rounded-[22px] md:p-5",
        better ? "bg-win" : "bg-danger",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-[13px] font-bold">
          <Timer className="h-4 w-4" /> ROI sem atraso
        </span>
        <span className="inline-flex h-6 items-center rounded-full bg-white/20 px-2.5 text-xs font-bold">0h–{end}</span>
      </div>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-display text-[34px] font-bold leading-none tabular-nums md:text-[40px]">{loading ? "…" : fmtPercent(today.roi)}</span>
        {yesterday && (
          <span className="text-[13px] font-semibold text-white/90">
            {better ? "▲" : "▼"} ontem no mesmo horário {fmtPercent(yesterday.roi)}
          </span>
        )}
      </div>
      <div className="grid grid-cols-3 gap-2 border-t border-white/25 pt-2 text-xs">
        <span>
          <span className="block text-white/80">Gasto</span>
          <b className="font-display text-sm tabular-nums">{fmtBRLShort(today.spend)}</b>
        </span>
        <span>
          <span className="block text-white/80">Receita líq.</span>
          <b className="font-display text-sm tabular-nums">{fmtBRLShort(today.revenue)}</b>
        </span>
        <span>
          <span className="block text-white/80">Lucro</span>
          <b className="font-display text-sm tabular-nums">{today.profit > 0 ? "+" : ""}{fmtBRLShort(today.profit)}</b>
        </span>
      </div>
      {weekAgo && (
        <span className="text-[11px] text-white/80">7 dias atrás no mesmo horário: {fmtPercent(weekAgo.roi)}</span>
      )}
      {cachedAt && (
        <span className="text-[11px] text-white/70">
          atualizado às {new Date(cachedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} · recalculando
        </span>
      )}
    </section>
  );
}
