import type { ClusterRecord } from "./db";

const ICT_OFFSET_MS = 7 * 3600 * 1000;
const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatDisplayDate(iso: string | null | undefined, lang: "vi" | "en"): string {
  if (!iso) return "";
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) {
    const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return String(iso).slice(0, 10);
    return lang === "vi" ? `${m[3]}/${m[2]}/${m[1]}` : `${EN_MONTHS[Number(m[2]) - 1] || m[2]} ${Number(m[3])}, ${m[1]}`;
  }
  const d = new Date(ts + ICT_OFFSET_MS);
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const yyyy = d.getUTCFullYear();
  if (lang === "vi") {
    return `${dd}/${mm}/${yyyy}`;
  }
  return `${EN_MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${yyyy}`;
}

export function formatDisplayDateTime(iso: string | null | undefined, lang: "vi" | "en"): string {
  if (!iso) return "";
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return formatDisplayDate(iso, lang);
  const d = new Date(ts + ICT_OFFSET_MS);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const min = String(d.getUTCMinutes()).padStart(2, "0");
  const dateStr = formatDisplayDate(iso, lang);
  return lang === "vi" ? `${dateStr} · ${hh}:${min}` : `${dateStr} · ${hh}:${min}`;
}

export function isWithinHours(iso: string | null | undefined, hours: number, nowMs: number): boolean {
  if (!iso) return false;
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return false;
  return nowMs - ts <= hours * 3600 * 1000 && ts <= nowMs + 6 * 3600 * 1000;
}

function getEventSignatureTokens(c: ClusterRecord): Set<string> {
  const stop = new Set([
    "viet", "nam", "cua", "cho", "cac", "voi", "trong", "duoc", "theo", "tu", "den", "nam", "dau",
    "ngan", "hang", "nha", "nuoc", "bo", "tai", "chinh", "2026", "2027", "the", "and", "for", "with",
  ]);
  const raw = `${c.title_vi || ""} ${c.title_en || ""}`
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
  const tokens = raw.split(/[^a-z0-9]+/).filter((t) => t.length >= 3 && !stop.has(t));
  return new Set(tokens);
}

/**
 * Deduplicate overlapping event clusters on the homepage (e.g., VAT / fuel tax 2027 stories),
 * keeping the newest/highest-scoring item per overlapping event cluster.
 */
export function dedupeHomepageClusters(items: ClusterRecord[]): ClusterRecord[] {
  const kept: ClusterRecord[] = [];
  const keptTokens: Set<string>[] = [];

  for (const item of items) {
    const tokens = getEventSignatureTokens(item);
    let duplicate = false;
    for (let i = 0; i < kept.length; i++) {
      const other = kept[i];
      const otherTokens = keptTokens[i];
      const isTaxFuelPair =
        /(vat|thue)/.test(Array.from(tokens).join(" ")) &&
        /(vat|thue)/.test(Array.from(otherTokens).join(" ")) &&
        ((tokens.has("2027") && otherTokens.has("2027")) ||
          (tokens.has("xang") && otherTokens.has("xang")));
      if (isTaxFuelPair && Math.abs(Date.parse(item.published_at || "") - Date.parse(other.published_at || "")) < 7 * 24 * 3600 * 1000) {
        // Keep the broader official VAT/tax update when both fall in the same window.
        duplicate = true;
        break;
      }
      if (tokens.size >= 4 && otherTokens.size >= 4) {
        let inter = 0;
        for (const t of tokens) if (otherTokens.has(t)) inter++;
        const jaccard = inter / (tokens.size + otherTokens.size - inter);
        if (jaccard >= 0.48) {
          duplicate = true;
          break;
        }
      }
    }
    if (!duplicate) {
      kept.push(item);
      keptTokens.push(tokens);
    }
  }
  return kept;
}
