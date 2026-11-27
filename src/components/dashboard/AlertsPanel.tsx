import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import type { Alert } from "@/types/domain";

interface Props {
  alerts: Alert[];
  onAcknowledge: (id: string) => void;
}

const severityDot: Record<Alert["severity"], string> = {
  critical: "bg-danger",
  warning: "bg-warning",
  info: "bg-primary",
};

const severityLabel: Record<Alert["severity"], string> = {
  critical: "Crítico",
  warning: "Atenção",
  info: "Info",
};

export function AlertsPanel({ alerts, onAcknowledge }: Props) {
  const open = alerts.filter((a) => !a.acknowledged);
  const critical = open.filter((a) => a.severity === "critical").length;
  return (
    <section aria-label="Alertas" className="h-full rounded-[22px] bg-card shadow-soft overflow-hidden flex flex-col">
      <div className="pl-[22px] pr-5 pt-5 pb-2 flex items-center justify-between gap-2">
        <h2 className="font-display text-xl font-bold">Alertas</h2>
        <span
          className={cn(
            "inline-flex h-[22px] items-center rounded-full px-2 text-xs font-semibold",
            critical > 0 || open.length > 0 ? "bg-danger-soft text-danger" : "bg-secondary text-muted-foreground",
          )}
        >
          {open.length} abertos
        </span>
      </div>
      <ScrollArea className="h-[330px]">
        {open.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-[300px] text-center px-6 text-muted-foreground">
            <Check className="h-8 w-8 mb-2 text-success" />
            <p className="text-sm">Nenhum alerta ativo. Tudo sob controle.</p>
          </div>
        ) : (
          <ul className="pl-[22px] pr-3 pb-3">
            {open.map((a) => (
              <li key={a.id} className="border-b border-border py-[11px] flex items-start gap-3">
                <span className={cn("mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full", severityDot[a.severity])} aria-hidden="true" />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-sm leading-snug">
                    <span className="sr-only">{severityLabel[a.severity]}: </span>
                    {a.title}
                  </p>
                  {a.message && <p className="text-xs text-muted-foreground mt-0.5">{a.message}</p>}
                  <p className="text-xs text-muted-foreground mt-1">
                    {formatDistanceToNow(new Date(a.created_at), { addSuffix: true, locale: ptBR })}
                  </p>
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8 shrink-0"
                  onClick={() => onAcknowledge(a.id)}
                  title="Marcar como lido"
                  aria-label="Marcar alerta como lido"
                >
                  <X className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </ScrollArea>
    </section>
  );
}
