import { cn } from "@/lib/utils";
import { fmtCurrency, fmtUSD, fmtPercent } from "@/lib/format";
import type { CampaignAggregate } from "@/types/domain";
import type { PlacementAggregate } from "@/engine/rules";

interface CampaignsRankProps {
  campaigns: CampaignAggregate[];
  variant: "best" | "worst";
}

const cardClass = "rounded-[22px] border border-border bg-card shadow-soft overflow-hidden";

export function CampaignsRanking({ campaigns, variant }: CampaignsRankProps) {
  const sorted = [...campaigns].sort((a, b) => (variant === "best" ? b.roi - a.roi : a.roi - b.roi));
  const top = sorted.slice(0, 5);

  return (
    <div className={cardClass}>
      <div className="px-5 py-4">
        <h2 className="font-display text-xl font-bold tracking-tight">
          {variant === "best" ? "Top campanhas" : "Piores campanhas"}
        </h2>
        <p className="text-xs text-muted-foreground">por ROI no período</p>
      </div>
      {top.length === 0 ? (
        <p className="p-6 text-center text-sm text-muted-foreground">Sem dados ainda.</p>
      ) : (
        <ul className="divide-y divide-border border-t border-border">
          {top.map((c, i) => {
            const positive = c.roi >= 0;
            return (
              <li key={c.campaign_id} className="px-5 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="h-6 w-6 shrink-0 rounded-full bg-secondary text-xs font-semibold text-muted-foreground flex items-center justify-center tabular-nums">
                    {i + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{c.name}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {fmtCurrency(c.spend)} → {fmtUSD(c.revenue)}
                    </p>
                  </div>
                </div>
                <span
                  className={cn(
                    "text-xs font-bold tabular-nums px-2.5 py-1 rounded-full shrink-0",
                    positive ? "bg-success-soft text-success" : "bg-danger-soft text-danger",
                  )}
                >
                  {positive ? "▲ " : "▼ "}
                  {fmtPercent(c.roi)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function PlacementsRanking({ placements }: { placements: PlacementAggregate[] }) {
  const top = [...placements].sort((a, b) => b.revenue - a.revenue).slice(0, 5);
  return (
    <div className={cardClass}>
      <div className="px-5 py-4">
        <h2 className="font-display text-xl font-bold tracking-tight">Top placements</h2>
        <p className="text-xs text-muted-foreground">por receita</p>
      </div>
      {top.length === 0 ? (
        <p className="p-6 text-center text-sm text-muted-foreground">Sem dados de Ad Manager ainda.</p>
      ) : (
        <ul className="divide-y divide-border border-t border-border">
          {top.map((p, i) => (
            <li key={p.placement_key} className="px-5 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="h-6 w-6 shrink-0 rounded-full bg-secondary text-xs font-semibold text-muted-foreground flex items-center justify-center tabular-nums">
                  {i + 1}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{p.site ?? p.placement_key}</p>
                  <p className="text-xs text-muted-foreground truncate">{p.ad_unit ?? "—"}</p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <p className="text-sm font-bold tabular-nums">{fmtUSD(p.revenue)}</p>
                <p className="text-xs text-muted-foreground tabular-nums">eCPM {p.ecpm.toFixed(2)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
