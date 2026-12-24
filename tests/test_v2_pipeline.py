import json
from pathlib import Path

from src.db import NewsDB
from src.models import Article, EventCluster, load_storylines, load_weights
from src.score import detect_evidence_level, match_storyline_slug, score_clusters


ROOT = Path(__file__).resolve().parent.parent


def _cluster(
    cid: str,
    title: str,
    summary: str,
    best_tier: int = 1,
    region: str = "vn",
    lang: str = "vi",
    via_gnews: bool = False,
) -> EventCluster:
    art = Article(
        source_id="src",
        source_name="Source",
        region=region,
        tier=best_tier,
        paywall=False,
        lang=lang,
        title=title,
        url=f"https://example.com/{cid}",
        summary=summary,
        via_google_news_rss=via_gnews,
        canonical_url=f"https://example.com/{cid}",
    )
    return EventCluster(
        cluster_id=cid,
        articles=[art],
        primary_article=art,
        reference_sources=[],
        best_tier=best_tier,
        independent_source_count=1,
        independent_source_names=["Source"],
        rehash_count=0,
    )


def test_load_curated_storylines_and_alias_matching():
    storylines = load_storylines(ROOT / "config" / "storylines.yaml")
    assert 10 <= len(storylines) <= 15
    assert all(s.title_en and s.title_vi and s.slug for s in storylines)

    assert match_storyline_slug("SBV raises policy rate", "vietnam-bank-lending-sbv", storylines) == "vn-monetary-policy"
    assert match_storyline_slug("Tỷ giá USD/VND tăng nóng", "", storylines) == "vn-fx-reserves"
    assert match_storyline_slug("Unrelated local festival", "random-new-slug", storylines) == ""


def test_detect_evidence_level_distinguishes_title_only_snippet_and_full_text():
    title_only_c = _cluster(
        "c-1",
        "Fed holds rates steady",
        "Fed holds rates steady Reuters",
        via_gnews=True,
    )
    snippet_c = _cluster(
        "c-2",
        "NHNN công bố tăng trưởng tín dụng đạt 15%",
        "Theo số liệu Ngân hàng Nhà nước công bố chiều 24/12, tín dụng toàn nền kinh tế tăng 15% so với đầu năm, vượt kế hoạch đề ra.",
    )
    full_c = _cluster(
        "c-3",
        "Báo cáo GDP quý 4 Việt Nam",
        "Chi tiết báo cáo vĩ mô. " * 40,
    )
    assert detect_evidence_level(title_only_c) == "title_only"
    assert detect_evidence_level(snippet_c) == "snippet"
    assert detect_evidence_level(full_c) == "full_text"


def test_title_only_cluster_never_emits_inference_even_if_llm_hallucinates():
    class HallucinatingModels:
        def generate_content(self, **_kwargs):
            class Resp:
                text = json.dumps(
                    [
                        {
                            "cluster_id": "c-001",
                            "event_type": "hard_event",
                            "storyline_key": "fed-rates-inflation",
                            "is_inflection_point": True,
                            "impact": 88,
                            "consensus": 70,
                            "vn_relevance": 85,
                            "novelty": 85,
                            "confidence": "high",
                            "title_en": "Fed holds rates steady",
                            "title_vi": "Fed giữ nguyên lãi suất",
                            "facts_en": ["Invented stat 9.9%"],
                            "facts_vi": ["Số liệu bịa 9,9%"],
                            "so_what_en": "Invented implication",
                            "so_what_vi": "Suy luận bịa đặt",
                            "transmission_en": ["USD -> VND"],
                            "transmission_vi": ["USD -> VND"],
                            "winners_en": ["Banks"],
                            "winners_vi": ["Ngân hàng"],
                            "losers_en": ["Exporters"],
                            "losers_vi": ["Xuất khẩu"],
                            "watch_next_en": ["Next FOMC"],
                            "watch_next_vi": ["Kỳ họp FOMC tới"],
                            "reason_en": "Policy decision",
                            "reason_vi": "Quyết định chính sách",
                        }
                    ]
                )

            return Resp()

    class HallucinatingGemini:
        models = HallucinatingModels()

    weights = load_weights(ROOT / "config" / "weights.yaml")
    storylines = load_storylines(ROOT / "config" / "storylines.yaml")
    c = _cluster(
        "c-001",
        "Fed holds rates steady",
        "Fed holds rates steady Bloomberg.com",
        best_tier=1,
        region="global",
        lang="en",
        via_gnews=True,
    )
    results = score_clusters(
        [c],
        weights,
        gemini_client=HallucinatingGemini(),
        curated_storylines=storylines,
        sleep_sec=0.0,
    )
    sc = results[0]
    assert sc.evidence_level == "title_only"
    assert sc.confidence == "low"
    assert sc.facts_en == []
    assert sc.facts_vi == []
    assert sc.transmission_en == []
    assert sc.transmission_vi == []
    assert sc.winners_vi == []
    assert sc.losers_vi == []
    assert sc.watch_next_vi == []
    assert sc.so_what_vi == "Chưa đủ dữ kiện"
    assert "Chưa đủ dữ kiện" in sc.so_what_vi


def test_db_persists_v2_analysis_fields(tmp_path: Path):
    weights = load_weights(ROOT / "config" / "weights.yaml")
    storylines = load_storylines(ROOT / "config" / "storylines.yaml")
    c = _cluster(
        "c-001",
        "NHNN công bố tín dụng tăng 15%",
        "Theo số liệu chính thức của NHNN chiều 24/12, tăng trưởng tín dụng toàn hệ thống đạt 15%, hỗ trợ mục tiêu GDP.",
        best_tier=0,
        region="vn",
        lang="vi",
    )
    sc = score_clusters([c], weights, curated_storylines=storylines)[0]
    sc.facts_vi = ["Tín dụng tăng 15%"]
    sc.so_what_vi = "Thanh khoản hỗ trợ tăng trưởng nhưng cần theo dõi lạm phát."
    sc.transmission_vi = ["Tín dụng tăng -> tổng cầu tăng -> áp lực giá nhẹ"]
    sc.winners_vi = ["Ngân hàng thương mại"]
    sc.losers_vi = []
    sc.watch_next_vi = ["Số liệu CPI tháng tới"]
    sc.confidence = "medium"
    sc.evidence_level = "snippet"

    db = NewsDB(sqlite_path=tmp_path / "v2.db")
    db.init_schema()
    ed_id = db.create_edition("2026-12-24", "morning", 1, 1, 1)
    db.save_scored_clusters(ed_id, [sc], auto_approve=True)
    row = db.get_cluster(f"{ed_id}:c-001")
    assert row is not None
    assert row["evidence_level"] == "snippet"
    assert row["confidence"] == "medium"
    assert json.loads(row["facts_vi_json"]) == ["Tín dụng tăng 15%"]
    assert row["so_what_vi"] == "Thanh khoản hỗ trợ tăng trưởng nhưng cần theo dõi lạm phát."
    assert json.loads(row["transmission_vi_json"]) == ["Tín dụng tăng -> tổng cầu tăng -> áp lực giá nhẹ"]
    db.close()
