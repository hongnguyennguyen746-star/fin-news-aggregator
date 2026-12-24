from pathlib import Path

from src.cluster import cluster_articles, count_independent_sources, select_representative
from src.models import Article, load_weights


ROOT = Path(__file__).resolve().parent.parent


def _article(
    title: str,
    source_id: str,
    source_name: str,
    tier: int,
    paywall: bool = False,
    summary: str = "",
    cited_outlet: str | None = None,
    numeric_token_count: int = 0,
    region: str = "global",
    lang: str = "en",
) -> Article:
    return Article(
        source_id=source_id,
        source_name=source_name,
        region=region,
        tier=tier,
        paywall=paywall,
        lang=lang,
        title=title,
        url=f"https://{source_id}.example.com/{abs(hash(title))}",
        summary=summary,
        cited_outlet=cited_outlet,
        numeric_token_count=numeric_token_count,
        canonical_url=f"https://{source_id}.example.com/{abs(hash(title))}",
    )


def test_select_representative_prefers_free_over_paywall_tier1():
    bloomberg = _article(
        "Fed keeps rates steady at 4.25%",
        "bloomberg",
        "Bloomberg",
        tier=1,
        paywall=True,
        numeric_token_count=2,
    )
    cnbc = _article(
        "Fed keeps rates steady at 4.25% to 4.50%",
        "cnbc",
        "CNBC",
        tier=2,
        paywall=False,
        numeric_token_count=3,
    )
    primary, refs = select_representative([bloomberg, cnbc])
    assert primary.source_id == "cnbc"
    assert [r.source_id for r in refs] == ["bloomberg"]

    weights = load_weights(ROOT / "config" / "weights.yaml")
    clusters = cluster_articles([bloomberg, cnbc], weights)
    assert len(clusters) == 1
    assert clusters[0].best_tier == 1
    assert clusters[0].primary_article.source_id == "cnbc"


def test_rehash_citation_does_not_inflate_independent_count():
    bloomberg = _article("Fed holds rates", "bloomberg", "Bloomberg", tier=1, paywall=True)
    cafef = _article(
        "Fed giữ nguyên lãi suất theo Bloomberg",
        "cafef",
        "CafeF",
        tier=2,
        cited_outlet="bloomberg",
        region="vn",
        lang="vi",
    )
    vietstock = _article(
        "Lãi suất Fed không đổi theo Bloomberg",
        "vietstock",
        "Vietstock",
        tier=2,
        cited_outlet="bloomberg",
        region="vn",
        lang="vi",
    )
    indep_count, indep_names, rehash_count = count_independent_sources([bloomberg, cafef, vietstock])
    assert indep_count == 1
    assert indep_names == ["Bloomberg"]
    assert rehash_count == 2


def test_shingle_near_duplicate_counts_once():
    text = (
        "Ngân hàng Nhà nước Việt Nam đã phát hành thêm tín phiếu kỳ hạn 28 ngày "
        "nhằm hút bớt thanh khoản dư thừa trên thị trường liên ngân hàng hôm nay"
    )
    a1 = _article("NHNN phát hành tín phiếu 28 ngày", "cafef", "CafeF", tier=2, summary=text, region="vn", lang="vi")
    a2 = _article(
        "NHNN phát hành tín phiếu 28 ngày",
        "vietstock",
        "Vietstock",
        tier=2,
        summary=text,
        region="vn",
        lang="vi",
    )
    indep_count, _, rehash_count = count_independent_sources([a1, a2], rehash_threshold=0.85)
    assert indep_count == 1
    assert rehash_count == 1


def test_tfidf_fallback_groups_same_event_and_separates_unrelated():
    weights = load_weights(ROOT / "config" / "weights.yaml")
    fed1 = _article(
        "Federal Reserve holds benchmark interest rate steady at 4.25 percent amid inflation concerns",
        "cnbc",
        "CNBC",
        tier=2,
    )
    fed2 = _article(
        "Federal Reserve holds benchmark interest rate steady at 4.25 percent citing inflation",
        "marketwatch",
        "MarketWatch",
        tier=2,
    )
    ev = _article(
        "Vingroup expands electric vehicle exports to Indonesia assembly plant",
        "vnexpress",
        "VnExpress Kinh doanh",
        tier=2,
        region="vn",
    )
    clusters = cluster_articles([fed1, fed2, ev], weights)
    assert len(clusters) == 2
    sizes = sorted(len(c.articles) for c in clusters)
    assert sizes == [1, 2]


def test_embedding_failure_falls_back_to_tfidf(monkeypatch):
    monkeypatch.setattr("time.sleep", lambda _s: None)

    class BrokenModels:
        def embed_content(self, **_kwargs):
            raise RuntimeError("429 quota exceeded")

    class BrokenGemini:
        models = BrokenModels()

    weights = load_weights(ROOT / "config" / "weights.yaml")
    a1 = _article("Fed holds benchmark interest rate steady at 4.25 percent", "cnbc", "CNBC", tier=2)
    a2 = _article("Fed holds benchmark interest rate steady at 4.25 percent today", "reuters", "Reuters", tier=1)
    clusters = cluster_articles([a1, a2], weights, gemini_client=BrokenGemini())
    assert len(clusters) == 1
    assert clusters[0].clustering_mode == "tfidf"
