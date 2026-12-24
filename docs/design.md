# Financial News Aggregator — Design Doc (v1 + Spike)

**Ngày chốt:** 2026-12-24  
**Trạng thái:** Đã duyệt (2026-12-24) — bắt đầu lập kế hoạch & triển khai Spike  
**Quy mô hiện tại:** Dự án lớn (làm theo 2 giai đoạn: **Giai đoạn 1 — Spike kiểm chứng 1 ngày**, sau khi chỉnh chuẩn trọng số mới sang **Giai đoạn 2 — MVP Web public**).

---

## 1. Mục tiêu & Lý do

Xây dựng website tổng hợp tin tức tài chính từ các nguồn uy tín cả **Thế giới và Việt Nam**, giải quyết 3 vấn đề cốt lõi của người đọc tài chính tại Việt Nam:
1. **Giảm nhiễu & tin lặp:** Nhiều báo cùng đưa 1 sự kiện → chỉ hiện 1 bản đại diện tốt nhất, kèm nguồn đối chiếu.
2. **Định nghĩa được "tin tiêu biểu":** Lọc theo quy tắc minh bạch thay vì cảm tính, phân biệt rõ tin sự kiện cứng vs. bài nhận định/dự báo.
3. **Theo dõi xu hướng dài hạn:** Gom các sự kiện liên tiếp theo dòng thời gian (*Storyline*), trích nguồn chuẩn, hỗ trợ đọc nhanh song ngữ **EN/VI (ưu tiên tiếng Anh mặc định)**.

Giai đoạn đầu có thể dùng cá nhân để tinh chỉnh bộ lọc, nhưng kiến trúc hướng tới sản phẩm **public**.

## 2. Goals, Non-goals & Anti-goals

### Goals
- Thu thập tin miễn phí từ nguồn uy tín (VN & quốc tế) 2–3 đợt/ngày (trước giờ mở cửa sáng, trưa, sau đóng cửa chiều/tối).
- Gom cụm tin trùng lặp trong ngày (**Event Cluster**) và chống đếm ảo các bài "xào lại" nguồn.
- Gom câu chuyện kéo dài nhiều ngày vào **Storyline**; chỉ đẩy lên bảng tin ngày khi có **bước ngoặt mới (delta)**.
- Chấm điểm 4 trục (thang 100) với **ngưỡng điểm động + trần mềm** (ngày yên: 5–8 tin, ngày biến động: tối đa 20–25 tin; không ép đủ số).
- Song ngữ **EN / VI**, mặc định ưu tiên tiếng Anh (bảo toàn thuật ngữ tài chính quốc tế).
- Giai đoạn đầu chạy **bán tự động**: hệ thống tự xếp hạng ra Bản nháp → duyệt nhanh 5 phút/đợt trước khi đăng.

### Non-goals (chưa làm ở v1 / Spike)
- Không trả phí API tin tức thương mại (NewsAPI paid, Bloomberg/Reuters Enterprise API…).
- Không lách paywall của Bloomberg, FT, WSJ hay đăng lại toàn văn bài báo gốc.
- Không phủ tin crypto lướt sóng, PR doanh nghiệp nhỏ, tin khuyến nghị "mã nào nên mua".
- Chưa làm app mobile, đăng nhập người dùng, hệ thống cá nhân hóa theo danh mục ở bước Spike.

### Anti-goals (làm được kỹ thuật vẫn coi là thất bại)
- Ép đủ chỉ tiêu 15–20 tin vào ngày yên ắng bằng tin nhạt/tin lặp.
- Đếm 5 bài báo VN cùng dẫn lại 1 bài CafeF/Bloomberg thành "5 nguồn độc lập xác nhận".
- Đưa tin đồn chưa kiểm chứng từ 1 nguồn hạng thấp lên bảng tin chính.
- Dịch sai thuật ngữ tài chính hoặc bịa số liệu trong phần tóm tắt.

## 3. Ràng buộc chính

- **Chi phí:** 0đ phí nguồn tin; ưu tiên **Gemini API free tier** (Google AI Studio) cho LLM + embedding.
- **Vận hành Spike:** Phải hỗ trợ file `.env` (`GEMINI_API_KEY`) **và** có chế độ chạy thử **không cần API key** (kéo nguồn + lọc rule + gom cụm cơ bản) để kiểm chứng nguồn sống/chết trước.
- **Bản quyền & Paywall:** Chỉ lưu metadata, tiêu đề, link gốc và bản tóm tắt ngắn tự tổng hợp; bài bị paywall không làm link chính nếu có bản tổng hợp miễn phí đủ số liệu (liệt kê bài paywall ở mục *Nguồn đối chiếu*).
- **Ngôn ngữ & vị trí dự án:** Pipeline **Python** đặt tại `e:\Antigravity\Linh tinh\fin-news-aggregator`.

---

## 4. Định nghĩa "Tin tiêu biểu" (3 cổng lọc + thang 100 điểm)

### Cổng 1: Điều kiện vào rổ (Hard Gate)
1. **Phạm vi chủ đề:**
   - **Cốt lõi (Global + VN):** Vĩ mô & Thị trường (lãi suất, lạm phát, tỷ giá, chứng khoán, trái phiếu, ngân hàng, hàng hóa lớn, chính sách kinh tế).
   - **VN mở rộng:** Doanh nghiệp & BĐS VN (chỉ M&A, KQKD lớn, chính sách/dự án trọng điểm, biến động cổ đông lớn).
   - **Thế giới:** Ưu tiên tin có liên đới trực tiếp đến VN (Fed, USD/VND, thuế quan, chuỗi cung ứng, FDI, giá dầu/vàng, Trung Quốc).
   - **Loại thẳng:** PR doanh nghiệp nhỏ, crypto lướt sóng/giật gân, bài tổng hợp bảng giá cuối ngày không có nguyên nhân mới.
2. **Cổng tin cậy theo tầng nguồn:**
   - **Tier 0 (Nguồn gốc chính thức):** Fed, ECB, World Bank, IMF, Bộ Tài chính VN/Mỹ, NHNN (SBV), Tổng cục Thống kê (GSO), HOSE/HNX… → **1 nguồn** qua cửa ngay.
   - **Tier 1 (Hãng/báo tài chính lớn quốc tế):** Reuters, Bloomberg, FT, WSJ, AP, Nikkei Asia… → **1 nguồn** qua cửa ngay.
   - **Tier 2–3 (Báo kinh tế/tài chính uy tín khác):** VnExpress Kinh doanh, VnEconomy, CafeF, Vietstock, Báo Đầu Tư, TBKTSG (Saigon Times), CNBC, Yahoo Finance, MarketWatch, Investing… → **bắt buộc ≥ 2 nguồn độc lập** cùng đưa.
   - **Chống xào tin:** Bài ghi trích lại nguồn khác (vd. *"Theo CafeF"*, *"Theo Bloomberg"*, *"Theo Reuters"*) hoặc độ tương đồng nội dung rất cao (~>85% shingling/cosine) → quy về **cùng 1 nguồn gốc**, không cộng thêm đếm độc lập.
3. **Tách 2 luồng nội dung:**
   - **`Hard Event` (Sự kiện cứng):** có quyết định, con số, quy định hoặc biến động thật → luồng chính.
   - **`Perspective` (Góc nhìn):** phân tích, dự báo, bình luận → **chỉ giữ nếu từ Tier 0/1** (hoặc báo cáo tổ chức/CTCK lớn), hiển thị nhãn riêng.

### Cổng 2: Gom trùng & Chọn 1 bài đại diện
- **Event Cluster (cùng sự kiện trong ngày):** Chọn **1 bài đại diện** theo thứ tự ưu tiên: **Gốc nhất (Tier thấp nhất) → Không paywall → Đầy đủ số liệu nhất**. Các bài còn lại (kể cả bài paywall) vào mục `Sources / Nguồn đối chiếu`.
- **Storyline (cùng câu chuyện qua nhiều ngày):** Tin mới cùng chủ đề chỉ lên bảng tin ngày nếu là **bước ngoặt mới (delta)**. Các cập nhật nhỏ hơn vẫn lưu âm thầm vào dòng thời gian của Storyline.

### Cổng 3: Thang điểm 4 trục (100 điểm)

| Trục | Tối đa | Tiêu chí |
| :--- | :---: | :--- |
| **1. Tác động định lượng / chính sách** | 35 | Quyết định/luật/lãi suất/thuế quan mới (28–35); số liệu vĩ mô lệch kỳ vọng mạnh hoặc thương vụ/KQKD rất lớn (18–27); tác động cục bộ/vừa (8–17); rất thấp/mơ hồ (0–7). |
| **2. Đồng thuận nguồn độc lập** | 20 | Tier 0 trực tiếp hoặc ≥3 nguồn độc lập (18–20); 2 nguồn độc lập (12–17); 1 nguồn Tier 1 (10–14); khác (0). |
| **3. Mức liên đới VN / thị trường lõi** | 25 | Ảnh hưởng trực tiếp VN (VND, VN-Index, FDI, xuất khẩu, ngân hàng/BĐS lớn) hoặc trụ cột toàn cầu chi phối VN (Fed, USD, dầu, vàng, Trung Quốc, thuế quan Mỹ). |
| **4. Tính mới / Bước ngoặt (Delta)** | 20 | Thông tin lần đầu hoặc đảo chiều Storyline (16–20); bổ sung số liệu xác nhận quan trọng (8–15); lặp lại/cập nhật nhỏ (0–7). |

### Ngưỡng phân loại (mặc định ban đầu, sẽ chỉnh sau Spike)
- **`>= 70` điểm:** Đủ chuẩn lên **Bảng tin ngày** (trần mềm 20–25 tin/ngày; ngày yên có thể chỉ 5–8 tin).
- **`45 – 69` điểm (và thuộc Storyline):** Không lên bảng tin ngày; **lưu vào Timeline** của Storyline.
- **`< 45` điểm:** Loại bỏ.

---

## 5. Các hướng đã cân nhắc

| Hướng | Mô tả | Đánh đổi | Quyết định |
| :--- | :--- | :--- | :--- |
| **A. Python pipeline + Web nhẹ (Next.js/DB free)** | Cron 2–3 đợt/ngày → lọc rule → embedding gom cụm → Gemini chấm điểm & dịch → DB → web public + `/admin` duyệt 5 phút. | Cần dựng pipeline và tự kiểm tra RSS lúc đầu; đổi lại kiểm soát tốt Storyline, chống xào tin, chi phí ~0đ. | **Đã chọn** |
| **B. No-code / Low-code (n8n + Notion/Airtable)** | Dựng nhanh bằng công cụ sẵn có để test luồng. | Khó làm gom cụm đa ngày, chống xào tin và timeline chuyên biệt về lâu dài. | Loại |
| **C. Tận dụng `gpt-researcher` / `storm` sẵn có** | Dùng engine nghiên cứu làm lõi tổng hợp. | Cồng kềnh, tốn token quá mức cho bài toán lọc tin 0đ hằng ngày. | Loại |

**Thứ tự triển khai đã chọn:** Chạy **Spike kiểm chứng trước** (1 ngày) trên ~100–200 tin thật từ rổ nguồn gợi ý, xuất **1 trang HTML tĩnh có thanh kéo chỉnh trọng số trực tiếp + CSV/JSON** để kiểm chứng nguồn và tinh chỉnh ngưỡng/trọng số trước khi xây MVP Web (Next.js + DB + `/admin`).

---

## 6. Thiết kế kỹ thuật cho Giai đoạn 1 (Spike)

### Cấu trúc thư mục dự kiến (`e:\Antigravity\Linh tinh\fin-news-aggregator`)
```text
fin-news-aggregator/
├── docs/
│   └── design.md               # Tài liệu này
├── config/
│   ├── sources.yaml            # Danh sách nguồn + Tier (0..3) + paywall flag + URL feed/fallback
│   └── weights.yaml            # Trọng số 4 trục + ngưỡng cắt + keyword phạm vi
├── src/
│   ├── fetch.py                # Kéo RSS/Atom/HTML chính thức, ghi log nguồn sống/lỗi/bị chặn
│   ├── clean.py                # Chuẩn hóa thời gian, bỏ HTML, loại trùng URL, gắn cờ trích dẫn (anti-rehash)
│   ├── cluster.py              # Gom cụm Event Cluster (Gemini embedding nếu có key; TF-IDF cosine fallback nếu không có key)
│   ├── score.py                # Cổng 1-2-3 (Gemini structured JSON nếu có key; rule-based heuristic fallback nếu không có key)
│   ├── report.py               # Sinh báo cáo HTML tĩnh tương tác (có thanh kéo trọng số) + CSV + JSON
│   └── main.py                 # CLI chạy toàn bộ Spike (`--no-llm`, `--limit`, `--out`)
├── output/                     # report.html, clusters.json, clusters.csv, feed_health.json
├── .env.example                # GEMINI_API_KEY=...
├── pyproject.toml              # Dependencies tối thiểu (httpx, feedparser, beautifulsoup4, pyyaml, python-dotenv, scikit-learn, google-genai)
└── README.md                   # Hướng dẫn chạy 3 lệnh
```

### Rổ nguồn khởi đầu để kiểm tra sống/chết trong Spike
- **Cửa sổ thu thập Spike:** **72 giờ gần nhất** (mục tiêu ~150–300 bài thô trước khi lọc — đủ để test cả gom cụm trùng trong ngày lẫn chuỗi *Storyline* nối tiếp qua 2–3 ngày).
- **Quốc tế:** Federal Reserve, ECB, World Bank, IMF, AP Business, CNBC, Yahoo Finance, MarketWatch, Nikkei Asia / Investing (kèm **Google News RSS theo từng tên miền** `site:reuters.com`, `site:bloomberg.com`, `site:ft.com`... cho các nguồn đã đóng/hạn chế RSS trực tiếp; ghi nhãn rõ `via Google News RSS` trong `feed_health.json` và trên thẻ tin).
- **Việt Nam:** NHNN (SBV), Tổng cục Thống kê (GSO), Bộ Tài chính, VnExpress Kinh doanh, VnEconomy, CafeF, Vietstock, Báo Đầu Tư, TBKTSG (Saigon Times) — dùng RSS chính thức nếu có, fallback `via Google News RSS` (`site:sbv.gov.vn`, `site:gso.gov.vn`...) khi trang khó parse HTML.

### Chế độ chạy
1. **Không có `GEMINI_API_KEY` (`--no-llm` hoặc tự fallback):** Kéo nguồn → `feed_health.json` → lọc chủ đề rule-based → chống xào tin → gom cụm bằng TF-IDF cosine → chấm điểm heuristic 4 trục → xuất `report.html` (chỉ có ngôn ngữ gốc, gắn nhãn *"heuristic mode"*).
2. **Có `GEMINI_API_KEY`:** Dùng Gemini embedding cho gom cụm chính xác xuyên ngôn ngữ (EN ↔ VI!) + Gemini LLM trả structured JSON gồm: `event_type` (`hard_event`/`perspective`/`noise`), `storyline_key`, 4 điểm thành phần + lý do chấm, tóm tắt song ngữ **EN (ưu tiên)** & **VI** (số liệu chính, diễn biến, ý nghĩa với VN).

### Trang `output/report.html` (tự chứa, mở thẳng bằng trình duyệt)
- Bảng sức khỏe nguồn (**OK / lỗi / bị chặn / paywall / số bài kéo được**).
- **4 thanh kéo trọng số (Impact / Consensus / VN Relevance / Novelty)** + thanh kéo ngưỡng cắt (mặc định 70 / 45) → **tính lại bảng xếp hạng & số tin lọt top tức thì bằng JS**.
- Tab lọc: `Daily Feed (>= ngưỡng)`, `Timeline Only (45–69)`, `Perspective`, `Filtered Out (<45 / noise)`.
- Nút chuyển ngôn ngữ **EN / VI / Song song** (mặc định **EN**).
- Mỗi thẻ cụm hiện rõ: tiêu đề, nguồn đại diện (không paywall), badge Tier, số nguồn **độc lập** vs. bài xào lại, danh sách `Sources / Nguồn đối chiếu`, điểm từng trục & lý do chọn.

---

## 7. Những chi tiết để người triển khai tự quyết (builder calls)

- **Chốt URL RSS/trang thông cáo chính xác:** Kiểm tra thực tế bằng request HTTP khi dựng `sources.yaml`; nguồn nào không có RSS trực tiếp thì fallback `via Google News RSS` (`site:<domain>`), còn nguồn chặn bot/chết thì ghi trạng thái `blocked/dead` trong `feed_health.json`, không cố vượt rào bảo vệ.
- **Model Gemini mặc định:** Chọn model Flash miễn phí mới nhất hỗ trợ structured output + model embedding miễn phí của Google AI Studio, đặt thành biến cấu hình trong `.env.example` / `config/` để dễ đổi.
- **Ngưỡng cosine gom cụm & xử lý rate limit:** Tự chỉnh batching/sleep nhẹ để không vượt RPM free tier của Gemini.
- **Cross-lingual matching (EN ↔ VI):** Trong chế độ có Gemini, gom cụm bằng embedding đa ngôn ngữ để 1 tin Fed trên CNBC và 1 tin Fed trên VnEconomy gom đúng về **cùng 1 cụm**.
