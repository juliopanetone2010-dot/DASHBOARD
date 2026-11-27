import { cn } from "@/lib/utils";
import { fmtCurrency, fmtUSD, fmtPercent } from "@/lib/format";
import type { CampaignAggregate } from "@/types/domain";
import type { PlacementAggregate } from "@/engine/rules";

interface CampaignsRankProps {
  campaigns: CampaignAggregate[];
  variant: "best" | "worst";
}

const cardClass = "rounded-[22px] bg-card shadow-soft px-3 pt-5 pb-2.5";
const rowClass = "grid w-full grid-cols-[26px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-xl px-2.5 py-[9px] text-left hover:bg-raised";

export function CampaignsRanking({ campaigns, variant }: CampaignsRankProps) {
  const withSpend = campaigns.filter((c) => c.spend > 0);
  const sorted = [...withSpend].sort((a, b) => (variant === "best" ? b.roi - a.roi : a.roi - b.roi));
  const top = sorted.slice(0, 5);

  return (
    <section aria-label={variant === "best" ? "Top campanhas" : "Piores campanhas"} className={cardClass}>
      <h2 className="mx-2.5 mb-2 font-display text-lg font-bold">{variant === "best" ? "Top campanhas" : "Piores campanhas"}</h2>
      {top.length === 0 ? (
        <p className="px-2.5 py-6 text-sm text-muted-foreground">Sem campanhas com gasto no período.</p>
      ) : (
        top.map((c, i) => {
          const positive = c.roi >= 0;
          return (
            <div key={c.campaign_id} className={rowClass}>
              <span className="font-display font-bold text-muted-foreground">{i + 1}</span>
              <span className="min-w-0">
                <span className="block truncate text-[13px] font-medium" title={c.name}>{c.name}</span>
                <span className="block font-display text-xs tabular-nums text-muted-foreground">
                  {fmtCurrency(c.spend)} → {fmtUSD(c.revenue)}
                </span>
              </span>
              <span
                className={cn(
                  "inline-flex h-[22px] items-center whitespace-nowrap rounded-full px-2 text-xs font-semibold tabular-nums",
                  positive ? "bg-success-soft text-success" : "bg-danger-soft text-danger",
                )}
              >
                {positive ? "↑ " : "↓ "}
                {fmtPercent(c.roi)}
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
            <span className="font-display font-bold text-muted-foreground">{i + 1}</span>
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-medium">{p.site ?? p.placement_key}</span>
              <span className="block truncate text-xs text-muted-foreground">{p.ad_unit ?? "—"}</span>
            </span>
            <span className="text-right">
              <span className="block font-display text-[13px] font-bold tabular-nums">{fmtUSD(p.revenue)}</span>
              <span className="block text-xs tabular-nums text-muted-foreground">eCPM {p.ecpm.toFixed(2)}</span>
            </span>
          </div>
        ))
      )}
    </section>
  );
}
