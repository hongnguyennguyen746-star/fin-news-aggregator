import json
from pathlib import Path

from src.db import NewsDB
from src.ingest import seed_from_spike_json
from src.models import Article, EventCluster, load_weights
from src.score import score_clusters


ROOT = Path(__file__).resolve().parent.parent


def _cluster(cid: str, title: str, best_tier: int = 1) -> EventCluster:
    art = Article(
        source_id="reuters",
        source_name="Reuters",
        region="global",
        tier=best_tier,
        paywall=False,
        lang="en",
        title=title,
        url=f"https://reuters.com/{cid}",
        summary="Details",
        canonical_url=f"https://reuters.com/{cid}",
    )
    return EventCluster(
        cluster_id=cid,
        articles=[art],
        primary_article=art,
        reference_sources=[],
        best_tier=best_tier,
        independent_source_count=1,
        independent_source_names=["Reuters"],
        rehash_count=0,
    )


def test_non_inflection_followup_demotes_to_timeline_only_and_retries_503(monkeypatch):
    monkeypatch.setattr("time.sleep", lambda _s: None)
    attempts = 0

    class RetryModels:
        def generate_content(self, **kwargs):
            nonlocal attempts
            attempts += 1
            if attempts == 1:
                raise RuntimeError("503 UNAVAILABLE")
            assert "fed-rate-cycle" in kwargs["contents"]

            class Resp:
                text = json.dumps(
                    [
                        {
                            "cluster_id": "c-001",
                            "event_type": "hard_event",
                            "storyline_key": "fed-rate-cycle",
                            "is_inflection_point": False,
                            "impact": 80,
                            "consensus": 75,
                            "vn_relevance": 80,
                            "novelty": 75,
                            "title_en": "Fed minutes reiterate previous rate stance",
                            "title_vi": "Biên bản Fed nhắc lại quan điểm lãi suất cũ",
                            "bullets_en": ["No new policy change"],
                            "bullets_vi": ["Không có thay đổi chính sách mới"],
                            "vn_implication_en": "Neutral for VND",
                            "vn_implication_vi": "Trung lập với VND",
                            "reason_en": "Routine follow-up on existing storyline",
                            "reason_vi": "Cập nhật nền của chuỗi sự kiện",
                        }
                    ]
                )

            return Resp()

    class RetryGemini:
        models = RetryModels()

    weights = load_weights(ROOT / "config" / "weights.yaml")
    results = score_clusters(
        [_cluster("c-001", "Fed minutes reiterate stance")],
        weights,
        gemini_client=RetryGemini(),
        active_storylines=[{"slug": "fed-rate-cycle", "title_en": "Fed Rate Cycle"}],
        sleep_sec=0.0,
    )
    assert attempts == 2
    assert results[0].scoring_mode == "gemini"
    assert results[0].is_inflection_point is False
    # High score (>=70) on an existing storyline with is_inflection_point=False -> timeline_only!
    assert results[0].bucket == "timeline_only"


def test_seed_from_spike_json_populates_sqlite_and_publishes(tmp_path: Path):
    clusters_path = tmp_path / "clusters.json"
    health_path = tmp_path / "feed_health.json"
    clusters_path.write_text(
        json.dumps(
            [
                {
                    "cluster_id": "c-001",
                    "bucket": "daily_feed",
                    "event_type": "hard_event",
                    "storyline_key": "fed-rate-cycle",
                    "trust_passed": True,
                    "trust_reason": "Tier 1",
                    "scoring_mode": "gemini",
                    "clustering_mode": "gemini_embed",
                    "best_tier": 1,
                    "independent_source_count": 2,
                    "independent_source_names": ["Reuters", "Yahoo Finance"],
                    "rehash_count": 0,
                    "impact_norm": 85.0,
                    "consensus_norm": 75.0,
                    "vn_relevance_norm": 80.0,
                    "novelty_norm": 80.0,
                    "total_score": 81.0,
                    "title_en": "Fed holds rates",
                    "title_vi": "Fed giữ nguyên lãi suất",
                    "bullets_en": ["Held at 4.25%"],
                    "bullets_vi": ["Giữ ở mức 4,25%"],
                    "vn_implication_en": "Supports VND stability",
                    "vn_implication_vi": "Hỗ trợ ổn định VND",
                    "reason_en": "Major policy event",
                    "reason_vi": "Sự kiện chính sách lớn",
                    "primary": {
                        "source_id": "reuters",
                        "source_name": "Reuters",
                        "region": "global",
                        "tier": 1,
                        "paywall": False,
                        "lang": "en",
                        "title": "Fed holds rates",
                        "url": "https://reuters.com/fed",
                        "published_at": "2026-12-24T02:00:00+00:00",
                        "timestamp_missing": False,
                        "via_google_news_rss": True,
                    },
                    "reference_sources": [
                        {
                            "source_name": "Yahoo Finance",
                            "tier": 2,
                            "paywall": False,
                            "url": "https://finance.yahoo.com/fed",
                            "title": "Fed holds rates",
                            "cited_outlet": None,
                            "via_google_news_rss": True,
                        }
                    ],
                }
            ]
        ),
        encoding="utf-8",
    )
    health_path.write_text(
        json.dumps(
            [
                {
                    "source_id": "reuters",
                    "source_name": "Reuters",
                    "region": "global",
                    "tier": 1,
                    "paywall": False,
                    "url_used": "https://news.google.com/rss",
                    "via_google_news_rss": True,
                    "status": "ok",
                    "http_status": 200,
                    "item_count_raw": 20,
                    "item_count_kept": 12,
                    "error": "",
                }
            ]
        ),
        encoding="utf-8",
    )

    db = NewsDB(sqlite_path=tmp_path / "seed.db")
    db.init_schema()
    ed_id = seed_from_spike_json(db, clusters_path, health_path, slot="morning", auto_publish=True)
    assert db.get_edition(ed_id)["status"] == "published"
    assert len(db.get_active_storylines()) == 1
    assert len(db.get_cluster_articles(f"{ed_id}:c-001")) == 2
    db.close()
