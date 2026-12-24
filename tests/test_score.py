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


def test_score_clusters_batches_gemini_requests_and_includes_watchlist():
    import json

    calls: list[str] = []

    class BatchModels:
        def generate_content(self, **kwargs):
            calls.append(kwargs["contents"])
            # Extract cluster IDs referenced in the prompt.
            import re

            ids = re.findall(r"cluster_id:\s*(c-\d+)", kwargs["contents"])
            payload = [
                {
                    "cluster_id": cid,
                    "event_type": "hard_event",
                    "storyline_key": "fed-rate-cycle",
                    "impact": 80,
                    "consensus": 75,
                    "vn_relevance": 82,
                    "novelty": 78,
                    "title_en": f"EN {cid}",
                    "title_vi": f"VI {cid}",
                    "bullets_en": ["Fact 1"],
                    "bullets_vi": ["Dữ kiện 1"],
                    "vn_implication_en": "Affects USD/VND",
                    "vn_implication_vi": "Ảnh hưởng USD/VND",
                    "reason_en": "Clear policy event",
                    "reason_vi": "Sự kiện chính sách rõ ràng",
                }
                for cid in ids
            ]

            class Resp:
                text = json.dumps(payload)

            return Resp()

    class BatchGemini:
        models = BatchModels()

    weights = load_weights(ROOT / "config" / "weights.yaml")
    clusters = []
    for i in range(1, 10):
        c = _cluster(
            f"Federal Reserve policy rate update #{i} with 25 bps change",
            best_tier=1,
            indep_count=1,
            summary="Fed announced rate policy decision.",
        )
        c.cluster_id = f"c-{i:03d}"
        clusters.append(c)
    # High-scoring Tier-2 single-source (Watchlist candidate)
    wl = _cluster(
        "SBV cuts policy interest rate and Vietnam GDP credit ratio hits 155%",
        best_tier=2,
        indep_count=1,
        summary="State Bank of Vietnam announced a 50 bps rate cut as credit to GDP hit 155%.",
        region="vn",
    )
    wl.cluster_id = "c-010"
    clusters.append(wl)
    # Low-scoring Tier-2 single-source (should stay heuristic)
    low = _cluster("Small local store opens branch", best_tier=2, indep_count=1, summary="Minor update.")
    low.cluster_id = "c-011"
    clusters.append(low)

    results = score_clusters(
        clusters,
        weights,
        gemini_client=BatchGemini(),
        batch_size=8,
        max_gemini_clusters=60,
        sleep_sec=0.0,
    )
    by_id = {r.cluster.cluster_id: r for r in results}
    assert len(calls) == 2
    assert by_id["c-001"].scoring_mode == "gemini"
    assert by_id["c-001"].title_vi == "VI c-001"
    assert by_id["c-010"].scoring_mode == "gemini"
    assert by_id["c-011"].scoring_mode == "heuristic"


def test_score_clusters_batch_failure_falls_back_without_aborting_other_batches():
    import json
    import re

    call_idx = 0

    class FlakyModels:
        def generate_content(self, **kwargs):
            nonlocal call_idx
            call_idx += 1
            if call_idx == 1:
                raise RuntimeError("429 RESOURCE_EXHAUSTED")
            ids = re.findall(r"cluster_id:\s*(c-\d+)", kwargs["contents"])

            class Resp:
                text = json.dumps(
                    [
                        {
                            "cluster_id": cid,
                            "event_type": "hard_event",
                            "storyline_key": "fed-rate-cycle",
                            "impact": 75,
                            "consensus": 70,
                            "vn_relevance": 70,
                            "novelty": 70,
                            "title_en": f"EN {cid}",
                            "title_vi": f"VI {cid}",
                            "bullets_en": [],
                            "bullets_vi": [],
                            "vn_implication_en": "",
                            "vn_implication_vi": "",
                            "reason_en": "OK",
                            "reason_vi": "OK",
                        }
                        for cid in ids
                    ]
                )

            return Resp()

    class FlakyGemini:
        models = FlakyModels()

    weights = load_weights(ROOT / "config" / "weights.yaml")
    clusters = []
    for i in range(1, 5):
        c = _cluster(f"Fed update #{i}", best_tier=1, indep_count=1)
        c.cluster_id = f"c-{i:03d}"
        clusters.append(c)

    results = score_clusters(
        clusters,
        weights,
        gemini_client=FlakyGemini(),
        batch_size=2,
        sleep_sec=0.0,
    )
    modes = {r.cluster.cluster_id: r.scoring_mode for r in results}
    assert call_idx == 2
    assert list(modes.values()).count("heuristic") == 2
    assert list(modes.values()).count("gemini") == 2
