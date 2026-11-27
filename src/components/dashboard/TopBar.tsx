import { useMemo, useState, type ReactNode } from "react";
import { Check, ChevronDown, RefreshCw, Search } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { DATE_PRESETS, type DatePresetKey } from "@/components/dashboard/FilterBar";
import type { Site } from "@/types/domain";

interface SitePickerProps {
  sites: Site[];
  siteId: string;
  onSite: (siteId: string) => void;
  children: ReactNode; // o botão que abre
  align?: "start" | "end" | "center";
}

/** Lista de sites com busca (abre em balão). Usada no topo do desktop e no topo do celular. */
export function SitePicker({ sites, siteId, onSite, children, align = "end" }: SitePickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const current = sites.find((s) => s.id === siteId);
  const options = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = [
      { id: "all", name: "Todos os sites", sub: `${sites.length} sites` },
      ...sites.map((s) => ({ id: s.id, name: s.name, sub: s.domain ?? "" })),
    ];
    return q ? list.filter((o) => o.name.toLowerCase().includes(q) || o.sub.toLowerCase().includes(q)) : list;
  }, [sites, query]);

  return (
    <Popover open={open} onOpenChange={(v) => { setOpen(v); if (!v) setQuery(""); }}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent align={align} className="w-[min(340px,calc(100vw-20px))] rounded-[22px] p-2 shadow-lifted">
        <label className="flex h-11 items-center gap-2 rounded-full bg-raised px-3.5">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar site"
            aria-label="Buscar site"
            className="flex-1 bg-transparent text-[15px] outline-none md:text-sm"
          />
        </label>
        <div role="listbox" aria-label="Sites" className="mt-1.5 flex max-h-[min(420px,60vh)] flex-col gap-0.5 overflow-auto">
          {options.map((o) => {
            const on = o.id === siteId || (o.id === "all" && !current);
            return (
              <button
                key={o.id}
                type="button"
                role="option"
                aria-selected={on}
                onClick={() => { onSite(o.id); setOpen(false); setQuery(""); }}
                className={cn("flex min-h-[50px] w-full items-center gap-2.5 rounded-xl px-3 py-1 text-left hover:bg-raised", on && "bg-accent")}
              >
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block truncate text-sm font-semibold">{o.name}</span>
                  {o.sub && <span className="block truncate text-xs text-muted-foreground">{o.sub}</span>}
                </span>
                {on && <Check className="h-4 w-4 text-success" />}
              </button>
            );
          })}
          {options.length === 0 && <p className="p-3 text-sm text-muted-foreground">Nenhum site com esse nome.</p>}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Pílulas de período. `scroll` = faixa rolável do celular (cada pílula separada). */
export function PeriodPills({ active, onPick, scroll = false }: { active: DatePresetKey | null; onPick: (k: DatePresetKey) => void; scroll?: boolean }) {
  return (
    <div
      role="group"
      aria-label="Período"
      className={cn(
        "flex max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        scroll ? "-mx-3 gap-1.5 px-3" : "gap-0.5 rounded-full bg-card p-1 shadow-soft",
      )}
    >
      {DATE_PRESETS.map((p) => {
        const on = active === p.key;
        return (
          <button
            key={p.key}
            type="button"
            aria-pressed={on}
            onClick={() => onPick(p.key)}
            className={cn(
              "shrink-0 whitespace-nowrap rounded-full px-3.5 text-[13px] transition-colors",
              scroll ? "h-[38px] bg-card shadow-soft" : "h-[34px]",
              on ? "bg-hero font-semibold text-white" : "font-medium text-muted-foreground hover:text-foreground",
            )}
          >
            {p.label.replace("Últimos ", "")}
          </button>
        );
      })}
    </div>
  );
}

interface Props {
  summary: { label: string; revenue: string; spend: string; roi: string; roiValue: number };
  sites: Site[];
  siteId: string;
  onSite: (siteId: string) => void;
  activePreset: DatePresetKey | null;
  onPreset: (key: DatePresetKey) => void;
  onRefresh: () => void;
  busy: boolean;
  busyCount: number;
}

/** Topo do canvas ZORVIA (desktop): resumo do período, site em pílula com busca, períodos e "Atualizar Gastos". */
export function TopBar({ summary, sites, siteId, onSite, activePreset, onPreset, onRefresh, busy, busyCount }: Props) {
  const current = sites.find((s) => s.id === siteId);
  return (
    <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-3">
      <div className="mr-auto hidden gap-5 pr-2 min-[1800px]:flex">
        <div className="leading-tight">
          <div className="text-xs text-muted-foreground">Receita {summary.label}</div>
          <div className="font-display text-[15px] font-bold tabular-nums">{summary.revenue}</div>
        </div>
        <div className="leading-tight">
          <div className="text-xs text-muted-foreground">Gasto {summary.label}</div>
          <div className="font-display text-[15px] font-bold tabular-nums">{summary.spend}</div>
        </div>
        <div className="leading-tight">
          <div className="text-xs text-muted-foreground">ROI {summary.label}</div>
          <div className={cn("font-display text-[15px] font-bold tabular-nums", summary.roiValue > 0 ? "text-success" : summary.roiValue < 0 ? "text-danger" : "")}>
            {summary.roi}
          </div>
        </div>
      </div>

      <SitePicker sites={sites} siteId={siteId} onSite={onSite}>
        <button
          type="button"
          aria-label="Escolher site"
          className="flex h-[42px] min-w-[200px] max-w-[260px] items-center gap-2.5 rounded-full bg-card pl-4 pr-3.5 text-left shadow-soft"
        >
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Site</span>
          <span className="flex-1 truncate text-sm font-semibold">{current?.name ?? "Todos os sites"}</span>
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
        </button>
      </SitePicker>

      <PeriodPills active={activePreset} onPick={onPreset} />

      <button
        type="button"
        onClick={onRefresh}
        disabled={busy}
        className="flex h-[42px] items-center gap-2.5 rounded-full bg-hero pl-[18px] pr-1.5 text-[13px] font-semibold text-white disabled:opacity-80"
      >
        {busy ? `Sincronizando${busyCount > 0 ? ` (${busyCount})` : "…"}` : "Atualizar Gastos"}
        <span aria-hidden="true" className="flex h-[30px] w-[30px] items-center justify-center rounded-full bg-lime text-hero">
          <RefreshCw className={cn("h-3.5 w-3.5", busy && "animate-spin")} />
        </span>
      </button>
    </div>
  );
}

/** Marca da ZORVIA (o "A" verde-limão do canvas). */
export function ZorviaMark({ size = 38 }: { size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-xl bg-primary"
      style={{ width: size, height: size }}
    >
      <svg width={size * 0.52} height={size * 0.52} viewBox="0 0 24 24" fill="none" stroke="hsl(var(--lime))" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 19L12 5l7 14M8.5 13h7" />
      </svg>
    </span>
  );
}
