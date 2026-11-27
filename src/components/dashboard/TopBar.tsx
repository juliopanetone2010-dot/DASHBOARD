import { useMemo, useState } from "react";
import { Check, ChevronDown, RefreshCw, Search } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { DATE_PRESETS, type DatePresetKey } from "@/components/dashboard/FilterBar";
import type { Site } from "@/types/domain";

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

/** Topo do canvas ZORVIA: resumo do período, site em pílula com busca, períodos e "Atualizar Gastos". */
export function TopBar({ summary, sites, siteId, onSite, activePreset, onPreset, onRefresh, busy, busyCount }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const current = sites.find((s) => s.id === siteId);
  const options = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = [{ id: "all", name: "Todos os sites", sub: `${sites.length} sites` }, ...sites.map((s) => ({ id: s.id, name: s.name, sub: s.domain ?? "" }))];
    return q ? list.filter((o) => o.name.toLowerCase().includes(q) || o.sub.toLowerCase().includes(q)) : list;
  }, [sites, query]);

  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
      <div className="flex gap-5 mr-auto">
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

      <Popover open={open} onOpenChange={(v) => { setOpen(v); if (!v) setQuery(""); }}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label="Escolher site"
            className="flex h-[42px] min-w-[230px] items-center gap-2.5 rounded-full bg-card pl-4 pr-3.5 text-left shadow-soft"
          >
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Site</span>
            <span className="flex-1 truncate text-sm font-semibold">{current?.name ?? "Todos os sites"}</span>
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-[320px] rounded-[22px] p-2 shadow-lifted">
          <label className="flex h-10 items-center gap-2 rounded-xl bg-raised px-3">
            <Search className="h-4 w-4 text-muted-foreground" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar site"
              aria-label="Buscar site"
              className="flex-1 bg-transparent text-sm outline-none"
            />
          </label>
          <div role="listbox" aria-label="Sites" className="mt-1.5 flex max-h-[380px] flex-col gap-0.5 overflow-auto">
            {options.map((o) => {
              const on = o.id === siteId || (o.id === "all" && !current);
              return (
                <button
                  key={o.id}
                  type="button"
                  role="option"
                  aria-selected={on}
                  onClick={() => { onSite(o.id); setOpen(false); setQuery(""); }}
                  className={cn("flex min-h-[46px] w-full items-center gap-2.5 rounded-xl px-3 py-1 text-left hover:bg-raised", on && "bg-accent")}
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

      <div role="group" aria-label="Período" className="flex max-w-full gap-0.5 overflow-x-auto rounded-full bg-card p-1 shadow-soft [scrollbar-width:none]">
        {DATE_PRESETS.map((p) => {
          const on = activePreset === p.key;
          return (
            <button
              key={p.key}
              type="button"
              aria-pressed={on}
              onClick={() => onPreset(p.key)}
              className={cn(
                "h-[34px] whitespace-nowrap rounded-full px-3.5 text-[13px] transition-colors",
                on ? "bg-hero font-semibold text-white" : "font-medium text-muted-foreground hover:text-foreground",
              )}
            >
              {p.label.replace("Últimos ", "").replace(" dias", " dias")}
            </button>
          );
        })}
      </div>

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
