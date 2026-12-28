export type CategoryId =
  | "all"
  | "macro"
  | "banking"
  | "fiscal"
  | "trade_fdi"
  | "markets"
  | "global"
  | "politics";

export interface CategoryDef {
  id: CategoryId;
  vi: string;
  en: string;
  pillClass: string;
  barClass: string;
}

export const CATEGORIES: CategoryDef[] = [
  { id: "all", vi: "Tất cả", en: "All", pillClass: "cat-macro", barClass: "cat-bar-macro" },
  { id: "macro", vi: "Vĩ mô", en: "Macro", pillClass: "cat-macro", barClass: "cat-bar-macro" },
  { id: "banking", vi: "Ngân hàng & Tiền tệ", en: "Banking & Monetary", pillClass: "cat-banking", barClass: "cat-bar-banking" },
  { id: "fiscal", vi: "Tài chính công", en: "Fiscal Policy", pillClass: "cat-fiscal", barClass: "cat-bar-fiscal" },
  { id: "trade_fdi", vi: "Thương mại & FDI", en: "Trade & FDI", pillClass: "cat-trade_fdi", barClass: "cat-bar-trade_fdi" },
  { id: "markets", vi: "Chứng khoán & Dòng vốn", en: "Markets & Flows", pillClass: "cat-markets", barClass: "cat-bar-markets" },
  { id: "global", vi: "Tài chính quốc tế", en: "Global Finance", pillClass: "cat-global", barClass: "cat-bar-global" },
  { id: "politics", vi: "Chính trị", en: "Politics", pillClass: "cat-macro", barClass: "cat-bar-macro" },
];

const SLUG_TO_CATEGORY: Record<string, CategoryId> = {
  "vn-gdp-growth": "macro",
  "vn-inflation-cpi": "macro",
  "vn-monetary-policy": "banking",
  "vn-credit-liquidity": "banking",
  "vn-fx-reserves": "banking",
  "vn-fiscal-public-inv": "fiscal",
  "vn-trade-exports": "trade_fdi",
  "vn-fdi-supply-chain": "trade_fdi",
  "vn-capital-markets": "markets",
  "fed-rates-inflation": "global",
  "us-china-tariffs": "global",
  "global-oil-commodities": "global",
  "china-macro": "global",
};

export function resolveCategory(storylineSlug: string | null, title: string): CategoryDef {
  const bySlug = storylineSlug ? SLUG_TO_CATEGORY[storylineSlug] : undefined;
  let id: CategoryId = bySlug || "macro";

  if (!bySlug) {
    const t = (title || "").toLowerCase();
    if (/(nhnn|tín dụng|lãi suất|tỷ giá|ngân hàng|huy động|sbv)/.test(t)) {
      id = "banking";
    } else if (/(thuế|ngân sách|đầu tư công|giải ngân|bộ tài chính|vat)/.test(t)) {
      id = "fiscal";
    } else if (/(xuất khẩu|nhập khẩu|xnk|fdi|chuỗi cung ứng|thương mại)/.test(t)) {
      id = "trade_fdi";
    } else if (/(chứng khoán|vn-index|cổ phiếu|nâng hạng|trái phiếu|khối ngoại)/.test(t)) {
      id = "markets";
    } else if (/(fed|mỹ|trung quốc|ecb|dầu|tariff|inflation|dollar)/.test(t)) {
      id = "global";
    }
  }

  return CATEGORIES.find((c) => c.id === id) || CATEGORIES[1];
}
