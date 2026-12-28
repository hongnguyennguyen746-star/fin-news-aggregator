import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";
import type { TransmissionStep } from "./topics";

export interface DeepAnalysis {
  evidence_used: "full_text" | "snippet" | "title_only";
  source_chars: number;
  related_sources: { id: string; source_name: string; title: string; url: string }[];
  ratios_vi: string[];
  ratios_en: string[];
  counter_vi: string[];
  counter_en: string[];
  falsifier_vi: string[];
  falsifier_en: string[];
}

export interface ArticleRef {
  canonical_url: string;
  source_name: string;
  tier: number;
  paywall: boolean;
  url: string;
  title: string;
  cited_outlet: string | null;
  via_google_news_rss: boolean;
}

export interface ClusterRecord {
  id: string;
  edition_id: string;
  edition_date?: string;
  edition_slot?: string;
  storyline_slug: string | null;
  is_inflection_point: boolean;
  bucket: "daily_feed" | "watchlist" | "timeline_only" | "perspective" | "filtered_out";
  review_status: "draft" | "approved" | "hidden" | "merged";
  event_type: string;
  best_tier: number;
  trust_passed: boolean;
  trust_reason: string;
  independent_source_count: number;
  independent_source_names: string[];
  rehash_count: number;
  impact_norm: number;
  consensus_norm: number;
  vn_relevance_norm: number;
  novelty_norm: number;
  total_score: number;
  scoring_mode: string;
  clustering_mode: string;
  title_en: string;
  title_vi: string;
  bullets_en: string[];
  bullets_vi: string[];
  vn_implication_en: string;
  vn_implication_vi: string;
  evidence_level: "full_text" | "snippet" | "title_only";
  confidence: "low" | "medium" | "high";
  facts_en: string[];
  facts_vi: string[];
  so_what_en: string;
  so_what_vi: string;
  transmission_en: string[];
  transmission_vi: string[];
  transmission_chain: TransmissionStep[];
  winners_en: string[];
  winners_vi: string[];
  losers_en: string[];
  losers_vi: string[];
  watch_next_en: string[];
  watch_next_vi: string[];
  deep_analysis: DeepAnalysis | null;
  reason_en: string;
  reason_vi: string;
  primary_source_name: string;
  primary_tier: number;
  primary_paywall: boolean;
  primary_via_gnews: boolean;
  primary_url: string;
  primary_image_url: string;
  published_at: string | null;
  reference_sources: ArticleRef[];
}

export interface EditionRecord {
  id: string;
  edition_date: string;
  slot: "morning" | "midday" | "evening";
  status: "draft" | "published";
  raw_count: number;
  in_scope_count: number;
  cluster_count: number;
  published_at: string | null;
  created_at: string;
}

export interface StorylineSummary {
  slug: string;
  title_en: string;
  title_vi: string;
  summary_en: string;
  summary_vi: string;
  status: string;
  last_event_at: string;
  event_count: number;
  major_count: number;
}

export interface FeedHealthRow {
  source_id: string;
  source_name: string;
  region: string;
  tier: number;
  paywall: boolean;
  via_google_news_rss: boolean;
  status: string;
  http_status: number | null;
  item_count_raw: number;
  item_count_kept: number;
  error: string;
}

export interface ReportRecord {
  id: string;
  canonical_url: string;
  source_id: string;
  source_type: "vn_brokerage" | "substack";
  author_or_firm: string;
  region: "vn" | "global";
  topic_tag: "macro" | "banking" | "fiscal" | "trade" | "markets" | "global";
  title_vi: string;
  title_en: string;
  summary_vi: string;
  summary_en: string;
  takeaways_vi: string[];
  takeaways_en: string[];
  evidence_level: "full_text" | "snippet" | "title_only";
  ai_assisted: boolean;
  image_url: string;
  report_url: string;
  pdf_url: string;
  published_at: string | null;
  review_status: "approved" | "hidden";
  is_pinned: boolean;
}

export interface PoliticsRecord {
  id: string;
  canonical_url: string;
  source_id: string;
  source_name: string;
  region: "vn" | "global";
  topic_tag: "policy" | "diplomacy" | "geopolitics" | "election";
  title_vi: string;
  title_en: string;
  summary_vi: string;
  summary_en: string;
  ai_assisted: boolean;
  image_url: string;
  article_url: string;
  published_at: string | null;
}

type SqlParam = string | number | boolean | null;

let pgPool: Pool | null = null;

function isPostgres(): boolean {
  const url = (process.env.DATABASE_URL || "").trim();
  return url.startsWith("postgres://") || url.startsWith("postgresql://");
}

function getSqlitePath(): string {
  const configured = (process.env.SQLITE_DB_PATH || "").trim();
  if (configured) {
    return path.isAbsolute(configured) ? configured : path.resolve(process.cwd(), configured);
  }
  return path.resolve(process.cwd(), "..", "data", "finnews.db");
}

function getPgPool(): Pool {
  if (!pgPool) {
    pgPool = new Pool({ connectionString: process.env.DATABASE_URL });
  }
  return pgPool;
}

function toPgPlaceholders(sql: string): string {
  let idx = 0;
  return sql.replace(/\?/g, () => `$${++idx}`);
}

async function queryAll<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T[]> {
  if (isPostgres()) {
    const res = await getPgPool().query(toPgPlaceholders(sql), params);
    return res.rows as T[];
  }
  const dbPath = getSqlitePath();
  if (!fs.existsSync(dbPath)) return [];
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(dbPath);
  try {
    const stmt = db.prepare(sql);
    const normalized = params.map((p) => (typeof p === "boolean" ? (p ? 1 : 0) : p));
    return stmt.all(...normalized) as T[];
  } finally {
    db.close();
  }
}

async function execSql(sql: string, params: SqlParam[] = []): Promise<void> {
  if (isPostgres()) {
    await getPgPool().query(toPgPlaceholders(sql), params);
    return;
  }
  const dbPath = getSqlitePath();
  if (!fs.existsSync(dbPath)) {
    throw new Error(`SQLite database not found at ${dbPath}. Run python -m src.ingest first.`);
  }
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(dbPath);
  try {
    const stmt = db.prepare(sql);
    const normalized = params.map((p) => (typeof p === "boolean" ? (p ? 1 : 0) : p));
    stmt.run(...normalized);
  } finally {
    db.close();
  }
}

function parseDeepAnalysis(raw: unknown): DeepAnalysis | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const obj = JSON.parse(raw) as Record<string, unknown>;
    if (!obj || typeof obj !== "object") return null;
    const rel = Array.isArray(obj.related_sources)
      ? obj.related_sources
          .filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === "object")
          .map((x) => ({
            id: String(x.id || ""),
            source_name: String(x.source_name || ""),
            title: String(x.title || ""),
            url: String(x.url || ""),
          }))
      : [];
    return {
      evidence_used: (String(obj.evidence_used || "snippet") as DeepAnalysis["evidence_used"]),
      source_chars: Number(obj.source_chars || 0),
      related_sources: rel,
      ratios_vi: parseJsonArray(obj.ratios_vi),
      ratios_en: parseJsonArray(obj.ratios_en),
      counter_vi: parseJsonArray(obj.counter_vi),
      counter_en: parseJsonArray(obj.counter_en),
      falsifier_vi: parseJsonArray(obj.falsifier_vi),
      falsifier_en: parseJsonArray(obj.falsifier_en),
    };
  } catch {
    return null;
  }
}

function parseTransmissionChain(raw: unknown): TransmissionStep[] {
  if (typeof raw !== "string" || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: TransmissionStep[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      const label_vi = String(obj.label_vi || "").trim();
      const detail_vi = String(obj.detail_vi || "").trim();
      const label_en = String(obj.label_en || "").trim();
      const detail_en = String(obj.detail_en || "").trim();
      if (!label_vi && !label_en) continue;
      out.push({
        label_vi: label_vi || label_en,
        detail_vi: detail_vi || detail_en,
        label_en: label_en || label_vi,
        detail_en: detail_en || detail_vi,
        kind: obj.kind === "fact" ? "fact" : "inference",
      });
    }
    return out.slice(0, 4);
  } catch {
    return [];
  }
}

function parseJsonArray(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw !== "string" || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function asBool(val: unknown): boolean {
  return val === true || val === 1 || val === "1" || val === "true";
}

function mapClusterRow(row: Record<string, unknown>, refs: ArticleRef[]): ClusterRecord {
  return {
    id: String(row.id),
    edition_id: String(row.edition_id),
    edition_date: row.edition_date ? String(row.edition_date) : undefined,
    edition_slot: row.edition_slot ? String(row.edition_slot) : undefined,
    storyline_slug: row.storyline_slug ? String(row.storyline_slug) : null,
    is_inflection_point: asBool(row.is_inflection_point),
    bucket: String(row.bucket) as ClusterRecord["bucket"],
    review_status: String(row.review_status) as ClusterRecord["review_status"],
    event_type: String(row.event_type),
    best_tier: Number(row.best_tier),
    trust_passed: asBool(row.trust_passed),
    trust_reason: String(row.trust_reason || ""),
    independent_source_count: Number(row.independent_source_count),
    independent_source_names: parseJsonArray(row.independent_source_names_json),
    rehash_count: Number(row.rehash_count || 0),
    impact_norm: Number(row.impact_norm || 0),
    consensus_norm: Number(row.consensus_norm || 0),
    vn_relevance_norm: Number(row.vn_relevance_norm || 0),
    novelty_norm: Number(row.novelty_norm || 0),
    total_score: Number(row.total_score || 0),
    scoring_mode: String(row.scoring_mode || "heuristic"),
    clustering_mode: String(row.clustering_mode || "tfidf"),
    title_en: String(row.title_en),
    title_vi: String(row.title_vi),
    bullets_en: parseJsonArray(row.bullets_en_json),
    bullets_vi: parseJsonArray(row.bullets_vi_json),
    vn_implication_en: String(row.vn_implication_en || ""),
    vn_implication_vi: String(row.vn_implication_vi || ""),
    evidence_level: (String(row.evidence_level || "snippet") as ClusterRecord["evidence_level"]),
    confidence: (String(row.confidence || "low") as ClusterRecord["confidence"]),
    facts_en: parseJsonArray(row.facts_en_json),
    facts_vi: parseJsonArray(row.facts_vi_json),
    so_what_en: String(row.so_what_en || ""),
    so_what_vi: String(row.so_what_vi || ""),
    transmission_en: parseJsonArray(row.transmission_en_json),
    transmission_vi: parseJsonArray(row.transmission_vi_json),
    transmission_chain: parseTransmissionChain(row.transmission_chain_json),
    winners_en: parseJsonArray(row.winners_en_json),
    winners_vi: parseJsonArray(row.winners_vi_json),
    losers_en: parseJsonArray(row.losers_en_json),
    losers_vi: parseJsonArray(row.losers_vi_json),
    watch_next_en: parseJsonArray(row.watch_next_en_json),
    watch_next_vi: parseJsonArray(row.watch_next_vi_json),
    deep_analysis: parseDeepAnalysis(row.deep_analysis_json),
    reason_en: String(row.reason_en || ""),
    reason_vi: String(row.reason_vi || ""),
    primary_source_name: String(row.primary_source_name),
    primary_tier: Number(row.primary_tier),
    primary_paywall: asBool(row.primary_paywall),
    primary_via_gnews: asBool(row.primary_via_gnews),
    primary_url: String(row.primary_url),
    primary_image_url: String(row.primary_image_url || ""),
    published_at: row.published_at ? String(row.published_at) : null,
    reference_sources: refs,
  };
}

async function attachArticles(rows: Record<string, unknown>[]): Promise<ClusterRecord[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => String(r.id));
  const placeholders = ids.map(() => "?").join(",");
  const articleRows = await queryAll<Record<string, unknown>>(
    `SELECT canonical_url, cluster_id, source_name, tier, paywall, url, title, cited_outlet, via_google_news_rss
     FROM articles WHERE cluster_id IN (${placeholders})`,
    ids
  );

  const byCluster = new Map<string, ArticleRef[]>();
  for (const a of articleRows) {
    const cid = String(a.cluster_id);
    const list = byCluster.get(cid) || [];
    list.push({
      canonical_url: String(a.canonical_url),
      source_name: String(a.source_name),
      tier: Number(a.tier),
      paywall: asBool(a.paywall),
      url: String(a.url),
      title: String(a.title),
      cited_outlet: a.cited_outlet ? String(a.cited_outlet) : null,
      via_google_news_rss: asBool(a.via_google_news_rss),
    });
    byCluster.set(cid, list);
  }

  return rows.map((row) => {
    const cid = String(row.id);
    const primaryUrl = String(row.primary_url);
    const allRefs = byCluster.get(cid) || [];
    const nonPrimaryRefs = allRefs.filter((r) => r.url !== primaryUrl);
    return mapClusterRow(row, nonPrimaryRefs);
  });
}

export async function getPublishedEditions(limit = 6): Promise<EditionRecord[]> {
  const rows = await queryAll<Record<string, unknown>>(
    `SELECT * FROM editions WHERE status = 'published' ORDER BY edition_date DESC, created_at DESC LIMIT ?`,
    [limit]
  );
  return rows.map((r) => ({
    id: String(r.id),
    edition_date: String(r.edition_date),
    slot: String(r.slot) as EditionRecord["slot"],
    status: String(r.status) as EditionRecord["status"],
    raw_count: Number(r.raw_count || 0),
    in_scope_count: Number(r.in_scope_count || 0),
    cluster_count: Number(r.cluster_count || 0),
    published_at: r.published_at ? String(r.published_at) : null,
    created_at: String(r.created_at),
  }));
}

export async function getPublicClusters(): Promise<ClusterRecord[]> {
  const rows = await queryAll<Record<string, unknown>>(
    `SELECT c.*, e.edition_date, e.slot AS edition_slot
     FROM clusters c
     JOIN editions e ON e.id = c.edition_id
     WHERE e.status = 'published'
       AND c.review_status = 'approved'
       AND c.bucket IN ('daily_feed', 'perspective', 'timeline_only')
     ORDER BY e.edition_date DESC, e.created_at DESC, c.total_score DESC
     LIMIT 80`
  );
  return attachArticles(rows);
}

export async function getClusterDetail(id: string): Promise<ClusterRecord | null> {
  const rows = await queryAll<Record<string, unknown>>(
    `SELECT c.*, e.edition_date, e.slot AS edition_slot
     FROM clusters c
     JOIN editions e ON e.id = c.edition_id
     WHERE c.id = ? AND e.status = 'published' AND c.review_status = 'approved'`,
    [id]
  );
  if (rows.length === 0) return null;
  const enriched = await attachArticles(rows);
  return enriched[0] || null;
}

export async function getAllStorylineLabels(): Promise<Record<string, { vi: string; en: string }>> {
  const rows = await queryAll<Record<string, unknown>>(
    `SELECT slug, title_en, title_vi FROM storylines`
  );
  const map: Record<string, { vi: string; en: string }> = {};
  for (const r of rows) {
    map[String(r.slug)] = {
      vi: String(r.title_vi),
      en: String(r.title_en),
    };
  }
  return map;
}

export async function getStorylines(): Promise<StorylineSummary[]> {
  const rows = await queryAll<Record<string, unknown>>(
    `SELECT s.slug, s.title_en, s.title_vi, s.summary_en, s.summary_vi, s.status, s.last_event_at,
            COUNT(c.id) AS event_count,
            SUM(CASE WHEN c.bucket = 'daily_feed' THEN 1 ELSE 0 END) AS major_count
     FROM storylines s
     JOIN clusters c ON c.storyline_slug = s.slug AND c.review_status = 'approved'
     GROUP BY s.slug, s.title_en, s.title_vi, s.summary_en, s.summary_vi, s.status, s.last_event_at
     HAVING COUNT(c.id) >= 2
     ORDER BY major_count DESC, s.last_event_at DESC`
  );
  return rows.map((r) => ({
    slug: String(r.slug),
    title_en: String(r.title_en),
    title_vi: String(r.title_vi),
    summary_en: String(r.summary_en || ""),
    summary_vi: String(r.summary_vi || ""),
    status: String(r.status || "active"),
    last_event_at: String(r.last_event_at),
    event_count: Number(r.event_count || 0),
    major_count: Number(r.major_count || 0),
  }));
}

export async function getStorylineDetail(
  slug: string
): Promise<{ storyline: StorylineSummary; events: ClusterRecord[] } | null> {
  const metaRows = await queryAll<Record<string, unknown>>(
    `SELECT slug, title_en, title_vi, summary_en, summary_vi, status, last_event_at
     FROM storylines WHERE slug = ?`,
    [slug]
  );
  if (metaRows.length === 0) return null;

  const eventRows = await queryAll<Record<string, unknown>>(
    `SELECT c.*, e.edition_date, e.slot AS edition_slot
     FROM clusters c
     JOIN editions e ON e.id = c.edition_id
     WHERE c.storyline_slug = ? AND c.review_status = 'approved'
     ORDER BY c.published_at DESC, c.total_score DESC`,
    [slug]
  );
  const events = await attachArticles(eventRows);
  const m = metaRows[0];
  return {
    storyline: {
      slug: String(m.slug),
      title_en: String(m.title_en),
      title_vi: String(m.title_vi),
      summary_en: String(m.summary_en || ""),
      summary_vi: String(m.summary_vi || ""),
      status: String(m.status || "active"),
      last_event_at: String(m.last_event_at),
      event_count: events.length,
      major_count: events.filter((e) => e.bucket === "daily_feed").length,
    },
    events,
  };
}

export async function getLatestEditionForAdmin(): Promise<{
  edition: EditionRecord | null;
  clusters: ClusterRecord[];
  health: FeedHealthRow[];
}> {
  const edRows = await queryAll<Record<string, unknown>>(
    `SELECT * FROM editions ORDER BY created_at DESC LIMIT 1`
  );
  if (edRows.length === 0) {
    return { edition: null, clusters: [], health: [] };
  }
  const r = edRows[0];
  const edition: EditionRecord = {
    id: String(r.id),
    edition_date: String(r.edition_date),
    slot: String(r.slot) as EditionRecord["slot"],
    status: String(r.status) as EditionRecord["status"],
    raw_count: Number(r.raw_count || 0),
    in_scope_count: Number(r.in_scope_count || 0),
    cluster_count: Number(r.cluster_count || 0),
    published_at: r.published_at ? String(r.published_at) : null,
    created_at: String(r.created_at),
  };

  const clusterRows = await queryAll<Record<string, unknown>>(
    `SELECT * FROM clusters WHERE edition_id = ? AND review_status != 'merged' ORDER BY total_score DESC`,
    [edition.id]
  );
  const clusters = await attachArticles(clusterRows);

  const healthRows = await queryAll<Record<string, unknown>>(
    `SELECT source_id, source_name, region, tier, paywall, via_google_news_rss, status, http_status, item_count_raw, item_count_kept, error
     FROM feed_health_logs WHERE edition_id = ? ORDER BY tier ASC, region ASC, source_name ASC`,
    [edition.id]
  );
  const health: FeedHealthRow[] = healthRows.map((h) => ({
    source_id: String(h.source_id),
    source_name: String(h.source_name),
    region: String(h.region),
    tier: Number(h.tier),
    paywall: asBool(h.paywall),
    via_google_news_rss: asBool(h.via_google_news_rss),
    status: String(h.status),
    http_status: h.http_status == null ? null : Number(h.http_status),
    item_count_raw: Number(h.item_count_raw || 0),
    item_count_kept: Number(h.item_count_kept || 0),
    error: String(h.error || ""),
  }));

  return { edition, clusters, health };
}

export async function updateClusterAdmin(
  clusterId: string,
  patch: {
    review_status?: "draft" | "approved" | "hidden";
    bucket?: "daily_feed" | "watchlist" | "timeline_only" | "perspective" | "filtered_out";
    title_en?: string;
    title_vi?: string;
    storyline_slug?: string | null;
    transmission_chain?: TransmissionStep[];
  }
): Promise<void> {
  if (patch.storyline_slug) {
    const slug = patch.storyline_slug.trim().toLowerCase();
    const existing = await queryAll(`SELECT slug FROM storylines WHERE slug = ?`, [slug]);
    if (existing.length === 0) {
      const now = new Date().toISOString();
      await execSql(
        `INSERT INTO storylines (slug, title_en, title_vi, summary_en, summary_vi, status, last_event_at, created_at)
         VALUES (?, ?, ?, '', '', 'active', ?, ?)`,
        [slug, slug.replace(/-/g, " "), slug.replace(/-/g, " "), now, now]
      );
    }
    patch.storyline_slug = slug;
  }

  const sets: string[] = [];
  const params: SqlParam[] = [];
  if (patch.review_status !== undefined) {
    sets.push("review_status = ?");
    params.push(patch.review_status);
  }
  if (patch.bucket !== undefined) {
    sets.push("bucket = ?");
    params.push(patch.bucket);
  }
  if (patch.title_en !== undefined) {
    sets.push("title_en = ?");
    params.push(patch.title_en);
  }
  if (patch.title_vi !== undefined) {
    sets.push("title_vi = ?");
    params.push(patch.title_vi);
  }
  if (patch.storyline_slug !== undefined) {
    sets.push("storyline_slug = ?");
    params.push(patch.storyline_slug || null);
  }
  if (patch.transmission_chain !== undefined) {
    const cleanChain = patch.transmission_chain
      .filter((s) => s && (String(s.label_vi || "").trim() || String(s.label_en || "").trim()))
      .slice(0, 4)
      .map((s) => ({
        label_vi: String(s.label_vi || "").trim(),
        detail_vi: String(s.detail_vi || "").trim(),
        label_en: String(s.label_en || "").trim(),
        detail_en: String(s.detail_en || "").trim(),
        kind: s.kind === "fact" ? "fact" : "inference",
      }));
    sets.push("transmission_chain_json = ?");
    params.push(JSON.stringify(cleanChain));
  }
  if (sets.length === 0) return;

  params.push(clusterId);
  await execSql(`UPDATE clusters SET ${sets.join(", ")} WHERE id = ?`, params);
}

export async function mergeClustersAdmin(targetId: string, sourceIds: string[]): Promise<void> {
  const targetRows = await queryAll<Record<string, unknown>>(`SELECT * FROM clusters WHERE id = ?`, [targetId]);
  if (targetRows.length === 0) throw new Error("Target cluster not found");
  const target = targetRows[0];

  const validSources = sourceIds.filter((id) => id && id !== targetId);
  if (validSources.length === 0) return;

  const indepNames = new Set<string>(parseJsonArray(target.independent_source_names_json));
  let bestTier = Number(target.best_tier);

  for (const sid of validSources) {
    const srcRows = await queryAll<Record<string, unknown>>(`SELECT * FROM clusters WHERE id = ?`, [sid]);
    if (srcRows.length === 0) continue;
    const src = srcRows[0];
    bestTier = Math.min(bestTier, Number(src.best_tier));
    for (const name of parseJsonArray(src.independent_source_names_json)) {
      indepNames.add(name);
    }
    await execSql(`UPDATE articles SET cluster_id = ? WHERE cluster_id = ?`, [targetId, sid]);
    await execSql(`UPDATE clusters SET review_status = 'merged', merged_into_id = ? WHERE id = ?`, [
      targetId,
      sid,
    ]);
  }

  const sortedNames = Array.from(indepNames).sort();
  const trustPassed = bestTier <= 1 || sortedNames.length >= 2;
  await execSql(
    `UPDATE clusters SET best_tier = ?, trust_passed = ?, independent_source_count = ?, independent_source_names_json = ? WHERE id = ?`,
    [bestTier, trustPassed, sortedNames.length, JSON.stringify(sortedNames), targetId]
  );
}

export async function publishEditionAdmin(editionId: string): Promise<void> {
  const now = new Date().toISOString();
  await execSql(
    `UPDATE clusters SET review_status = 'approved'
     WHERE edition_id = ? AND review_status = 'draft' AND bucket IN ('daily_feed', 'perspective', 'timeline_only')`,
    [editionId]
  );
  await execSql(`UPDATE editions SET status = 'published', published_at = ? WHERE id = ?`, [now, editionId]);
}

function mapReportRow(row: Record<string, unknown>): ReportRecord {
  const rawTag = String(row.topic_tag || "macro");
  const validTag = ["macro", "banking", "fiscal", "trade", "markets", "global"].includes(rawTag)
    ? (rawTag as ReportRecord["topic_tag"])
    : "macro";
  return {
    id: String(row.id),
    canonical_url: String(row.canonical_url),
    source_id: String(row.source_id),
    source_type: row.source_type === "substack" ? "substack" : "vn_brokerage",
    author_or_firm: String(row.author_or_firm || "CTCK"),
    region: row.region === "global" ? "global" : "vn",
    topic_tag: validTag,
    title_vi: String(row.title_vi || row.title_en || ""),
    title_en: String(row.title_en || row.title_vi || ""),
    summary_vi: String(row.summary_vi || ""),
    summary_en: String(row.summary_en || ""),
    takeaways_vi: parseJsonArray(row.takeaways_vi_json),
    takeaways_en: parseJsonArray(row.takeaways_en_json),
    evidence_level: (String(row.evidence_level || "snippet") as ReportRecord["evidence_level"]),
    ai_assisted: asBool(row.ai_assisted),
    image_url: String(row.image_url || ""),
    report_url: String(row.report_url || row.canonical_url || ""),
    pdf_url: String(row.pdf_url || ""),
    published_at: row.published_at ? String(row.published_at) : null,
    review_status: row.review_status === "hidden" ? "hidden" : "approved",
    is_pinned: asBool(row.is_pinned),
  };
}

export async function getPublicReports(limit = 40): Promise<ReportRecord[]> {
  try {
    const rows = await queryAll<Record<string, unknown>>(
      `SELECT * FROM reports
       WHERE review_status = 'approved'
       ORDER BY is_pinned DESC, published_at DESC, created_at DESC
       LIMIT ?`,
      [limit]
    );
    return rows.map(mapReportRow);
  } catch {
    return [];
  }
}

export async function getAdminReports(limit = 60): Promise<ReportRecord[]> {
  try {
    const rows = await queryAll<Record<string, unknown>>(
      `SELECT * FROM reports
       ORDER BY is_pinned DESC, published_at DESC, created_at DESC
       LIMIT ?`,
      [limit]
    );
    return rows.map(mapReportRow);
  } catch {
    return [];
  }
}

export async function updateReportAdmin(
  reportId: string,
  patch: {
    review_status?: "approved" | "hidden";
    is_pinned?: boolean;
  }
): Promise<void> {
  const sets: string[] = [];
  const params: SqlParam[] = [];
  if (patch.review_status !== undefined) {
    sets.push("review_status = ?");
    params.push(patch.review_status);
  }
  if (patch.is_pinned !== undefined) {
    sets.push("is_pinned = ?");
    params.push(patch.is_pinned);
  }
  if (sets.length === 0) return;
  params.push(reportId);
  await execSql(`UPDATE reports SET ${sets.join(", ")} WHERE id = ?`, params);
}

export async function getPublicPolitics(limit = 36): Promise<PoliticsRecord[]> {
  try {
    const rows = await queryAll<Record<string, unknown>>(
      `SELECT * FROM politics_items
       WHERE review_status = 'approved'
       ORDER BY published_at DESC, created_at DESC
       LIMIT ?`,
      [limit]
    );
    return rows.map((row) => {
      const rawTag = String(row.topic_tag || "policy");
      const validTag = ["policy", "diplomacy", "geopolitics", "election"].includes(rawTag)
        ? (rawTag as PoliticsRecord["topic_tag"])
        : "policy";
      return {
        id: String(row.id),
        canonical_url: String(row.canonical_url),
        source_id: String(row.source_id),
        source_name: String(row.source_name || ""),
        region: row.region === "vn" ? "vn" : "global",
        topic_tag: validTag,
        title_vi: String(row.title_vi || row.title_en || ""),
        title_en: String(row.title_en || row.title_vi || ""),
        summary_vi: String(row.summary_vi || ""),
        summary_en: String(row.summary_en || ""),
        ai_assisted: asBool(row.ai_assisted),
        image_url: String(row.image_url || ""),
        article_url: String(row.article_url || row.canonical_url || ""),
        published_at: row.published_at ? String(row.published_at) : null,
      };
    });
  } catch {
    return [];
  }
}
