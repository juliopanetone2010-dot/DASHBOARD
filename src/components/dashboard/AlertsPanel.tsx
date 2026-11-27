import { AlertCircle, AlertTriangle, Check, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { splitCampaignName } from "@/lib/format";
import type { Alert } from "@/types/domain";

interface Props {
  alerts: Alert[];
  onAcknowledge: (id: string) => void;
}

const SEV: Record<Alert["severity"], { icon: typeof AlertTriangle; ink: string; bg: string; label: string }> = {
  critical: { icon: AlertTriangle, ink: "text-danger", bg: "bg-danger-soft", label: "Prejuízo" },
  warning: { icon: AlertCircle, ink: "text-warning", bg: "bg-warning-soft", label: "Atenção" },
  info: { icon: TrendingUp, ink: "text-success", bg: "bg-success-soft", label: "Oportunidade" },
};

const ago = (iso: string) => {
  const min = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  return h < 24 ? `há ${h} h` : `há ${Math.round(h / 24)} d`;
};

export function AlertsPanel({ alerts, onAcknowledge }: Props) {
  const open = alerts.filter((a) => !a.acknowledged);
  const critical = open.filter((a) => a.severity === "critical").length;
  return (
    <section aria-label="Alertas" className="flex h-full max-h-[560px] flex-col overflow-hidden rounded-[22px] border border-border bg-card lg:max-h-none">
      <div className="flex items-center justify-between gap-2 px-5 pt-5 pb-2">
        <h2 className="font-display text-xl font-bold">Alertas</h2>
        <span
          className={cn(
            "inline-flex h-6 items-center rounded-full px-2.5 text-xs font-semibold",
            critical > 0 ? "bg-danger-soft text-danger" : "bg-secondary text-muted-foreground",
          )}
        >
          {critical > 0 ? `${critical} crítico(s)` : `${open.length} aberto(s)`}
        </span>
      </div>
      <div className="min-h-[220px] flex-1 overflow-y-auto overscroll-contain px-3 pb-3 lg:max-h-[440px]">
        {open.length === 0 ? (
          <p className="px-2 py-8 text-center text-sm text-muted-foreground">Nenhuma campanha fora da faixa.</p>
        ) : (
          <ul className="flex flex-col">
            {open.map((a) => {
              const s = SEV[a.severity] ?? SEV.info;
              const Icon = s.icon;
              const { title, tags } = splitCampaignName(a.title);
              return (
                <li key={a.id} className="group flex items-start gap-3 rounded-xl px-2 py-2.5 hover:bg-raised">
                  <span className={cn("mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg", s.bg, s.ink)} aria-hidden="true">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold leading-snug" title={a.title}>
                      <span className={cn("mr-1.5 text-xs font-bold uppercase tracking-wide", s.ink)}>{s.label}</span>
                      {title}
                    </p>
                    {tags && <p className="truncate text-xs text-muted-foreground">{tags}</p>}
                    {a.message && <p className="mt-0.5 text-xs text-foreground/80">{a.message}</p>}
                    <p className="mt-0.5 text-xs text-muted-foreground">{ago(a.created_at)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onAcknowledge(a.id)}
                    title="Marcar como lido"
                    aria-label={`Marcar como lido: ${a.title}`}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-card hover:text-foreground"
                  >
                    <Check className="h-4 w-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
