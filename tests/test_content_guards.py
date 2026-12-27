from pathlib import Path
from src.deep_analyze import deep_analyze_cluster
from src.score import _score_batch_with_gemini
from src.models import Article, EventCluster, load_weights


def test_prompts_require_estimate_qualifiers():
    captured_prompts: list[str] = []

    class FakeModels:
        def generate_content(self, **kwargs):
            captured_prompts.append(kwargs["contents"])

            class Resp:
                text = (
                    '{"confidence":"medium","title_vi":"Tín dụng","facts_vi":[],"facts_en":[],'
                    '"ratios_vi":[],"ratios_en":[],"so_what_vi":"OK","so_what_en":"OK",'
                    '"transmission_vi":[],"transmission_en":[],"winners_vi":[],"winners_en":[],'
                    '"losers_vi":[],"losers_en":[],"counter_vi":[],"counter_en":[],'
                    '"watch_next_vi":[],"watch_next_en":[],"falsifier_vi":[],"falsifier_en":[]}'
                )

            return Resp()

    class FakeClient:
        models = FakeModels()

    deep_analyze_cluster(
        target_row={"id": "c-1", "title_vi": "Tín dụng", "title_en": "Credit", "primary_source_name": "CafeF"},
        target_articles=[{"source_name": "CafeF", "summary": "Tín dụng cả năm 2026 ước tăng trên 17%."}],
        related_rows=[],
        full_text="Tín dụng cả năm 2026 ước tăng trên 17%." * 15,
        gemini_client=FakeClient(),
    )
    assert any("ước" in p and "dự kiến" in p for p in captured_prompts)

    # Also verify scoring prompt enforces estimate qualifiers
    captured_score: list[str] = []

    class FakeScoreModels:
        def generate_content(self, **kwargs):
            captured_score.append(kwargs["contents"])

            class Resp:
                text = '[{"cluster_id":"c-1","event_type":"hard_event","storyline_key":"vn-credit-liquidity","impact":70,"consensus":50,"vn_relevance":80,"novelty":60,"confidence":"medium","title_en":"Credit","title_vi":"Tín dụng","facts_en":[],"facts_vi":[],"so_what_en":"","so_what_vi":"","transmission_en":[],"transmission_vi":[],"winners_en":[],"winners_vi":[],"losers_en":[],"losers_vi":[],"watch_next_en":[],"watch_next_vi":[],"reason_en":"","reason_vi":""}]'

            return Resp()

    class FakeScoreClient:
        models = FakeScoreModels()

    art = Article(
        source_id="cafef",
        source_name="CafeF",
        region="vn",
        tier=2,
        paywall=False,
        lang="vi",
        title="Tín dụng ước tăng trên 17%",
        url="https://cafef.vn/x",
        canonical_url="https://cafef.vn/x",
        summary="Tín dụng cả năm 2026 ước tăng trên 17%.",
    )
    cluster = EventCluster(
        cluster_id="c-1",
        articles=[art],
        primary_article=art,
        reference_sources=[],
        best_tier=2,
        independent_source_count=1,
        independent_source_names=["CafeF"],
        rehash_count=0,
    )
    weights = load_weights(Path("config/weights.yaml"))
    _score_batch_with_gemini([cluster], weights, FakeScoreClient(), "gemini-3.5-flash-lite")
    assert any("ước" in p and "dự kiến" in p for p in captured_score)
