from datetime import datetime, timezone
from pathlib import Path

from src.db import NewsDB
from src.models import Article, EventCluster, FeedHealth, ScoredCluster


def _make_scored(cid: str, url: str, source_name: str, tier: int, storyline: str = "fed-rate-cycle", score: float = 82.0) -> ScoredCluster:
    art = Article(
        source_id=source_name.lower().replace(" ", "_"),
        source_name=source_name,
        region="global",
        tier=tier,
        paywall=(source_name == "Bloomberg"),
        lang="en",
        title=f"Headline {cid}",
        url=url,
        summary="Summary",
        published_at=datetime(2026, 12, 24, 3, 0, tzinfo=timezone.utc),
        canonical_url=url,
    )
    cluster = EventCluster(
        cluster_id=cid,
        articles=[art],
        primary_article=art,
        reference_sources=[],
        best_tier=tier,
        independent_source_count=1,
        independent_source_names=[source_name],
        rehash_count=0,
        clustering_mode="gemini_embed",
    )
    return ScoredCluster(
        cluster=cluster,
        trust_passed=True,
        trust_reason="Tier 1",
        event_type="hard_event",
        storyline_key=storyline,
        impact_norm=85.0,
        consensus_norm=75.0,
        vn_relevance_norm=80.0,
        novelty_norm=80.0,
        total_score=score,
        bucket="daily_feed",
        scoring_mode="gemini",
        reason_en="Policy event",
        reason_vi="Sự kiện chính sách",
        title_en=f"EN {cid}",
        title_vi=f"VI {cid}",
        bullets_en=["Bullet 1"],
        bullets_vi=["Ý 1"],
        vn_implication_en="USD/VND pressure",
        vn_implication_vi="Áp lực tỷ giá",
    )


def test_db_saves_edition_dedupes_seen_urls_and_tracks_storylines(tmp_path: Path):
    db = NewsDB(sqlite_path=tmp_path / "test.db")
    db.init_schema()

    ed_id = db.create_edition("2026-12-24", "morning", raw_count=10, in_scope_count=8, cluster_count=2)
    sc1 = _make_scored("c-001", "https://reuters.com/fed-1", "Reuters", tier=1, storyline="fed-rate-cycle", score=84.0)
    sc2 = _make_scored("c-002", "https://bloomberg.com/fed-2", "Bloomberg", tier=1, storyline="fed-rate-cycle", score=78.0)

    db.save_scored_clusters(ed_id, [sc1, sc2], auto_approve=False)
    db.save_feed_health(
        ed_id,
        [
            FeedHealth(
                source_id="reuters",
                source_name="Reuters",
                region="global",
                tier=1,
                paywall=False,
                url_used="https://news.google.com/rss/reuters",
                via_google_news_rss=True,
                status="ok",
                http_status=200,
                item_count_raw=20,
                item_count_kept=15,
            )
        ],
    )

    seen = db.get_seen_urls()
    assert seen == {"https://reuters.com/fed-1", "https://bloomberg.com/fed-2"}

    storylines = db.get_active_storylines(limit=20)
    assert len(storylines) == 1
    assert storylines[0]["slug"] == "fed-rate-cycle"

    # Merge c-002 into c-001
    c1_id = f"{ed_id}:c-001"
    c2_id = f"{ed_id}:c-002"
    db.merge_clusters(target_id=c1_id, source_ids=[c2_id])

    merged_target = db.get_cluster(c1_id)
    merged_source = db.get_cluster(c2_id)
    assert merged_source["review_status"] == "merged"
    assert merged_source["merged_into_id"] == c1_id
    assert merged_target["independent_source_count"] == 2
    assert len(db.get_cluster_articles(c1_id)) == 2

    db.publish_edition(ed_id, approve_draft_daily=True)
    assert db.get_edition(ed_id)["status"] == "published"
    assert db.get_cluster(c1_id)["review_status"] == "approved"
    db.close()
