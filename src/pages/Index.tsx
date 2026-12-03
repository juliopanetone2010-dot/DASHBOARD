import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  BarChart3, DollarSign, Plus, RefreshCw, TrendingDown,
  TrendingUp, Wallet, Settings, Plug, LayoutDashboard, MapPin, Repeat, Globe, Bot, Sparkles, CalendarDays, Rocket, History, UserCog, Menu, Facebook, Check, ChevronDown, ArrowUpRight, Bell, SlidersHorizontal, ListOrdered, LayoutGrid, Gauge, Eye, MousePointerClick, ScanEye,
} from "lucide-react";
import { useCurrentRole } from "@/hooks/useCurrentRole";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { useDashboardData } from "@/hooks/useDashboardData";
import { evaluate } from "@/engine/rules";
import { fmtCurrency, fmtUSD, fmtPercent, fmtBRLShort } from "@/lib/format";
import { DashboardErrorBoundary } from "@/components/dashboard/DashboardErrorBoundary";
// Abas que não são a Visão geral: só baixam quando você abre a aba
const RulesPanel = lazy(() => import("@/components/dashboard/RulesPanel").then((m) => ({ default: m.RulesPanel })));
const IntegrationsPanel = lazy(() => import("@/components/dashboard/IntegrationsPanel").then((m) => ({ default: m.IntegrationsPanel })));
const PlacementsTab = lazy(() => import("@/components/dashboard/PlacementsTab").then((m) => ({ default: m.PlacementsTab })));
const PlacementFunnelTab = lazy(() => import("@/components/dashboard/PlacementFunnelTab").then((m) => ({ default: m.PlacementFunnelTab })));
const SmartFunnelPanel = lazy(() => import("@/components/dashboard/SmartFunnelPanel").then((m) => ({ default: m.SmartFunnelPanel })));
const RetentionTab = lazy(() => import("@/components/dashboard/RetentionTab").then((m) => ({ default: m.RetentionTab })));
const CountriesTab = lazy(() => import("@/components/dashboard/CountriesTab").then((m) => ({ default: m.CountriesTab })));
const CreativesTab = lazy(() => import("@/components/dashboard/CreativesTab").then((m) => ({ default: m.CreativesTab })));
const FacebookTab = lazy(() => import("@/components/dashboard/FacebookTab").then((m) => ({ default: m.FacebookTab })));
const AutomationTab = lazy(() => import("@/components/dashboard/AutomationTab").then((m) => ({ default: m.AutomationTab })));
const ScaleUnlockTab = lazy(() => import("@/components/dashboard/ScaleUnlockTab").then((m) => ({ default: m.ScaleUnlockTab })));
const MigrationTab = lazy(() => import("@/components/dashboard/MigrationTab").then((m) => ({ default: m.MigrationTab })));
const FinancialCalendarTab = lazy(() => import("@/components/dashboard/FinancialCalendarTab").then((m) => ({ default: m.FinancialCalendarTab })));
const HistoryTab = lazy(() => import("@/components/dashboard/HistoryTab").then((m) => ({ default: m.HistoryTab })));
import { MetricCard } from "@/components/dashboard/MetricCard";
import { AlertsPanel } from "@/components/dashboard/AlertsPanel";
import { CampaignsRanking, PlacementsRanking } from "@/components/dashboard/Rankings";
import { DinamicaChart } from "@/components/dashboard/DinamicaChart";
import { CampaignsTable } from "@/components/dashboard/CampaignsTable";
import { FilterBar, presetFromRange, DATE_PRESETS, type DashboardFilters, type DatePresetKey } from "@/components/dashboard/FilterBar";
import { TopBar, ZorviaMark, SitePicker, PeriodPills } from "@/components/dashboard/TopBar";
import { LastHourStrip, PendingCard, summarizeGam, summarizeAds, adsTraffic, brtHour } from "@/components/dashboard/LastHourStrip";
import { RoiNoDelayCard } from "@/components/dashboard/RoiNoDelayCard";
import { KpiCard, ResultHero, StatCard } from "@/components/dashboard/KpiCard";
import { GlobalSiteSelector } from "@/components/dashboard/GlobalSiteSelector";
import { FilterProvider, useDashboardFilters } from "@/contexts/FilterContext";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { SegmentTabs } from "@/components/dashboard/SegmentTabs";
import { SiteSyncBanner } from "@/components/dashboard/SiteSyncBanner";

import { useAllSitesOnboarding } from "@/hooks/useAllSitesOnboarding";
import type { Campaign, DailyMetric, Placement } from "@/types/domain";
import { netFactorFor } from "@/engine/rules";
import { DEFAULT_REV_SHARE_PCT } from "@/lib/revshare";
import { SiteRevShareEditor } from "@/components/dashboard/SiteRevShareEditor";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/supabasePagination";

const TabLoading = () => (
  <div className="flex h-40 items-center justify-center text-sm text-muted-foreground">Carregando…</div>
);

const Index = () => {
  return (
    <FilterProvider>
      <IndexInner />
    </FilterProvider>
  );
};

const IndexInner = () => {
  const { user } = useAuth();
  const { data: currentRole } = useCurrentRole();
  const data = useDashboardData();
  const queryClient = useQueryClient();
  const [evaluating, setEvaluating] = useState(false);
  const { filters, setFilters, range } = useDashboardFilters();
  const [showDebug, setShowDebug] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [showRevShare, setShowRevShare] = useState(false);
  const allSites = useAllSitesOnboarding(!!user);
  const selectedSite = filters.siteId !== "all"
    ? data.sites.find((s) => s.id === filters.siteId)
    : null;
  // Revshare do publisher: cada site pode ter um valor próprio (sites.revenue_share_pct);
  // sem override, cai no padrão global (Regras → "Rev share do publisher", padrão 6.5%).
  const defaultRevSharePct = Number.isFinite(data.rules?.revenue_share_pct as number)
    ? (data.rules!.revenue_share_pct as number)
    : DEFAULT_REV_SHARE_PCT;
  const revSharePctBySite = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of data.sites) {
      const v = (s as any).revenue_share_pct;
      m.set(s.id, Number.isFinite(v) && v >= 0 && v < 100 ? v : defaultRevSharePct);
    }
    return m;
  }, [data.sites, defaultRevSharePct]);
  const revSharePctByAccount = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of data.links) {
      if (m.has(l.google_account_id)) continue;
      const pct = revSharePctBySite.get(l.site_id);
      if (pct != null) m.set(l.google_account_id, pct);
    }
    return m;
  }, [data.links, revSharePctBySite]);
  const linkedAccountIdsForSelectedSite = useMemo(
    () => filters.siteId === "all"
      ? []
      : data.links.filter((l) => l.site_id === filters.siteId).map((l) => l.google_account_id),
    [data.links, filters.siteId],
  );
  const accountSelectionCoversSelectedSite = filters.siteId !== "all"
    && linkedAccountIdsForSelectedSite.length > 0
    && filters.googleAccountIds.length === linkedAccountIdsForSelectedSite.length
    && linkedAccountIdsForSelectedSite.every((id) => filters.googleAccountIds.includes(id));
  const accountFilterIsRestrictive = filters.googleAccountIds.length > 0
    && !(filters.siteId !== "all" && accountSelectionCoversSelectedSite);
  const campaignFilterIsRestrictive = filters.campaignId !== "all";
  const canUseRealGamTotals = !accountFilterIsRestrictive && !campaignFilterIsRestrictive;
  
  const countsByAccount = useMemo(() => {
    const counts = new Map<string, number>();
    for (const l of data.links) {
      counts.set(l.google_account_id, (counts.get(l.google_account_id) ?? 0) + 1);
    }
    return counts;
  }, [data.links]);

  const selectedSiteUsesSharedAccounts = useMemo(() => {
    if (filters.siteId === "all") return false;
    return linkedAccountIdsForSelectedSite.some((id) => (countsByAccount.get(id) ?? 0) > 1);
  }, [countsByAccount, filters.siteId, linkedAccountIdsForSelectedSite]);

  const fxQuery = useQuery<{ rate: number; updatedAt: string | null; source: string | null }>({
    queryKey: ["fx-usd-brl"],
    queryFn: async () => {
      // 0) Cotação ao vivo direto do navegador (a awesomeapi bloqueia os IPs do servidor, e a tabela
      // exchange_rates ficava com cotação do dia anterior). Grava na tabela pra os cálculos do servidor.
      try {
        const r = await fetch("https://economia.awesomeapi.com.br/json/last/USD-BRL");
        const j = await r.json();
        const live = Number(j?.USDBRL?.bid);
        if (Number.isFinite(live) && live > 0) {
          try { await supabase.functions.invoke("fx-sync", { body: { usd_brl: live } }); } catch {}
          return { rate: live, updatedAt: new Date().toISOString(), source: "awesomeapi" };
        }
      } catch {}
      // 1) Tenta a tabela exchange_rates (atualizada via fx-sync)
      try {
        const { data } = await supabase
          .from("exchange_rates")
          .select("rate, updated_at, source")
          .eq("from_currency", "USD")
          .eq("to_currency", "BRL")
          .maybeSingle();
        const dbRate = Number((data as any)?.rate);
        const dbAt = (data as any)?.updated_at as string | null;
        const fresh = dbAt ? (Date.now() - new Date(dbAt).getTime()) < 24 * 60 * 60 * 1000 : false;
        if (Number.isFinite(dbRate) && dbRate > 0 && fresh) {
          return { rate: dbRate, updatedAt: dbAt, source: (data as any)?.source ?? "exchange_rates" };
        }
        // Tabela existe mas está velha: tenta refresh via edge function
        try { await supabase.functions.invoke("fx-sync"); } catch {}
        const { data: data2 } = await supabase
          .from("exchange_rates")
          .select("rate, updated_at, source")
          .eq("from_currency", "USD")
          .eq("to_currency", "BRL")
          .maybeSingle();
        const r2 = Number((data2 as any)?.rate);
        if (Number.isFinite(r2) && r2 > 0) {
          return { rate: r2, updatedAt: (data2 as any)?.updated_at ?? null, source: (data2 as any)?.source ?? "fx-sync" };
        }
      } catch {}
      // 2) Fallback direto na awesomeapi (BCB)
      try {
        const r = await fetch("https://economia.awesomeapi.com.br/json/last/USD-BRL");
        const j = await r.json();
        const rate = Number(j?.USDBRL?.bid);
        if (Number.isFinite(rate) && rate > 0) {
          return { rate, updatedAt: new Date().toISOString(), source: "awesomeapi" };
        }
      } catch {}
      // 3) Último fallback: open.er-api
      try {
        const r = await fetch("https://open.er-api.com/v6/latest/USD");
        const j = await r.json();
        const rate = Number(j?.rates?.BRL);
        if (Number.isFinite(rate) && rate > 0) {
          return { rate, updatedAt: new Date().toISOString(), source: "open.er-api" };
        }
      } catch {}
      return { rate: 5, updatedAt: null, source: "fallback" };
    },
    staleTime: 10 * 60 * 1000,
    refetchInterval: 10 * 60 * 1000,
  });

  // Receita extra (push + outras origens) vinda do GAM por UTM, para somar ao ROI/ROAS.
  // Usa somente o que o GAM marca explicitamente como utm_source=push; não estima por residual.
  const extraRevQuery = useQuery({
    queryKey: ["extra-revenue", range.from, range.to, filters.siteId, filters.googleAccountIds.join("|")],
    queryFn: async () => {
      const rows = await fetchAllRows<any>(() => {
        let q = supabase
          .from("gam_campaign_source_revenue")
          .select("id, utm_source, revenue_usd, date, site_id")
          .gte("date", range.from)
          .lte("date", range.to);
        if (filters.siteId !== "all") q = q.eq("site_id", filters.siteId);
        return q.order("date", { ascending: true }).order("id", { ascending: true });
      });
      let push = 0, other = 0;
      const pushBySite = new Map<string, number>();
      const otherBySite = new Map<string, number>();
      for (const r of rows ?? []) {
        const usd = Number((r as any).revenue_usd) || 0;
        const src = String((r as any).utm_source ?? "").toLowerCase();
        if (src === "google") continue;
        const sid = String((r as any).site_id ?? "");
        if (src === "push") {
          push += usd;
          if (sid) pushBySite.set(sid, (pushBySite.get(sid) ?? 0) + usd);
        } else {
          other += usd;
          if (sid) otherBySite.set(sid, (otherBySite.get(sid) ?? 0) + usd);
        }
      }
      return { push, other, pushBySite, otherBySite };
    },
    staleTime: 30_000,
  });

  // Google Ads: usa o updated_at do banco (último sync)
  const adsFreshnessQuery = useQuery({
    queryKey: ["ads-freshness", filters.googleAccountIds.join("|")],
    queryFn: async () => {
      let adsQ = supabase
        .from("daily_metrics")
        .select("updated_at")
        .order("updated_at", { ascending: false })
        .limit(1);
      if (filters.googleAccountIds.length > 0) adsQ = adsQ.in("google_account_id", filters.googleAccountIds);
      const { data } = await adsQ;
      return data?.[0]?.updated_at ?? null;
    },
    staleTime: 15_000,
    refetchInterval: 60_000,
  });

  // GAM: usa apenas o banco local para frescor. Evita chamar relatório GAM ao trocar abas/sites,
  // porque a API externa pode ficar >150s e derrubar a função com 504.
  const gamFreshnessQuery = useQuery({
    queryKey: ["gam-freshness", filters.siteId],
    queryFn: async () => {
      let q = supabase
        .from("site_metrics_daily")
        .select("date, updated_at")
        .order("date", { ascending: false })
        .order("updated_at", { ascending: false })
        .limit(1);
      if (filters.siteId !== "all") q = q.eq("site_id", filters.siteId);
      const { data, error } = await q;
      if (error) throw error;
      const row = data?.[0] as { date?: string; updated_at?: string } | undefined;
      return row?.date
        ? { date: row.date, label: `Ad Manager salvo até: ${row.date}`, updatedAt: row.updated_at ?? null }
        : { date: null, label: "Ad Manager: sem dados salvos", updatedAt: null };
    },
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  });

  // Viewability + eCPM por site (GAM)
  // IMPORTANTE: incluímos "hoje" no range (alguns presets como "Últimos 7 dias" param em ontem),
  // pois a sync do GAM grava o dia corrente também.
  const siteMetricsQuery = useQuery({
    queryKey: ["site-metrics-daily", filters.siteId, range.from, range.to],
    queryFn: async () => {
      const rows = await fetchAllRows<any>(() => {
        let q = supabase
          .from("site_metrics_daily")
          .select("date, impressions, measurable_impressions, viewable_impressions, revenue_native, currency, ecpm_native")
          .gte("date", range.from).lte("date", range.to);
        if (filters.siteId !== "all") q = q.eq("site_id", filters.siteId);
        return q.order("date", { ascending: false }).order("id", { ascending: true });
      });
      if (import.meta.env.DEV) {
        console.info("[site-metrics-daily] rows", { siteId: filters.siteId, from: range.from, to: range.to, count: rows.length, sample: rows[0] });
      }
      const fxForMetrics = fxQuery.data?.rate ?? 5;
      const totals = rows.reduce((a, r: any) => {
        const currency = String(r.currency || "USD").toUpperCase();
        const nativeRevenue = Number(r.revenue_native ?? 0);
        const comparableRevenue = filters.siteId === "all" && currency === "BRL"
          ? nativeRevenue / fxForMetrics
          : nativeRevenue;
        return {
          impr: a.impr + Number(r.impressions ?? 0),
          meas: a.meas + Number(r.measurable_impressions ?? 0),
          view: a.view + Number(r.viewable_impressions ?? 0),
          rev: a.rev + comparableRevenue,
          currency: r.currency || a.currency,
        };
      }, { impr: 0, meas: 0, view: 0, rev: 0, currency: "USD" });
      const viewability = totals.meas > 0 ? (totals.view / totals.meas) * 100 : 0;
      const ecpmNative = totals.impr > 0 ? (totals.rev / totals.impr) * 1000 : 0;
      return { viewability, ecpmNative, currency: filters.siteId === "all" ? "GAM" : totals.currency, impressions: totals.impr };
    },
    staleTime: 30_000,
    refetchInterval: 2 * 60_000,
  });

  // "Última hora atualizada" do GAM pro site selecionado — mesma info que a tela
  // "Interactive reports" do próprio GAM mostra quebrada por Hour: até que hora do
  // dia de hoje já tem dado, e quantas impressões teve nessa janela. Só faz sentido
  // com um site específico selecionado (o report é por network code).
  const gamLastHourQuery = useQuery<{
    ok?: boolean; lastHour?: number | null; totalImpressions?: number; label?: string; date?: string;
  }>({
    queryKey: ["gam-last-hour", filters.siteId],
    queryFn: async () => {
      // Ancorado em BRT (UTC-3), não UTC puro — depois das 21h BRT já é o dia seguinte
      // em UTC, então "hoje" em UTC pedia pro GAM/Ads um dia que ainda não começou
      // no fuso deles, e vinha tudo zerado ("sem dados ainda").
      const today = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
      const { data: res, error } = await supabase.functions.invoke<any>("gam-last-hour", {
        body: { site_id: filters.siteId, date: today },
      });
      if (error) throw error;
      // A função sempre responde 200, mesmo em erro lógico — o erro vem dentro do body.
      if (res?.error) throw new Error(String(res.error));
      return res ?? {};
    },
    enabled: filters.siteId !== "all",
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  });

  // Mesma coisa, mas do lado do GOOGLE ADS — "Visão geral > Dia e hora" da própria UI
  // do Ads, agregado pras contas vinculadas ao site.
  const adsLastHourQuery = useQuery<{
    ok?: boolean; lastHour?: number | null; totalImpressions?: number; label?: string; date?: string;
  }>({
    queryKey: ["ads-last-hour", filters.siteId],
    queryFn: async () => {
      // Ancorado em BRT (UTC-3), não UTC puro — depois das 21h BRT já é o dia seguinte
      // em UTC, então "hoje" em UTC pedia pro GAM/Ads um dia que ainda não começou
      // no fuso deles, e vinha tudo zerado ("sem dados ainda").
      const today = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
      const { data: res, error } = await supabase.functions.invoke<any>("ads-last-hour", {
        body: { site_id: filters.siteId, date: today },
      });
      if (error) throw error;
      if (res?.error) throw new Error(String(res.error));
      return res ?? {};
    },
    enabled: filters.siteId !== "all",
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  });

  // Mesmas consultas para ONTEM: servem de régua para saber se a hora de hoje já está completa.
  const yesterdayBrt = new Date(Date.now() - 3 * 3600_000 - 86_400_000).toISOString().slice(0, 10);
  const gamYesterdayQuery = useQuery<any>({
    queryKey: ["gam-last-hour-yesterday", filters.siteId, yesterdayBrt],
    queryFn: async () => {
      const { data: res, error } = await supabase.functions.invoke<any>("gam-last-hour", { body: { site_id: filters.siteId, date: yesterdayBrt } });
      if (error) throw error;
      if (res?.error) throw new Error(String(res.error));
      return res ?? {};
    },
    enabled: filters.siteId !== "all",
    staleTime: 30 * 60_000,
  });
  const adsYesterdayQuery = useQuery<any>({
    queryKey: ["ads-last-hour-yesterday", filters.siteId, yesterdayBrt],
    queryFn: async () => {
      const { data: res, error } = await supabase.functions.invoke<any>("ads-last-hour", { body: { site_id: filters.siteId, date: yesterdayBrt } });
      if (error) throw error;
      if (res?.error) throw new Error(String(res.error));
      return res ?? {};
    },
    enabled: filters.siteId !== "all",
    staleTime: 30 * 60_000,
  });

  // "ROI sem atraso": gasto e receita POR HORA (função roi-hourly) para hoje, ontem e 7 dias atrás.
  // Só faz sentido com um site, período "Hoje" e sem filtro de campanha. Se a função não estiver
  // publicada a consulta falha e o cartão simplesmente não aparece.
  const roiHourlyEnabled = filters.siteId !== "all" && filters.campaignId === "all" && range.to >= new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
  const roiHourlyDates = [0, 1, 7].map((n) => new Date(Date.now() - 3 * 3600_000 - n * 86_400_000).toISOString().slice(0, 10));
  // Um dia por vez (cada chamada abre um relatório no GAM; vários ao mesmo tempo na mesma rede
  // são recusados). Cada resultado bom fica guardado no navegador: se uma chamada falhar,
  // usa o último bom (com o horário) em vez de mostrar erro.
  const roiHourlyQuery = useQuery<any[]>({
    queryKey: ["roi-hourly", filters.siteId, ...roiHourlyDates],
    queryFn: async () => {
      const out: any[] = [];
      for (const date of roiHourlyDates) {
        const key = `zorvia-roi-hourly:${filters.siteId}:${date}`;
        try {
          const { data: res, error } = await supabase.functions.invoke<any>("roi-hourly", { body: { site_id: filters.siteId, date } });
          if (error) throw error;
          if (res?.error) throw new Error(String(res.error));
          try { localStorage.setItem(key, JSON.stringify({ at: new Date().toISOString(), res })); } catch { /* sem armazenamento */ }
          out.push(res ?? {});
        } catch (e) {
          console.error("[roi-hourly]", filters.siteId, date, e);
          let cached: any = null;
          try { cached = JSON.parse(localStorage.getItem(key) ?? "null"); } catch { /* ignore */ }
          if (cached?.res) out.push({ ...cached.res, _cachedAt: cached.at });
          else if (date === roiHourlyDates[0]) throw e; // hoje sem nada guardado: deixa o react-query tentar de novo
          else out.push(null); // ontem / 7 dias: a comparação some, o cartão continua
        }
      }
      return out;
    },
    enabled: roiHourlyEnabled,
    staleTime: 5 * 60_000,
    refetchInterval: 10 * 60_000,
    retry: 2,
    retryDelay: (attempt) => [3000, 10000, 30000][attempt] ?? 30000,
  });

  // Receita REAL do GAM no range exato (sem ampliar lookback). Usado pra mostrar o total verdadeiro
  // do Ad Manager no card "Receita", mesmo quando parte das impressões não foi atribuída via UTM.
  const siteRealRevenueQuery = useQuery<{
    byCurrency: Record<string, number>;
    impressions: number;
    bySite: Map<string, { currency: string; revenue: number }>;
    rows: Array<{ date: string; siteId: string; currency: string; revenue: number }>;
  }>({
    queryKey: ["site-real-revenue", filters.siteId, filters.googleAccountIds.join("|"), filters.campaignId, range.from, range.to],
    queryFn: async () => {
      const rows = await fetchAllRows<any>(() => {
        let q = supabase.from("site_metrics_daily")
          .select("id, date, revenue_native, currency, impressions, site_id")
          .gte("date", range.from).lte("date", range.to);
        if (filters.siteId !== "all") q = q.eq("site_id", filters.siteId);
        return q.order("date", { ascending: true }).order("id", { ascending: true });
      });
      const outRows: Array<{ date: string; siteId: string; currency: string; revenue: number }> = [];
      const byCurrency: Record<string, number> = {};
      const bySite = new Map<string, { currency: string; revenue: number }>();
      let impressions = 0;
      for (const r of rows as any[]) {
        const cur = String(r.currency || "USD").toUpperCase();
        const rev = Number(r.revenue_native ?? 0);
        byCurrency[cur] = (byCurrency[cur] ?? 0) + rev;
        impressions += Number(r.impressions ?? 0);
        const sid = String(r.site_id ?? "");
        outRows.push({ date: String(r.date).slice(0, 10), siteId: sid, currency: cur, revenue: rev });
        if (sid) {
          const acc = bySite.get(sid) ?? { currency: cur, revenue: 0 };
          acc.revenue += rev;
          acc.currency = cur;
          bySite.set(sid, acc);
        }
      }
      return { byCurrency, impressions, bySite, rows: outRows };
    },
    enabled: canUseRealGamTotals,
    staleTime: 30_000,
    refetchInterval: 5 * 60_000,
  });
  // Receita GAM por DIA (para a "Dinâmica" e as linhas Ontem / 7 dias / 30 dias dos cartões).
  // Janela: últimos 30 dias (BRT) somados ao período escolhido.
  const brtToday = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
  const brtDaysAgo = (n: number) => new Date(Date.parse(`${brtToday}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
  const dailyWindow = {
    from: range.from && range.from < brtDaysAgo(29) ? range.from : brtDaysAgo(29),
    to: range.to && range.to > brtToday ? range.to : brtToday,
  };
  const dailyGamQuery = useQuery({
    queryKey: ["site-real-revenue-daily", filters.siteId, dailyWindow.from, dailyWindow.to],
    queryFn: async () => {
      const rows = await fetchAllRows<any>(() => {
        let q = supabase.from("site_metrics_daily")
          .select("id, date, revenue_native, currency, site_id, impressions, viewable_impressions, measurable_impressions")
          .gte("date", dailyWindow.from).lte("date", dailyWindow.to);
        if (filters.siteId !== "all") q = q.eq("site_id", filters.siteId);
        return q.order("date", { ascending: true }).order("id", { ascending: true });
      });
      return (rows as any[]).map((r) => ({
        date: String(r.date).slice(0, 10),
        revenue: Number(r.revenue_native ?? 0),
        currency: String(r.currency || "USD").toUpperCase(),
        siteId: String(r.site_id ?? ""),
        impressions: Number(r.impressions ?? 0),
        viewable: Number(r.viewable_impressions ?? 0),
        measurable: Number(r.measurable_impressions ?? 0),
      }));
    },
    enabled: canUseRealGamTotals,
    staleTime: 30_000,
    refetchInterval: 5 * 60_000,
  });
  // Atribuição por site quando uma conta Ads serve N sites:
  // shareByCampaignSite[campaign][site] = % da receita GAM canônica daquele campaign que veio do site.
  // Usado para multiplicar spend / clicks / conv quando filtros.siteId !== "all".
  const siteShareQuery = useQuery({
    queryKey: ["site-share", range.from, range.to],
    queryFn: async () => {
      const rows = await fetchAllRows<any>(() => supabase
        .from("gam_campaign_source_revenue")
        .select("id, campaign_id, site_id, revenue_usd, date")
        .eq("utm_source", "google")
        .not("site_id", "is", null)
        .neq("campaign_id", "__aggregate__")
        .gte("date", range.from).lte("date", range.to)
        .order("date", { ascending: true })
        .order("id", { ascending: true }));
      const totalByCamp = new Map<string, number>();
      const bySite = new Map<string, Map<string, number>>();
      for (const r of rows ?? []) {
        const cid = String((r as any).campaign_id);
        const sid = String((r as any).site_id);
        const v = Number((r as any).revenue_usd) || 0;
        totalByCamp.set(cid, (totalByCamp.get(cid) ?? 0) + v);
        const inner = bySite.get(cid) ?? new Map<string, number>();
        inner.set(sid, (inner.get(sid) ?? 0) + v);
        bySite.set(cid, inner);
      }
      const share = new Map<string, Map<string, number>>();
      for (const [cid, inner] of bySite) {
        const total = totalByCamp.get(cid) ?? 0;
        if (total <= 0) continue;
        const m = new Map<string, number>();
        for (const [sid, v] of inner) m.set(sid, v / total);
        share.set(cid, m);
      }
      return share;
    },
    staleTime: 60_000,
    enabled: selectedSiteUsesSharedAccounts,
  });

  // eCPM por campanha vindo do GAM no período exato.
  // Fonte canônica: gam_campaign_source_revenue filtrada por utm_source='google'.
  // Esta é a mesma agregação que o GAM expõe quando consultamos por utm_campaign
  // (cruzamento oficial Google Ads campaign.id ↔ GAM utm_campaign).
  // gam_placement_revenue é placement-level e pode diferir levemente do total por campanha,
  // por isso usamos a fonte canônica por source para o eCPM da tabela principal.
  const campaignGamMetricsQuery = useQuery({
    queryKey: ["campaign-gam-metrics", filters.siteId, range.from, range.to, filters.googleAccountIds.join("|")],
    queryFn: async () => {
      const rows = await fetchAllRows<any>(() => {
        let q = supabase
          .from("gam_campaign_source_revenue")
          .select("id, campaign_id, revenue_usd, impressions, site_id, date, ecpm_url_usd")
          .eq("utm_source", "google")
          .gte("date", range.from)
          .lte("date", range.to);
        if (filters.siteId !== "all") q = q.eq("site_id", filters.siteId);
        return q.order("date", { ascending: true }).order("id", { ascending: true });
      });

      const selectedAccountIds = new Set(filters.googleAccountIds);
      const allowedCampaignIds = selectedAccountIds.size > 0
        ? new Set(data.campaigns
          .filter((c) => c.google_account_id && selectedAccountIds.has(c.google_account_id))
          .map((c) => c.campaign_id))
        : null;

      const map = new Map<string, { revenueUsd: number; impressions: number; ecpmUrlSum: number; ecpmUrlCount: number }>();
      for (const r of rows) {
        const cid = String((r as any).campaign_id ?? "");
        if (!cid || cid === "__aggregate__") continue;
        if (allowedCampaignIds && !allowedCampaignIds.has(cid)) continue;
        const cur = map.get(cid) ?? { revenueUsd: 0, impressions: 0, ecpmUrlSum: 0, ecpmUrlCount: 0 };
        cur.revenueUsd += Number((r as any).revenue_usd ?? 0);
        cur.impressions += Number((r as any).impressions ?? 0);
        const ecpmUrl = (r as any).ecpm_url_usd;
        if (ecpmUrl != null && Number(ecpmUrl) > 0) { cur.ecpmUrlSum += Number(ecpmUrl); cur.ecpmUrlCount++; }
        map.set(cid, cur);
      }
      const out = new Map<string, { ecpm: number; impressions: number; revenueUsd: number; ecpmUrl: number }>();
      for (const [cid, v] of map) {
        out.set(cid, {
          ecpm: v.impressions > 0 ? (v.revenueUsd / v.impressions) * 1000 : 0,
          impressions: v.impressions,
          revenueUsd: v.revenueUsd,
          // eCPM da URL/página da campanha (média do período) — fallback melhor que o
          // eCPM geral do site quando o da própria campanha não é confiável.
          ecpmUrl: v.ecpmUrlCount > 0 ? v.ecpmUrlSum / v.ecpmUrlCount : 0,
        });
      }
      return out;
    },
    staleTime: 30_000,
    refetchInterval: 2 * 60_000,
  });

  // eCPM "geral" — mas DE CADA SITE, não um número só misturando todos. Fallback
  // quando o eCPM próprio da campanha não é confiável (poucas impressões atribuídas
  // ou atribuição por utm_campaign incompleta). Fonte: site_metrics_daily — vem
  // direto do GAM em nível de rede, então continua correto mesmo quando o breakdown
  // por utm_campaign falha pro site INTEIRO (foi o que aconteceu no Universo dos
  // Cartões). IMPORTANTE: agrupado por site_id — com "Todos os sites" selecionado,
  // cada campanha usa o eCPM do SEU PRÓPRIO site, não uma média de todos misturados.
  const siteEcpmMapQuery = useQuery({
    queryKey: ["site-ecpm-map", range.from, range.to],
    queryFn: async () => {
      const rows = await fetchAllRows<any>(() => supabase
        .from("site_metrics_daily")
        .select("site_id, impressions, revenue_native, currency")
        .gte("date", range.from).lte("date", range.to)
        .order("id", { ascending: true }));
      const bySite = new Map<string, { rev: number; impr: number; currency: string }>();
      for (const r of rows) {
        const sid = String((r as any).site_id ?? "");
        if (!sid) continue;
        const cur = bySite.get(sid) ?? { rev: 0, impr: 0, currency: String((r as any).currency ?? "USD").toUpperCase() };
        cur.rev += Number((r as any).revenue_native ?? 0);
        cur.impr += Number((r as any).impressions ?? 0);
        bySite.set(sid, cur);
      }
      const fx = fxQuery.data?.rate ?? 5;
      const out = new Map<string, number>();
      for (const [sid, v] of bySite) {
        if (v.impr <= 0) continue;
        const ecpmNative = (v.rev / v.impr) * 1000;
        const usd = v.currency === "BRL" ? ecpmNative / fx : ecpmNative;
        if (usd > 0) out.set(sid, usd);
      }
      return out;
    },
    staleTime: 30_000,
  });

  // Resolve o eCPM "geral" pelo google_account_id de cada campanha (via account_site_links),
  // pra passar como fallback já correto por conta/site pro CampaignsTable.
  const siteEcpmByAccount = useMemo(() => {
    const ecpmBySite = siteEcpmMapQuery.data;
    const out = new Map<string, number>();
    if (!ecpmBySite) return out;
    for (const l of data.links) {
      const ecpm = ecpmBySite.get(l.site_id);
      if (ecpm != null && !out.has(l.google_account_id)) out.set(l.google_account_id, ecpm);
    }
    return out;
  }, [siteEcpmMapQuery.data, data.links]);

  // Taxa de correspondência (Match Rate) por campanha:
  //   AD_EXCHANGE_MATCH_RATE da utm_campaign=cid, ponderado por AD_EXCHANGE_TOTAL_REQUESTS.
  // Fonte: gam_campaign_source_revenue (linhas utm_source='google') no período exato.
  const campaignMatchRateQuery = useQuery({
    queryKey: ["campaign-match-rate", filters.siteId, range.from, range.to, filters.googleAccountIds.join("|")],
    queryFn: async () => {
      const rows = await fetchAllRows<any>(() => {
        let q = supabase
          .from("gam_campaign_source_revenue")
          .select("id, campaign_id, impressions, total_requests, match_rate_pct, match_rate_source, site_id, date")
          .eq("utm_source", "google")
          .gte("date", range.from)
          .lte("date", range.to);
        if (filters.siteId !== "all") q = q.eq("site_id", filters.siteId);
        return q.order("date", { ascending: true }).order("id", { ascending: true });
      });
      const selectedAccountIds = new Set(filters.googleAccountIds);
      const allowedCampaignIds = selectedAccountIds.size > 0
        ? new Set(data.campaigns
          .filter((c) => c.google_account_id && selectedAccountIds.has(c.google_account_id))
          .map((c) => c.campaign_id))
        : null;
      // Match rate por campanha = AD_EXCHANGE_MATCH_RATE do GAM da utm_campaign (só linhas
      // match_rate_source='campaign_real'), média ponderada por requests no período.
      // Sem dado da utm → não entra no mapa (coluna mostra "—"). Nada de impressões/cliques,
      // impressões/requests, nem taxa da URL/site (31/10/2026).
      const { aggregateMatchRate } = await import("@/lib/bestMatch");
      const map = new Map<string, { impressions: number; raw: Array<{ total_requests: number; match_rate_pct: number | null; match_rate_source: string | null }> }>();
      for (const r of rows) {
        const cid = String((r as any).campaign_id ?? "");
        if (!cid || allowedCampaignIds && !allowedCampaignIds.has(cid)) continue;
        const cur = map.get(cid) ?? { impressions: 0, raw: [] };
        cur.impressions += Number((r as any).impressions ?? 0);
        cur.raw.push({
          total_requests: Number((r as any).total_requests ?? 0),
          match_rate_pct: (r as any).match_rate_pct == null ? null : Number((r as any).match_rate_pct),
          match_rate_source: (r as any).match_rate_source ?? null,
        });
        map.set(cid, cur);
      }
      const out = new Map<string, { matchRate: number; impressions: number; totalRequests: number; matchRateSource: string | null }>();
      for (const [cid, v] of map) {
        const agg = aggregateMatchRate(v.raw);
        if (agg.rate == null) continue;
        out.set(cid, { matchRate: agg.rate, impressions: v.impressions, totalRequests: agg.requests, matchRateSource: "campaign_real" });
      }
      return out;
    },
    staleTime: 30_000,
    refetchInterval: 2 * 60_000,
  });

  // Auto-trigger GAM sync se a Taxa de Correspondência está vazia para o site/período atual.
  // Roda no máximo 1x por sessão+site+intervalo (controlado via sessionStorage).
  const matchRateAutoSyncRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const map = campaignMatchRateQuery.data;
    if (!map || campaignMatchRateQuery.isLoading) return;
    const expectedCampaigns = new Set<string>();
    for (const [cid, v] of campaignGamMetricsQuery.data ?? new Map()) {
      if ((v?.impressions ?? 0) > 0) expectedCampaigns.add(cid);
    }
    let campaignsWithRequests = 0;
    for (const [cid, v] of map) {
      if (v.totalRequests > 0 && (!expectedCampaigns.size || expectedCampaigns.has(cid))) campaignsWithRequests++;
    }
    let totalImpressions = 0;
    let totalRequests = 0;
    for (const v of map.values()) {
      totalImpressions += Number(v.impressions ?? 0);
      totalRequests += Number(v.totalRequests ?? 0);
    }
    const expected = expectedCampaigns.size;
    if (expected > 0 && campaignsWithRequests >= Math.ceil(expected * 0.95) && totalRequests >= totalImpressions * 0.9) return;
    if (expected === 0 && campaignsWithRequests > 0) return;
    const key = `gam-auto-sync-v4:${filters.siteId}:${range.from}:${range.to}`;
    if (matchRateAutoSyncRef.current.has(key)) return;
    try { if (sessionStorage.getItem(key)) return; } catch { /* ignore */ }
    matchRateAutoSyncRef.current.add(key);
    try { sessionStorage.setItem(key, "1"); } catch { /* ignore */ }
    (async () => {
      try {
        await supabase.functions.invoke("gam-sync-revenue", {
          body: {
            from: range.from,
            to: range.to,
            site_id: filters.siteId !== "all" ? filters.siteId : undefined,
            total_requests_only: true,
            skip_viewability: true,
            skip_snapshot_regen: true,
            sync: true,
          },
        });
        // refresca as queries para puxar os novos total_requests/eCPM
        campaignMatchRateQuery.refetch();
        campaignGamMetricsQuery.refetch();
      } catch (e) {
        console.warn("[gam-auto-sync] falhou", e);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignMatchRateQuery.data, campaignMatchRateQuery.isLoading, campaignGamMetricsQuery.data, filters.siteId, range.from, range.to]);

  // Melhor Match (últimos 10 dias, ignorando o range do filtro).
  // Fonte: gam_campaign_source_revenue (utm_source='google'), respeitando o site selecionado.
  const campaignBestMatchQuery = useQuery({
    queryKey: ["campaign-best-match-10d", filters.siteId, filters.googleAccountIds.join("|")],
    queryFn: async () => {
      // Mesma janela que o modal Histórico usa (BEST_MATCH_WINDOW_DAYS = 10 → últimos 10 dias, hoje incluído)
      const toDate = new Date();
      const fromDate = new Date();
      fromDate.setUTCDate(fromDate.getUTCDate() - 9);
      const from = fromDate.toISOString().slice(0, 10);
      const to = toDate.toISOString().slice(0, 10);
      let q = supabase
        .from("gam_campaign_source_revenue")
        .select("campaign_id, date, impressions, total_requests, match_rate_pct, match_rate_source, site_id")
        .eq("utm_source", "google")
        .gte("date", from)
        .lte("date", to)
        .limit(100000);
      if (filters.siteId !== "all") q = q.eq("site_id", filters.siteId);
      const { data: rows, error } = await q;
      if (error) throw error;

      const selectedAccountIds = new Set(filters.googleAccountIds);
      const allowedCampaignIds = selectedAccountIds.size > 0
        ? new Set(data.campaigns
          .filter((c) => c.google_account_id && selectedAccountIds.has(c.google_account_id))
          .map((c) => c.campaign_id))
        : null;

      const byCampaign = new Map<string, Array<{ date: string; impressions: number; total_requests: number; match_rate_pct: number | null; match_rate_source: string | null }>>();
      for (const r of rows ?? []) {
        const cid = String((r as any).campaign_id ?? "");
        if (!cid) continue;
        if (allowedCampaignIds && !allowedCampaignIds.has(cid)) continue;
        const arr = byCampaign.get(cid) ?? [];
        arr.push({
          date: String((r as any).date),
          impressions: Number((r as any).impressions ?? 0),
          total_requests: Number((r as any).total_requests ?? 0),
          match_rate_pct: (r as any).match_rate_pct == null ? null : Number((r as any).match_rate_pct),
          match_rate_source: (r as any).match_rate_source ?? null,
        });
        byCampaign.set(cid, arr);
      }
      const { buildBestMatch } = await import("@/lib/bestMatch");
      const out = new Map<string, ReturnType<typeof buildBestMatch>>();
      for (const [cid, rawRows] of byCampaign) out.set(cid, buildBestMatch(rawRows));
      return out;
    },
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  });

  // Aplica filtros aos dados crus antes de mandar para a engine
  const filtered = useMemo(() => {
    const selectedAccountIds = filters.googleAccountIds;
    const linkedAccountIds = new Set(
      filters.siteId === "all"
        ? []
        : data.links.filter((l) => l.site_id === filters.siteId).map((l) => l.google_account_id),
    );
    const matchAccount = (accountId?: string | null) =>
      selectedAccountIds.length === 0 || (accountId ? selectedAccountIds.includes(accountId) : false);
    // Conta com vários sites: a campanha só entra no site do domínio da URL final.
    const matchSiteAccount = (accountId?: string | null, cid?: string) => {
      if (filters.siteId === "all") return true;
      const routed = cid ? data.campaignSite[String(cid)] : undefined;
      if (routed) return routed === filters.siteId;
      return accountId ? linkedAccountIds.has(accountId) : false;
    };
    const matchCampaign = (cid: string, accountId?: string | null) =>
      (filters.campaignId === "all" || filters.campaignId === cid) &&
      matchAccount(accountId) && matchSiteAccount(accountId, cid);

    // Mesmo intervalo efetivo das consultas do GAM (range do contexto), para receita e gasto baterem.
    const inDateRange = (date: string) => date >= range.from && date <= range.to;

    const campaigns: Campaign[] = data.campaigns.filter((c) => matchCampaign(c.campaign_id, c.google_account_id));

    const shareMap = siteShareQuery.data;
    const siteFiltered = filters.siteId !== "all";
    const campaignShare = (cid: string): number => {
      if (!siteFiltered) return 1;
      const inner = shareMap?.get(cid);
      if (!inner || inner.size <= 1) return 1; // sem split conhecido = 100% no site selecionado
      return inner.get(filters.siteId) ?? 0;
    };

    const metricsRaw = data.metrics.filter(
      (m) => matchCampaign(m.campaign_id, m.google_account_id),
    );
    const metricsAllDates: DailyMetric[] = metricsRaw.map((m) => {
      const f = campaignShare(m.campaign_id);
      if (f === 1) return m;
      return {
        ...m,
        spend: Number(m.spend) * f,
        revenue: Number(m.revenue) * f,
        profit: Number(m.profit) * f,
        clicks: Math.round(Number(m.clicks) * f),
        conversions: Number(m.conversions) * f,
        impressions: Math.round(Number(m.impressions) * f),
      };
    });
    const metrics = metricsAllDates.filter((m) => inDateRange(m.date));

    const placements: Placement[] = data.placements.filter((p) => {
      const cidOk = filters.campaignId === "all" || p.campaign_id === filters.campaignId;
      const siteOk = filters.siteId === "all" || p.site_id === filters.siteId
        || data.sites.find((s) => s.id === filters.siteId)?.name === p.site;
      return cidOk && siteOk && inDateRange(p.date);
    });

    return { campaigns, metrics, metricsAllDates, placements };
  }, [data.campaigns, data.metrics, data.placements, data.links, data.sites, data.campaignSite, filters, range.from, range.to, siteShareQuery.data]);

  const engine = useMemo(() => {
    if (!data.rules) return null;
    return evaluate({
      campaigns: filtered.campaigns,
      metrics: filtered.metrics,
      placements: filtered.placements,
      rules: data.rules,
      dataReadiness: data.dataReadiness,
      revSharePctByAccount,
      revSharePctBySite,
    });
  }, [filtered, data.rules, data.dataReadiness, revSharePctByAccount, revSharePctBySite]);

  // Persiste alertas gerados pela engine (só os novos, sem duplicar por título)
  useEffect(() => {
    if (!engine) return;
    const existingTitles = new Set(data.alerts.filter((a) => !a.acknowledged).map((a) => a.title));
    const newOnes = engine.alerts.filter((a) => !existingTitles.has(a.title));
    if (newOnes.length === 0) return;

    setEvaluating(true);
    data.persistEngineAlerts(newOnes).finally(() => setEvaluating(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine?.alerts.length]);

  const [syncing, setSyncing] = useState(false);
  // Cache: evita refazer GAM/Ads sync se já foi sincronizado há < 10min com os mesmos filtros.
  // Trocas de filtro rápidas (zapping) não estouram quota; botão "Atualizar" sempre força.
  const SYNC_CACHE_MS = 10 * 60_000;
  const lastSyncRef = useRef<{ key: string; at: number } | null>(null);

  const syncDashboardData = useCallback(async (nextFilters: DashboardFilters, opts?: { force?: boolean }) => {
    const defaultRange = (() => {
      const toIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const d = new Date();
      d.setDate(d.getDate() - 29);
      return { from: toIso(d), to: toIso(new Date()) };
    })();
    const from = nextFilters.fromDate || defaultRange.from;
    const to = nextFilters.toDate || defaultRange.to;
    const cacheKey = `${nextFilters.siteId}|${from}|${to}|${(nextFilters.googleAccountIds ?? []).join(",")}`;
    const now = Date.now();
    if (!opts?.force && lastSyncRef.current && lastSyncRef.current.key === cacheKey && (now - lastSyncRef.current.at) < SYNC_CACHE_MS) {
      // Cache hit — usa só dados do banco (refresh leve), sem chamar GAM/Ads.
      void data.refresh();
      return;
    }

    setSyncing(true);
    try {
      if (nextFilters.siteId === "all") {
        await allSites.syncAll(true, { from, to });
      } else {
        const prevTo = (() => {
          const d = new Date(`${to}T00:00:00`);
          d.setDate(d.getDate() - 1);
          return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        })();
        const quickFrom = from <= prevTo ? prevTo : from;
        await supabase.functions.invoke("site-auto-onboard", {
          body: { site_id: nextFilters.siteId, force: true, from: quickFrom, to, quick_only: true },
        });
        await supabase.functions.invoke("site-auto-onboard", { body: { site_id: nextFilters.siteId, force: true, from, to, skip_quick_revenue: true } });
        toast({ title: "Sincronização iniciada", description: "O gasto do Google Ads e a receita do Ad Manager (hoje/ontem) estão sendo atualizados. O histórico completo continua em segundo plano." });
      }
      lastSyncRef.current = { key: cacheKey, at: Date.now() };
      await data.refresh();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["site-metrics-daily"] }),
        queryClient.invalidateQueries({ queryKey: ["site-real-revenue"] }),
        queryClient.invalidateQueries({ queryKey: ["extra-revenue"] }),
        queryClient.invalidateQueries({ queryKey: ["campaign-gam-metrics"] }),
        queryClient.invalidateQueries({ queryKey: ["campaign-match-rate"] }),
        queryClient.invalidateQueries({ queryKey: ["gam-freshness"] }),
        queryClient.invalidateQueries({ queryKey: ["dfs"] }),
        queryClient.invalidateQueries({ queryKey: ["calendar-site-metrics"] }),
      ]);
    } catch (e: any) {
      toast({ title: "Erro na sincronização", description: String(e?.message ?? e), variant: "destructive" });
    } finally {
      setSyncing(false);
    }
  }, [allSites, data, queryClient]);

  const handleRefresh = async () => {
    await syncDashboardData(filters, { force: true });
  };

  // Trocar período/site/conta já muda a chave das consultas e busca sozinho; NÃO apagar o
  // cache (antes buscava 2x e perdia os períodos já vistos, que agora voltam na hora).
  const handleFilterChange = (nextFilters: DashboardFilters) => {
    setFilters(nextFilters);
  };

  // Site salvo no navegador que não existe na lista desta conta (outro login, site removido):
  // volta para "Todos os sites" em vez de mostrar tudo zerado com "Configuração Pendente".
  useEffect(() => {
    if (data.loading || data.sites.length === 0 || filters.siteId === "all") return;
    if (!data.sites.some((s) => s.id === filters.siteId)) {
      handleFilterChange({ ...filters, siteId: "all", googleAccountIds: [] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.loading, data.sites, filters.siteId]);

  const pickSite = (siteId: string) => {
    const linked = siteId === "all"
      ? []
      : data.links.filter((l) => l.site_id === siteId).map((l) => l.google_account_id);
    handleFilterChange({ ...filters, siteId, googleAccountIds: linked });
  };
  const pickPreset = (key: DatePresetKey) => {
    const preset = DATE_PRESETS.find((p) => p.key === key);
    if (!preset) return;
    const r = preset.range();
    handleFilterChange({ ...filters, fromDate: r.from, toDate: r.to });
  };
  const goToSection = (id: string) => {
    setActiveTab("dashboard");
    window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };

  // Props estáveis para a tabela de campanhas (React.memo): sem isso ela redesenhava tudo a cada clique
  const downAccountIds = useMemo(
    () => new Set((data.googleAccounts ?? []).filter((a) => a.status === "suspended" || a.status === "canceled").map((a) => a.id)),
    [data.googleAccounts],
  );
  const tableDateRange = useMemo(() => ({ from: range.from, to: range.to }), [range.from, range.to]);
  const queueActionRef = useRef<(id: string, a: "pause" | "increase_budget", r: string) => Promise<void>>();
  const onPauseCampaign = useCallback((id: string) => { void queueActionRef.current?.(id, "pause", "Ação manual"); }, []);
  const onBoostCampaign = useCallback((id: string) => { void queueActionRef.current?.(id, "increase_budget", "Ação manual"); }, []);

  const handleAcknowledge = async (id: string) => {
    await data.acknowledgeAlert(id);
  };

  const queueAction = async (
    campaignId: string, action: "pause" | "increase_budget", reason: string,
  ) => {
    await data.queueAction(campaignId, action, reason);
    toast({
      title: action === "pause" ? "Pausa enfileirada" : "Aumento sugerido",
      description: "Ação registrada como pendente. Execução real entra na próxima fase.",
    });
  };
  queueActionRef.current = queueAction;

  const insertSampleData = async () => {
    await data.insertSampleData();
    toast({ title: "Dados de teste inseridos", description: "Inclui contas, sites e vínculos." });
  };

  const baseTotals = engine?.totals ?? { spend: 0, revenue: 0, profit: 0, roi: 0, roas: 0 };
  const usdBrl = fxQuery.data?.rate ?? 5;
  // Câmbio de CADA DIA: receita em USD de um dia passado converte com o fechamento daquele dia;
  // hoje usa a cotação ao vivo. Assim o ROI de ontem não muda quando o dólar mexe hoje.
  const fxDailyQuery = useQuery<Map<string, number>>({
    queryKey: ["fx-usd-brl-daily"],
    queryFn: async () => {
      const r = await fetch("https://economia.awesomeapi.com.br/json/daily/USD-BRL/120");
      const j = await r.json();
      const m = new Map<string, number>();
      for (const row of Array.isArray(j) ? j : []) {
        const ts = Number(row?.timestamp);
        const bid = Number(row?.bid);
        if (!Number.isFinite(ts) || !Number.isFinite(bid) || bid <= 0) continue;
        const d = new Date((ts - 3 * 3600) * 1000).toISOString().slice(0, 10);
        if (!m.has(d)) m.set(d, bid); // a lista vem do mais novo pro mais velho: fica o último preço do dia
      }
      return m;
    },
    staleTime: 60 * 60_000,
  });
  const fxTodayIso = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
  const rateFor = (date?: string | null): number => {
    if (!date || date >= fxTodayIso) return usdBrl;
    const m = fxDailyQuery.data;
    if (!m || m.size === 0) return usdBrl;
    if (m.has(date)) return m.get(date)!;
    // fim de semana/feriado: usa o último dia útil anterior
    let best: string | null = null;
    for (const d of m.keys()) if (d <= date && (!best || d > best)) best = d;
    return best ? m.get(best)! : usdBrl;
  };
  const fxUpdatedAt = fxQuery.data?.updatedAt ?? null;
  const fxSource = fxQuery.data?.source ?? null;
  const extraPushUsd = extraRevQuery.data?.push ?? 0;
  const extraOtherUsd = extraRevQuery.data?.other ?? 0;
  // O valor do GAM/API vem bruto. Para a dashboard usamos o líquido do publisher,
  // aplicando o revshare de CADA site (padrão 6,5%, ou o valor configurado nele).
  const extraNetUsd = (() => {
    const pushBySite = extraRevQuery.data?.pushBySite;
    const otherBySite = extraRevQuery.data?.otherBySite;
    if ((pushBySite && pushBySite.size > 0) || (otherBySite && otherBySite.size > 0)) {
      let total = 0;
      for (const [sid, v] of pushBySite ?? []) total += v * netFactorFor(revSharePctBySite.get(sid));
      for (const [sid, v] of otherBySite ?? []) total += v * netFactorFor(revSharePctBySite.get(sid));
      return total;
    }
    return (extraPushUsd + extraOtherUsd) * netFactorFor(filters.siteId !== "all" ? revSharePctBySite.get(filters.siteId) : undefined);
  })();

  // Receita REAL bruta do GAM em BRL (independe do display). Inclui impressões SEM UTM.
  const realGamRevenueGrossBrl = (() => {
    const rowsFx = siteRealRevenueQuery.data?.rows;
    if (rowsFx && rowsFx.length > 0) {
      return rowsFx.reduce((acc, r) => acc + (r.currency === "BRL" ? r.revenue : r.revenue * rateFor(r.date)), 0);
    }
    const bySite = siteRealRevenueQuery.data?.bySite;
    if (bySite && bySite.size > 0) {
      let total = 0;
      for (const [, v] of bySite) total += v.currency === "BRL" ? v.revenue : v.revenue * usdBrl;
      return total;
    }
    const byCur = siteRealRevenueQuery.data?.byCurrency ?? {};
    let total = 0;
    for (const [cur, val] of Object.entries(byCur)) {
      if (cur === "BRL") total += val;
      else total += val * usdBrl; // USD ou fallback
    }
    return total;
  })();
  // Receita REAL líquida do GAM em BRL — revshare aplicado POR SITE (antes de somar),
  // já que cada site pode ter um % diferente configurado.
  const realGamRevenueNetBrl = (() => {
    const rowsFx = siteRealRevenueQuery.data?.rows;
    if (rowsFx && rowsFx.length > 0) {
      return rowsFx.reduce((acc, r) => {
        const grossBrl = r.currency === "BRL" ? r.revenue : r.revenue * rateFor(r.date);
        return acc + grossBrl * netFactorFor(revSharePctBySite.get(r.siteId));
      }, 0);
    }
    const bySite = siteRealRevenueQuery.data?.bySite;
    if (bySite && bySite.size > 0) {
      let total = 0;
      for (const [sid, v] of bySite) {
        const grossBrl = v.currency === "BRL" ? v.revenue : v.revenue * usdBrl;
        total += grossBrl * netFactorFor(revSharePctBySite.get(sid));
      }
      return total;
    }
    return realGamRevenueGrossBrl * netFactorFor(filters.siteId !== "all" ? revSharePctBySite.get(filters.siteId) : undefined);
  })();
  const hasRealGam = realGamRevenueGrossBrl > 0;
  const periodFx = (() => {
    const rowsFx = (siteRealRevenueQuery.data?.rows ?? []).filter((r) => r.currency !== "BRL" && r.revenue > 0);
    const usd = rowsFx.reduce((a, r) => a + r.revenue, 0);
    const brl = rowsFx.reduce((a, r) => a + r.revenue * rateFor(r.date), 0);
    const onlyToday = range.from >= fxTodayIso;
    return { avg: usd > 0 ? brl / usd : usdBrl, onlyToday };
  })();
  // Se temos receita real do GAM, usamos ela como base do ROI/lucro após aplicar -6,5%.
  // Caso contrário, fallback para receita atribuída via UTM (Google) + push/outras.
  // 31/10/2026 Julio: Lucro/ROI/ROAS dos cards usam a receita LÍQUIDA TOTAL do GAM (a mesma do card de Receita:
  // campanhas + push + outras + sem UTM) contra o gasto do Google Ads. Sem GAM real, cai na receita das campanhas.
  const totalProfitBrl = hasRealGam ? realGamRevenueNetBrl - baseTotals.spend : baseTotals.profit;
  const totalRevenueUsd = hasRealGam
    ? realGamRevenueNetBrl / usdBrl
    : baseTotals.revenue + extraNetUsd;
  const totalRoi = baseTotals.spend > 0 ? (totalProfitBrl / baseTotals.spend) * 100 : 0;
  const totalRoas = baseTotals.spend > 0 ? (totalProfitBrl + baseTotals.spend) / baseTotals.spend : 1;
  const totals = {
    spend: baseTotals.spend,
    revenue: totalRevenueUsd,
    profit: totalProfitBrl,
    roi: totalRoi,
    roas: totalRoas,
  };
  const profitPositive = totals.profit >= 0;
  // Site selecionado: se o GAM do site é em BRL, exibimos a receita em BRL nativo
  // (o valor armazenado é USD-equivalent: dividido por FX na ingestão; multiplicar por FX devolve o BRL original)
  const isBrlSite = String(selectedSite?.gam_currency ?? "USD").toUpperCase() === "BRL";
  // Revshare aplicável ao contexto atual: do site selecionado, ou o padrão quando
  // "Todos os sites" está selecionado (aqui é só usado em números de exibição/debug —
  // os totais "reais" acima já aplicam o % de CADA site antes de somar).
  const selectedRevSharePct = filters.siteId !== "all" ? (revSharePctBySite.get(filters.siteId) ?? defaultRevSharePct) : defaultRevSharePct;
  const selectedNetFactor = netFactorFor(selectedRevSharePct);
  // Rótulo pro badge/debug: % exato do site selecionado, ou "por site" quando
  // "Todos os sites" está selecionado (cada um pode ter um % diferente).
  const revSharePctLabel = filters.siteId !== "all" ? `${selectedRevSharePct.toFixed(1)}%` : "por site";
  const extraPushDisplay = isBrlSite ? (extraPushUsd * selectedNetFactor) * usdBrl : extraPushUsd * selectedNetFactor;
  const extraOtherDisplay = isBrlSite ? (extraOtherUsd * selectedNetFactor) * usdBrl : extraOtherUsd * selectedNetFactor;
  const fmtRevenue = (v: number) => isBrlSite ? fmtCurrency(v) : fmtUSD(v);
  // Debug: receita bruta a partir das métricas filtradas (antes do rev share)
  const grossRevenueUsd = filtered.metrics.reduce((acc, m) => acc + Number(m.revenue ?? 0), 0);
  const grossProfitBrl = filtered.metrics.reduce((acc, m) => acc + Number(m.profit ?? 0), 0);

  // Receita REAL do GAM líquida (revshare por site já aplicado acima), somando todas
  // as moedas convertidas para a moeda de exibição do site. Ex.: GAM total 1.871,97 → dashboard ~1.750.
  const realGamRevenueGrossDisplay = isBrlSite ? realGamRevenueGrossBrl : realGamRevenueGrossBrl / usdBrl;
  const realGamRevenueNetDisplay = isBrlSite ? realGamRevenueNetBrl : realGamRevenueNetBrl / usdBrl;
  // Receita atribuída = Google UTM + push/outras (sem impressões sem tag), líquida.
  const attributedRevenueUsd = grossRevenueUsd + extraPushUsd + extraOtherUsd;
  const attributedRevenueNetDisplay = isBrlSite ? (attributedRevenueUsd * selectedNetFactor) * usdBrl : attributedRevenueUsd * selectedNetFactor;
  const attributionPct = realGamRevenueNetDisplay > 0
    ? (attributedRevenueNetDisplay / realGamRevenueNetDisplay) * 100
    : 0;

  // Série diária em BRL: receita líquida (GAM real por site, ou atribuída quando não há GAM/filtro restritivo) e gasto.
  const dailySeries = useMemo(() => {
    const map = new Map<string, { revenue: number; spend: number; attributed: number; clicks: number; impressions: number; grossBrl: number; viewable: number; measurable: number }>();
    const get = (d: string) => {
      let v = map.get(d);
      if (!v) { v = { revenue: 0, spend: 0, attributed: 0, clicks: 0, impressions: 0, grossBrl: 0, viewable: 0, measurable: 0 }; map.set(d, v); }
      return v;
    };
    const fallbackFactor = netFactorFor(filters.siteId !== "all" ? revSharePctBySite.get(filters.siteId) : undefined);
    for (const m of filtered.metricsAllDates) {
      const v = get(m.date);
      const spend = Number(m.spend) || 0;
      v.spend += spend;
      v.clicks += Number(m.clicks) || 0;
      // m.profit = receita bruta (BRL) − gasto
      v.attributed += (Number(m.profit) + spend) * fallbackFactor;
    }
    const gam = dailyGamQuery.data;
    const hasGam = canUseRealGamTotals && !!gam && gam.length > 0;
    if (hasGam) {
      for (const r of gam!) {
        const grossBrl = r.currency === "BRL" ? r.revenue : r.revenue * rateFor(r.date);
        const d = get(r.date);
        d.revenue += grossBrl * netFactorFor(revSharePctBySite.get(r.siteId));
        d.grossBrl += grossBrl;
        d.impressions += r.impressions;
        d.viewable += r.viewable;
        d.measurable += r.measurable;
      }
    }
    const out = new Map<string, { revenue: number; spend: number; clicks: number; impressions: number; grossBrl: number; viewable: number; measurable: number }>();
    for (const [d, v] of map) out.set(d, { revenue: hasGam ? v.revenue : v.attributed, spend: v.spend, clicks: v.clicks, impressions: v.impressions, grossBrl: v.grossBrl, viewable: v.viewable, measurable: v.measurable });
    return out;
  }, [filtered.metricsAllDates, dailyGamQuery.data, canUseRealGamTotals, usdBrl, fxDailyQuery.data, revSharePctBySite, filters.siteId]);

  const sumDays = (from: string, to: string) => {
    let revenue = 0, spend = 0;
    for (const [d, v] of dailySeries) if (d >= from && d <= to) { revenue += v.revenue; spend += v.spend; }
    const profit = revenue - spend;
    return { revenue, spend, profit, roi: spend > 0 ? (profit / spend) * 100 : 0, has: revenue > 0 || spend > 0 };
  };
  const dayYesterday = sumDays(brtDaysAgo(1), brtDaysAgo(1));
  const day7 = sumDays(brtDaysAgo(7), brtDaysAgo(1));
  const day30 = sumDays(brtDaysAgo(30), brtDaysAgo(1));

  // Séries dos últimos 14 dias (até o fim do período) para os minigráficos dos cartões
  const sparks = useMemo(() => {
    const end = range.to < brtToday ? range.to : brtToday;
    const dates: string[] = [];
    for (let i = 13; i >= 0; i--) dates.push(new Date(Date.parse(`${end}T12:00:00Z`) - i * 86_400_000).toISOString().slice(0, 10));
    const at = (d: string) => dailySeries.get(d);
    return {
      revenue: dates.map((d) => at(d)?.revenue ?? 0),
      spend: dates.map((d) => at(d)?.spend ?? 0),
      impressions: dates.map((d) => at(d)?.impressions ?? 0),
      ecpm: dates.map((d) => { const v = at(d); return v && v.impressions > 0 ? (v.grossBrl / v.impressions) * 1000 : 0; }),
      cpc: dates.map((d) => { const v = at(d); return v && v.clicks > 0 ? v.spend / v.clicks : 0; }),
      viewability: dates.map((d) => { const v = at(d); return v && v.measurable > 0 ? (v.viewable / v.measurable) * 100 : 0; }),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dailySeries, range.to, brtToday]);
  const periodClicks = filtered.metrics.reduce((s, m) => s + (Number(m.clicks) || 0), 0);

  const dinamicaDays = useMemo(() => {
    const from = filters.fromDate || brtDaysAgo(29);
    const to = filters.toDate || brtToday;
    const days: Array<{ date: string; revenue: number; spend: number }> = [];
    for (const [date, v] of dailySeries) if (date >= from && date <= to) days.push({ date, revenue: v.revenue, spend: v.spend });
    return days;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dailySeries, filters.fromDate, filters.toDate, brtToday]);

  const TABS: Array<{ value: string; label: string; icon: typeof BarChart3 }> = [
    { value: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { value: "calendar", label: "Calendário", icon: CalendarDays },
    { value: "facebook", label: "Dash Facebook", icon: Facebook },
    { value: "integrations", label: "Integrações", icon: Plug },
    { value: "placements", label: "Placements", icon: MapPin },
    { value: "funnel", label: "Funil", icon: BarChart3 },
    { value: "countries", label: "Países", icon: Globe },
    { value: "creatives", label: "Criativos", icon: Sparkles },
    { value: "retention", label: "Retenção / Push", icon: Repeat },
    { value: "automation", label: "Automação", icon: Bot },
    { value: "scale-unlock", label: "Destravar Escala", icon: Rocket },
    { value: "migration", label: "Migração", icon: Repeat },
    { value: "rules", label: "Regras", icon: Settings },
    { value: "history", label: "Histórico", icon: History },
  ];
  const [activeTab, setActiveTab] = useState("dashboard");
  const [menuOpen, setMenuOpen] = useState(false);
  const activeTabMeta = TABS.find((t) => t.value === activeTab) ?? TABS[0];

  // Atualização por hora, "Falta entrar" e "ROI sem atraso" (calculados uma vez; o cartão Resultado também usa)
  const hourly = (() => {
    const includesToday = range.to >= brtToday;
    const gamSum = summarizeGam(gamLastHourQuery.data as any, adsLastHourQuery.data as any, gamYesterdayQuery.data as any, adsYesterdayQuery.data as any);
    const adsSum = summarizeAds(adsLastHourQuery.data as any);
    const [roiT, roiY, roiW] = roiHourlyQuery.data ?? [];
    const toBrl = (r: any, v: number) => (String(r?.currency ?? "USD").toUpperCase() === "BRL" ? v : v * rateFor(r?.date));

    // Falta entrar no GAM: tráfego do Ads das horas atrasadas (e da hora atual) × receita por tráfego típica de hoje
    const gamPending = (() => {
      // O que falta entrar no GAM, hora a hora (só horas fechadas e atrasadas):
      //   impressões esperadas = tráfego do Ads da hora × (impressões AdX ÷ tráfego) das últimas 3 horas fechadas
      //   falta = esperadas − já entradas;  valor = falta × receita por impressão das últimas 3 horas fechadas
      // (madrugada fica fora da régua: a receita por impressão dela é bem menor e subestimava ~27%)
      if (gamSum.delay == null || gamSum.delay <= 0 || !roiT?.ok || gamSum.lastFull == null) return null;
      const traffic = adsTraffic(adsLastHourQuery.data as any);
      const rev = (h: number) => Number(roiT?.revenueByHour?.[h] ?? 0);
      const adx = (h: number) => Number(roiT?.imprByHour?.[h] ?? 0);
      const hasAdx = !!roiT?.imprByHour && Object.keys(roiT.imprByHour).length > 0;
      const ref: number[] = [];
      for (let h = gamSum.lastFull; h >= 0 && ref.length < 3; h--) if ((traffic.get(h) ?? 0) > 0 && (hasAdx ? adx(h) > 0 : rev(h) > 0)) ref.push(h);
      if (ref.length === 0) return null;
      const tRef = ref.reduce((a2, h) => a2 + (traffic.get(h) ?? 0), 0);
      const rRef = ref.reduce((a2, h) => a2 + rev(h), 0);
      let missingNative = 0, missingImpr = 0;
      if (hasAdx) {
        const iRef = ref.reduce((a2, h) => a2 + adx(h), 0);
        if (tRef <= 0 || iRef <= 0) return null;
        const imprPerTraffic = iRef / tRef;
        const revPerImpr = rRef / iRef;
        for (const h of gamSum.lateHours) {
          const missing = Math.max(0, (traffic.get(h) ?? 0) * imprPerTraffic - adx(h));
          missingImpr += missing;
          missingNative += missing * revPerImpr;
        }
      } else {
        // função antiga sem impressões por hora: receita por tráfego das mesmas 3 horas
        const perTraffic = tRef > 0 ? rRef / tRef : 0;
        for (const h of gamSum.lateHours) missingNative += Math.max(0, (traffic.get(h) ?? 0) * perTraffic - rev(h));
      }
      // revshare (0,935) aplicado uma única vez, aqui
      const valueBRL = toBrl(roiT, missingNative) * selectedNetFactor;
      return valueBRL > 0 ? { impressions: missingImpr, valueBRL, hours: gamSum.delay } : null;
    })();

    // ROI sem atraso: gasto e receita cortados na última hora cheia do GAM, vs ontem e 7 dias atrás
    const isTodayPreset = presetFromRange(filters.fromDate, filters.toDate) === "today";
    const noDelay = (() => {
      if (!roiHourlyEnabled || !isTodayPreset) return null;
      const cutoff = gamSum.lastFull;
      if (roiHourlyQuery.isLoading || (roiHourlyQuery.isError && !roiHourlyQuery.data)) return { state: "loading" as const };
      if (cutoff == null || cutoff < 0) return null;
      const cut = (r: any) => {
        if (!r?.ok) return null;
        const sumTo = (m: Record<string, number> | undefined) =>
          Object.entries(m ?? {}).reduce((acc, [h, v]) => (Number(h) <= cutoff ? acc + Number(v) : acc), 0);
        const spend = sumTo(r.spendByHour);
        const revenue = toBrl(r, sumTo(r.revenueByHour)) * selectedNetFactor;
        const profit = revenue - spend;
        return { spend, revenue, profit, roi: spend > 0 ? (profit / spend) * 100 : 0 };
      };
      const t = cut(roiT);
      if (!t || t.spend <= 0) return null;
      return { state: "ok" as const, cutoff, today: t, yesterday: cut(roiY), weekAgo: cut(roiW), cachedAt: (roiT as any)?._cachedAt as string | undefined };
    })();
    // "Quando entrar": gasto do Ads até agora × (receita GAM que já entrou + o que falta entrar), tudo da roi-hourly
    const projection = (() => {
      if (!gamPending) return null;
      if (roiT?.ok) {
                        // até a última hora FECHADA (hora atual fora: tem gasto e ainda não tem receita)
                        const closedTo = brtHour() - 1;
                        const all = (m: Record<string, number> | undefined) =>
                          Object.entries(m ?? {}).reduce((acc, [h, v]) => (Number(h) <= closedTo ? acc + Number(v) : acc), 0);
                        const spendAll = all(roiT.spendByHour);
                        const revAll = toBrl(roiT, all(roiT.revenueByHour)) * selectedNetFactor + gamPending.valueBRL;
        if (spendAll > 0) return { spend: spendAll, revenue: revAll, profit: revAll - spendAll, roi: ((revAll - spendAll) / spendAll) * 100 };
      }
      return totals.spend > 0
        ? { spend: totals.spend, revenue: totals.profit + totals.spend + gamPending.valueBRL, profit: totals.profit + gamPending.valueBRL, roi: ((totals.profit + gamPending.valueBRL) / totals.spend) * 100 }
        : null;
    })();
    const showPending = !!gamPending;
    const showNoDelay = !!noDelay;
    return { includesToday, gamSum, adsSum, gamPending, noDelay, projection, showPending: includesToday && showPending, showNoDelay: includesToday && showNoDelay, isTodayPreset };
  })();

  return (
    <div className="min-h-screen bg-background pb-24 md:pb-0 md:flex md:items-start">
      {/* Menu lateral (desktop): as 14 ferramentas ficam sempre à vista */}
      <aside className="hidden md:block sticky top-0 h-screen w-[256px] shrink-0 p-3">
        <div className="h-full flex flex-col gap-4 rounded-[22px] bg-card px-3.5 py-[18px] shadow-soft">
          <div className="flex items-center gap-2.5 px-1.5">
            <ZorviaMark />
            <div className="min-w-0 leading-tight">
              <p className="font-display text-[17px] font-bold truncate">ZORVIA LTDA</p>
              <p className="text-xs text-muted-foreground truncate">{data.isGuest ? "modo livre" : `logado: ${user?.email ?? "—"}`}</p>
            </div>
          </div>
          <nav aria-label="Ferramentas" className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-4">
            {[
              { title: "Análise", items: ["dashboard", "calendar", "facebook", "placements", "funnel", "countries", "creatives"] },
              { title: "Operação", items: ["automation", "scale-unlock", "rules", "retention"] },
              { title: "Sistema", items: ["integrations", "migration", "history"] },
            ].map((g) => (
              <div key={g.title} className="flex flex-col gap-0.5">
                <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[.08em] text-muted-foreground">{g.title}</p>
                {g.items.map((v) => TABS.find((t) => t.value === v)).filter(Boolean).map((t) => {
                  const Icon = t!.icon;
                  const active = activeTab === t!.value;
                  return (
                    <button
                      key={t!.value}
                      type="button"
                      onClick={() => setActiveTab(t!.value)}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "w-full flex items-center gap-[11px] rounded-xl px-3 min-h-[38px] text-[13.5px] text-left transition-colors",
                        active ? "bg-hero text-white font-semibold" : "text-foreground hover:bg-raised",
                      )}
                    >
                      <Icon className={cn("h-4 w-4 shrink-0", active && "text-lime")} />
                      <span className="truncate">{t!.label}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
          <div className="rounded-2xl bg-raised p-3.5 text-[13px] flex flex-col gap-2">
            <p className="text-xs font-semibold uppercase tracking-[.06em] text-muted-foreground">Fontes de dados</p>
            {(() => {
              const shortDate = (v?: string | null) => {
                if (!v) return "—";
                const d = String(v).slice(0, 10);
                return /^\d{4}-\d{2}-\d{2}$/.test(d) ? `até ${d.slice(8, 10)}/${d.slice(5, 7)}` : String(v);
              };
              const busy = allSites.processingCount > 0;
              return (
                <>
                  <p className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-[7px]"><span className={cn("h-[7px] w-[7px] rounded-full", busy ? "bg-warning animate-pulse" : "bg-success")} />Google Ads</span>
                    <span className="text-muted-foreground">{shortDate(adsFreshnessQuery.data ?? null)}</span>
                  </p>
                  <p className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-[7px]"><span className={cn("h-[7px] w-[7px] rounded-full", busy ? "bg-warning animate-pulse" : "bg-success")} />GAM</span>
                    <span className="text-muted-foreground">{shortDate(gamFreshnessQuery.data?.date ?? null)}</span>
                  </p>
                  <p className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-[7px]"><span className={cn("h-[7px] w-[7px] rounded-full", !fxUpdatedAt || Date.now() - Date.parse(fxUpdatedAt) > 24 * 3600_000 ? "bg-warning" : "bg-success")} />Dólar</span>
                    <span className="font-display font-semibold tabular-nums">R$ {usdBrl.toFixed(4).replace(".", ",")}</span>
                  </p>
                  {busy && <p className="text-xs text-muted-foreground">Sincronizando {allSites.processingCount} site(s)…</p>}
                </>
              );
            })()}
            <button
              type="button"
              onClick={() => void allSites.syncAll(true, range)}
              disabled={!allSites.totalCount || allSites.processingCount > 0}
              className="mt-1 h-9 w-full rounded-full bg-card text-[13px] font-semibold disabled:opacity-60"
            >
              Sincronizar todos os sites
            </button>
            {currentRole?.isSuperAdmin && (
              <Link to="/admin/users" className="flex h-9 w-full items-center justify-center gap-2 rounded-full text-[13px] font-semibold hover:bg-card">
                <UserCog className="h-4 w-4" /> Admins
              </Link>
            )}
          </div>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
      <header className="bg-background/95 backdrop-blur-sm sticky top-0 z-20 md:static md:bg-transparent md:backdrop-blur-none">
        <div className="w-full max-w-[3440px] mx-auto px-3.5 sm:px-4 lg:px-6 py-3 md:pt-5 md:pb-0 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 md:hidden">
            {/* Mobile hamburger */}
            <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
              <SheetTrigger asChild>
                <button type="button" className="hidden" aria-label="Abrir menu">
                  <Menu className="h-5 w-5" />
                </button>
              </SheetTrigger>
              <SheetContent side="bottom" className="max-h-[88vh] rounded-t-[24px] border-0 bg-card p-0 flex flex-col">
                <SheetHeader className="px-5 pt-4 pb-2 text-left">
                  <SheetTitle className="font-display text-lg font-bold">Ferramentas</SheetTitle>
                </SheetHeader>
                <nav className="flex-1 overflow-y-auto px-3 pb-2 grid grid-cols-2 gap-1.5 content-start">
                  {TABS.map((t) => {
                    const Icon = t.icon;
                    const active = activeTab === t.value;
                    return (
                      <button
                        key={t.value}
                        type="button"
                        onClick={() => { setActiveTab(t.value); setMenuOpen(false); }}
                        className={cn(
                          "w-full flex items-center gap-2.5 rounded-[14px] px-3 min-h-[50px] text-[13px] font-medium text-left transition-colors",
                          active
                            ? "bg-primary text-white font-semibold"
                            : "bg-raised text-foreground",
                        )}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{t.label}</span>
                      </button>
                    );
                  })}
                </nav>
                <div className="border-t border-border p-3 grid grid-cols-2 gap-2 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] [&>button]:rounded-full [&>a]:rounded-full">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => { void allSites.syncAll(true, range); setMenuOpen(false); }}
                    disabled={!allSites.totalCount || allSites.processingCount > 0}
                    className="w-full justify-start gap-2"
                  >
                    <RefreshCw className={allSites.processingCount > 0 ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
                    Sincronizar todos os sites
                    {allSites.processingCount > 0 && (
                      <Badge variant="secondary" className="ml-auto">
                        {allSites.processingCount}/{allSites.totalCount}
                      </Badge>
                    )}
                  </Button>
                  <Button 
                    variant="outline" 
                    size="sm" 
                    onClick={() => {
                      handleRefresh();
                      void allSites.syncAll(true, range);
                      setMenuOpen(false);
                    }} 
                    disabled={syncing || allSites.processingCount > 0} 
                    className="w-full justify-start gap-2"
                  >
                    <RefreshCw className={syncing || evaluating || allSites.processingCount > 0 ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
                    {syncing || allSites.processingCount > 0 ? "Sincronizando…" : "Atualizar"}
                  </Button>
                  <Button 
                    variant="outline" 
                    size="sm" 
                    onClick={() => {
                      void allSites.syncAll(true, range);
                      setMenuOpen(false);
                    }}
                    disabled={allSites.processingCount > 0}
                    className="w-full justify-start gap-2"
                  >
                    <RefreshCw className={allSites.processingCount > 0 ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
                    Sincronizar todos os sites
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => { insertSampleData(); setMenuOpen(false); }} className="w-full justify-start gap-2">
                    <Plus className="h-4 w-4" /> Dados de teste
                  </Button>
                  {currentRole?.isSuperAdmin && (
                    <Button variant="outline" size="sm" asChild className="w-full justify-start gap-2">
                      <Link to="/admin/users" onClick={() => setMenuOpen(false)}><UserCog className="h-4 w-4" /> Admins</Link>
                    </Button>
                  )}
                  {currentRole && (
                    <div className="pt-1 text-xs text-muted-foreground truncate">
                      {data.isGuest ? "modo livre" : user?.email ?? "—"}
                    </div>
                  )}
                </div>
              </SheetContent>
            </Sheet>

            <ZorviaMark size={36} />
            <div className="min-w-0 flex-1 leading-tight">
              <h1 className="font-display text-lg font-bold truncate">
                {activeTab === "dashboard" ? "Visão geral" : activeTabMeta.label}
              </h1>
              <p className="text-xs text-muted-foreground truncate">
                ZORVIA LTDA · {(() => {
                  const p = presetFromRange(filters.fromDate, filters.toDate);
                  return p ? (DATE_PRESETS.find((x) => x.key === p)?.label ?? "Período") : (!filters.fromDate && !filters.toDate ? "Todo o período" : "Período");
                })()}
              </p>
            </div>
            <SitePicker sites={data.sites} siteId={filters.siteId} onSite={pickSite}>
              <button type="button" aria-label="Escolher site" className="flex h-10 max-w-[140px] items-center gap-1.5 rounded-full bg-card pl-3.5 pr-3 text-[13px] font-semibold shadow-soft">
                <span className="truncate">{selectedSite?.name ?? "Todos"}</span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              </button>
            </SitePicker>

            {/* Celular: atualizar gastos */}
            <Button
              variant="outline"
              size="icon"
              aria-label="Atualizar gastos"
              className="md:hidden h-10 w-10 shrink-0 rounded-full border-0 bg-hero text-lime hover:bg-hero/90"
              onClick={() => {
                handleRefresh();
                void allSites.syncAll(true, range);
              }}
              disabled={syncing || allSites.processingCount > 0}
            >
              <RefreshCw className={syncing || evaluating || allSites.processingCount > 0 ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
            </Button>
          </div>
          {/* Desktop: topo do canvas (resumo, site, período, Atualizar Gastos) */}
          <div className="hidden md:block w-full">
            <TopBar
              summary={(() => {
                const p = presetFromRange(filters.fromDate, filters.toDate);
                const label = p === "today" ? "hoje" : p === "yesterday" ? "ontem" : "no período";
                // Hoje: topo com o atraso corrigido (igual ao cartão Resultado) e o "sem atraso" entre parênteses.
                const adj = hourly.isTodayPreset && hourly.noDelay?.state === "ok" ? { ...hourly.noDelay.today, cutoff: hourly.noDelay.cutoff } : null;
                // Hoje: um número só, o ROI SEM ATRASO (gasto e receita cortados na mesma hora fechada do GAM).
                if (adj) {
                  return {
                    label: `hoje até ${String((adj.cutoff + 1) % 24).padStart(2, "0")}h`,
                    revenue: fmtCurrency(adj.revenue),
                    spend: fmtCurrency(adj.spend),
                    roi: `sem atraso ${fmtPercent(adj.roi)} · com atraso ${fmtPercent(totals.roi)}`,
                    roiValue: adj.roi,
                  };
                }
                return {
                  label,
                  revenue: fmtCurrency(realGamRevenueNetBrl > 0 ? realGamRevenueNetBrl : totals.profit + totals.spend),
                  spend: fmtCurrency(totals.spend),
                  roi: fmtPercent(totals.roi),
                  roiValue: totals.roi,
                };
              })()}
              sites={data.sites}
              siteId={filters.siteId}
              onSite={pickSite}
              activePreset={presetFromRange(filters.fromDate, filters.toDate)}
              onPreset={pickPreset}
              onRefresh={() => {
                handleRefresh();
                void allSites.syncAll(true, range);
              }}
              busy={syncing || allSites.processingCount > 0}
              busyCount={allSites.processingCount}
            />
          </div>
        </div>
      </header>


      <main className="w-full max-w-[3440px] mx-auto px-3.5 sm:px-4 lg:px-6 py-2 md:py-5 space-y-4 md:space-y-6 pb-[calc(env(safe-area-inset-bottom)+104px)] md:pb-8">
        {activeTab !== "dashboard" && (
          <h1 className="hidden md:block font-display text-[34px] font-bold tracking-tight leading-tight">{activeTabMeta.label}</h1>
        )}
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          {/* Abas: no desktop o menu lateral faz esse papel; no celular, o menu do hambúrguer */}
          <div className="hidden">
          <TabsList className="w-max md:w-auto flex-nowrap">
            {TABS.map((t) => {
              const Icon = t.icon;
              return (
                <TabsTrigger key={t.value} value={t.value} className="gap-1.5">
                  <Icon className="h-3.5 w-3.5" /> {t.label}
                </TabsTrigger>
              );
            })}
          </TabsList>
          </div>

          <TabsContent value="dashboard" className="space-y-3.5 md:space-y-[18px] mt-1 md:mt-2">
            <DashboardErrorBoundary tabName="Dashboard">
            {(() => {
              const now = Date.now();
              const fmtHour = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
              const fmtFresh = (iso: string | null) => {
                if (!iso) return "—";
                const d = new Date(iso);
                return d.toDateString() === new Date().toDateString()
                  ? `hoje ${fmtHour(iso)}`
                  : d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
              };
              const br = (d: string) => d.slice(0, 10).split("-").reverse().join("/");
              const periodText = !filters.fromDate && !filters.toDate
                ? "Todo o período"
                : filters.fromDate && (!filters.toDate || filters.toDate === filters.fromDate)
                  ? br(filters.fromDate)
                  : `${filters.fromDate ? br(filters.fromDate) : "início"} a ${filters.toDate ? br(filters.toDate) : "hoje"}`;
              const adsAt = adsFreshnessQuery.data ?? null;
              const gamInfo = gamFreshnessQuery.data;
              const gamDate = gamInfo?.date ? String(gamInfo.date).slice(0, 10) : null;
              // Frescor: âmbar quando atrasado (Ads > 60 min, GAM anterior a ontem, dólar > 24 h)
              const adsLate = !adsAt || now - Date.parse(adsAt) > 60 * 60_000;
              const gamLate = !gamDate || gamDate < brtDaysAgo(1);
              const fxLate = !fxUpdatedAt || now - Date.parse(fxUpdatedAt) > 24 * 3600_000;
              const busy = allSites.processingCount > 0;
              const dot = (late: boolean) => (
                <span aria-hidden="true" className={cn("h-2 w-2 shrink-0 rounded-full", late ? "bg-warning" : "bg-success")} />
              );
              const item = "inline-flex items-center gap-1.5 whitespace-nowrap";
              const ctl = "inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-card px-3.5 text-xs font-semibold hover:bg-raised";
              return (
                <>
                  <div className="md:hidden">
                    <PeriodPills scroll active={presetFromRange(filters.fromDate, filters.toDate)} onPick={pickPreset} />
                  </div>

                  <div className="hidden md:flex md:flex-wrap md:items-baseline md:gap-x-3">
                    <h2 className="font-display text-[28px] font-bold tracking-tight leading-tight">Visão geral</h2>
                    <p className="text-[13px] text-muted-foreground">
                      {selectedSite?.name ?? "Todos os sites"} · {periodText}
                    </p>
                  </div>

                  {/* Linha de status (frescor dos dados) + ajustes */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
                    <span className={item} title={adsAt ? `Google Ads sincronizado em ${new Date(adsAt).toLocaleString("pt-BR")}` : "Sem registro de sincronização do Google Ads"}>
                      {dot(adsLate)} Ads {adsAt ? fmtFresh(adsAt) : "—"}
                    </span>
                    <span className={item} title={gamInfo?.label ?? undefined}>
                      {dot(gamLate)} GAM até {gamDate ? br(gamDate).slice(0, 5) : "—"}
                    </span>
                    <span className={item} title={fxSource ? `Fonte: ${fxSource}${fxUpdatedAt ? ` · ${fmtFresh(fxUpdatedAt)}` : ""}` : undefined}>
                      {dot(fxLate)} US$ 1 = R$ {usdBrl.toFixed(4).replace(".", ",")} hoje
                      {!periodFx.onlyToday && ` · câmbio de cada dia (média R$ ${periodFx.avg.toFixed(4).replace(".", ",")})`}
                    </span>
                    <span className={cn(item, "hidden sm:inline-flex")}>GAM líquido −{revSharePctLabel} · {isBrlSite ? "BRL nativo" : "USD nativo"}</span>
                    {busy && (
                      <span className={cn(item, "font-semibold text-foreground")}>
                        <RefreshCw className="h-3 w-3 animate-spin" /> Sincronizando {allSites.processingCount} site(s)
                      </span>
                    )}
                    {presetFromRange(filters.fromDate, filters.toDate) === "today" && gamLate && (
                      <span className="inline-flex items-center rounded-full bg-warning-soft px-2.5 py-1 font-semibold text-warning">
                        Receita de hoje incompleta: GAM atrasa algumas horas
                      </span>
                    )}
                    <span className="ml-auto flex items-center gap-1.5">
                      <button type="button" aria-expanded={showFilters} className={ctl} onClick={() => setShowFilters((v) => !v)}>
                        <SlidersHorizontal className="h-3.5 w-3.5" /> Filtros
                      </button>
                      <Popover>
                        <PopoverTrigger asChild>
                          <button type="button" className={ctl} aria-label="Ajustes do painel">
                            <Settings className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Ajustes</span>
                          </button>
                        </PopoverTrigger>
                        <PopoverContent align="end" className="w-64 rounded-2xl p-1.5">
                          {[
                            { label: showRevShare ? "Esconder revshare por site" : "Revshare por site", go: () => setShowRevShare((v) => !v) },
                            {
                              label: "Atualizar cotação do dólar",
                              go: async () => {
                                try { await supabase.functions.invoke("fx-sync"); } catch { /* segue com a taxa atual */ }
                                fxQuery.refetch();
                              },
                            },
                            { label: "Sincronizar todos os sites", go: () => void allSites.syncAll(true, range) },
                            { label: showDebug ? "Esconder debug" : "Mostrar debug", go: () => setShowDebug((v) => !v) },
                          ].map((o) => (
                            <button key={o.label} type="button" onClick={o.go} className="flex min-h-10 w-full items-center rounded-xl px-3 text-left text-sm hover:bg-raised">
                              {o.label}
                            </button>
                          ))}
                        </PopoverContent>
                      </Popover>
                    </span>
                  </div>

                  {(() => {
                    if (!hourly.includesToday) return null;
                    const { gamSum, adsSum, gamPending, noDelay, projection, showPending, showNoDelay } = hourly;
                    return (
                      <div className={cn("grid grid-cols-1 gap-3 lg:gap-5", (showPending || showNoDelay) && "lg:grid-cols-3", showPending && showNoDelay && "lg:grid-cols-4")}>
                        <div className={cn("min-w-0", (showPending || showNoDelay) && "lg:col-span-2")}>
                          <LastHourStrip
                            siteSelected={filters.siteId !== "all"}
                            gam={{ name: "Ad Manager (GAM)", summary: gamSum, loading: gamLastHourQuery.isLoading && filters.siteId !== "all", error: gamLastHourQuery.isError }}
                            ads={{ name: "Google Ads", summary: adsSum, loading: adsLastHourQuery.isLoading && filters.siteId !== "all", error: adsLastHourQuery.isError }}
                          />
                        </div>
                        {noDelay?.state === "ok" && (
                          <RoiNoDelayCard cutoffHour={noDelay.cutoff} today={noDelay.today} yesterday={noDelay.yesterday} weekAgo={noDelay.weekAgo} cachedAt={noDelay.cachedAt} />
                        )}
                        {noDelay?.state === "loading" && (
                          <section className="flex h-full min-h-[150px] flex-col justify-center gap-1 rounded-[18px] border border-border bg-card p-4 md:rounded-[22px] md:p-5">
                            <span className="text-[13px] font-bold">ROI sem atraso</span>
                            <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><RefreshCw className="h-3 w-3 animate-spin" /> {roiHourlyQuery.failureCount > 0 ? "o GAM está ocupado, tentando de novo…" : "calculando gasto e receita por hora…"}</span>
                          </section>
                        )}
                        {showPending && (
                          <PendingCard
                            pending={gamPending!}
                            projection={projection}
                            basis="Estimativa: cliques do Google Ads das horas atrasadas × impressões e receita por impressão das últimas 3 horas fechadas (líquida)."
                            projectionLabel={`Até ${String(brtHour()).padStart(2, "0")}h (horas fechadas), quando entrar`}
                          />
                        )}
                      </div>
                    );
                  })()}

                  <div className={cn(!showFilters && "hidden")}>
                    <FilterBar
                      filters={filters}
                      onChange={handleFilterChange}
                      googleAccounts={data.googleAccounts}
                      sites={data.sites}
                      campaigns={data.campaigns}
                      links={data.links}
                    />
                  </div>
                </>
              );
            })()}

            {showRevShare && <SiteRevShareEditor sites={data.sites} defaultPct={defaultRevSharePct} onSaved={data.refresh} />}

            {showDebug && (
              <div className="rounded-lg border border-dashed border-border bg-muted/30 p-4 text-xs font-mono space-y-1">
                <div>gross_revenue_usd: <b>{grossRevenueUsd.toFixed(6)}</b></div>
                <div>real_gam_gross : <b>{realGamRevenueGrossDisplay.toFixed(6)}</b></div>
                <div>real_gam_net   : <b>{realGamRevenueNetDisplay.toFixed(6)}</b> (bruto −{revSharePctLabel})</div>
                <div>net_revenue_usd  : <b>{totals.revenue.toFixed(6)}</b></div>
                <div>gross_profit_brl : <b>{grossProfitBrl.toFixed(2)}</b></div>
                <div>net_profit_brl   : <b>{totals.profit.toFixed(2)}</b></div>
                <div>spend_brl        : <b>{totals.spend.toFixed(2)}</b></div>
                <div>roi              : <b>{totals.roi.toFixed(2)}%</b> · roas <b>{totals.roas.toFixed(2)}x</b></div>
                <div>fx_usd_brl       : <b>{usdBrl.toFixed(4)}</b> · site_currency: <b>{selectedSite?.gam_currency ?? "—"}</b> · override: <b>{String((selectedSite as any)?.gam_currency_override ?? false)}</b></div>
                <div>campaigns: {engine?.aggregates.length ?? 0} · metrics rows: {filtered.metrics.length} · placements: {filtered.placements.length}</div>
              </div>
            )}

            {filters.siteId !== "all" && (
              <SiteSyncBanner siteId={filters.siteId} siteName={selectedSite?.name} />
            )}

            {/* Resultado (lucro + ROI) em destaque; Receita e Gasto brancos */}
            <section className="space-y-4">
              {(() => {
                const preset = presetFromRange(filters.fromDate, filters.toDate);
                const periodTag = preset ? (DATE_PRESETS.find((p) => p.key === preset)?.label ?? "Período") : "Todo o período";
                // Só compara com a média de 7 dias quando o dia escolhido já fechou (Ontem).
                // "Hoje" ainda está pela metade e sempre pareceria queda.
                const singleDay = preset === "yesterday";
                const revenueBrl = totals.profit + totals.spend;
                const pctTag = (cur: number, base7: number) => {
                  if (!singleDay || !day7.has) return null;
                  const avg = base7 / 7;
                  if (!avg) return null;
                  const d = ((cur - avg) / Math.abs(avg)) * 100;
                  return { text: `${d >= 0 ? "↑" : "↓"} ${Math.abs(d).toFixed(0)}% vs média 7d`, tone: "neutral" as const };
                };
                const money = (st: { has: boolean }, v: number) => (st.has ? fmtBRLShort(v) : "—");
                const roiDiff = singleDay && day7.has ? totals.roi - day7.roi : null;
                const hasData = totals.spend > 0 || revenueBrl > 0;
                // Hoje: o atraso do GAM entra no cálculo (receita que já entrou + estimativa do que falta entrar,
                // gasto até a última hora fechada), igual ao cartão "Falta entrar no GAM".
                const adj = hourly.isTodayPreset && hourly.noDelay?.state === "ok" ? { ...hourly.noDelay.today, cutoff: hourly.noDelay.cutoff } : null;
                const hh = (h: number) => `${String(((h % 24) + 24) % 24).padStart(2, "0")}h`;
                return (
                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-5">
                    <ResultHero
                      className="col-span-2"
                      period={hourly.isTodayPreset ? (adj ? `Hoje · sem atraso (0h–${hh(adj.cutoff + 1)})` : "Hoje · com atraso") : periodTag}
                      note={adj
                        ? `Gasto e receita cortados na mesma hora (última hora cheia do GAM). Com atraso (receita até ${hh(adj.cutoff + 1)}, gasto até agora): ROI ${totals.roi.toFixed(1).replace(".", ",")}%${hourly.projection ? ` · quando entrar tudo ≈ ${hourly.projection.roi.toFixed(1).replace(".", ",")}%` : ""}.`
                        : hourly.isTodayPreset && hourly.gamSum.lastFull != null
                          ? `Receita do GAM até ${hh(hourly.gamSum.lastFull + 1)}, gasto até agora (o ROI sem atraso está no cartão de cima)`
                          : null}
                      roi={adj ? adj.roi : totals.roi}
                      profit={adj ? adj.profit : totals.profit}
                      revenue={adj ? adj.revenue : revenueBrl}
                      spend={adj ? adj.spend : totals.spend}
                      hasData={hasData}
                      tag={roiDiff != null ? `${roiDiff >= 0 ? "▲" : "▼"} ${Math.abs(roiDiff).toFixed(1).replace(".", ",")} p.p. vs média 7d` : `ROAS ${(adj && adj.spend > 0 ? adj.revenue / adj.spend : totals.roas).toFixed(2).replace(".", ",")}x`}
                      title={
                        realGamRevenueNetDisplay > 0
                          ? `GAM líquido (bruto ${fmtRevenue(realGamRevenueGrossDisplay)} −${revSharePctLabel}) · atribuído ${fmtRevenue(attributedRevenueNetDisplay)} (${attributionPct.toFixed(0)}%) · push ${fmtRevenue(extraPushDisplay)} · outras ${fmtRevenue(extraOtherDisplay)}`
                          : "Sem receita do GAM no período (pode levar algumas horas)"
                      }
                      lines={[
                        { l: "Ontem", ...dayYesterday },
                        { l: "7 dias", ...day7 },
                        { l: "30 dias", ...day30 },
                      ]}
                    />
                    <KpiCard
                      icon={DollarSign}
                      spark={sparks.revenue}
                      sparkTone="green"
                      label="Receita"
                      src={isBrlSite ? "Ad Manager · líquida" : `Ad Manager · líquida · ${fmtUSD(realGamRevenueNetDisplay > 0 ? realGamRevenueNetDisplay : attributedRevenueNetDisplay)}`}
                      value={fmtBRLShort(revenueBrl)}
                      tag={pctTag(revenueBrl, day7.revenue)}
                      lines={[
                        { l: "Ontem", v: money(dayYesterday, dayYesterday.revenue) },
                        { l: "7 dias", v: money(day7, day7.revenue) },
                        { l: "30 dias", v: money(day30, day30.revenue) },
                      ]}
                    />
                    <KpiCard
                      icon={Wallet}
                      spark={sparks.spend}
                      sparkTone="slate"
                      label="Gasto"
                      src={`Google Ads · ${engine?.aggregates.length ?? 0} campanha(s)`}
                      value={fmtBRLShort(totals.spend)}
                      tag={pctTag(totals.spend, day7.spend)}
                      lines={[
                        { l: "Ontem", v: money(dayYesterday, dayYesterday.spend) },
                        { l: "7 dias", v: money(day7, day7.spend) },
                        { l: "30 dias", v: money(day30, day30.spend) },
                      ]}
                    />
                  </div>
                );
              })()}

              {filters.siteId !== "all" && linkedAccountIdsForSelectedSite.length === 0 && (
                <div className="p-4 rounded-2xl border border-warning/30 bg-warning-soft">
                  <div className="flex items-center gap-3 text-warning">
                    <Plug className="h-5 w-5" />
                    <div className="space-y-1">
                      <p className="text-sm font-semibold">Configuração Pendente</p>
                      <p className="text-xs opacity-90">
                        Este site ({selectedSite?.name}) não tem nenhuma conta Google Ads vinculada. 
                        Os gastos aparecerão como R$ 0,00 até que você faça o mapeamento na aba 
                        <button 
                          onClick={() => setActiveTab("integrations")} 
                          className="underline font-bold ml-1 hover:opacity-80"
                        >
                          Integrações
                        </button>.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Indicadores do Ad Manager / Ads, cada um com minigráfico de 14 dias */}
            {(() => {
              // variação: período escolhido vs o período anterior de mesmo tamanho (ex.: Hoje vs Ontem,
              // 7 dias vs os 7 dias antes). Métricas de soma (impressões) não comparam quando o período inclui hoje.
              const dayList = (from: string, to: string) => {
                const out: string[] = [];
                for (let t = Date.parse(`${from}T12:00:00Z`); t <= Date.parse(`${to}T12:00:00Z`); t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10));
                return out;
              };
              const curTo = range.to < brtToday ? range.to : brtToday;
              const curDays = dayList(range.from, curTo);
              const n = curDays.length;
              const prevTo = new Date(Date.parse(`${range.from}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
              const prevFrom = new Date(Date.parse(`${prevTo}T12:00:00Z`) - (n - 1) * 86_400_000).toISOString().slice(0, 10);
              const prevDays = dayList(prevFrom, prevTo);
              const agg = (days: string[]) => days.reduce((acc, d) => {
                const v = dailySeries.get(d);
                if (v) { acc.gross += v.grossBrl; acc.impr += v.impressions; acc.spend += v.spend; acc.clicks += v.clicks; acc.view += v.viewable; acc.meas += v.measurable; }
                return acc;
              }, { gross: 0, impr: 0, spend: 0, clicks: 0, view: 0, meas: 0 });
              const cur = agg(curDays), prev = agg(prevDays);
              const vsLabel = n === 1 ? (curTo === brtToday ? "vs ontem" : "vs dia anterior") : `vs ${n} dias antes`;
              const includesToday = range.to >= brtToday;
              // Hoje: compara com ontem até a mesma hora (gasto/cliques até a última hora fechada do Ads,
              // receita/impressões até a última hora cheia do GAM)
              const sameHour = (() => {
                if (!hourly.isTodayPreset) return null;
                const [rt, ry] = roiHourlyQuery.data ?? [];
                const cutGam = hourly.gamSum.lastFull;
                const cutAds = brtHour() - 1;
                const upTo = (m: Record<string, number> | undefined, cut: number | null) =>
                  cut == null ? 0 : Object.entries(m ?? {}).reduce((acc, [h, v]) => (Number(h) <= cut ? acc + Number(v) : acc), 0);
                const hoursUpTo = (d: any, key: "impressions" | "clicks", cut: number | null) =>
                  cut == null ? 0 : ((d?.hours ?? []) as any[]).reduce((acc, x) => (Number(x.hour) <= cut ? acc + (Number(x[key]) || 0) : acc), 0);
                const ecpm = (r: any) => { const i = upTo(r?.imprByHour, cutGam); return i > 0 ? (upTo(r?.revenueByHour, cutGam) / i) * 1000 : 0; };
                const cpc = (r: any, ads: any) => { const c = hoursUpTo(ads, "clicks", cutAds); return c > 0 ? upTo(r?.spendByHour, cutAds) / c : 0; };
                return {
                  label: `vs ontem até ${String((Math.max(cutGam ?? 0, 0) + 1) % 24).padStart(2, "0")}h`,
                  labelAds: `vs ontem até ${String(brtHour()).padStart(2, "0")}h`,
                  ecpm: [ecpm(rt), ecpm(ry)] as const,
                  cpc: [cpc(rt, adsLastHourQuery.data), cpc(ry, adsYesterdayQuery.data)] as const,
                  impr: [hoursUpTo(gamLastHourQuery.data, "impressions", cutGam), hoursUpTo(gamYesterdayQuery.data, "impressions", cutGam)] as const,
                };
              })();
              const delta = (c: number, p: number, higherIsBetter = true, isSum = false, label = vsLabel) => {
                if (!c || !p) return null;
                if (isSum && includesToday && !sameHour) return null;
                const vsLabel = label;
                const d = ((c - p) / p) * 100;
                if (Math.abs(d) < 0.5) return { text: `estável ${vsLabel}`, tone: "neutral" as const };
                const good = higherIsBetter ? d > 0 : d < 0;
                // seta e sinal mostram o que aconteceu (subiu/caiu); a cor diz se foi bom ou ruim
                return { text: `${d > 0 ? "↑ +" : "↓ \u2212"}${Math.abs(d).toFixed(0)}% ${vsLabel}`, tone: (good ? "pos" : "neg") as "pos" | "neg" };
              };
              const ecpmOf = (x: typeof cur) => (x.impr > 0 ? (x.gross / x.impr) * 1000 : 0);
              const cpcOf = (x: typeof cur) => (x.clicks > 0 ? x.spend / x.clicks : 0);
              const viewOf = (x: typeof cur) => (x.meas > 0 ? (x.view / x.meas) * 100 : 0);
              const sm = siteMetricsQuery.data;
              const cpc = periodClicks > 0 ? totals.spend / periodClicks : 0;
              return (
                <section className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-5">
                  <StatCard
                    icon={Gauge}
                    tone="lime"
                    label="eCPM"
                    value={sm ? (sm.currency === "BRL" ? fmtCurrency(sm.ecpmNative) : fmtUSD(sm.ecpmNative)) : "—"}
                    sub={sm ? (sm.currency === "BRL" ? "por mil impressões" : `≈ ${fmtCurrency(sm.ecpmNative * usdBrl)} por mil`) : "sem dado no período"}
                    spark={sparks.ecpm}
                    delta={sameHour ? delta(sameHour.ecpm[0], sameHour.ecpm[1], true, false, sameHour.label) : delta(ecpmOf(cur), ecpmOf(prev))}
                  />
                  <StatCard
                    icon={Eye}
                    tone="green"
                    label="Impressões"
                    value={sm ? sm.impressions.toLocaleString("pt-BR") : "—"}
                    sub="GAM · no período"
                    spark={sparks.impressions}
                    delta={sameHour ? delta(sameHour.impr[0], sameHour.impr[1], true, true, sameHour.label) : delta(cur.impr, prev.impr, true, true)}
                  />
                  <StatCard
                    icon={MousePointerClick}
                    tone="slate"
                    label="CPC médio"
                    value={cpc > 0 ? fmtCurrency(cpc) : "—"}
                    sub={periodClicks > 0 ? `${periodClicks.toLocaleString("pt-BR")} cliques` : "sem cliques no período"}
                    spark={sparks.cpc}
                    delta={sameHour ? delta(sameHour.cpc[0], sameHour.cpc[1], false, false, sameHour.labelAds) : delta(cpcOf(cur), cpcOf(prev), false)}
                  />
                  <StatCard
                    icon={ScanEye}
                    tone="amber"
                    label="Viewability"
                    value={sm ? `${sm.viewability.toFixed(1).replace(".", ",")}%` : "—"}
                    sub="GAM · Active View"
                    spark={sparks.viewability}
                    delta={sameHour ? null : delta(viewOf(cur), viewOf(prev))}
                  />
                </section>
              );
            })()}

            {/* Gráfico + Alertas lado a lado */}
            <section className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:gap-5">
              <div className="min-w-0 lg:col-span-8">
                <DinamicaChart days={dinamicaDays} />
              </div>
              <div id="alertas" className="min-w-0 scroll-mt-20 lg:col-span-4">
                <AlertsPanel alerts={data.alerts} onAcknowledge={handleAcknowledge} />
              </div>
            </section>

            {/* Tabela de campanhas */}
            <section id="campanhas" aria-label="Campanhas" className="scroll-mt-20 rounded-[22px] border border-border bg-card pt-5 overflow-hidden">
              <div className="flex flex-wrap items-center gap-3 px-5 pb-3.5 md:px-[22px]">
                <h2 className="font-display text-xl font-bold">
                  Campanhas
                </h2>
                <span className="text-xs text-muted-foreground">
                  {engine?.aggregates.length ?? 0} resultado(s)
                </span>
              </div>
              <CampaignsTable
                campaigns={engine?.aggregates ?? []}
                campaignGamMetrics={campaignGamMetricsQuery.data}
                siteEcpmByAccount={siteEcpmByAccount}
                campaignMatchRates={campaignMatchRateQuery.data}
                campaignBestMatches={campaignBestMatchQuery.data}
                downAccountIds={downAccountIds}
                onPause={onPauseCampaign}
                onBoost={onBoostCampaign}
                onRefresh={data.refresh}
                dateRange={tableDateRange}
                siteId={filters.siteId}
                isIntraday={false}
              />
            </section>

            {/* Cortar agora / Escalar / placements */}
            <section className="grid grid-cols-1 gap-3 lg:grid-cols-3 lg:gap-5">
              <CampaignsRanking campaigns={engine?.aggregates ?? []} variant="worst" />
              <CampaignsRanking campaigns={engine?.aggregates ?? []} variant="best" />
              <PlacementsRanking placements={engine?.placementAggregates ?? []} />
            </section>

            {/* Visão por segmento */}
            <section aria-label="Análise por segmento" className="rounded-[22px] border border-border bg-card pt-5 overflow-hidden">
              <h2 className="px-5 pb-3 font-display text-xl font-bold md:px-[22px]">
                Análise por segmento
              </h2>
              <SegmentTabs
                aggregates={engine?.aggregates ?? []}
                placements={engine?.placementAggregates ?? []}
                metrics={filtered.metrics}
                rawPlacements={filtered.placements}
                googleAccounts={data.googleAccounts}
                sites={data.sites}
                links={data.links}
                campaignSite={data.campaignSite}
              />
            </section>
            </DashboardErrorBoundary>
          </TabsContent>

          <TabsContent value="calendar" className="mt-6">
            <DashboardErrorBoundary tabName="Calendário"><Suspense fallback={<TabLoading />}>
              <FinancialCalendarTab />
            </Suspense></DashboardErrorBoundary>
          </TabsContent>

          <TabsContent value="integrations" className="mt-6">
            <DashboardErrorBoundary tabName="Integrações"><Suspense fallback={<TabLoading />}>
              <IntegrationsPanel
                googleAccounts={data.googleAccounts}
                gamAccounts={data.gamAccounts}
          sites={data.sites}
          links={data.links}
          isGuest={data.isGuest}
          onAddGoogleAccount={data.addGoogleAccount}
          onArchiveGoogleAccount={data.archiveGoogleAccount}
          onRemoveGoogleAccount={data.removeGoogleAccount}
          onAddGamAccount={data.addGamAccount}
                onRemoveGamAccount={data.removeGamAccount}
                onAddSite={data.addSite}
                onRemoveSite={data.removeSite}
                onAddLink={data.addLink}
                onRemoveLink={data.removeLink}
                onRefresh={data.refresh}
              />
            </Suspense></DashboardErrorBoundary>
          </TabsContent>

          <TabsContent value="placements" className="mt-6">
            <DashboardErrorBoundary tabName="Placements"><Suspense fallback={<TabLoading />}>
              <PlacementsTab
                campaigns={data.campaigns}
                googleAccounts={data.googleAccounts}
                fxUsdBrl={usdBrl}
              />
            </Suspense></DashboardErrorBoundary>
          </TabsContent>

          <TabsContent value="funnel" className="mt-6 space-y-6">
            <DashboardErrorBoundary tabName="Funil"><Suspense fallback={<TabLoading />}>
              <SmartFunnelPanel />
              <PlacementFunnelTab fxUsdBrl={usdBrl} />
            </Suspense></DashboardErrorBoundary>
          </TabsContent>

          <TabsContent value="facebook" className="mt-6">
            <DashboardErrorBoundary tabName="Facebook"><Suspense fallback={<TabLoading />}>
              <FacebookTab fxUsdBrl={usdBrl} siteId={filters.siteId} />
            </Suspense></DashboardErrorBoundary>
          </TabsContent>

          <TabsContent value="countries" className="mt-6">
            <DashboardErrorBoundary tabName="Países"><Suspense fallback={<TabLoading />}>
              <CountriesTab fxUsdBrl={usdBrl} />
            </Suspense></DashboardErrorBoundary>
          </TabsContent>

          <TabsContent value="creatives" className="mt-6">
            <DashboardErrorBoundary tabName="Criativos"><Suspense fallback={<TabLoading />}>
              <CreativesTab fxUsdBrl={usdBrl} />
            </Suspense></DashboardErrorBoundary>
          </TabsContent>

          <TabsContent value="retention" className="mt-6">
            <DashboardErrorBoundary tabName="Retenção / Push"><Suspense fallback={<TabLoading />}>
              <RetentionTab campaigns={data.campaigns} />
            </Suspense></DashboardErrorBoundary>
          </TabsContent>

          <TabsContent value="automation" className="mt-6">
            <DashboardErrorBoundary tabName="Automação"><Suspense fallback={<TabLoading />}>
              <AutomationTab />
            </Suspense></DashboardErrorBoundary>
          </TabsContent>

          <TabsContent value="scale-unlock" className="mt-6">
            <DashboardErrorBoundary tabName="Destravar Escala"><Suspense fallback={<TabLoading />}>
              <ScaleUnlockTab />
            </Suspense></DashboardErrorBoundary>
          </TabsContent>

          <TabsContent value="migration" className="mt-6">
            <DashboardErrorBoundary tabName="Migração"><Suspense fallback={<TabLoading />}>
              <MigrationTab />
            </Suspense></DashboardErrorBoundary>
          </TabsContent>

          <TabsContent value="rules" className="mt-6">
            <DashboardErrorBoundary tabName="Regras"><Suspense fallback={<TabLoading />}>
              <RulesPanel rules={data.rules} onSave={data.saveRules} />
            </Suspense></DashboardErrorBoundary>
          </TabsContent>

          <TabsContent value="history" className="mt-6">
            <DashboardErrorBoundary tabName="Histórico"><Suspense fallback={<TabLoading />}>
              <HistoryTab />
            </Suspense></DashboardErrorBoundary>
          </TabsContent>
        </Tabs>
      </main>

      {/* Mobile Sticky Update Bar */}
      <nav aria-label="Navegação" className="fixed left-3 right-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-[60] md:hidden grid grid-cols-4 gap-1 rounded-[22px] bg-hero p-1.5 h-[64px] shadow-lifted">
        {([
          { key: "inicio", label: "Início", icon: LayoutDashboard, on: activeTab === "dashboard" && !menuOpen, go: () => { setActiveTab("dashboard"); window.scrollTo({ top: 0, behavior: "smooth" }); } },
          { key: "campanhas", label: "Campanhas", icon: ListOrdered, on: false, go: () => goToSection("campanhas") },
          { key: "alertas", label: "Alertas", icon: Bell, on: false, go: () => goToSection("alertas"), badge: data.alerts.filter((x) => !x.acknowledged).length },
          { key: "ferramentas", label: "Mais", icon: LayoutGrid, on: menuOpen || activeTab !== "dashboard", go: () => setMenuOpen(true) },
        ] as Array<{ key: string; label: string; icon: typeof BarChart3; on: boolean; go: () => void; badge?: number }>).map((b) => {
          const Icon = b.icon;
          return (
            <button
              key={b.key}
              type="button"
              onClick={b.go}
              aria-current={b.key === "inicio" && b.on ? "page" : undefined}
              aria-label={b.badge ? `${b.label}, ${b.badge} abertos` : b.label}
              className={cn(
                "relative flex flex-col items-center justify-center gap-0.5 rounded-[16px] text-xs font-semibold transition-colors",
                b.on ? "bg-lime text-hero" : "text-white/75",
              )}
            >
              <Icon className="h-5 w-5" />
              <span>{b.label}</span>
              {!!b.badge && b.badge > 0 && (
                <span className="absolute right-[18%] top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1 text-xs font-bold text-white">
                  {b.badge > 99 ? "99+" : b.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>
      </div>
    </div>
  );
};

export default Index;
