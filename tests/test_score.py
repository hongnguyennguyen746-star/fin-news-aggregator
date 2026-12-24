from pathlib import Path

from src.models import Article, EventCluster, load_weights
from src.score import classify_bucket, compute_total_score, passes_trust_gate, score_clusters


ROOT = Path(__file__).resolve().parent.parent


def _cluster(
    title: str,
    best_tier: int,
    indep_count: int,
    summary: str = "",
    region: str = "global",
    lang: str = "en",
    rehash_count: int = 0,
) -> EventCluster:
    art = Article(
        source_id="src",
        source_name="Source",
        region=region,
        tier=best_tier,
        paywall=False,
        lang=lang,
        title=title,
        url="https://example.com/1",
        summary=summary,
        canonical_url="https://example.com/1",
        numeric_token_count=2,
    )
    return EventCluster(
        cluster_id="c-001",
        articles=[art],
        primary_article=art,
        reference_sources=[],
        best_tier=best_tier,
        independent_source_count=indep_count,
        independent_source_names=["Source"] * indep_count,
        rehash_count=rehash_count,
    )


def test_trust_gate_tier0_and_tier1_pass_with_one_source():
    ok0, _ = passes_trust_gate(_cluster("Fed statement", best_tier=0, indep_count=1))
    ok1, _ = passes_trust_gate(_cluster("Reuters exclusive", best_tier=1, indep_count=1))
    assert ok0 is True
    assert ok1 is True


def test_trust_gate_tier2_requires_two_independent_sources():
    fail2, _ = passes_trust_gate(_cluster("CafeF rumor", best_tier=2, indep_count=1))
    pass2, _ = passes_trust_gate(_cluster("Confirmed macro news", best_tier=2, indep_count=2))
    assert fail2 is False
    assert pass2 is True


def test_perspective_only_kept_for_tier0_or_1():
    weights = load_weights(ROOT / "config" / "weights.yaml")
    assert classify_bucket(80, "perspective", True, False, best_tier=2, weights=weights) == "filtered_out"
    assert classify_bucket(60, "perspective", True, False, best_tier=1, weights=weights) == "perspective"
    assert classify_bucket(40, "perspective", True, False, best_tier=0, weights=weights) == "filtered_out"


def test_bucket_boundaries_70_and_45():
    weights = load_weights(ROOT / "config" / "weights.yaml")
    assert compute_total_score(70, 70, 70, 70, weights) == 70.0
    assert classify_bucket(70, "hard_event", True, False, best_tier=1, weights=weights) == "daily_feed"
    assert classify_bucket(62, "hard_event", True, True, best_tier=0, weights=weights) == "timeline_only"
    assert classify_bucket(62, "hard_event", True, False, best_tier=0, weights=weights) == "filtered_out"
    assert classify_bucket(44, "hard_event", True, True, best_tier=0, weights=weights) == "filtered_out"
    assert classify_bucket(85, "hard_event", False, True, best_tier=2, weights=weights) == "watchlist"
    assert classify_bucket(65, "hard_event", False, False, best_tier=2, weights=weights) == "watchlist"
    assert classify_bucket(64, "hard_event", False, False, best_tier=2, weights=weights) == "filtered_out"


def test_perspective_cue_vn_and_redundant_gnews_bullet_suppressed():
    weights = load_weights(ROOT / "config" / "weights.yaml")
    expert = _cluster(
        "Lãi suất tiết kiệm neo cao, cổ phiếu cần sinh lời 17-18%",
        best_tier=2,
        indep_count=1,
        summary="Theo các chuyên gia, mặt bằng lãi suất cao làm thay đổi khẩu vị đầu tư.",
        region="vn",
        lang="vi",
    )
    gnews_dup = _cluster(
        "Sticky US inflation keeps Fed on track for 2027 rate hikes",
        best_tier=1,
        indep_count=1,
        summary="Sticky US inflation keeps Fed on track for 2027 rate hikes Reuters",
        region="global",
        lang="en",
    )
    scored = score_clusters([expert, gnews_dup], weights)
    by_title = {s.title_en: s for s in scored}
    assert by_title[expert.primary_article.title].event_type == "perspective"
    assert by_title[expert.primary_article.title].bucket == "filtered_out"
    assert by_title[gnews_dup.primary_article.title].bullets_en == []


def test_heuristic_scoring_and_gemini_malformed_json_fallback():
    class BadResp:
        text = "{not valid json"

    class BrokenModels:
        def generate_content(self, **_kwargs):
            return BadResp()

    class BrokenGemini:
        models = BrokenModels()

    weights = load_weights(ROOT / "config" / "weights.yaml")
    c = _cluster(
        "SBV cuts policy interest rate by 50 bps to support Vietnam GDP growth",
        best_tier=0,
        indep_count=2,
        summary="The State Bank of Vietnam announced a 50 bps rate cut effective Monday.",
        region="vn",
    )
    results = score_clusters([c], weights, gemini_client=BrokenGemini())
    assert len(results) == 1
    sc = results[0]
    assert sc.scoring_mode == "heuristic"
    assert 0 <= sc.impact_norm <= 100
    assert 0 <= sc.consensus_norm <= 100
    assert 0 <= sc.vn_relevance_norm <= 100
    assert 0 <= sc.novelty_norm <= 100
    assert 0 <= sc.total_score <= 100
    assert sc.title_en == c.primary_article.title
