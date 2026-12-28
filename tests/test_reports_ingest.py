from pathlib import Path

from src.db import NewsDB
from src.reports_ingest import (
    classify_report_topic,
    filter_grounded_takeaways,
    is_duplicate_report,
    is_macro_relevant_substack,
    normalize_firm_name,
    parse_cafef_detail_html,
    parse_cafef_listing_html,
    parse_substack_feed_xml,
    parse_vietstock_detail_html,
    parse_vietstock_listing_html,
    summarize_report_fallback,
)


SAMPLE_VIETSTOCK_LIST = """
<html><body>
<table>
  <tr>
    <td><img src="http://static1.vietstock.vn/edocs/23606/23606.jpg" /></td>
    <td>
      <a href="/bao-cao-phan-tich/23606/bao-cao-vi-mo-can-can-thuong-mai-viet-nam-11t2026.htm">
        Báo cáo Vĩ mô: Cán cân thương mại Việt Nam 11T2026 - Nhập siêu hay xuất siêu?
      </a>
      <div>Nguồn: <span>TCBS</span> | 22/12/2026 | <a href="/downloadedoc/23606">Tải về</a></div>
    </td>
  </tr>
  <tr>
    <td>
      <a href="/bao-cao-phan-tich/23699/fpt-khuyen-nghi-mua-co-phieu-fpt.htm">
        FPT: Khuyến nghị MUA cổ phiếu FPT giá mục tiêu 150,000 đồng
      </a>
      <div>Nguồn: <span>SSI</span> | 23/12/2026</div>
    </td>
  </tr>
</table>
</body></html>
"""

SAMPLE_VIETSTOCK_DETAIL = """
<html>
<head>
  <meta name="description" content="Tóm tắt ngắn từ meta." />
</head>
<body>
  <div class="modal"><p>Vietstock trân trọng thông báo đến Quý Khách hàng về việc áp dụng Chính sách quyền riêng tư căn cứ Nghị định 356/2025/NĐ-CP.</p></div>
  <div class="edoc-content m-b">
    <div class="bg-50 edoc-first m-b">
      <div class="m-b"><b>Trong 11 tháng năm 2026, xuất khẩu cả nước đạt 564,70 tỷ USD (+31,0%), nhập khẩu đạt 572,49 tỷ USD (+39,5%), dẫn đến nhập siêu 7,79 tỷ USD.</b></div>
    </div>
  </div>
  <a href="http://static1.vietstock.vn/edocs/23606/20261222_Can_can_thuong_mai_11T2026.pdf">Tải PDF</a>
</body>
</html>
"""

SAMPLE_CAFEF_LIST = """
<html><body>
<div class="list-report">
  <div class="item">
    <a href="/du-lieu/report/kinh-te-viet-nam-thang-112026-6b2e288cda64dd6eb73be130.chn?utm_source=du-lieu">
      Kinh tế Việt Nam tháng 11/2026
    </a>
    <span>17/12/2026</span>
  </div>
</div>
</body></html>
"""

SAMPLE_CAFEF_DETAIL = """
<html>
<head><meta property="og:image" content="https://cafefcdn.com/web_images/cafeF-1200x630.jpg" /></head>
<body>
  <div class="item-first-content-body-item">Nguồn báo cáo: <div class="value">Công ty cổ phần Chứng khoán Sài Gòn - SSI</div></div>
  <div class="detail-body">
    CPI chung tháng 11/2026 giảm 1.41% MoM, đưa mức tăng YoY về 3.14% từ 5.09% nhờ giá nhiên liệu hạ nhiệt.
  </div>
</body>
</html>
"""

SAMPLE_SUBSTACK_XML = """<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>The Macro Compass</title>
    <item>
      <title>The Yield Curve, Fed Liquidity, and Treasury Issuance in 2027</title>
      <link>https://themacrocompass.substack.com/p/yield-curve-2027?utm_source=rss</link>
      <pubDate>Mon, 21 Dec 2026 15:30:00 GMT</pubDate>
      <enclosure url="https://substackcdn.com/image/fetch/cover_chart.png" type="image/png" />
      <content:encoded><![CDATA[
        <p>US 10-year yields climbed 35 bps to 4.45% while TGA balances stood near $780 billion.</p>
        <img src="https://substackcdn.com/image/fetch/chart_1.png" />
        <p>Central bank liquidity tightening creates spillovers for emerging market FX and dollar funding.</p>
      ]]></content:encoded>
    </item>
    <item>
      <title>Happy Xmas Greeting Card &amp; Holiday Music Playlist</title>
      <link>https://themacrocompass.substack.com/p/happy-xmas-card</link>
      <pubDate>Fri, 25 Dec 2026 12:00:00 GMT</pubDate>
      <content:encoded><![CDATA[<p>Wishing everyone a merry holiday week and classical music concert notes.</p>]]></content:encoded>
    </item>
  </channel>
</rss>
"""


def test_parse_vietstock_listing_and_detail_ignores_modal_and_single_stock():
    items = parse_vietstock_listing_html(SAMPLE_VIETSTOCK_LIST, max_items=10)
    assert len(items) == 1
    it = items[0]
    assert it["id"] == "vs-23606"
    assert it["author_or_firm"] == "TCBS"
    assert it["image_url"] == "https://static1.vietstock.vn/edocs/23606/23606.jpg"
    assert it["published_at"].startswith("2026-12-22")

    detail = parse_vietstock_detail_html(SAMPLE_VIETSTOCK_DETAIL)
    assert "564,70 tỷ USD" in detail["abstract"]
    assert "Chính sách quyền riêng tư" not in detail["abstract"]
    assert detail["pdf_url"] == "https://static1.vietstock.vn/edocs/23606/20261222_Can_can_thuong_mai_11T2026.pdf"


def test_parse_vietstock_div_edoc_child_extracts_firm_and_header_date_not_body_date():
    div_html = """
    <div class="edoc-child">
      <h4><a href="/bao-cao-phan-tich/23652/bao-cao-chien-luoc-hop-nhat-hose-hnx.htm">
        Báo cáo Chiến lược: Hợp nhất HOSE - HNX và tác động đến thị trường chứng khoán
      </a></h4>
      <div>Nguồn: <span>KIS</span> | Ngày phát hành: 25/12/2026 | Nội dung tóm tắt: Chuyển sang HOSE từ ngày 28/12/2026.</div>
    </div>
    """
    items = parse_vietstock_listing_html(div_html, max_items=5)
    assert len(items) == 1
    assert items[0]["author_or_firm"] == "KIS"
    assert items[0]["published_at"].startswith("2026-12-25")


def test_parse_cafef_listing_and_detail_normalizes_firm_and_drops_generic_banner():
    items = parse_cafef_listing_html(SAMPLE_CAFEF_LIST, max_items=10)
    assert len(items) == 1
    assert items[0]["canonical_url"] == "https://cafef.vn/du-lieu/report/kinh-te-viet-nam-thang-112026-6b2e288cda64dd6eb73be130.chn"
    assert items[0]["published_at"].startswith("2026-12-17")

    detail = parse_cafef_detail_html(SAMPLE_CAFEF_DETAIL)
    assert detail["author_or_firm"] == "SSI"
    assert "CPI chung tháng 11/2026 giảm 1.41%" in detail["abstract"]
    assert detail["image_url"] == ""


def test_parse_substack_filters_non_macro_and_extracts_chart_and_text():
    items = parse_substack_feed_xml(
        SAMPLE_SUBSTACK_XML,
        source_id="substack_macrocompass",
        author_label="Alfonso Peccatiello · The Macro Compass",
        max_items=5,
    )
    assert len(items) == 1
    it = items[0]
    assert it["canonical_url"] == "https://themacrocompass.substack.com/p/yield-curve-2027"
    assert it["image_url"] in (
        "https://substackcdn.com/image/fetch/chart_1.png",
        "https://substackcdn.com/image/fetch/cover_chart.png",
    )
    assert "4.45%" in it["body_text"]
    assert it["topic_tag"] in ("banking", "global", "macro")


def test_dedupe_across_vietstock_and_cafef_by_firm_and_title():
    existing = [("MBS", "Báo cáo Chiến lược 2027: Kiên nhẫn chờ cơ hội")]
    assert is_duplicate_report("MBS", "Báo cáo chiến lược đầu tư 2027 – Kiên nhẫn chờ cơ hội", existing) is True
    assert is_duplicate_report("KAFI", "Báo cáo Chiến lược 2027: Tăng trưởng ngược gió", existing) is False
    assert normalize_firm_name("Công ty Cổ phần Chứng khoán MB - MBS") == "MBS"


def test_filter_grounded_takeaways_drops_hallucinated_numbers_and_title_only_fallback():
    source_text = "Xuất khẩu 11 tháng năm 2026 đạt 564,70 tỷ USD (+31,0%), nhập siêu 7,79 tỷ USD."
    candidates = [
        "Xuất khẩu 11T2026 đạt 564,70 tỷ USD, tăng 31,0% so với cùng kỳ.",
        "Dự báo xuất khẩu vượt 999,5 tỷ USD vào quý tới.",
    ]
    kept = filter_grounded_takeaways(candidates, source_text)
    assert len(kept) == 1
    assert "564,70" in kept[0]

    fb = summarize_report_fallback("Báo cáo Vĩ mô: Tháng 12/2026", "", "vn_brokerage")
    assert fb["evidence_level"] == "title_only"
    assert fb["takeaways_vi"] == []
    assert fb["takeaways_en"] == []


def test_reports_roundtrip_in_sqlite_db(tmp_path: Path):
    db = NewsDB(sqlite_path=tmp_path / "reports.db")
    db.init_schema()
    inserted = db.upsert_report(
        {
            "id": "vs-23606",
            "canonical_url": "https://finance.vietstock.vn/bao-cao-phan-tich/23606/test.htm",
            "source_id": "vietstock_macro_strategy",
            "source_type": "vn_brokerage",
            "author_or_firm": "TCBS",
            "region": "vn",
            "topic_tag": classify_report_topic("Cán cân thương mại xuất khẩu 11T2026", ""),
            "title_vi": "Báo cáo Vĩ mô: Cán cân thương mại 11T2026",
            "title_en": "Macro Report: Vietnam Trade Balance 11M2026",
            "summary_vi": "Xuất khẩu tăng 31%.",
            "summary_en": "Exports rose 31%.",
            "takeaways_vi": ["Xuất khẩu đạt 564,70 tỷ USD."],
            "takeaways_en": ["Exports reached USD 564.70bn."],
            "evidence_level": "snippet",
            "ai_assisted": True,
            "image_url": "https://static1.vietstock.vn/edocs/23606/23606.jpg",
            "report_url": "https://finance.vietstock.vn/bao-cao-phan-tich/23606/test.htm",
            "pdf_url": "https://static1.vietstock.vn/edocs/23606/report.pdf",
            "published_at": "2026-12-22T09:00:00+07:00",
        }
    )
    assert inserted is True
    rows = db.get_reports()
    assert len(rows) == 1
    assert rows[0]["author_or_firm"] == "TCBS"
    assert rows[0]["topic_tag"] == "trade"
    db.close()
