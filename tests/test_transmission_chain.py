import json
from pathlib import Path

from src.db import NewsDB
from src.deep_analyze import validate_transmission_chain


SAMPLE_SOURCE = (
    "Trong tuần từ 21 đến 25/12/2026, Ngân hàng Nhà nước bơm ròng 36.555,48 tỷ đồng qua kênh OMO, "
    "lãi suất OMO giữ nguyên 4,5%/năm. Lãi suất liên ngân hàng kỳ hạn 2 tuần tăng lên 8,66%/năm, "
    "kỳ hạn 1 tháng lên 8,82%/năm. Dư nợ tín dụng đến 21/12/2026 tăng 15,5% so với cuối năm 2025; "
    "cả năm 2026 ước tăng trên 17%."
)


def test_validate_chain_accepts_grounded_vn_and_en_numbers():
    raw = [
        {
            "label_vi": "Bơm ròng 36.555,48 tỷ",
            "detail_vi": "NHNN bơm qua OMO, giữ lãi suất 4,5%/năm.",
            "label_en": "Net injection VND 36,555.48tn",
            "detail_en": "SBV holds OMO rate at 4.5% p.a.",
            "kind": "fact",
        },
        {
            "label_vi": "Liên ngân hàng 8,82%",
            "detail_vi": "Kỳ hạn 1 tháng tăng mạnh cuối năm 2026.",
            "label_en": "Interbank hits 8.82%",
            "detail_en": "1-month tenor surges at year-end 2026.",
            "kind": "fact",
        },
        {
            "label_vi": "Áp lực lãi suất cho vay",
            "detail_vi": "Chi phí vốn đầu vào cao có thể lan sang khoản vay mới.",
            "label_en": "Lending rate pressure",
            "detail_en": "Higher funding cost may spill into new loans.",
            "kind": "inference",
        },
    ]
    out = validate_transmission_chain(raw, SAMPLE_SOURCE, "full_text")
    assert len(out) == 3
    assert [s["kind"] for s in out] == ["fact", "fact", "inference"]


def test_validate_chain_drops_fact_step_with_ungrounded_number():
    raw = [
        {
            "label_vi": "Bơm ròng 99.999 tỷ",
            "detail_vi": "Con số bịa không có trong bài nguồn.",
            "label_en": "Net injection 99,999bn",
            "detail_en": "Hallucinated figure absent from source.",
            "kind": "fact",
        },
        {
            "label_vi": "Tín dụng thực tế 15,5%",
            "detail_vi": "Tăng so với cuối năm 2025.",
            "label_en": "Actual credit up 15.5%",
            "detail_en": "Versus end-2025.",
            "kind": "fact",
        },
        {
            "label_vi": "Cân đối nguồn vốn căng",
            "detail_vi": "Hệ thống chịu áp lực thanh khoản mùa vụ.",
            "label_en": "Tighter funding balance",
            "detail_en": "System faces seasonal liquidity pressure.",
            "kind": "inference",
        },
    ]
    out = validate_transmission_chain(raw, SAMPLE_SOURCE, "full_text")
    assert len(out) == 2
    assert all("99.999" not in s["label_vi"] for s in out)
    assert out[0]["label_vi"] == "Tín dụng thực tế 15,5%"


def test_validate_chain_blocks_title_only_or_short_evidence():
    raw = [
        {
            "label_vi": "Bước 1",
            "detail_vi": "Giải thích bước 1.",
            "label_en": "Step 1",
            "detail_en": "Detail 1.",
            "kind": "inference",
        },
        {
            "label_vi": "Bước 2",
            "detail_vi": "Giải thích bước 2.",
            "label_en": "Step 2",
            "detail_en": "Detail 2.",
            "kind": "inference",
        },
    ]
    assert validate_transmission_chain(raw, SAMPLE_SOURCE, "title_only") == []
    assert validate_transmission_chain(raw, "Tiêu đề quá ngắn.", "snippet") == []


def test_transmission_chain_persists_and_migrates_sqlite(tmp_path: Path):
    db = NewsDB(sqlite_path=tmp_path / "chain.db")
    db.init_schema()
    ed_id = db.create_edition("2026-12-27", "evening", 1, 1, 1)
    cid = "2026-12-27-evening:c-test"
    db._exec(
        "INSERT INTO clusters (id, edition_id, bucket, review_status, event_type, best_tier, trust_passed, title_en, title_vi, primary_source_name, primary_tier, primary_url, created_at) "
        "VALUES (?, ?, 'daily_feed', 'approved', 'hard_event', 2, 1, 'T', 'T', 'CafeF', 2, 'https://cafef.vn/a', '2026-12-27T00:00:00+00:00')",
        (cid, ed_id),
    )
    db._conn.commit()
    chain = [
        {"label_vi": "OMO 36.555 tỷ", "detail_vi": "NHNN bơm ròng tuần qua.", "label_en": "OMO 36,555bn", "detail_en": "SBV net injection.", "kind": "fact"},
        {"label_vi": "Áp lực lãi suất", "detail_vi": "Chi phí vốn duy trì cao.", "label_en": "Rate pressure", "detail_en": "Funding stays elevated.", "kind": "inference"},
    ]
    db.save_deep_analysis(
        cid,
        {
            "evidence_level": "full_text",
            "confidence": "high",
            "facts_en": [],
            "facts_vi": [],
            "so_what_en": "OK",
            "so_what_vi": "OK",
            "transmission_en": [],
            "transmission_vi": [],
            "transmission_chain": chain,
            "winners_en": [],
            "winners_vi": [],
            "losers_en": [],
            "losers_vi": [],
            "watch_next_en": [],
            "watch_next_vi": [],
            "deep_analysis": {"evidence_used": "full_text", "source_chars": 500, "related_sources": [], "ratios_vi": [], "ratios_en": [], "counter_vi": [], "counter_en": [], "falsifier_vi": [], "falsifier_en": []},
        },
    )
    saved = db.get_cluster(cid)
    assert json.loads(saved["transmission_chain_json"]) == chain
    db.close()
