import { cn } from "@/lib/utils";
import { fmtBRLShort, fmtUSD, fmtPercent, splitCampaignName } from "@/lib/format";
import type { CampaignAggregate } from "@/types/domain";
import type { PlacementAggregate } from "@/engine/rules";

interface CampaignsRankProps {
  campaigns: CampaignAggregate[];
  variant: "best" | "worst";
}

const cardClass = "rounded-[22px] border border-border bg-card px-3 pt-5 pb-2.5";
const rowClass = "grid w-full grid-cols-[22px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-raised";

/** "Cortar agora" (só quem dá prejuízo, pelo prejuízo em R$) e "Escalar" (quem dá lucro, pelo lucro em R$). */
export function CampaignsRanking({ campaigns, variant }: CampaignsRankProps) {
  const worst = variant === "worst";
  const list = campaigns
    .filter((c) => c.spend > 0 && (worst ? c.profit < 0 : c.profit > 0))
    .sort((a, b) => (worst ? a.profit - b.profit : b.profit - a.profit))
    .slice(0, 5);
  const total = list.reduce((s, c) => s + c.profit, 0);

  return (
    <section aria-label={worst ? "Cortar agora" : "Escalar"} className={cardClass}>
      <div className="mx-2.5 mb-2 flex items-baseline justify-between gap-2">
        <h2 className="font-display text-lg font-bold">{worst ? "Cortar agora" : "Escalar"}</h2>
        {list.length > 0 && (
          <span className={cn("font-display text-[13px] font-semibold tabular-nums", worst ? "text-danger" : "text-success")}>
            {worst ? "" : "+"}{fmtBRLShort(total)}
          </span>
        )}
      </div>
      {list.length === 0 ? (
        <p className="px-2.5 py-6 text-sm text-muted-foreground">
          {worst ? "Nenhuma campanha no prejuízo no período." : "Nenhuma campanha no lucro no período."}
        </p>
      ) : (
        list.map((c, i) => {
          const { title, tags } = splitCampaignName(c.name);
          return (
            <div key={c.campaign_id} className={rowClass} title={c.name}>
              <span className="font-display text-xs font-bold text-muted-foreground">{i + 1}</span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">{title}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {tags ? `${tags} · ` : ""}gasto {fmtBRLShort(c.spend)}
                </span>
              </span>
              <span className="text-right leading-tight">
                <span className={cn("block font-display text-sm font-bold tabular-nums", worst ? "text-danger" : "text-success")}>
                  {worst ? "▼ " : "▲ "}{worst ? "" : "+"}{fmtBRLShort(c.profit)}
                </span>
                <span className="block text-xs tabular-nums text-muted-foreground">ROI {fmtPercent(c.roi)}</span>
              </span>
            </div>
          );
        })
      )}
    </section>
  );
}

export function PlacementsRanking({ placements }: { placements: PlacementAggregate[] }) {
  const top = [...placements].sort((a, b) => b.revenue - a.revenue).slice(0, 5);
  return (
    <section aria-label="Top placements" className={cardClass}>
      <h2 className="mx-2.5 mb-2 font-display text-lg font-bold">
        Top placements <span className="text-[13px] font-medium text-muted-foreground">receita</span>
      </h2>
      {top.length === 0 ? (
        <p className="px-2.5 py-6 text-sm text-muted-foreground">Sem dados de placements no período.</p>
      ) : (
        top.map((p, i) => (
          <div key={p.placement_key} className={rowClass}>
            <span className="font-display text-xs font-bold text-muted-foreground">{i + 1}</span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">{p.site ?? p.placement_key}</span>
              <span className="block truncate text-xs text-muted-foreground">{p.ad_unit ?? "—"}</span>
            </span>
            <span className="text-right leading-tight">
              <span className="block font-display text-sm font-bold tabular-nums">{fmtUSD(p.revenue)}</span>
              <span className="block text-xs tabular-nums text-muted-foreground">eCPM {fmtUSD(p.ecpm)}</span>
            </span>
          </div>
        ))
      )}
    </section>
  );
}
