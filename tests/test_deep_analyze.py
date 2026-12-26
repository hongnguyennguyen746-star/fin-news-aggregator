import json
from pathlib import Path

import httpx

from src.db import NewsDB
from src.deep_analyze import (
    deep_analyze_cluster,
    extract_article_text,
    fetch_article_full_text,
    find_related_clusters,
    lookup_free_alternate_coverage,
)


def test_extract_article_text_prefers_article_body_and_strips_chrome():
    html_doc = """
    <html><body>
      <nav>Trang chủ Kinh tế Ngân hàng Chứng khoán Đăng nhập</nav>
      <article class="fck_detail">
        <h1>Ba chương trình tín dụng ưu đãi lớn</h1>
        <p>Ngân hàng Nhà nước cho biết đến cuối tháng 11/2026, dư nợ chương trình tín dụng hạ tầng điện, giao thông và công nghệ chiến lược đạt khoảng 22.738 tỷ đồng.</p>
        <p>Đối với chương trình nhà ở xã hội quy mô 120.000 tỷ đồng, doanh số giải ngân đạt 23.120 tỷ đồng, tăng 206% so với cuối năm 2025, trong đó 3.560 tỷ đồng dành cho người mua nhà.</p>
        <script>console.log("tracking noise")</script>
      </article>
      <footer>Bản quyền thuộc tòa soạn</footer>
    </body></html>
    """
    text = extract_article_text(html_doc)
    assert "22.738 tỷ đồng" in text
    assert "120.000 tỷ đồng" in text
    assert "Trang chủ" not in text
    assert "tracking noise" not in text
    assert "Bản quyền" not in text


def test_fetch_article_full_text_skips_paywall_and_gnews():
    called = []

    def handler(req: httpx.Request) -> httpx.Response:
        called.append(str(req.url))
        return httpx.Response(200, text="<article><p>" + "Nội dung dài về tín dụng vĩ mô Việt Nam. " * 4 + "</p></article>", headers={"content-type": "text/html"})

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        assert fetch_article_full_text("https://ft.com/a", paywall=True, via_gnews=False, client=client) == ""
        assert fetch_article_full_text("https://news.google.com/rss/articles/x", paywall=False, via_gnews=True, client=client) == ""
        body = fetch_article_full_text("https://vneconomy.vn/a.htm", paywall=False, via_gnews=False, client=client)

    assert called == ["https://vneconomy.vn/a.htm"]
    assert "tín dụng vĩ mô" in body


def test_find_related_clusters_catches_shared_numbers_and_storyline():
    target = {
        "id": "2026-12-24-morning:c-117",
        "storyline_slug": "vn-credit-liquidity",
        "title_vi": "Ba chương trình tín dụng ưu đãi lớn đang được triển khai ra sao?",
        "facts_text": "Ngân hàng Nhà nước: dư nợ hạ tầng 22.738 tỷ đồng, nhà ở xã hội giải ngân 23.120 tỷ đồng, tăng 206%.",
    }
    candidates = [
        {
            "id": "2026-12-24-morning:c-126",
            "storyline_slug": "vn-credit-liquidity",
            "title_vi": "Gói tín dụng 120.000 tỷ đồng đã giải ngân khoảng 23.120 tỷ đồng",
            "facts_text": "Theo NHNN, gói 120.000 tỷ đồng giải ngân khoảng 23.120 tỷ đồng, trong đó 3.560 tỷ đồng cho người mua nhà.",
            "primary_source_name": "CafeF",
            "primary_url": "https://cafef.vn/goi-120000.chn",
        },
        {
            "id": "2026-12-24-morning:c-999",
            "storyline_slug": "global-oil-commodities",
            "title_vi": "Giá dầu Brent tăng vọt do căng thẳng vận tải biển",
            "facts_text": "Dầu Brent vượt 90 USD mỗi thùng sau sự cố tàu hàng.",
            "primary_source_name": "Reuters",
            "primary_url": "https://reuters.com/oil",
        },
    ]
    related = find_related_clusters(target, candidates, max_items=3)
    assert len(related) == 1
    assert related[0]["id"] == "2026-12-24-morning:c-126"


def test_deep_analyze_cluster_returns_4_layer_payload_and_persists(tmp_path: Path):
    class FakeModels:
        def generate_content(self, **kwargs):
            prompt = kwargs["contents"]
            assert "CURRENT_DATE (Vietnam UTC+7):" in prompt
            assert "120.000" in prompt
            assert "23.120" in prompt

            class Resp:
                text = json.dumps(
                    {
                        "confidence": "high",
                        "title_vi": "Ba chương trình tín dụng ưu đãi lớn",
                        "facts_vi": ["Gói 120.000 tỷ đồng đã giải ngân 23.120 tỷ đồng (theo CafeF)."],
                        "facts_en": ["The VND 120tn package has disbursed VND 23.12tn (per CafeF)."],
                        "ratios_vi": ["23.120 / 120.000 tỷ đồng ≈ 19,3% tổng quy mô gói."],
                        "ratios_en": ["23.12tn / 120tn ≈ 19.3% of total committed size."],
                        "so_what_vi": "Tốc độ tăng 206% chủ yếu do nền thấp, hấp thụ thực tế vẫn chậm (~19,3%).",
                        "so_what_en": "The 206% jump reflects a low base; actual absorption remains slow (~19.3%).",
                        "transmission_vi": ["Giải ngân chậm -> Tác động cung tiền thực tế hạn chế -> Ảnh hưởng vừa phải lên GDP"],
                        "transmission_en": ["Slow disbursement -> Limited real credit impulse -> Modest GDP lift"],
                        "winners_vi": ["Chủ đầu tư NƠXH có pháp lý sạch"],
                        "winners_en": ["Social housing developers with cleared permits"],
                        "losers_vi": ["Phân khúc cao cấp ít hưởng ưu đãi"],
                        "losers_en": ["High-end segments without preferential funding"],
                        "counter_vi": ["Quy mô giải ngân 23.120 tỷ đồng còn nhỏ so với tổng dư nợ toàn hệ thống."],
                        "counter_en": ["VND 23.12tn disbursed remains modest versus system-wide credit."],
                        "watch_next_vi": ["Tỷ lệ giải ngân so với 120.000 tỷ đồng quý tiếp theo."],
                        "watch_next_en": ["Disbursement ratio against VND 120tn next quarter."],
                        "falsifier_vi": ["Nếu tỷ trọng người mua nhà vượt 30%, lực cầu thực đang cải thiện rõ."],
                        "falsifier_en": ["If buyer share exceeds 30%, end-user demand is genuinely recovering."],
                    }
                )

            return Resp()

    class FakeGemini:
        models = FakeModels()

    target = {
        "id": "2026-12-24-morning:c-117",
        "storyline_slug": "vn-credit-liquidity",
        "title_vi": "Ba chương trình tín dụng ưu đãi lớn",
        "title_en": "Three major preferential credit programs",
        "primary_source_name": "VnEconomy",
        "primary_url": "https://vneconomy.vn/tin-dung.htm",
        "evidence_level": "snippet",
    }
    arts = [{"source_name": "VnEconomy", "summary": "Dư nợ hạ tầng 22.738 tỷ đồng, NƠXH 23.120 tỷ đồng."}]
    related = [
        {
            "id": "2026-12-24-morning:c-126",
            "primary_source_name": "CafeF",
            "primary_url": "https://cafef.vn/goi-120000.chn",
            "title_vi": "Gói 120.000 tỷ đồng giải ngân 23.120 tỷ đồng",
            "summary_text": "Gói 120.000 tỷ đồng đã giải ngân 23.120 tỷ đồng, trong đó 3.560 tỷ cho người mua nhà.",
        }
    ]
    res = deep_analyze_cluster(
        target_row=target,
        target_articles=arts,
        related_rows=related,
        full_text="Toàn văn bài viết chi tiết về ba chương trình tín dụng ưu đãi với quy mô 120.000 tỷ đồng." * 12,
        gemini_client=FakeGemini(),
        chat_model="gemini-3.5-flash-lite",
    )
    assert res["evidence_level"] == "full_text"
    assert res["deep_analysis"]["evidence_used"] == "full_text"
    assert len(res["deep_analysis"]["ratios_vi"]) == 1
    assert len(res["deep_analysis"]["counter_vi"]) == 1
    assert len(res["deep_analysis"]["falsifier_vi"]) == 1

    # Verify backward-compatible migration + persistence on SQLite DB
    db = NewsDB(sqlite_path=tmp_path / "deep.db")
    db.init_schema()
    ed_id = db.create_edition("2026-12-24", "morning", 1, 1, 1)
    db._exec(
        "INSERT INTO clusters (id, edition_id, bucket, review_status, event_type, best_tier, trust_passed, title_en, title_vi, primary_source_name, primary_tier, primary_url, created_at) "
        "VALUES (?, ?, 'daily_feed', 'approved', 'hard_event', 2, 1, 'T', 'T', 'VnEconomy', 2, 'https://vneconomy.vn/a', '2026-12-24T00:00:00+00:00')",
        (target["id"], ed_id),
    )
    db._conn.commit()
    db.save_deep_analysis(target["id"], res)
    saved = db.get_cluster(target["id"])
    assert saved["evidence_level"] == "full_text"
    assert saved["title_vi"] == "Ba chương trình tín dụng ưu đãi lớn"
    parsed_deep = json.loads(saved["deep_analysis_json"])
    assert parsed_deep["ratios_vi"][0].startswith("23.120")
    db.close()


def test_lookup_free_alternate_coverage_filters_paywalls_and_irrelevant_items():
    rss_xml = """<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0"><channel><title>Google News</title>
      <item>
        <title>Oil holds surge as vessel attacks endanger supplies - Financial Times</title>
        <link>https://news.google.com/rss/articles/ft-paywall</link>
        <description>Oil holds surge as vessel attacks endanger supplies Financial Times</description>
        <source url="https://www.ft.com">Financial Times</source>
      </item>
      <item>
        <title>Oil prices surge after vessel attacks threaten shipping supplies - Reuters</title>
        <link>https://news.google.com/rss/articles/reuters-free</link>
        <description>Crude futures rose sharply on Monday after vessel attacks disrupted key shipping lanes and supply expectations.</description>
        <source url="https://www.reuters.com">Reuters</source>
      </item>
      <item>
        <title>Local tech startup launches new coffee app - UnknownBlog</title>
        <link>https://news.google.com/rss/articles/junk</link>
        <description>Completely unrelated startup news.</description>
        <source url="https://unknownblog.example">UnknownBlog</source>
      </item>
    </channel></rss>
    """.encode("utf-8")

    def handler(req: httpx.Request) -> httpx.Response:
        assert "news.google.com/rss/search" in str(req.url)
        return httpx.Response(200, content=rss_xml, headers={"content-type": "application/rss+xml"})

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        hits = lookup_free_alternate_coverage(
            title="Oil Holds Surge as Vessel Attacks Endanger Supplies",
            lang="en",
            max_items=2,
            client=client,
        )

    assert len(hits) == 1
    assert hits[0]["primary_source_name"] == "Reuters (miễn phí đối chiếu)"
    assert "Crude futures rose sharply" in hits[0]["summary_text"]


def test_lookup_free_alternate_coverage_skips_redundant_headline_only_stubs():
    rss_xml = """<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0"><channel><title>Google News</title>
      <item>
        <title>Oil prices surge after vessel attacks threaten shipping supplies - Reuters</title>
        <link>https://news.google.com/rss/articles/reuters-stub</link>
        <description>Oil prices surge after vessel attacks threaten shipping supplies Reuters</description>
        <source url="https://www.reuters.com">Reuters</source>
      </item>
    </channel></rss>
    """.encode("utf-8")

    with httpx.Client(transport=httpx.MockTransport(lambda req: httpx.Response(200, content=rss_xml))) as client:
        hits = lookup_free_alternate_coverage(
            title="Oil Holds Surge as Vessel Attacks Endanger Supplies",
            lang="en",
            max_items=2,
            client=client,
        )

    assert hits == []
