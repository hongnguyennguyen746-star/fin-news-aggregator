from pathlib import Path

from src.clean import (
    clean_and_dedupe_urls,
    clean_title,
    extract_cited_outlet,
    is_in_scope,
    normalize_url,
    shingle_jaccard,
)
from src.models import Article, load_weights


ROOT = Path(__file__).resolve().parent.parent


def _article(title: str, url: str = "https://example.com/a", summary: str = "", via_gnews: bool = False, **kw) -> Article:
    return Article(
        source_id=kw.get("source_id", "cafef"),
        source_name=kw.get("source_name", "CafeF"),
        region=kw.get("region", "vn"),
        tier=kw.get("tier", 2),
        paywall=kw.get("paywall", False),
        lang=kw.get("lang", "vi"),
        title=title,
        url=url,
        summary=summary,
        via_google_news_rss=via_gnews,
    )


def test_clean_title_strips_google_news_publisher_suffix():
    assert clean_title("Fed holds rates steady &amp; warns on inflation - Reuters", "Reuters") == (
        "Fed holds rates steady & warns on inflation"
    )
    assert clean_title("NHNN hút ròng tín phiếu - CafeF", "CafeF") == "NHNN hút ròng tín phiếu"
    assert clean_title("Vietnam GDP rises 7% - Financial Times", "Financial Times") == "Vietnam GDP rises 7%"


def test_normalize_url_strips_utm_params_and_fragment():
    raw = "https://VnEconomy.vn/tai-chinh/fed-giu-lai-suat.htm?utm_source=rss&utm_medium=feed&fbclid=abc&page=2#top"
    assert normalize_url(raw) == "https://vneconomy.vn/tai-chinh/fed-giu-lai-suat.htm?page=2"


def test_extract_cited_outlet_vn_and_en():
    assert extract_cited_outlet("Theo Bloomberg, Fed có thể giữ lãi suất lâu hơn.") == "bloomberg"
    assert extract_cited_outlet("Ngân hàng tăng vốn mạnh (Theo CafeF).") == "cafef"
    assert extract_cited_outlet("Oil fell 2% on Thursday, citing Reuters reports.") == "reuters"
    assert extract_cited_outlet("The bank raised guidance. Sources: FT") == "ft"
    assert extract_cited_outlet("Federal Reserve held its benchmark rate unchanged.") is None


def test_shingle_jaccard_detects_rehash():
    a = (
        "Ngân hàng Nhà nước Việt Nam đã phát hành thêm tín phiếu kỳ hạn 28 ngày "
        "nhằm hút bớt thanh khoản dư thừa trên thị trường liên ngân hàng trong phiên giao dịch hôm nay"
    )
    b = (
        "Ngân hàng Nhà nước Việt Nam đã phát hành thêm tín phiếu kỳ hạn 28 ngày "
        "nhằm hút bớt thanh khoản dư thừa trên thị trường liên ngân hàng trong phiên hôm nay"
    )
    c = "Giá vàng thế giới tăng nhẹ khi đồng USD suy yếu sau báo cáo lạm phát Mỹ"
    assert shingle_jaccard(a, b, k=5) >= 0.80
    assert shingle_jaccard(a, c, k=5) < 0.2


def test_is_in_scope_rejects_noise_and_keeps_macro():
    weights = load_weights(ROOT / "config" / "weights.yaml")
    ok1, _ = is_in_scope(_article("5 cổ phiếu nên mua tuần tới để lướt sóng"), weights)
    ok2, _ = is_in_scope(_article("Dogecoin memecoin pump x100 airdrop alert"), weights)
    ok3, _ = is_in_scope(_article("NHNN hút ròng 10.000 tỷ qua tín phiếu"), weights)
    ok4, _ = is_in_scope(_article("Fed signals two rate cuts in 2027", lang="en", region="global"), weights)
    assert ok1 is False
    assert ok2 is False
    assert ok3 is True
    assert ok4 is True


def test_dedupe_urls_prefers_direct_over_google_news():
    weights = load_weights(ROOT / "config" / "weights.yaml")
    gnews = _article(
        "Fed holds interest rate steady - CNBC",
        url="https://www.cnbc.com/fed-rate?utm_source=gnews",
        via_gnews=True,
        source_id="cnbc",
        source_name="CNBC",
        region="global",
        lang="en",
    )
    direct = _article(
        "Fed holds interest rate steady",
        url="https://www.cnbc.com/fed-rate",
        via_gnews=False,
        source_id="cnbc",
        source_name="CNBC",
        region="global",
        lang="en",
    )
    kept, dropped = clean_and_dedupe_urls([gnews, direct], weights)
    assert len(kept) == 1
    assert kept[0].via_google_news_rss is False
    assert dropped == []
