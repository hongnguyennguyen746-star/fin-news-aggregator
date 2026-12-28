from pathlib import Path

from src.db import NewsDB
from src.politics_ingest import (
    classify_politics_topic,
    is_duplicate_politics_title,
    is_politics_item,
    parse_politics_feed_xml,
    translate_and_brief_politics_batch,
)


SAMPLE_RSS = """<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <item>
      <title>Iran says no talks with US unless sanctions lifted - Reuters</title>
      <link>https://news.google.com/rss/articles/abc123?oc=5</link>
      <pubDate>Mon, 28 Dec 2026 09:00:00 GMT</pubDate>
      <description><![CDATA[<a href="https://example.com">Iran says no talks with US unless sanctions lifted</a>&nbsp;&nbsp;Reuters]]></description>
    </item>
    <item>
      <title>Major earthquake hits coast causing traffic chaos - Reuters</title>
      <link>https://news.google.com/rss/articles/def456</link>
      <pubDate>Mon, 28 Dec 2026 09:10:00 GMT</pubDate>
      <description>Earthquake disrupts highways.</description>
    </item>
  </channel>
</rss>
"""


def test_politics_filter_keeps_governance_and_blocks_accidents_crime():
    assert is_politics_item("Quốc hội thông qua nghị quyết cải cách bộ máy hành chính năm 2027", "", require_policy_kw=True) is True
    assert is_politics_item("Cuba cắt quan hệ ngoại giao với Mỹ sau căng thẳng song phương", "", require_policy_kw=True) is True
    assert is_politics_item("Tai nạn liên hoàn trên cao tốc khiến 3 người tử vong và kẹt xe kéo dài", "", require_policy_kw=True) is False
    assert is_politics_item("Công an bắt giữ nhóm nghi phạm lừa đảo trực tuyến quy mô lớn", "", require_policy_kw=True) is False
    assert is_politics_item("Lùi mốc hoàn thành cao tốc Cam Lộ - La Sơn đến cuối năm 2027", "", require_policy_kw=True) is False


def test_parse_politics_rss_strips_outlet_suffix_and_drops_noise():
    items = parse_politics_feed_xml(
        SAMPLE_RSS,
        source_id="gnews_reuters_world",
        source_name="Reuters",
        region="global",
        lang="en",
        require_policy_kw=True,
        max_items=5,
        max_age_hours=0,
    )
    assert len(items) == 1
    assert items[0]["title"] == "Iran says no talks with US unless sanctions lifted"
    assert items[0]["topic_tag"] == "geopolitics"
    assert items[0]["snippet"] == ""


def test_politics_dedupe_and_topic_classification():
    assert classify_politics_topic("Bầu cử tổng thống bước vào vòng hai đầy kịch tính", "") == "election"
    assert classify_politics_topic("Việt Nam và Nhật Bản ký kết hiệp định đối tác ngoại giao", "") == "diplomacy"
    assert is_duplicate_politics_title(
        "Cuba cắt quan hệ ngoại giao với Mỹ",
        ["Cuba chính thức cắt quan hệ ngoại giao với Mỹ"],
    ) is True


def test_politics_db_roundtrip_and_fallback(tmp_path: Path):
    db = NewsDB(sqlite_path=tmp_path / "pol.db")
    db.init_schema()
    enriched = translate_and_brief_politics_batch(
        [
            {
                "source_name": "Báo Chính phủ",
                "lang": "vi",
                "title": "Thủ tướng chủ trì phiên họp Chính phủ về cải cách thể chế",
                "snippet": "",
                "topic_tag": "policy",
            }
        ],
        gemini_client=None,
        chat_model="gemini-3.5-flash-lite",
    )
    assert enriched[0]["ai_assisted"] is False
    assert enriched[0]["summary_vi"] == ""

    inserted = db.upsert_politics_item(
        {
            "id": "pol-test1",
            "canonical_url": "https://baochinhphu.vn/test-1",
            "source_id": "baochinhphu_chinh_tri",
            "source_name": "Báo Chính phủ",
            "region": "vn",
            "topic_tag": "policy",
            "title_vi": enriched[0]["title_vi"],
            "title_en": enriched[0]["title_en"],
            "summary_vi": "",
            "summary_en": "",
            "ai_assisted": False,
            "image_url": "",
            "article_url": "https://baochinhphu.vn/test-1",
            "published_at": "2026-12-28T08:00:00+07:00",
        }
    )
    assert inserted is True
    rows = db.get_politics_items()
    assert len(rows) == 1
    assert rows[0]["region"] == "vn"
    db.close()
