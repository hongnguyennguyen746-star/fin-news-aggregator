import json
from datetime import datetime, timezone
from pathlib import Path

from src.models import Article, EventCluster, FeedHealth, ScoredCluster, load_weights
from src.report import write_outputs


ROOT = Path(__file__).resolve().parent.parent


def _sample_scored(title: str = "Fed holds rates steady at 4.25%") -> ScoredCluster:
    art = Article(
        source_id="cnbc",
        source_name="CNBC",
        region="global",
        tier=2,
        paywall=False,
        lang="en",
        title=title,
        url="https://www.cnbc.com/fed-holds",
        summary="Summary text",
        published_at=datetime(2026, 12, 24, 2, 0, tzinfo=timezone.utc),
        canonical_url="https://cnbc.com/fed-holds",
        numeric_token_count=2,
    )
    ref = Article(
        source_id="bloomberg",
        source_name="Bloomberg",
        region="global",
        tier=1,
        paywall=True,
        lang="en",
        title="Fed pauses",
        url="https://www.bloomberg.com/fed",
        canonical_url="https://bloomberg.com/fed",
    )
    cluster = EventCluster(
        cluster_id="c-001",
        articles=[art, ref],
        primary_article=art,
        reference_sources=[ref],
        best_tier=1,
        independent_source_count=2,
        independent_source_names=["Bloomberg", "CNBC"],
        rehash_count=1,
        clustering_mode="tfidf",
    )
    return ScoredCluster(
        cluster=cluster,
        trust_passed=True,
        trust_reason="Tier 1 flagship source",
        event_type="hard_event",
        storyline_key="fed-rate-cycle",
        impact_norm=88.0,
        consensus_norm=75.0,
        vn_relevance_norm=82.0,
        novelty_norm=72.0,
        total_score=81.4,
        bucket="daily_feed",
        scoring_mode="heuristic",
        reason_en="Tier 1 flagship source",
        reason_vi="Nguồn hạng 1",
        title_en=title,
        title_vi=title,
        bullets_en=["Key point"],
        bullets_vi=["Ý chính"],
    )


def _sample_health() -> list[FeedHealth]:
    return [
        FeedHealth(
            source_id="reuters",
            source_name="Reuters",
            region="global",
            tier=1,
            paywall=False,
            url_used="https://news.google.com/rss/search?q=site:reuters.com",
            via_google_news_rss=True,
            status="ok",
            http_status=200,
            item_count_raw=20,
            item_count_kept=12,
        )
    ]


def test_write_outputs_creates_all_four_artifacts(tmp_path: Path):
    weights = load_weights(ROOT / "config" / "weights.yaml")
    paths = write_outputs(
        tmp_path,
        [_sample_scored()],
        _sample_health(),
        weights,
        {"hours": 72, "mode": "heuristic", "raw_articles": 10},
    )
    for key in ("report_html", "clusters_json", "clusters_csv", "feed_health_json"):
        assert key in paths
        assert paths[key].exists()
    data = json.loads(paths["clusters_json"].read_text(encoding="utf-8"))
    assert len(data) == 1
    assert data[0]["cluster_id"] == "c-001"
    assert data[0]["independent_source_count"] == 2
    assert data[0]["rehash_count"] == 1


def test_report_html_escapes_script_injection_and_preserves_vietnamese(tmp_path: Path):
    weights = load_weights(ROOT / "config" / "weights.yaml")
    malicious = '</script><script>alert(1)</script> Ngân hàng Nhà nước'
    paths = write_outputs(
        tmp_path,
        [_sample_scored(title=malicious)],
        _sample_health(),
        weights,
        {"hours": 72, "mode": "heuristic"},
    )
    html_text = paths["report_html"].read_text(encoding="utf-8")
    assert "</script><script>alert(1)</script>" not in html_text
    assert r"<\/script>" in html_text
    assert "Ngân hàng Nhà nước" in html_text
    assert "innerHTML" not in html_text


def test_report_html_contains_sliders_tabs_and_en_default(tmp_path: Path):
    weights = load_weights(ROOT / "config" / "weights.yaml")
    paths = write_outputs(
        tmp_path,
        [_sample_scored()],
        _sample_health(),
        weights,
        {"hours": 72, "mode": "heuristic"},
    )
    html_text = paths["report_html"].read_text(encoding="utf-8")
    for token in (
        'id="w-impact"',
        'id="w-consensus"',
        'id="w-vn"',
        'id="w-novelty"',
        'id="t-daily"',
        'id="t-timeline"',
        'id="t-watchlist"',
        'Daily Feed',
        'Single-Source Watchlist',
        'Timeline Only',
        'Perspective',
        'Filtered Out',
        '"default_lang": "vi"',
        'via Google News RSS',
    ):
        assert token in html_text
