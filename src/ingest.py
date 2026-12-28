from __future__ import annotations

import argparse
import json
import time
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path

from dotenv import load_dotenv

from src.clean import clean_and_dedupe_urls
from src.cluster import cluster_articles
from src.db import NewsDB
from src.deep_analyze import (
    deep_analyze_cluster,
    fetch_article_full_text,
    find_related_clusters,
    lookup_free_alternate_coverage,
)
from src.fetch import enrich_cluster_primaries, fetch_all_sources
from src.main import _init_gemini_client
from src.models import Article, EventCluster, FeedHealth, ScoredCluster, load_sources, load_storylines, load_weights
from src.politics_ingest import ingest_politics
from src.reports_ingest import ingest_reports
from src.score import score_clusters

ICT = timezone(timedelta(hours=7))


def _default_slot_ict() -> str:
    hour = datetime.now(ICT).hour
    if hour < 11:
        return "morning"
    if hour < 16:
        return "midday"
    return "evening"


def _parse_iso_dt(val: str | None) -> datetime | None:
    if not val:
        return None
    try:
        return datetime.fromisoformat(val)
    except ValueError:
        return None


def seed_from_spike_json(
    db: NewsDB,
    clusters_json: Path,
    health_json: Path | None = None,
    slot: str = "morning",
    auto_publish: bool = False,
) -> str:
    raw_clusters = json.loads(clusters_json.read_text(encoding="utf-8"))
    scored: list[ScoredCluster] = []

    for row in raw_clusters:
        p = row["primary"]
        primary_art = Article(
            source_id=p.get("source_id", "unknown"),
            source_name=p["source_name"],
            region=p.get("region", "global"),
            tier=int(p.get("tier", 2)),
            paywall=bool(p.get("paywall", False)),
            lang=p.get("lang", "en"),
            title=p["title"],
            url=p["url"],
            summary="",
            published_at=_parse_iso_dt(p.get("published_at")),
            timestamp_missing=bool(p.get("timestamp_missing", False)),
            via_google_news_rss=bool(p.get("via_google_news_rss", False)),
            canonical_url=p["url"],
        )
        refs = [
            Article(
                source_id=r["source_name"].lower().replace(" ", "_"),
                source_name=r["source_name"],
                region=p.get("region", "global"),
                tier=int(r.get("tier", 2)),
                paywall=bool(r.get("paywall", False)),
                lang=p.get("lang", "en"),
                title=r["title"],
                url=r["url"],
                summary="",
                cited_outlet=r.get("cited_outlet"),
                via_google_news_rss=bool(r.get("via_google_news_rss", False)),
                canonical_url=r["url"],
            )
            for r in row.get("reference_sources", [])
        ]
        cluster = EventCluster(
            cluster_id=row["cluster_id"],
            articles=[primary_art, *refs],
            primary_article=primary_art,
            reference_sources=refs,
            best_tier=int(row["best_tier"]),
            independent_source_count=int(row["independent_source_count"]),
            independent_source_names=list(row.get("independent_source_names", [])),
            rehash_count=int(row.get("rehash_count", 0)),
            clustering_mode=row.get("clustering_mode", "tfidf"),
        )
        scored.append(
            ScoredCluster(
                cluster=cluster,
                trust_passed=bool(row["trust_passed"]),
                trust_reason=str(row.get("trust_reason", "")),
                event_type=str(row.get("event_type", "hard_event")),
                storyline_key=str(row.get("storyline_key", "")),
                impact_norm=float(row["impact_norm"]),
                consensus_norm=float(row["consensus_norm"]),
                vn_relevance_norm=float(row["vn_relevance_norm"]),
                novelty_norm=float(row["novelty_norm"]),
                total_score=float(row["total_score"]),
                bucket=str(row["bucket"]),
                scoring_mode=str(row.get("scoring_mode", "heuristic")),
                reason_en=str(row.get("reason_en", "")),
                reason_vi=str(row.get("reason_vi", "")),
                title_en=str(row["title_en"]),
                title_vi=str(row["title_vi"]),
                bullets_en=list(row.get("bullets_en", [])),
                bullets_vi=list(row.get("bullets_vi", [])),
                vn_implication_en=str(row.get("vn_implication_en", "")),
                vn_implication_vi=str(row.get("vn_implication_vi", "")),
                is_inflection_point=bool(row.get("is_inflection_point", row["bucket"] == "daily_feed")),
            )
        )

    edition_date = datetime.now(ICT).strftime("%Y-%m-%d")
    ed_id = db.create_edition(
        edition_date=edition_date,
        slot=slot,
        raw_count=sum(len(s.cluster.articles) for s in scored),
        in_scope_count=sum(len(s.cluster.articles) for s in scored),
        cluster_count=len(scored),
    )
    db.save_scored_clusters(ed_id, scored, auto_approve=auto_publish)

    if health_json and health_json.exists():
        raw_health = json.loads(health_json.read_text(encoding="utf-8"))
        health_rows = [
            FeedHealth(
                source_id=h["source_id"],
                source_name=h["source_name"],
                region=h["region"],
                tier=int(h["tier"]),
                paywall=bool(h.get("paywall", False)),
                url_used=h.get("url_used", ""),
                via_google_news_rss=bool(h.get("via_google_news_rss", False)),
                status=h["status"],
                http_status=h.get("http_status"),
                item_count_raw=int(h.get("item_count_raw", 0)),
                item_count_kept=int(h.get("item_count_kept", 0)),
                error=str(h.get("error", "")),
            )
            for h in raw_health
        ]
        db.save_feed_health(ed_id, health_rows)

    if auto_publish:
        db.publish_edition(ed_id, approve_draft_daily=True)
    return ed_id


def _run_deep_analysis_for_targets(
    db: NewsDB,
    targets: list[dict[str, object]],
    gemini_client: object,
    chat_model: str,
) -> int:
    done = 0
    made_lookup = False
    for idx, row in enumerate(targets, start=1):
        cid = str(row["id"])
        arts = db.get_cluster_articles(cid)
        is_paywall = bool(row.get("primary_paywall"))
        is_gnews = bool(row.get("primary_via_gnews"))
        full_text = fetch_article_full_text(
            str(row.get("primary_url") or ""),
            paywall=is_paywall,
            via_gnews=is_gnews,
        )
        target_for_match = dict(row)
        target_for_match["facts_text"] = " ".join(str(a.get("summary") or "") for a in arts)
        candidates = db.get_related_candidate_clusters(exclude_id=cid)
        related = find_related_clusters(target_for_match, candidates, max_items=3)

        # For paywalled or headline-only items lacking direct full_text, search trusted free coverage.
        has_snippet = any(len(str(a.get("summary") or "").strip()) >= 80 for a in arts)
        if is_paywall or (not full_text and not has_snippet):
            if made_lookup:
                time.sleep(1.0)
            lang = "vi" if any(str(a.get("lang") or "") == "vi" for a in arts) else "en"
            lookup_title = str(row.get("title_en") or row.get("title_vi") or "") if lang == "en" else str(row.get("title_vi") or row.get("title_en") or "")
            free_hits = lookup_free_alternate_coverage(lookup_title, lang=lang, max_items=2)
            made_lookup = True
            if free_hits:
                related = [*free_hits, *related][:4]

        try:
            payload = deep_analyze_cluster(
                target_row=row,
                target_articles=arts,
                related_rows=related,
                full_text=full_text,
                gemini_client=gemini_client,
                chat_model=chat_model,
            )
            db.save_deep_analysis(cid, payload)
            done += 1
            da = payload["deep_analysis"]
            print(
                f"  [{idx}/{len(targets)}] {cid} | used={da['evidence_used']} "
                f"chars={da['source_chars']} related={len(da['related_sources'])} "
                f"ratios={len(da['ratios_vi'])} counter={len(da['counter_vi'])}"
            )
        except Exception as exc:
            print(f"  [{idx}/{len(targets)}] {cid} FAILED: {exc}")
    return done


def main(argv: list[str] | None = None) -> int:
    load_dotenv()
    parser = argparse.ArgumentParser(description="Incremental financial news ingestion into SQLite/Postgres")
    parser.add_argument("--slot", choices=("morning", "midday", "evening"), default=_default_slot_ict())
    parser.add_argument("--hours", type=int, default=24, help="Lookback window in hours (default: 24)")
    parser.add_argument("--no-llm", action="store_true", help="Force heuristic + TF-IDF mode")
    parser.add_argument("--auto-publish", action="store_true", help="Auto-approve & publish edition immediately")
    parser.add_argument("--from-spike", type=Path, default=None, help="Seed DB directly from Spike clusters.json")
    parser.add_argument("--health-json", type=Path, default=Path("output/feed_health.json"))
    parser.add_argument("--sources", type=Path, default=Path("config/sources.yaml"))
    parser.add_argument("--weights", type=Path, default=Path("config/weights.yaml"))
    parser.add_argument("--storylines", type=Path, default=Path("config/storylines.yaml"))
    parser.add_argument("--batch-size", type=int, default=5)
    parser.add_argument("--max-gemini", type=int, default=60)
    parser.add_argument("--reset-db", action="store_true", help="Drop and recreate local SQLite DB before ingest")
    parser.add_argument("--rescore-heuristic", action="store_true", help="Retry Gemini scoring on existing heuristic snippet clusters in DB")
    parser.add_argument("--deep-analyze", action="store_true", help="Run 4-layer deep analysis (full text + free alternate coverage + related DB articles)")
    parser.add_argument("--no-deep", action="store_true", help="Skip automatic Deep Analyst v2 step at end of ingest")
    parser.add_argument("--only-published", action="store_true", help="With --deep-analyze, target only approved published items")
    parser.add_argument("--only-missing-deep", action="store_true", help="With --deep-analyze, skip items already upgraded")
    parser.add_argument("--deep-limit", type=int, default=12, help="Max clusters to deep-analyze per run (default: 12)")
    parser.add_argument("--no-reports", action="store_true", help="Skip syncing public brokerage/Substack reports")
    parser.add_argument("--reports-config", type=Path, default=Path("config/reports_sources.yaml"))
    parser.add_argument("--no-politics", action="store_true", help="Skip syncing isolated politics RSS items")
    parser.add_argument("--politics-config", type=Path, default=Path("config/politics_sources.yaml"))
    args = parser.parse_args(argv)

    if args.reset_db and Path("data/finnews.db").exists():
        Path("data/finnews.db").unlink()

    db = NewsDB()
    try:
        db.init_schema()
        curated_storylines = load_storylines(args.storylines) if args.storylines.exists() else []
        if curated_storylines:
            db.seed_curated_storylines(curated_storylines)

        if args.deep_analyze:
            gemini_client, chat_model, _ = _init_gemini_client(args.no_llm)
            if gemini_client is None:
                print("[error] --deep-analyze requires GEMINI_API_KEY and no --no-llm flag.")
                return 1
            targets = db.get_clusters_for_deep_analysis(
                buckets=("daily_feed", "perspective", "timeline_only"),
                only_published=args.only_published,
                only_missing_deep=args.only_missing_deep,
                limit=args.deep_limit,
            )
            print(f"[deep] Analyzing {len(targets)} clusters (only_published={args.only_published})...")
            done = _run_deep_analysis_for_targets(db, targets, gemini_client, chat_model)
            print(f"[deep] Upgraded {done}/{len(targets)} clusters.")
            return 0

        if args.rescore_heuristic:
            weights = load_weights(args.weights)
            gemini_client, chat_model, _ = _init_gemini_client(args.no_llm)
            if gemini_client is None:
                print("[error] --rescore-heuristic requires GEMINI_API_KEY and no --no-llm flag.")
                return 1
            rows = db.get_clusters_for_rescore(min_score=weights.watchlist_threshold)
            print(f"[rescore] Found {len(rows)} heuristic snippet/full clusters >= {weights.watchlist_threshold}...")
            event_clusters: list[EventCluster] = []
            id_by_short: dict[str, str] = {}
            for r in rows:
                arts_rows = db.get_cluster_articles(r["id"])
                arts = [
                    Article(
                        source_id=a["source_id"],
                        source_name=a["source_name"],
                        region=a["region"],
                        tier=int(a["tier"]),
                        paywall=bool(a["paywall"]),
                        lang=a["lang"],
                        title=a["title"],
                        url=a["url"],
                        summary=a["summary"] or "",
                        published_at=_parse_iso_dt(a["published_at"]),
                        via_google_news_rss=bool(a["via_google_news_rss"]),
                        canonical_url=a["canonical_url"],
                        cited_outlet=a["cited_outlet"],
                    )
                    for a in arts_rows
                ]
                if not arts:
                    continue
                primary = next((a for a in arts if a.url == r["primary_url"]), arts[0])
                refs = [a for a in arts if a.url != primary.url]
                short_id = str(r["id"]).split(":", 1)[-1]
                id_by_short[short_id] = str(r["id"])
                event_clusters.append(
                    EventCluster(
                        cluster_id=short_id,
                        articles=arts,
                        primary_article=primary,
                        reference_sources=refs,
                        best_tier=int(r["best_tier"]),
                        independent_source_count=int(r["independent_source_count"]),
                        independent_source_names=json.loads(r["independent_source_names_json"] or "[]"),
                        rehash_count=int(r["rehash_count"] or 0),
                        clustering_mode=str(r["clustering_mode"] or "gemini_embed"),
                    )
                )
            scored = score_clusters(
                event_clusters,
                weights,
                gemini_client=gemini_client,
                chat_model=chat_model,
                batch_size=args.batch_size,
                max_gemini_clusters=len(event_clusters),
                curated_storylines=curated_storylines,
                force_all=True,
            )
            updated = 0
            for sc in scored:
                if sc.scoring_mode == "gemini":
                    db.update_cluster_from_scored(id_by_short[sc.cluster.cluster_id], sc, auto_approve=args.auto_publish)
                    updated += 1
            print(f"[rescore] Updated {updated}/{len(event_clusters)} clusters with Gemini analysis.")
            return 0
        if args.from_spike is not None:
            ed_id = seed_from_spike_json(
                db,
                args.from_spike,
                args.health_json if args.health_json.exists() else None,
                slot=args.slot,
                auto_publish=args.auto_publish,
            )
            print(f"[seed] Imported Spike JSON into edition {ed_id} (auto_publish={args.auto_publish})")
            return 0

        sources = load_sources(args.sources)
        weights = load_weights(args.weights)
        gemini_client, chat_model, embed_model = _init_gemini_client(args.no_llm)

        seen_urls = db.get_seen_urls()
        active_storylines = db.get_active_storylines(limit=20)
        print(f"[1/5] Fetching {len(sources)} sources ({args.hours}h, {len(seen_urls)} seen URLs in DB)...")
        raw_articles, health = fetch_all_sources(
            sources, hours=args.hours, max_items_per_source=weights.max_items_per_source
        )

        kept, dropped = clean_and_dedupe_urls(raw_articles, weights)
        fresh = [a for a in kept if (a.canonical_url or a.url) not in seen_urls]
        print(f"[2/5] In-scope: {len(kept)} (dropped {len(dropped)}) → Fresh unseen: {len(fresh)}")

        clusters = cluster_articles(fresh, weights, gemini_client=gemini_client, embed_model=embed_model)
        enriched = enrich_cluster_primaries(clusters)
        print(
            f"[3/5] Formed {len(clusters)} clusters (enriched {enriched} direct primaries); "
            f"scoring with {len(active_storylines)} active storylines..."
        )
        scored = score_clusters(
            clusters,
            weights,
            gemini_client=gemini_client,
            chat_model=chat_model,
            batch_size=args.batch_size,
            max_gemini_clusters=args.max_gemini,
            active_storylines=active_storylines,
            curated_storylines=curated_storylines,
        )

        edition_date = datetime.now(ICT).strftime("%Y-%m-%d")
        ed_id = db.create_edition(
            edition_date=edition_date,
            slot=args.slot,
            raw_count=len(raw_articles),
            in_scope_count=len(fresh),
            cluster_count=len(scored),
        )
        db.save_scored_clusters(ed_id, scored, auto_approve=args.auto_publish)
        db.save_feed_health(ed_id, health)
        if args.auto_publish:
            db.publish_edition(ed_id, approve_draft_daily=True)

        counts = Counter(sc.bucket for sc in scored)
        print(f"[4/5] Saved edition {ed_id} (status={'published' if args.auto_publish else 'draft'}): {dict(counts)}")

        # Step 5: Automatically run Deep Analyst v2 (+ free alternate coverage lookup for paywalls) at 0đ.
        if gemini_client is not None and not args.no_deep and args.deep_limit > 0:
            deep_targets = db.get_clusters_for_deep_analysis(
                buckets=("daily_feed", "perspective", "timeline_only"),
                only_missing_deep=True,
                edition_id=ed_id,
                limit=args.deep_limit,
            )
            if deep_targets:
                print(f"[5/5] Auto Deep Analyst v2 on {len(deep_targets)} edition clusters...")
                upgraded = _run_deep_analysis_for_targets(db, deep_targets, gemini_client, chat_model)
                print(f"[5/5] Deep-analyzed {upgraded}/{len(deep_targets)} clusters.")

        # Step 6: Sync 0đ public macro brokerage reports & Substack essays into `reports` table.
        if not args.no_reports and args.reports_config.exists():
            print("[6/6] Syncing public Deep Reports (VN brokerage + Macro Substack)...")
            rep_stats = ingest_reports(
                db,
                config_path=args.reports_config,
                gemini_client=gemini_client,
                chat_model=chat_model,
                max_new_ai=12,
            )
            print(
                f"[6/6] Reports synced: {rep_stats['inserted']} new / {rep_stats['fetched']} candidates."
            )

        # Step 7: Sync isolated 0đ Politics & Geopolitics RSS stream into `politics_items`.
        if not args.no_politics and args.politics_config.exists():
            print("[7/7] Syncing Politics & Geopolitics feed (isolated from macro Daily Feed)...")
            pol_stats = ingest_politics(
                db,
                config_path=args.politics_config,
                gemini_client=gemini_client,
                chat_model=chat_model,
                max_total_new=18,
            )
            print(
                f"[7/7] Politics synced: {pol_stats['inserted']} new / {pol_stats['fetched']} candidates."
            )
        return 0
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
