from pathlib import Path

from src.models import load_sources, load_weights


ROOT = Path(__file__).resolve().parent.parent


def test_load_sources_spans_global_and_vn_with_tiers_and_flags():
    sources = load_sources(ROOT / "config" / "sources.yaml")
    assert len(sources) >= 12

    regions = {s.region for s in sources}
    assert regions == {"global", "vn"}

    tiers = {s.tier for s in sources}
    assert {0, 1, 2}.issubset(tiers)

    by_id = {s.id: s for s in sources}
    for paywalled_id in ("bloomberg", "ft", "wsj"):
        assert paywalled_id in by_id
        assert by_id[paywalled_id].paywall is True

    gnews_sources = [s for s in sources if s.via_google_news_rss]
    assert len(gnews_sources) >= 1


def test_load_weights_matches_spec_defaults():
    weights = load_weights(ROOT / "config" / "weights.yaml")
    assert weights.impact == 35
    assert weights.consensus == 20
    assert weights.vn_relevance == 25
    assert weights.novelty == 20
    assert weights.impact + weights.consensus + weights.vn_relevance + weights.novelty == 100
    assert weights.daily_threshold == 70
    assert weights.timeline_threshold == 45
    assert weights.watchlist_threshold == 65
    assert weights.soft_daily_cap == 25
    assert weights.default_lang == "en"
    assert weights.rehash_similarity_threshold == 0.85
    assert len(weights.scope_include_keywords) > 0
    assert len(weights.scope_exclude_keywords) > 0
    assert len(weights.vn_relevance_keywords) > 0
