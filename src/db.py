from __future__ import annotations

import json
import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from src.models import FeedHealth, ScoredCluster

ROOT = Path(__file__).resolve().parent.parent


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _slug_to_title(slug: str) -> str:
    return " ".join(w.upper() if w in ("us", "vn", "fed", "ecb", "imf", "sbv", "gdp", "cpi", "pce", "fx", "fdi") else w.capitalize() for w in slug.split("-") if w)


class NewsDB:
    """Dual SQLite (local dev) / PostgreSQL (Supabase production) persistence layer."""

    def __init__(self, database_url: str | None = None, sqlite_path: Path | None = None) -> None:
        self.database_url = (database_url or os.getenv("DATABASE_URL", "")).strip()
        self.is_postgres = self.database_url.startswith(("postgres://", "postgresql://"))
        self.sqlite_path = sqlite_path or (ROOT / "data" / "finnews.db")

        if self.is_postgres:
            import psycopg
            from psycopg.rows import dict_row

            self._conn: Any = psycopg.connect(self.database_url, row_factory=dict_row)
        else:
            self.sqlite_path.parent.mkdir(parents=True, exist_ok=True)
            self._conn = sqlite3.connect(str(self.sqlite_path))
            self._conn.row_factory = sqlite3.Row
            self._conn.execute("PRAGMA foreign_keys = ON")

    def close(self) -> None:
        self._conn.close()

    def _sql(self, query: str) -> str:
        return query.replace("?", "%s") if self.is_postgres else query

    def _exec(self, query: str, params: tuple[Any, ...] = ()) -> Any:
        return self._conn.execute(self._sql(query), params)

    def _fetchall(self, query: str, params: tuple[Any, ...] = ()) -> list[dict[str, Any]]:
        cur = self._exec(query, params)
        return [dict(r) for r in cur.fetchall()]

    def _fetchone(self, query: str, params: tuple[Any, ...] = ()) -> dict[str, Any] | None:
        cur = self._exec(query, params)
        row = cur.fetchone()
        return dict(row) if row is not None else None

    def init_schema(self) -> None:
        schema_file = ROOT / "db" / ("schema.postgres.sql" if self.is_postgres else "schema.sqlite.sql")
        sql_text = schema_file.read_text(encoding="utf-8")
        if self.is_postgres:
            with self._conn.cursor() as cur:
                cur.execute(sql_text)
                cur.execute("ALTER TABLE clusters ADD COLUMN IF NOT EXISTS deep_analysis_json TEXT NOT NULL DEFAULT ''")
                cur.execute("ALTER TABLE clusters ADD COLUMN IF NOT EXISTS transmission_chain_json TEXT NOT NULL DEFAULT '[]'")
        else:
            self._conn.executescript(sql_text)
            cols = {r["name"] for r in self._fetchall("PRAGMA table_info(clusters)")}
            if "deep_analysis_json" not in cols:
                self._conn.execute("ALTER TABLE clusters ADD COLUMN deep_analysis_json TEXT NOT NULL DEFAULT ''")
            if "transmission_chain_json" not in cols:
                self._conn.execute("ALTER TABLE clusters ADD COLUMN transmission_chain_json TEXT NOT NULL DEFAULT '[]'")
        self._conn.commit()

    def seed_curated_storylines(self, storylines: list[Any]) -> None:
        now = _now_iso()
        for s in storylines:
            existing = self._fetchone("SELECT slug FROM storylines WHERE slug = ?", (s.slug,))
            if existing:
                self._exec(
                    "UPDATE storylines SET title_en = ?, title_vi = ? WHERE slug = ?",
                    (s.title_en, s.title_vi, s.slug),
                )
            else:
                self._exec(
                    "INSERT INTO storylines (slug, title_en, title_vi, summary_en, summary_vi, status, last_event_at, created_at) "
                    "VALUES (?, ?, ?, '', '', 'active', ?, ?)",
                    (s.slug, s.title_en, s.title_vi, now, now),
                )
        self._conn.commit()

    def get_seen_urls(self) -> set[str]:
        rows = self._fetchall("SELECT canonical_url FROM articles")
        return {str(r["canonical_url"]) for r in rows}

    def get_active_storylines(self, limit: int = 20) -> list[dict[str, Any]]:
        return self._fetchall(
            "SELECT slug, title_en, title_vi, summary_en, summary_vi, last_event_at "
            "FROM storylines WHERE status = 'active' ORDER BY last_event_at DESC LIMIT ?",
            (limit,),
        )

    def upsert_storyline(
        self,
        slug: str,
        title_en: str = "",
        title_vi: str = "",
        summary_en: str = "",
        summary_vi: str = "",
        event_at: str | None = None,
    ) -> None:
        clean_slug = slug.strip().lower()
        if not clean_slug:
            return
        now = event_at or _now_iso()
        existing = self._fetchone("SELECT slug FROM storylines WHERE slug = ?", (clean_slug,))
        if existing:
            self._exec(
                "UPDATE storylines SET last_event_at = ? WHERE slug = ?",
                (now, clean_slug),
            )
        else:
            fallback = _slug_to_title(clean_slug)
            self._exec(
                "INSERT INTO storylines (slug, title_en, title_vi, summary_en, summary_vi, status, last_event_at, created_at) "
                "VALUES (?, ?, ?, ?, ?, 'active', ?, ?)",
                (clean_slug, title_en or fallback, title_vi or fallback, summary_en, summary_vi, now, now),
            )

    def create_edition(
        self,
        edition_date: str,
        slot: str,
        raw_count: int = 0,
        in_scope_count: int = 0,
        cluster_count: int = 0,
    ) -> str:
        now = _now_iso()
        base_id = f"{edition_date}-{slot}"
        ed_id = base_id
        suffix = 1
        while self._fetchone("SELECT id FROM editions WHERE id = ?", (ed_id,)) is not None:
            suffix += 1
            ed_id = f"{base_id}-{suffix}"
        self._exec(
            "INSERT INTO editions (id, edition_date, slot, status, raw_count, in_scope_count, cluster_count, created_at) "
            "VALUES (?, ?, ?, 'draft', ?, ?, ?, ?)",
            (ed_id, edition_date, slot, raw_count, in_scope_count, cluster_count, now),
        )
        self._conn.commit()
        return ed_id

    def get_edition(self, edition_id: str) -> dict[str, Any] | None:
        return self._fetchone("SELECT * FROM editions WHERE id = ?", (edition_id,))

    def save_scored_clusters(
        self,
        edition_id: str,
        scored_clusters: list[ScoredCluster],
        auto_approve: bool = False,
    ) -> list[str]:
        now = _now_iso()
        inserted_ids: list[str] = []

        for sc in scored_clusters:
            db_cluster_id = f"{edition_id}:{sc.cluster.cluster_id}"
            primary = sc.cluster.primary_article
            pub_iso = primary.published_at.isoformat() if primary.published_at else now
            slug = (sc.storyline_key or "").strip().lower() or None

            if slug:
                self.upsert_storyline(
                    slug=slug,
                    title_en=_slug_to_title(slug),
                    title_vi=_slug_to_title(slug),
                    event_at=pub_iso,
                )

            if auto_approve and sc.bucket in ("daily_feed", "perspective", "timeline_only"):
                review_status = "approved"
            else:
                review_status = "draft"

            is_inflection = bool(getattr(sc, "is_inflection_point", True))
            self._exec(
                "INSERT INTO clusters ("
                "id, edition_id, storyline_slug, is_inflection_point, bucket, review_status, "
                "event_type, best_tier, trust_passed, trust_reason, independent_source_count, "
                "independent_source_names_json, rehash_count, impact_norm, consensus_norm, "
                "vn_relevance_norm, novelty_norm, total_score, scoring_mode, clustering_mode, "
                "title_en, title_vi, bullets_en_json, bullets_vi_json, vn_implication_en, "
                "vn_implication_vi, evidence_level, confidence, facts_en_json, facts_vi_json, "
                "so_what_en, so_what_vi, transmission_en_json, transmission_vi_json, "
                "winners_en_json, winners_vi_json, losers_en_json, losers_vi_json, "
                "watch_next_en_json, watch_next_vi_json, reason_en, reason_vi, primary_source_name, primary_tier, "
                "primary_paywall, primary_via_gnews, primary_url, primary_image_url, published_at, created_at"
                ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    db_cluster_id,
                    edition_id,
                    slug,
                    is_inflection if self.is_postgres else int(is_inflection),
                    sc.bucket,
                    review_status,
                    sc.event_type,
                    sc.cluster.best_tier,
                    sc.trust_passed if self.is_postgres else int(sc.trust_passed),
                    sc.trust_reason,
                    sc.cluster.independent_source_count,
                    json.dumps(sc.cluster.independent_source_names, ensure_ascii=False),
                    sc.cluster.rehash_count,
                    sc.impact_norm,
                    sc.consensus_norm,
                    sc.vn_relevance_norm,
                    sc.novelty_norm,
                    sc.total_score,
                    sc.scoring_mode,
                    sc.cluster.clustering_mode,
                    sc.title_en,
                    sc.title_vi,
                    json.dumps(sc.bullets_en, ensure_ascii=False),
                    json.dumps(sc.bullets_vi, ensure_ascii=False),
                    sc.vn_implication_en,
                    sc.vn_implication_vi,
                    sc.evidence_level,
                    sc.confidence,
                    json.dumps(sc.facts_en, ensure_ascii=False),
                    json.dumps(sc.facts_vi, ensure_ascii=False),
                    sc.so_what_en,
                    sc.so_what_vi,
                    json.dumps(sc.transmission_en, ensure_ascii=False),
                    json.dumps(sc.transmission_vi, ensure_ascii=False),
                    json.dumps(sc.winners_en, ensure_ascii=False),
                    json.dumps(sc.winners_vi, ensure_ascii=False),
                    json.dumps(sc.losers_en, ensure_ascii=False),
                    json.dumps(sc.losers_vi, ensure_ascii=False),
                    json.dumps(sc.watch_next_en, ensure_ascii=False),
                    json.dumps(sc.watch_next_vi, ensure_ascii=False),
                    sc.reason_en,
                    sc.reason_vi,
                    primary.source_name,
                    primary.tier,
                    primary.paywall if self.is_postgres else int(primary.paywall),
                    primary.via_google_news_rss if self.is_postgres else int(primary.via_google_news_rss),
                    primary.url,
                    primary.image_url or next((a.image_url for a in sc.cluster.articles if a.image_url), ""),
                    pub_iso,
                    now,
                ),
            )
            inserted_ids.append(db_cluster_id)

            for art in sc.cluster.articles:
                canon = art.canonical_url or art.url
                if self._fetchone("SELECT canonical_url FROM articles WHERE canonical_url = ?", (canon,)):
                    continue
                art_pub = art.published_at.isoformat() if art.published_at else None
                self._exec(
                    "INSERT INTO articles ("
                    "canonical_url, cluster_id, source_id, source_name, region, tier, paywall, lang, "
                    "title, url, image_url, summary, cited_outlet, via_google_news_rss, published_at, first_seen_at"
                    ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    (
                        canon,
                        db_cluster_id,
                        art.source_id,
                        art.source_name,
                        art.region,
                        art.tier,
                        art.paywall if self.is_postgres else int(art.paywall),
                        art.lang,
                        art.title,
                        art.url,
                        art.image_url,
                        art.summary[:1000],
                        art.cited_outlet,
                        art.via_google_news_rss if self.is_postgres else int(art.via_google_news_rss),
                        art_pub,
                        now,
                    ),
                )

        self._conn.commit()
        return inserted_ids

    def save_feed_health(self, edition_id: str, health_rows: list[FeedHealth]) -> None:
        now = _now_iso()
        for h in health_rows:
            self._exec(
                "INSERT INTO feed_health_logs ("
                "edition_id, source_id, source_name, region, tier, paywall, via_google_news_rss, "
                "status, http_status, item_count_raw, item_count_kept, error, created_at"
                ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    edition_id,
                    h.source_id,
                    h.source_name,
                    h.region,
                    h.tier,
                    h.paywall if self.is_postgres else int(h.paywall),
                    h.via_google_news_rss if self.is_postgres else int(h.via_google_news_rss),
                    h.status,
                    h.http_status,
                    h.item_count_raw,
                    h.item_count_kept,
                    h.error,
                    now,
                ),
            )
        self._conn.commit()

    def get_cluster(self, cluster_id: str) -> dict[str, Any] | None:
        return self._fetchone("SELECT * FROM clusters WHERE id = ?", (cluster_id,))

    def get_cluster_articles(self, cluster_id: str) -> list[dict[str, Any]]:
        return self._fetchall("SELECT * FROM articles WHERE cluster_id = ?", (cluster_id,))

    def merge_clusters(self, target_id: str, source_ids: list[str]) -> None:
        target = self.get_cluster(target_id)
        if not target:
            raise ValueError(f"Target cluster not found: {target_id}")
        valid_sources = [sid for sid in source_ids if sid != target_id]
        if not valid_sources:
            return

        indep_names = set(json.loads(target["independent_source_names_json"] or "[]"))
        best_tier = int(target["best_tier"])

        for sid in valid_sources:
            src = self.get_cluster(sid)
            if not src:
                continue
            best_tier = min(best_tier, int(src["best_tier"]))
            indep_names.update(json.loads(src["independent_source_names_json"] or "[]"))
            self._exec("UPDATE articles SET cluster_id = ? WHERE cluster_id = ?", (target_id, sid))
            self._exec(
                "UPDATE clusters SET review_status = 'merged', merged_into_id = ? WHERE id = ?",
                (target_id, sid),
            )

        sorted_names = sorted(indep_names)
        trust_passed = best_tier <= 1 or len(sorted_names) >= 2
        self._exec(
            "UPDATE clusters SET best_tier = ?, trust_passed = ?, independent_source_count = ?, "
            "independent_source_names_json = ? WHERE id = ?",
            (
                best_tier,
                trust_passed if self.is_postgres else int(trust_passed),
                len(sorted_names),
                json.dumps(sorted_names, ensure_ascii=False),
                target_id,
            ),
        )
        self._conn.commit()

    def publish_edition(self, edition_id: str, approve_draft_daily: bool = False) -> None:
        now = _now_iso()
        if approve_draft_daily:
            self._exec(
                "UPDATE clusters SET review_status = 'approved' "
                "WHERE edition_id = ? AND review_status = 'draft' AND bucket IN ('daily_feed', 'perspective', 'timeline_only')",
                (edition_id,),
            )
        self._exec(
            "UPDATE editions SET status = 'published', published_at = ? WHERE id = ?",
            (now, edition_id),
        )
        self._conn.commit()

    def get_clusters_for_rescore(self, min_score: float = 55.0) -> list[dict[str, Any]]:
        return self._fetchall(
            "SELECT * FROM clusters WHERE scoring_mode = 'heuristic' AND evidence_level != 'title_only' "
            "AND review_status != 'merged' AND total_score >= ? ORDER BY total_score DESC",
            (min_score,),
        )

    def get_clusters_for_deep_analysis(
        self,
        bucket: str | None = "daily_feed",
        buckets: tuple[str, ...] | None = None,
        only_published: bool = False,
        only_missing_deep: bool = False,
        edition_id: str | None = None,
        limit: int = 12,
    ) -> list[dict[str, Any]]:
        target_buckets = buckets if buckets else ((bucket,) if bucket else ("daily_feed", "perspective", "timeline_only"))
        placeholders = ",".join("?" for _ in target_buckets)
        where = [f"c.bucket IN ({placeholders})", "c.review_status != 'merged'", "c.review_status != 'hidden'"]
        params: list[Any] = list(target_buckets)

        if only_published:
            where.extend(["e.status = 'published'", "c.review_status = 'approved'"])
        if only_missing_deep:
            where.append("(c.deep_analysis_json IS NULL OR c.deep_analysis_json = '')")
        if edition_id:
            where.append("c.edition_id = ?")
            params.append(edition_id)

        params.append(limit)
        sql = (
            "SELECT c.* FROM clusters c JOIN editions e ON e.id = c.edition_id "
            f"WHERE {' AND '.join(where)} "
            "ORDER BY CASE c.bucket WHEN 'daily_feed' THEN 0 WHEN 'perspective' THEN 1 WHEN 'timeline_only' THEN 2 ELSE 3 END, "
            "e.edition_date DESC, c.total_score DESC LIMIT ?"
        )
        return self._fetchall(sql, tuple(params))

    def get_related_candidate_clusters(self, exclude_id: str, limit: int = 200) -> list[dict[str, Any]]:
        rows = self._fetchall(
            "SELECT c.id, c.storyline_slug, c.title_vi, c.title_en, c.primary_source_name, c.primary_url, "
            "c.facts_vi_json, (SELECT GROUP_CONCAT(a.summary, ' ') FROM articles a WHERE a.cluster_id = c.id) AS summary_text "
            "FROM clusters c WHERE c.id != ? AND c.review_status != 'merged' AND c.review_status != 'hidden' "
            "ORDER BY c.published_at DESC LIMIT ?",
            (exclude_id, limit),
        ) if not self.is_postgres else self._fetchall(
            "SELECT c.id, c.storyline_slug, c.title_vi, c.title_en, c.primary_source_name, c.primary_url, "
            "c.facts_vi_json, (SELECT STRING_AGG(a.summary, ' ') FROM articles a WHERE a.cluster_id = c.id) AS summary_text "
            "FROM clusters c WHERE c.id != ? AND c.review_status != 'merged' AND c.review_status != 'hidden' "
            "ORDER BY c.published_at DESC LIMIT ?",
            (exclude_id, limit),
        )
        for r in rows:
            facts = json.loads(r.get("facts_vi_json") or "[]")
            r["facts_text"] = " ".join(str(x) for x in facts) if isinstance(facts, list) else ""
        return rows

    def save_deep_analysis(self, db_cluster_id: str, payload: dict[str, Any]) -> None:
        title_vi = (payload.get("title_vi") or "").strip()
        chain_json = json.dumps(payload.get("transmission_chain") or [], ensure_ascii=False)
        if title_vi:
            self._exec(
                "UPDATE clusters SET "
                "evidence_level = ?, confidence = ?, title_vi = ?, "
                "facts_en_json = ?, facts_vi_json = ?, "
                "so_what_en = ?, so_what_vi = ?, "
                "transmission_en_json = ?, transmission_vi_json = ?, "
                "transmission_chain_json = ?, "
                "winners_en_json = ?, winners_vi_json = ?, "
                "losers_en_json = ?, losers_vi_json = ?, "
                "watch_next_en_json = ?, watch_next_vi_json = ?, "
                "deep_analysis_json = ? "
                "WHERE id = ?",
                (
                    payload["evidence_level"],
                    payload["confidence"],
                    title_vi,
                    json.dumps(payload["facts_en"], ensure_ascii=False),
                    json.dumps(payload["facts_vi"], ensure_ascii=False),
                    payload["so_what_en"],
                    payload["so_what_vi"],
                    json.dumps(payload["transmission_en"], ensure_ascii=False),
                    json.dumps(payload["transmission_vi"], ensure_ascii=False),
                    chain_json,
                    json.dumps(payload["winners_en"], ensure_ascii=False),
                    json.dumps(payload["winners_vi"], ensure_ascii=False),
                    json.dumps(payload["losers_en"], ensure_ascii=False),
                    json.dumps(payload["losers_vi"], ensure_ascii=False),
                    json.dumps(payload["watch_next_en"], ensure_ascii=False),
                    json.dumps(payload["watch_next_vi"], ensure_ascii=False),
                    json.dumps(payload["deep_analysis"], ensure_ascii=False),
                    db_cluster_id,
                ),
            )
        else:
            self._exec(
                "UPDATE clusters SET "
                "evidence_level = ?, confidence = ?, "
                "facts_en_json = ?, facts_vi_json = ?, "
                "so_what_en = ?, so_what_vi = ?, "
                "transmission_en_json = ?, transmission_vi_json = ?, "
                "transmission_chain_json = ?, "
                "winners_en_json = ?, winners_vi_json = ?, "
                "losers_en_json = ?, losers_vi_json = ?, "
                "watch_next_en_json = ?, watch_next_vi_json = ?, "
                "deep_analysis_json = ? "
                "WHERE id = ?",
                (
                    payload["evidence_level"],
                    payload["confidence"],
                    json.dumps(payload["facts_en"], ensure_ascii=False),
                    json.dumps(payload["facts_vi"], ensure_ascii=False),
                    payload["so_what_en"],
                    payload["so_what_vi"],
                    json.dumps(payload["transmission_en"], ensure_ascii=False),
                    json.dumps(payload["transmission_vi"], ensure_ascii=False),
                    chain_json,
                    json.dumps(payload["winners_en"], ensure_ascii=False),
                    json.dumps(payload["winners_vi"], ensure_ascii=False),
                    json.dumps(payload["losers_en"], ensure_ascii=False),
                    json.dumps(payload["losers_vi"], ensure_ascii=False),
                    json.dumps(payload["watch_next_en"], ensure_ascii=False),
                    json.dumps(payload["watch_next_vi"], ensure_ascii=False),
                    json.dumps(payload["deep_analysis"], ensure_ascii=False),
                    db_cluster_id,
                ),
            )
        self._conn.commit()

    def update_cluster_from_scored(self, db_cluster_id: str, sc: ScoredCluster, auto_approve: bool = False) -> None:
        slug = (sc.storyline_key or "").strip().lower() or None
        if slug:
            self.upsert_storyline(
                slug=slug,
                title_en=_slug_to_title(slug),
                title_vi=_slug_to_title(slug),
            )
        review_status = (
            "approved"
            if (auto_approve and sc.bucket in ("daily_feed", "perspective", "timeline_only"))
            else None
        )
        params: list[Any] = [
            slug,
            sc.is_inflection_point if self.is_postgres else int(sc.is_inflection_point),
            sc.bucket,
            sc.event_type,
            sc.impact_norm,
            sc.consensus_norm,
            sc.vn_relevance_norm,
            sc.novelty_norm,
            sc.total_score,
            sc.scoring_mode,
            sc.title_en,
            sc.title_vi,
            json.dumps(sc.bullets_en, ensure_ascii=False),
            json.dumps(sc.bullets_vi, ensure_ascii=False),
            sc.vn_implication_en,
            sc.vn_implication_vi,
            sc.evidence_level,
            sc.confidence,
            json.dumps(sc.facts_en, ensure_ascii=False),
            json.dumps(sc.facts_vi, ensure_ascii=False),
            sc.so_what_en,
            sc.so_what_vi,
            json.dumps(sc.transmission_en, ensure_ascii=False),
            json.dumps(sc.transmission_vi, ensure_ascii=False),
            json.dumps(sc.winners_en, ensure_ascii=False),
            json.dumps(sc.winners_vi, ensure_ascii=False),
            json.dumps(sc.losers_en, ensure_ascii=False),
            json.dumps(sc.losers_vi, ensure_ascii=False),
            json.dumps(sc.watch_next_en, ensure_ascii=False),
            json.dumps(sc.watch_next_vi, ensure_ascii=False),
            sc.reason_en,
            sc.reason_vi,
        ]
        set_sql = (
            "storyline_slug = ?, is_inflection_point = ?, bucket = ?, event_type = ?, "
            "impact_norm = ?, consensus_norm = ?, vn_relevance_norm = ?, novelty_norm = ?, "
            "total_score = ?, scoring_mode = ?, title_en = ?, title_vi = ?, "
            "bullets_en_json = ?, bullets_vi_json = ?, vn_implication_en = ?, vn_implication_vi = ?, "
            "evidence_level = ?, confidence = ?, facts_en_json = ?, facts_vi_json = ?, "
            "so_what_en = ?, so_what_vi = ?, transmission_en_json = ?, transmission_vi_json = ?, "
            "winners_en_json = ?, winners_vi_json = ?, losers_en_json = ?, losers_vi_json = ?, "
            "watch_next_en_json = ?, watch_next_vi_json = ?, reason_en = ?, reason_vi = ?"
        )
        if review_status is not None:
            set_sql += ", review_status = ?"
            params.append(review_status)
        params.append(db_cluster_id)
        self._exec(f"UPDATE clusters SET {set_sql} WHERE id = ?", tuple(params))
        self._conn.commit()

    def get_seen_report_urls(self) -> set[str]:
        rows = self._fetchall("SELECT canonical_url FROM reports")
        return {str(r["canonical_url"]) for r in rows}

    def get_existing_report_titles(self) -> list[tuple[str, str]]:
        rows = self._fetchall("SELECT author_or_firm, title_vi FROM reports")
        return [(str(r["author_or_firm"] or ""), str(r["title_vi"] or "")) for r in rows]

    def upsert_report(self, report: dict[str, Any]) -> bool:
        now = _now_iso()
        canon = str(report["canonical_url"]).strip()
        existing = self._fetchone("SELECT id FROM reports WHERE canonical_url = ? OR id = ?", (canon, report["id"]))
        ai_flag = bool(report.get("ai_assisted", False))
        pin_flag = bool(report.get("is_pinned", False))
        takeaways_vi = json.dumps(report.get("takeaways_vi") or [], ensure_ascii=False)
        takeaways_en = json.dumps(report.get("takeaways_en") or [], ensure_ascii=False)

        if existing:
            self._exec(
                "UPDATE reports SET "
                "author_or_firm = ?, topic_tag = ?, title_vi = ?, title_en = ?, "
                "summary_vi = ?, summary_en = ?, takeaways_vi_json = ?, takeaways_en_json = ?, "
                "evidence_level = ?, ai_assisted = ?, image_url = ?, report_url = ?, pdf_url = ?, "
                "published_at = ? "
                "WHERE id = ?",
                (
                    str(report["author_or_firm"]),
                    str(report.get("topic_tag") or "macro"),
                    str(report["title_vi"]),
                    str(report["title_en"]),
                    str(report.get("summary_vi") or ""),
                    str(report.get("summary_en") or ""),
                    takeaways_vi,
                    takeaways_en,
                    str(report.get("evidence_level") or "snippet"),
                    ai_flag if self.is_postgres else int(ai_flag),
                    str(report.get("image_url") or ""),
                    str(report["report_url"]),
                    str(report.get("pdf_url") or ""),
                    report.get("published_at") or now,
                    existing["id"],
                ),
            )
            self._conn.commit()
            return False

        self._exec(
            "INSERT INTO reports ("
            "id, canonical_url, source_id, source_type, author_or_firm, region, topic_tag, "
            "title_vi, title_en, summary_vi, summary_en, takeaways_vi_json, takeaways_en_json, "
            "evidence_level, ai_assisted, image_url, report_url, pdf_url, published_at, "
            "review_status, is_pinned, created_at"
            ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                str(report["id"]),
                canon,
                str(report["source_id"]),
                str(report["source_type"]),
                str(report["author_or_firm"]),
                str(report.get("region") or "vn"),
                str(report.get("topic_tag") or "macro"),
                str(report["title_vi"]),
                str(report["title_en"]),
                str(report.get("summary_vi") or ""),
                str(report.get("summary_en") or ""),
                takeaways_vi,
                takeaways_en,
                str(report.get("evidence_level") or "snippet"),
                ai_flag if self.is_postgres else int(ai_flag),
                str(report.get("image_url") or ""),
                str(report["report_url"]),
                str(report.get("pdf_url") or ""),
                report.get("published_at") or now,
                str(report.get("review_status") or "approved"),
                pin_flag if self.is_postgres else int(pin_flag),
                now,
            ),
        )
        self._conn.commit()
        return True

    def get_reports(self, include_hidden: bool = False, limit: int = 50) -> list[dict[str, Any]]:
        if include_hidden:
            return self._fetchall(
                "SELECT * FROM reports ORDER BY is_pinned DESC, published_at DESC, created_at DESC LIMIT ?",
                (limit,),
            )
        return self._fetchall(
            "SELECT * FROM reports WHERE review_status = 'approved' "
            "ORDER BY is_pinned DESC, published_at DESC, created_at DESC LIMIT ?",
            (limit,),
        )

    def get_seen_politics_urls(self) -> set[str]:
        rows = self._fetchall("SELECT canonical_url FROM politics_items")
        return {str(r["canonical_url"]) for r in rows}

    def get_existing_politics_titles(self) -> list[str]:
        rows = self._fetchall("SELECT title_vi FROM politics_items ORDER BY published_at DESC LIMIT 200")
        return [str(r["title_vi"] or "") for r in rows]

    def upsert_politics_item(self, item: dict[str, Any]) -> bool:
        now = _now_iso()
        canon = str(item["canonical_url"]).strip()
        existing = self._fetchone(
            "SELECT id FROM politics_items WHERE canonical_url = ? OR id = ?",
            (canon, item["id"]),
        )
        ai_flag = bool(item.get("ai_assisted", False))
        if existing:
            self._exec(
                "UPDATE politics_items SET "
                "source_name = ?, region = ?, topic_tag = ?, title_vi = ?, title_en = ?, "
                "summary_vi = ?, summary_en = ?, ai_assisted = ?, image_url = ?, "
                "article_url = ?, published_at = ? "
                "WHERE id = ?",
                (
                    str(item["source_name"]),
                    str(item["region"]),
                    str(item.get("topic_tag") or "policy"),
                    str(item["title_vi"]),
                    str(item["title_en"]),
                    str(item.get("summary_vi") or ""),
                    str(item.get("summary_en") or ""),
                    ai_flag if self.is_postgres else int(ai_flag),
                    str(item.get("image_url") or ""),
                    str(item["article_url"]),
                    item.get("published_at") or now,
                    existing["id"],
                ),
            )
            self._conn.commit()
            return False

        self._exec(
            "INSERT INTO politics_items ("
            "id, canonical_url, source_id, source_name, region, topic_tag, "
            "title_vi, title_en, summary_vi, summary_en, ai_assisted, "
            "image_url, article_url, published_at, review_status, created_at"
            ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                str(item["id"]),
                canon,
                str(item["source_id"]),
                str(item["source_name"]),
                str(item["region"]),
                str(item.get("topic_tag") or "policy"),
                str(item["title_vi"]),
                str(item["title_en"]),
                str(item.get("summary_vi") or ""),
                str(item.get("summary_en") or ""),
                ai_flag if self.is_postgres else int(ai_flag),
                str(item.get("image_url") or ""),
                str(item["article_url"]),
                item.get("published_at") or now,
                str(item.get("review_status") or "approved"),
                now,
            ),
        )
        self._conn.commit()
        return True

    def get_politics_items(self, limit: int = 40) -> list[dict[str, Any]]:
        return self._fetchall(
            "SELECT * FROM politics_items WHERE review_status = 'approved' "
            "ORDER BY published_at DESC, created_at DESC LIMIT ?",
            (limit,),
        )
