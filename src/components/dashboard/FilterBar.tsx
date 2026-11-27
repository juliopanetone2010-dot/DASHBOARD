import { ChevronDown, Filter, X, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { AccountSiteLink, Campaign, GoogleAccount, Site } from "@/types/domain";

// Usa data local (timezone do usuário), não UTC — evita "Hoje" vazio perto da meia-noite
const toISO = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};
const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d;
};

export type DatePresetKey = "today" | "yesterday" | "yesterday_today" | "last_3_days" | "last_7_days" | "last_15_days" | "last_30_days";

export const DATE_PRESETS: Array<{ key: DatePresetKey; label: string; gaql: string; range: () => { from: string; to: string } }> = [
  { key: "today", label: "Hoje", gaql: "TODAY", range: () => ({ from: toISO(new Date()), to: toISO(new Date()) }) },
  { key: "yesterday", label: "Ontem", gaql: "YESTERDAY", range: () => ({ from: toISO(daysAgo(1)), to: toISO(daysAgo(1)) }) },
  { key: "yesterday_today", label: "Ontem e Hoje", gaql: "CUSTOM", range: () => ({ from: toISO(daysAgo(1)), to: toISO(new Date()) }) },
  // Google Ads convenção: "Últimos N dias" = N dias completos anteriores, SEM hoje
  { key: "last_3_days", label: "Últimos 3 dias", gaql: "LAST_7_DAYS", range: () => ({ from: toISO(daysAgo(3)), to: toISO(daysAgo(1)) }) },
  { key: "last_7_days", label: "Últimos 7 dias", gaql: "LAST_7_DAYS", range: () => ({ from: toISO(daysAgo(7)), to: toISO(daysAgo(1)) }) },
  { key: "last_15_days", label: "Últimos 15 dias", gaql: "LAST_30_DAYS", range: () => ({ from: toISO(daysAgo(15)), to: toISO(daysAgo(1)) }) },
  { key: "last_30_days", label: "Últimos 30 dias", gaql: "LAST_30_DAYS", range: () => ({ from: toISO(daysAgo(30)), to: toISO(daysAgo(1)) }) },
];

export function presetFromRange(from: string, to: string): DatePresetKey | null {
  for (const p of DATE_PRESETS) {
    const r = p.range();
    if (r.from === from && r.to === to) return p.key;
  }
  return null;
}

export interface DashboardFilters {
  googleAccountIds: string[]; // empty = all accounts
  siteId: string;          // "all" or id
  campaignId: string;      // "all" or campaign_id (text)
  fromDate: string;        // "" or yyyy-mm-dd
  toDate: string;          // "" or yyyy-mm-dd
}

export const EMPTY_FILTERS: DashboardFilters = {
  googleAccountIds: [],
  siteId: "all",
  campaignId: "all",
  fromDate: "",
  toDate: "",
};

interface Props {
  filters: DashboardFilters;
  onChange: (next: DashboardFilters) => void;
  googleAccounts: GoogleAccount[];
  sites: Site[];
  campaigns: Campaign[];
  links?: AccountSiteLink[];
  onPresetApply?: (preset: DatePresetKey, gaql: string) => void;
}

export function FilterBar({ filters, onChange, googleAccounts, sites, campaigns, links = [], onPresetApply }: Props) {
  const set = <K extends keyof DashboardFilters>(k: K, v: DashboardFilters[K]) =>
    onChange({ ...filters, [k]: v });

  // Quando um site é selecionado, só listamos contas Ads vinculadas a ele
  const linkedAccountIdsForSite = filters.siteId === "all"
    ? null
    : new Set(links.filter((l) => l.site_id === filters.siteId).map((l) => l.google_account_id));
  // MCC nunca tem gasto próprio; conta sem sync há 3+ dias é antiga/parada → vai para o fim, apagada
  const isStale = (a: GoogleAccount) =>
    !a.last_synced_at || Date.now() - new Date(a.last_synced_at).getTime() > 3 * 86400e3;
  const visibleAccounts = (linkedAccountIdsForSite
    ? googleAccounts.filter((a) => linkedAccountIdsForSite.has(a.id))
    : googleAccounts
  ).filter((a) => !a.is_mcc || filters.googleAccountIds.includes(a.id))
    .sort((x, y) => Number(isStale(x)) - Number(isStale(y)));

  const selectedAccountIds = filters.googleAccountIds;
  const allAccountsSelected = selectedAccountIds.length === 0;
  const accountLabel = allAccountsSelected
    ? linkedAccountIdsForSite ? `Todas as contas do site (${visibleAccounts.length})` : "Todas as contas"
    : selectedAccountIds.length === 1
      ? googleAccounts.find((a) => a.id === selectedAccountIds[0])?.account_name
        ?? googleAccounts.find((a) => a.id === selectedAccountIds[0])?.customer_id
        ?? "1 conta selecionada"
      : `${selectedAccountIds.length} contas selecionadas`;

  const toggleAccount = (id: string) => {
    const next = selectedAccountIds.includes(id)
      ? selectedAccountIds.filter((accountId) => accountId !== id)
      : [...selectedAccountIds, id];
    set("googleAccountIds", next);
  };

  const handleSiteChange = (v: string) => {
    // Mesmo comportamento do seletor global do topo: "Todos os sites" limpa o filtro de
    // contas e um site seleciona TODAS as contas vinculadas a ele. Antes, o "Todos" mantinha
    // as contas do site anterior (e mostrava só elas), e trocar para um site que divide conta
    // com o anterior (ex.: FR Diario → DiarioVagas) deixava só a conta em comum.
    if (v === "all") {
      onChange({ ...filters, siteId: v, googleAccountIds: [] });
      return;
    }
    const linked = links.filter((l) => l.site_id === v).map((l) => l.google_account_id);
    onChange({ ...filters, siteId: v, googleAccountIds: linked });
  };

  const isDirty =
    filters.googleAccountIds.length > 0 ||
    filters.siteId !== "all" ||
    filters.campaignId !== "all" ||
    filters.fromDate !== "" ||
    filters.toDate !== "";

  const activePreset = presetFromRange(filters.fromDate, filters.toDate);

  const applyPreset = (key: DatePresetKey) => {
    const preset = DATE_PRESETS.find((p) => p.key === key);
    if (!preset) return;
    const r = preset.range();
    onChange({ ...filters, fromDate: r.from, toDate: r.to });
    onPresetApply?.(key, preset.gaql);
  };

  return (
    <div className="rounded-[22px] border border-border bg-card p-3 sm:p-4 shadow-soft space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-muted-foreground pr-1">
          <Zap className="h-3.5 w-3.5" /> Período
        </div>
        <div className="inline-flex flex-wrap gap-0.5 rounded-full bg-secondary p-1">
          {DATE_PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              aria-pressed={activePreset === p.key}
              onClick={() => applyPreset(p.key)}
              className={cn(
                "h-8 rounded-full px-3.5 text-xs sm:text-sm transition-colors",
                activePreset === p.key
                  ? "bg-primary text-primary-foreground font-semibold shadow-soft"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-2 pt-1 border-t border-border/50">
        <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground pb-1.5 pr-1">
          <Filter className="h-3 w-3" /> Filtros
        </div>

        <div className="space-y-1">
          <label className="text-xs uppercase tracking-wider text-muted-foreground">Conta Ads</label>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="outline" className="h-9 w-[160px] sm:w-[210px] justify-between gap-2 px-3 text-xs font-normal rounded-full">
                <span className="truncate">{accountLabel}</span>
                <ChevronDown className="h-3.5 w-3.5 opacity-70" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-[240px]" align="start">
              <DropdownMenuCheckboxItem checked={allAccountsSelected} onCheckedChange={() => set("googleAccountIds", [])}>
                Todas as contas
              </DropdownMenuCheckboxItem>
              <DropdownMenuSeparator />
              {visibleAccounts.length === 0 && (
                <div className="px-2 py-1.5 text-xs text-muted-foreground">
                  Nenhuma conta vinculada a este site. Configure em Integrações → Vínculos.
                </div>
              )}
              {visibleAccounts.map((a) => (
                <DropdownMenuCheckboxItem
                  key={a.id}
                  className={cn(a.status === "suspended" || a.status === "canceled" || isStale(a) ? "opacity-60 italic" : "")}
                  checked={allAccountsSelected || selectedAccountIds.includes(a.id)}
                  onCheckedChange={() => toggleAccount(a.id)}
                  onSelect={(event) => event.preventDefault()}
                >
                  <span className="truncate flex-1">
                    {a.account_name ?? a.customer_id}
                    {(a.status === "suspended" || a.status === "canceled") ? " (Inativa)" : isStale(a) && " (parada)"}
                  </span>
                  {/* "só" = filtra só esta conta, sem precisar desmarcar as outras */}
                  <button
                    type="button"
                    className="ml-2 shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold text-primary hover:bg-primary/10"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => { e.stopPropagation(); set("googleAccountIds", [a.id]); }}
                  >
                    só
                  </button>
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          {!allAccountsSelected && <Badge variant="secondary">{selectedAccountIds.length} selecionada(s)</Badge>}
        </div>

        <div className="space-y-1">
          <label className="text-xs uppercase tracking-wider text-muted-foreground">Site</label>
          <Select value={filters.siteId} onValueChange={handleSiteChange}>
            <SelectTrigger className="h-9 rounded-full w-[140px] sm:w-[180px] text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os sites</SelectItem>
              {sites.map((s) => (
                <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <label className="text-xs uppercase tracking-wider text-muted-foreground">Campanha</label>
          <Select value={filters.campaignId} onValueChange={(v) => set("campaignId", v)}>
            <SelectTrigger className="h-9 rounded-full w-[160px] sm:w-[200px] text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as campanhas</SelectItem>
              {campaigns.map((c) => (
                <SelectItem key={c.campaign_id} value={c.campaign_id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <label className="text-xs uppercase tracking-wider text-muted-foreground">De</label>
            <Input
              type="date" className="h-9 rounded-full w-[120px] sm:w-[150px] text-xs"
            value={filters.fromDate}
            onChange={(e) => set("fromDate", e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <label className="text-xs uppercase tracking-wider text-muted-foreground">Até</label>
            <Input
              type="date" className="h-9 rounded-full w-[120px] sm:w-[150px] text-xs"
            value={filters.toDate}
            onChange={(e) => set("toDate", e.target.value)}
          />
        </div>

        {isDirty && (
          <Button variant="ghost" size="sm" onClick={() => onChange(EMPTY_FILTERS)} className="h-8 gap-1 text-xs">
            <X className="h-3.5 w-3.5" /> Limpar
          </Button>
        )}
      </div>
    </div>
  );
}
