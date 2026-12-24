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


def test_is_in_scope_filters_tier0_nav_and_bureaucratic_noise():
    weights = load_weights(ROOT / "config" / "weights.yaml")
    nav = _article("Economy", source_id="worldbank", tier=0, lang="en", region="global")
    topics = _article("All Topics", source_id="imf", tier=0, lang="en", region="global")
    appraiser = _article(
        "Thông báo số 3393/TB-QLG: Về danh sách thẩm định viên về giá năm 2026",
        source_id="mof_vn",
        tier=0,
    )
    gso_page = _article(
        "Data and statistics – Page 241 – National Statistics Office of Vietnam",
        source_id="gso",
        tier=0,
    )
    wb_indicator = _article(
        "GDP per capita (current US$) - Venezuela, RB, Pacific island small states",
        source_id="worldbank",
        tier=0,
        lang="en",
        region="global",
    )
    real_fed = _article(
        "Federal Reserve Board announces additional capital requirement for large banks",
        source_id="fed",
        tier=0,
        lang="en",
        region="global",
    )
    assert is_in_scope(nav, weights)[0] is False
    assert is_in_scope(topics, weights)[0] is False
    assert is_in_scope(appraiser, weights)[0] is False
    assert is_in_scope(gso_page, weights)[0] is False
    assert is_in_scope(wb_indicator, weights)[0] is False
    assert is_in_scope(real_fed, weights)[0] is True


def test_is_in_scope_filters_vn_daily_boilerplate():
    weights = load_weights(ROOT / "config" / "weights.yaml")
    bidv_rate = _article("Lãi suất ngân hàng BIDV ngày 24/12: Gửi tiền kỳ hạn nào có lãi suất cao nhất?")
    gold_daily = _article("Giá vàng miếng, vàng nhẫn trơn sáng ngày 24/12")
    morning_list = _article("24/12: Đọc gì trước giờ giao dịch chứng khoán?")
    top_picks = _article("Top cổ phiếu đáng chú ý đầu phiên 24/12")
    assert is_in_scope(bidv_rate, weights)[0] is False
    assert is_in_scope(gold_daily, weights)[0] is False
    assert is_in_scope(morning_list, weights)[0] is False
    assert is_in_scope(top_picks, weights)[0] is False


def test_is_in_scope_enforces_v2_vn_macro_purpose():
    weights = load_weights(ROOT / "config" / "weights.yaml")
    # Operational / single-company / unscheduled long-term target -> OUT
    acct_review = _article("Ngân hàng rà soát tài khoản thanh toán và trì hoãn giao dịch đáng ngờ")
    acct_review_en = _article(
        "Vietnam banks to review multiple payment accounts and delay suspicious transactions",
        lang="en",
        region="global",
    )
    single_stock = _article("Cổ đông lớn đăng ký mua 10 triệu cổ phiếu ngân hàng tư nhân")
    long_term_target = _article("Vietnam targets 90 days of oil reserves by 2030 under new strategy", lang="en")
    # Core VN macro (NHNN credit, FX, GDP, CPI, FDI, public investment) -> IN
    sbv_credit = _article("NHNN công bố tăng trưởng tín dụng toàn hệ thống đạt 15% trong năm 2026")
    sbv_fx = _article("Tỷ giá trung tâm USD/VND tăng mạnh khi dự trữ ngoại hối chịu áp lực")
    gdp_news = _article("GDP Việt Nam quý 4 tăng 7,2%, CPI bình quân dưới mục tiêu 4%")
    assert is_in_scope(acct_review, weights)[0] is False
    assert is_in_scope(acct_review_en, weights)[0] is False
    assert is_in_scope(single_stock, weights)[0] is False
    assert is_in_scope(long_term_target, weights)[0] is False
    assert is_in_scope(sbv_credit, weights)[0] is True
    assert is_in_scope(sbv_fx, weights)[0] is True
    assert is_in_scope(gdp_news, weights)[0] is True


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
