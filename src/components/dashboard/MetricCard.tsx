import { cn } from "@/lib/utils";
import { LucideIcon } from "lucide-react";

interface MetricCardProps {
  label: string;
  value: string;
  icon?: LucideIcon;
  /** primary = cartão de destaque (verde-floresta); success/danger = cartão branco com número verde/vermelho */
  variant?: "default" | "success" | "danger" | "primary";
  hint?: string;
  /** compacto: usado na faixa de indicadores secundários */
  compact?: boolean;
}

export function MetricCard({ label, value, icon: Icon, variant = "default", hint, compact = false }: MetricCardProps) {
  const hero = variant === "primary";
  const signed = variant === "success" || variant === "danger";
  const tag = variant === "success" ? "▲ no lucro" : variant === "danger" ? "▼ no prejuízo" : null;
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-[22px] border p-4 sm:p-5 shadow-soft animate-fade-in flex flex-col gap-2",
        hero ? "bg-hero text-white border-transparent" : "bg-card border-border",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p
          className={cn(
            "text-[11px] sm:text-xs font-semibold uppercase tracking-wide leading-none",
            hero ? "text-white/80" : "text-muted-foreground",
          )}
        >
          {label}
        </p>
        {tag ? (
          <span
            className={cn(
              "shrink-0 rounded-full px-2 py-0.5 text-xs font-bold",
              variant === "success" ? "bg-success-soft text-success" : "bg-danger-soft text-danger",
            )}
          >
            {tag}
          </span>
        ) : Icon ? (
          <Icon className={cn("h-4 w-4 shrink-0", hero ? "text-[#9FE870]" : "text-muted-foreground")} aria-hidden="true" />
        ) : null}
      </div>
      <p
        className={cn(
          "font-display font-bold tracking-tight leading-tight break-words tabular-nums",
          compact ? "text-xl sm:text-2xl" : "text-2xl sm:text-3xl",
          variant === "success" && "text-success",
          variant === "danger" && "text-danger",
        )}
      >
        {value}
      </p>
      {hint && (
        <p
          className={cn(
            "text-xs break-words leading-snug",
            hero ? "text-white/75" : signed ? "text-muted-foreground" : "text-muted-foreground",
          )}
        >
          {hint}
        </p>
      )}
    </div>
  );
}
