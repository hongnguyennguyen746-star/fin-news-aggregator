from datetime import datetime, timedelta, timezone

import httpx

from src.fetch import (
    enrich_cluster_primaries,
    extract_page_metadata,
    fetch_all_sources,
    parse_feed_entries,
)
from src.models import Article, EventCluster, SourceConfig


def _sample_rss(items_xml: str) -> bytes:
    return (
        f'<?xml version="1.0" encoding="UTF-8"?>'
        f"<rss version=\"2.0\"><channel><title>Feed</title>{items_xml}</channel></rss>"
    ).encode("utf-8")


def _rfc2822(dt: datetime) -> str:
    return dt.strftime("%a, %d %b %Y %H:%M:%S +0000")


def _make_source(**overrides) -> SourceConfig:
    base = dict(
        id="cnbc",
        name="CNBC",
        region="global",
        tier=2,
        paywall=False,
        lang="en",
        url="https://example.com/primary.xml",
        fallback_url="https://news.google.com/rss/search?q=site:cnbc.com",
        via_google_news_rss=False,
    )
    base.update(overrides)
    return SourceConfig(**base)


def test_filters_entries_older_than_72h():
    now = datetime.now(timezone.utc)
    fresh = _rfc2822(now - timedelta(hours=12))
    stale = _rfc2822(now - timedelta(hours=120))
    xml = _sample_rss(
        f"<item><title>Fresh rate news</title><link>https://example.com/fresh</link>"
        f"<description>&lt;p&gt;Rate held steady&lt;/p&gt;</description><pubDate>{fresh}</pubDate></item>"
        f"<item><title>Old rate news</title><link>https://example.com/old</link>"
        f"<description>Old</description><pubDate>{stale}</pubDate></item>"
    )
    cutoff = now - timedelta(hours=72)
    articles = parse_feed_entries(xml, _make_source(), cutoff)

    assert len(articles) == 1
    assert articles[0].title == "Fresh rate news"
    assert articles[0].summary == "Rate held steady"
    assert articles[0].timestamp_missing is False
    assert articles[0].published_at is not None


def test_missing_timestamp_kept_with_flag():
    xml = _sample_rss(
        "<item><title>No date item</title><link>https://example.com/nodate</link>"
        "<description>Details</description></item>"
    )
    cutoff = datetime.now(timezone.utc) - timedelta(hours=72)
    articles = parse_feed_entries(xml, _make_source(), cutoff)

    assert len(articles) == 1
    assert articles[0].published_at is None
    assert articles[0].timestamp_missing is True


def test_fallback_to_google_news_rss_when_primary_fails():
    now = datetime.now(timezone.utc)
    fresh = _rfc2822(now - timedelta(hours=4))
    rss_xml = _sample_rss(
        f"<item><title>Fed holds rates - CNBC</title><link>https://news.google.com/rss/articles/1</link>"
        f"<description>Summary</description><pubDate>{fresh}</pubDate></item>"
    )

    def handler(request: httpx.Request) -> httpx.Response:
        if "example.com" in str(request.url):
            return httpx.Response(403, text="Forbidden")
        return httpx.Response(200, content=rss_xml, headers={"content-type": "application/rss+xml"})

    transport = httpx.MockTransport(handler)
    with httpx.Client(transport=transport) as client:
        articles, health = fetch_all_sources([_make_source()], hours=72, client=client)

    assert len(articles) == 1
    assert articles[0].via_google_news_rss is True
    assert len(health) == 1
    assert health[0].status == "ok_fallback"
    assert health[0].via_google_news_rss is True
    assert health[0].item_count_kept == 1


def test_blocked_source_records_health_without_raising():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(403, text="Access Denied")

    transport = httpx.MockTransport(handler)
    with httpx.Client(transport=transport) as client:
        articles, health = fetch_all_sources([_make_source()], hours=72, client=client)

    assert articles == []
    assert len(health) == 1
    assert health[0].status == "blocked"
    assert health[0].http_status == 403


def test_gnews_delay_applied_between_consecutive_gnews_requests(monkeypatch):
    sleeps: list[float] = []
    monkeypatch.setattr("src.fetch.time.sleep", lambda s: sleeps.append(s))

    now = datetime.now(timezone.utc)
    fresh = _rfc2822(now - timedelta(hours=2))
    xml = _sample_rss(
        f"<item><title>Rate decision</title><link>https://news.google.com/rss/articles/x</link>"
        f"<pubDate>{fresh}</pubDate></item>"
    )
    s1 = _make_source(id="g1", via_google_news_rss=True, url="https://news.google.com/rss/search?q=a")
    s2 = _make_source(id="g2", via_google_news_rss=True, url="https://news.google.com/rss/search?q=b")

    transport = httpx.MockTransport(lambda req: httpx.Response(200, content=xml))
    with httpx.Client(transport=transport) as client:
        fetch_all_sources([s1, s2], hours=72, client=client, gnews_delay_sec=0.7)

    assert sleeps == [0.7]


def test_parse_feed_entries_extracts_thumbnail_from_description_img():
    now = datetime.now(timezone.utc)
    fresh = _rfc2822(now - timedelta(hours=2))
    xml = _sample_rss(
        f"<item><title>NHNN bơm ròng 24.400 tỷ</title><link>https://cafef.vn/nhnn.chn</link>"
        f'<description>&lt;a href="https://cafef.vn/nhnn.chn"&gt;&lt;img src="https://cafefcdn.com/thumb/nhnn.jpg" /&gt;&lt;/a&gt;Thanh khoản cuối năm</description>'
        f"<pubDate>{fresh}</pubDate></item>"
    )
    cutoff = now - timedelta(hours=72)
    articles = parse_feed_entries(xml, _make_source(id="cafef", name="CafeF", region="vn", lang="vi"), cutoff)
    assert len(articles) == 1
    assert articles[0].image_url == "https://cafefcdn.com/thumb/nhnn.jpg"


def test_parse_feed_entries_strips_leading_whitespace_before_xml_declaration():
    now = datetime.now(timezone.utc)
    fresh = _rfc2822(now - timedelta(hours=1))
    xml = (
        b"\r\n\r\n"
        + _sample_rss(
            f"<item><title>Macro news</title><link>https://example.com/m</link>"
            f"<description>Clean snippet</description><pubDate>{fresh}</pubDate></item>"
        )
    )
    transport = httpx.MockTransport(lambda req: httpx.Response(200, content=xml))
    with httpx.Client(transport=transport) as client:
        articles, health = fetch_all_sources([_make_source()], hours=72, client=client)

    assert len(articles) == 1
    assert health[0].status == "ok"


def test_extract_page_metadata_pulls_og_image_and_meta_description():
    html_doc = """
    <html><head>
      <meta property="og:image" content="/images/macro-lead.jpg" />
      <meta property="og:description" content="SBV injected &amp; supported VND liquidity in late December." />
    </head><body></body></html>
    """
    image_url, snippet = extract_page_metadata(html_doc, base_url="https://baochinhphu.vn/tin-moi.htm")
    assert image_url == "https://baochinhphu.vn/images/macro-lead.jpg"
    assert snippet == "SBV injected & supported VND liquidity in late December."


def _make_cluster(cid: str, url: str, paywall: bool = False, via_gnews: bool = False, summary: str = "", image_url: str = "") -> EventCluster:
    art = Article(
        source_id="vnexpress",
        source_name="VnExpress",
        region="vn",
        tier=2,
        paywall=paywall,
        lang="vi",
        title=f"Title {cid}",
        url=url,
        summary=summary,
        via_google_news_rss=via_gnews,
        canonical_url=url,
        image_url=image_url,
    )
    return EventCluster(
        cluster_id=cid,
        articles=[art],
        primary_article=art,
        reference_sources=[],
        best_tier=2,
        independent_source_count=1,
        independent_source_names=["VnExpress"],
        rehash_count=0,
    )


def test_enrich_cluster_primaries_updates_non_paywall_direct_article_only():
    requested: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requested.append(str(request.url))
        html_doc = (
            '<html><head>'
            '<meta property="og:image" content="https://img.example.com/ok.jpg" />'
            '<meta name="description" content="Long enough official macro description explaining credit growth and liquidity pressure." />'
            '</head></html>'
        )
        return httpx.Response(200, text=html_doc, headers={"content-type": "text/html; charset=utf-8"})

    c_target = _make_cluster("c1", "https://vnexpress.net/macro-1.html", summary="Short")
    c_paywall = _make_cluster("c2", "https://ft.com/paywalled", paywall=True)
    c_gnews = _make_cluster("c3", "https://news.google.com/rss/articles/xyz", via_gnews=True)
    c_complete = _make_cluster(
        "c4",
        "https://vnexpress.net/already-complete.html",
        summary="A" * 80,
        image_url="https://img.example.com/existing.jpg",
    )

    transport = httpx.MockTransport(handler)
    with httpx.Client(transport=transport) as client:
        enriched = enrich_cluster_primaries(
            [c_target, c_paywall, c_gnews, c_complete],
            delay_sec=0.0,
            client=client,
        )

    assert enriched == 1
    assert requested == ["https://vnexpress.net/macro-1.html"]
    assert c_target.primary_article.image_url == "https://img.example.com/ok.jpg"
    assert "official macro description" in c_target.primary_article.summary
    assert c_paywall.primary_article.image_url == ""
    assert c_gnews.primary_article.image_url == ""


def test_enrich_cluster_primaries_ignores_http_errors_and_non_html():
    def handler(request: httpx.Request) -> httpx.Response:
        if "forbidden" in str(request.url):
            return httpx.Response(403, text="Forbidden")
        return httpx.Response(200, content=b"%PDF-1.4", headers={"content-type": "application/pdf"})

    c_err = _make_cluster("c1", "https://example.com/forbidden")
    c_pdf = _make_cluster("c2", "https://example.com/report.pdf")

    transport = httpx.MockTransport(handler)
    with httpx.Client(transport=transport) as client:
        enriched = enrich_cluster_primaries([c_err, c_pdf], delay_sec=0.0, client=client)

    assert enriched == 0
    assert c_err.primary_article.image_url == ""
    assert c_pdf.primary_article.image_url == ""
