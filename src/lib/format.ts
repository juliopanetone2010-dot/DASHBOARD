// Convenção de moedas no app:
// - Spend (Google Ads) é armazenado em BRL nativo
// - Revenue (GAM) é armazenado em USD nativo
// - Profit/ROI/ROAS já são calculados convertendo revenue USD→BRL no backend
// Sinal de menos tipográfico (U+2212): o hífen some nas fontes de número.
const minus = (txt: string) => txt.replace("-", "−");

export const fmtBRL = (v: number) =>
  minus(new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 2,
  }).format(v ?? 0));

/** Resumo: sem centavos a partir de R$ 1.000 ("R$ 179.340"). */
export const fmtBRLShort = (v: number) =>
  Math.abs(v ?? 0) >= 1000
    ? minus(new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(v ?? 0))
    : fmtBRL(v);

export const fmtUSD = (v: number) =>
  minus(new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: Math.abs(v ?? 0) > 0 && Math.abs(v ?? 0) < 0.01 ? 6 : 2,
    maximumFractionDigits: Math.abs(v ?? 0) > 0 && Math.abs(v ?? 0) < 0.01 ? 6 : 2,
  }).format(v ?? 0));

// Alias retrocompat: gasto/lucro padrão em BRL
export const fmtCurrency = fmtBRL;

// pt-BR: vírgula decimal, 1 casa, sinal explícito ("+7,1%" / "-33,6%")
export const fmtPercent = (v: number) => {
  const n = Number.isFinite(v) ? v : 0;
  const abs = Math.abs(n).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return `${n >= 0 ? "+" : "−"}${abs}%`;
};

/** "[ROBUX] [MALASIA] [EN] [LP FERRAMENTA] [OFFERWALL]" → { title: "Robux · Malasia", tags: "EN / LP FERRAMENTA / OFFERWALL" } */
export const splitCampaignName = (name: string): { title: string; tags: string } => {
  const parts = [...String(name ?? "").matchAll(/\[([^\]]+)\]/g)].map((m) => m[1].trim()).filter(Boolean);
  if (parts.length < 2) return { title: name, tags: "" };
  const cap = (w: string) => w.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
  const rest = String(name).replace(/\[[^\]]+\]/g, "").trim();
  return { title: `${cap(parts[0])} · ${cap(parts[1])}`, tags: [...parts.slice(2), rest].filter(Boolean).join(" / ") };
};

export const fmtNumber = (v: number) =>
  new Intl.NumberFormat("pt-BR").format(v ?? 0);

export const fmtDecimal = (v: number, digits = 2) =>
  new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(v ?? 0);
