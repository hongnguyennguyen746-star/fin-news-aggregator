import type { ClusterRecord } from "./db";

export type MacroTabId = "rates" | "inflation" | "credit" | "trade";

export interface MacroTabDef {
  id: MacroTabId;
  vi: string;
  en: string;
  storylineSlugs: string[];
}

export const MACRO_TABS: MacroTabDef[] = [
  {
    id: "rates",
    vi: "Lãi suất",
    en: "Rates",
    storylineSlugs: ["vn-monetary-policy"],
  },
  {
    id: "inflation",
    vi: "Lạm phát",
    en: "Inflation",
    storylineSlugs: ["vn-inflation-cpi"],
  },
  {
    id: "credit",
    vi: "Tín dụng",
    en: "Credit",
    storylineSlugs: ["vn-credit-liquidity"],
  },
  {
    id: "trade",
    vi: "Thương mại",
    en: "Trade",
    storylineSlugs: ["vn-trade-exports", "vn-fdi-supply-chain", "us-china-tariffs"],
  },
];

export interface TransmissionStep {
  label_vi: string;
  detail_vi: string;
  label_en: string;
  detail_en: string;
  kind: "fact" | "inference";
}

/**
 * Strict VN macro tab routing approved in the redesign brief:
 * - Rates: vn-monetary-policy + SBV OMO / interbank rate liquidity stories (e.g. c-045)
 * - Inflation: vn-inflation-cpi
 * - Credit: vn-credit-liquidity (excluding pure OMO/rate stories routed to Rates)
 * - Trade: vn-trade-exports, vn-fdi-supply-chain, us-china-tariffs
 */
export function resolveMacroTab(cluster: ClusterRecord): MacroTabId | null {
  const titleLower = `${cluster.title_vi || ""} ${cluster.title_en || ""}`.toLowerCase();
  const isRatePolicyMove =
    /(lãi suất liên ngân hàng|lãi suất điều hành|\bomo\b|bơm ròng|hút ròng|tín phiếu|hoán đổi ngoại tệ|tái cấp vốn|interbank rate|policy rate|\bsbv\b.*inject)/.test(
      titleLower
    );

  if (isRatePolicyMove || cluster.storyline_slug === "vn-monetary-policy") {
    return "rates";
  }
  if (cluster.storyline_slug === "vn-inflation-cpi") {
    return "inflation";
  }
  if (cluster.storyline_slug === "vn-credit-liquidity") {
    return "credit";
  }
  if (
    cluster.storyline_slug === "vn-trade-exports" ||
    cluster.storyline_slug === "vn-fdi-supply-chain" ||
    cluster.storyline_slug === "us-china-tariffs"
  ) {
    return "trade";
  }
  return null;
}

/**
 * Returns at most one crisp sentence capped at maxWords (default 30 words).
 */
export function truncateWordsSentence(text: string | null | undefined, maxWords = 30): string {
  const clean = (text || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  const firstSentenceMatch = clean.match(/^.*?[.!?](?=\s|$)/);
  const candidate = firstSentenceMatch ? firstSentenceMatch[0].trim() : clean;
  const words = candidate.split(/\s+/);
  if (words.length <= maxWords) return candidate;
  return words.slice(0, maxWords).join(" ").replace(/[,;:–-]+$/, "") + "…";
}

/**
 * Picks the strongest editorial story within a tab (daily_feed > perspective > timeline_only,
 * preferring full_text evidence, then newest/highest score).
 */
export function pickLeadStory(items: ClusterRecord[]): ClusterRecord | null {
  if (items.length === 0) return null;
  const bucketRank = (b: ClusterRecord["bucket"]) =>
    b === "daily_feed" ? 3 : b === "perspective" ? 2 : b === "timeline_only" ? 1 : 0;
  const evRank = (e: ClusterRecord["evidence_level"]) =>
    e === "full_text" ? 3 : e === "snippet" ? 2 : 1;

  return [...items].sort((a, b) => {
    const br = bucketRank(b.bucket) - bucketRank(a.bucket);
    if (br !== 0) return br;
    const er = evRank(b.evidence_level) - evRank(a.evidence_level);
    if (er !== 0) return er;
    if (b.total_score !== a.total_score) return b.total_score - a.total_score;
    const tb = b.published_at ? Date.parse(b.published_at) : 0;
    const ta = a.published_at ? Date.parse(a.published_at) : 0;
    return tb - ta;
  })[0];
}
