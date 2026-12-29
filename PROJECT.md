# FinBrief — Hồ sơ Tổng quan Dự án (Living Project Doc)

> **Quy tắc cập nhật:** Tài liệu này là **nguồn sự thật trung tâm** của toàn bộ dự án `fin-news-aggregator`. **Cập nhật sau mỗi phiên làm việc** — đặc biệt khi thay đổi *Mục tiêu (Purpose)*, định nghĩa *"Tin tiêu biểu"*, rổ nguồn, trọng số, kiến trúc, hoặc trạng thái triển khai.

---

## 1. Mục tiêu & Định hướng (Purpose v2 — 2026-12-24)

- **Purpose v2 (theo `FINBRIEF_FIX_BRIEF.md`):**
  - FinBrief giúp người đọc hiểu **tin vĩ mô Việt Nam có nghĩa là gì**, không chỉ chuyện gì đã xảy ra. Tin nước ngoài làm sau.
  - **Câu hỏi lọc:** *Tin này có làm thay đổi cách nhìn về tăng trưởng, lạm phát, lãi suất, tỷ giá hoặc dòng vốn lớn của VN không? Không thì không vào Daily Feed.*
  - **Lấy:** GDP, CPI, PMI, tín dụng, cung tiền; lãi suất điều hành và NHNN; tỷ giá, dự trữ ngoại hối; XNK, FDI; đầu tư công, ngân sách, thuế; chính sách kinh tế diện rộng.
  - **Bỏ khỏi Daily Feed:** doanh nghiệp/BĐS đơn lẻ, cổ đông lớn, quy định nghiệp vụ (ví dụ rà soát tài khoản thanh toán), giá vàng/lãi suất hằng ngày, mục tiêu dài hạn chưa có lộ trình.
  - **Tin nước ngoài:** chỉ lấy khi nêu được kênh tác động trực tiếp đến VN.
  - **Nguyên tắc cứng — CHỈ DÙNG MIỄN PHÍ (0đ):** Mọi dịch vụ, API, hosting và dữ liệu của FinBrief phải ở mức **0đ** (free tier). **Bất kỳ hạng mục nào tốn phí / cần thẻ thanh toán: KHÔNG tự làm, phải báo rõ và hỏi người dùng trước.** Tuyệt đối không vượt tường phí (paywall), CAPTCHA hay chống bot — với tin nguồn trả phí chỉ được phép tìm bài tường thuật tương tự từ nguồn công khai miễn phí uy tín và ghi rõ nguồn đã đọc.
  - **Giữ nguyên:** 0đ, duyệt tay ở `/admin`, song ngữ `EN | VI` (mặc định **`VI`** ưu tiên đọc tiếng Việt).

---

## 2. Định nghĩa "Tin tiêu biểu" hiện hành (v2)

Đi qua **3 cổng lọc nối tiếp**:

1. **Cổng 1 — Phạm vi & Độ tin cậy nguồn:**
   - **Phạm vi:** Vĩ mô Việt Nam và kênh truyền dẫn quốc tế trực tiếp đến VN. Loại thẳng PR, crypto lướt sóng, bảng lãi suất/giá vàng hằng ngày, tin cổ phiếu/cổ đông đơn lẻ, quy định nghiệp vụ ngân hàng, mục tiêu 2030/2045 chưa lộ trình, rác hành chính Tier 0.
   - **Tầng nguồn:** Tier 0 (Fed, ECB, World Bank, IMF, NHNN, GSO, Bộ Tài chính VN, Báo Chính phủ) & Tier 1 (Reuters, Bloomberg, FT, WSJ, AP, Nikkei Asia): **≥ 1 nguồn**. Tier 2–3: **≥ 2 nguồn độc lập**.
   - **Chống "xào tin":** Trích nguồn kiểu *"Theo Bloomberg / CafeF / Reuters"* hoặc trùng nội dung 5-gram Jaccard `> 0.85` → quy về **1 nguồn gốc**.
   - **Tách luồng:** `Hard Event` vào luồng chính; `Perspective` chỉ giữ nếu từ Tier 0/1.
2. **Cổng 2 — Gom trùng, Evidence Level & Storyline:**
   - **Event Cluster:** `cluster_cosine_threshold_embed: 0.74` (TF-IDF fallback `0.32`). Chọn 1 bài đại diện: **Không paywall → Tier thấp nhất → Giàu số liệu nhất → RSS trực tiếp**.
   - **Bằng chứng (`evidence_level`):** `full_text` / `snippet` / `title_only`. Nếu **`title_only`**, **không sinh tóm tắt hay suy luận**, hiện **"Chưa đủ dữ kiện"**.
   - **Storylines:** Danh sách **12–15 chủ đề cố định** kèm alias EN/VI; chỉ hiển thị công khai khi có **≥ 2 sự kiện**.
3. **Cổng 3 — Thang 4 trục (100 điểm) & Ngưỡng phân loại:**
   - **Trọng số thử nghiệm v2 (`config/weights.yaml`):** Tác động **35** · Đồng thuận **10** · Liên đới vĩ mô VN **35** · Tính mới **20**.
   - **Ngưỡng:** `Daily Feed >= 70` · `Single-Source Watchlist >= 60` · `Timeline Only 45–69` · `< 45` loại.

---

## 3. Kiến trúc & Bản đồ Mã nguồn

```text
fin-news-aggregator/
├── PROJECT.md                      # Tài liệu sống này (cập nhật sau mỗi phiên)
├── AGENTS.md                       # Nhắc agent đọc & cập nhật PROJECT.md sau mỗi phiên
├── docs/
│   ├── design.md                   # Thiết kế Giai đoạn 1 (Spike)
│   ├── design-v2-mvp.md            # Thiết kế Giai đoạn 2 (MVP Website)
│   └── superpowers/plans/          # Kế hoạch triển khai chi tiết từng giai đoạn
├── config/
│   ├── sources.yaml                # 24 nguồn Global + VN (Tier 0/1/2, paywall, GNews fallback)
│   ├── reports_sources.yaml        # Nguồn công khai 0đ cho /reports (Vietstock Vĩ mô/Chiến lược, CafeF Vĩ mô/Chiến lược, 3 Substack vĩ mô)
│   ├── politics_sources.yaml       # 7 nguồn RSS công khai 0đ cho tab Chính trị tách riêng (Báo Chính phủ, VnExpress, Reuters, AP, Nikkei)
│   └── weights.yaml                # Trọng số 4 trục, ngưỡng cắt, từ khóa phạm vi/loại trừ
├── db/
│   ├── schema.sqlite.sql           # Schema 7 bảng cho SQLite local (reports + politics_items)
│   └── schema.postgres.sql         # Schema 7 bảng tương đương cho Neon/Supabase Postgres
├── src/                            # Python Pipeline (66 unit tests pass)
│   ├── models.py                   # Dataclasses & YAML loaders
│   ├── fetch.py                    # Kéo RSS/Atom (strip BOM/whitespace), fallback GNews, delay chống 429, og:image/snippet cho bài đại diện trực tiếp không paywall
│   ├── deep_analyze.py             # Deep Analyst v2: kéo toàn văn miễn phí + tìm bài đối chiếu trong DB + phân tích 4 tầng + chuỗi truyền dẫn
│   ├── reports_ingest.py           # Kéo & tóm tắt AI song ngữ báo cáo CTCK VN (Vietstock/CafeF) + Substack vĩ mô có chart (0đ, chặn bịa số)
│   ├── politics_ingest.py          # Kéo & tóm tắt trung lập tin Chính trị/Địa chính trị tách riêng (0đ, lọc bỏ tai nạn/hình sự/từ thiện)
│   ├── clean.py                    # Chuẩn hóa URL/title, Hard Gate phạm vi, anti-rehash
│   ├── cluster.py                  # gemini-embedding-001 (pacer 90 item/phút) + TF-IDF fallback
│   ├── score.py                    # gemini-3.5-flash-lite batch-8 + active storylines + retry 503/JSON
│   ├── db.py                       # Dual SQLite / Postgres (psycopg) persistence
│   ├── ingest.py                   # CLI chạy theo đợt (morning/midday/evening) + --from-spike
│   ├── report.py                   # Sinh báo cáo Spike HTML tĩnh có thanh kéo trọng số
│   └── main.py                     # CLI chạy Spike 72h
├── web/                            # Next.js 15 App Router + TypeScript + Tailwind v4
│   ├── src/lib/db.ts               # Dual Node 26 node:sqlite (local) / pg (Supabase)
│   ├── src/lib/auth.ts             # Khóa /admin bằng ADMIN_PASSWORD + cookie HMAC-SHA256
│   ├── src/lib/market.ts           # Kiểu dữ liệu, sanitize mã & DEFAULT_WATCHLIST (VCB,FPT,HPG,TCB,MWG)
│   ├── src/app/page.tsx            # Trang chủ Editorial Brief 3 cột + Ticker + Watchlist + Video + Dải 4 báo cáo chuyên sâu cuối trang
│   ├── src/app/reports/            # Trang Phân tích chuyên sâu (/reports): Báo cáo CTCK VN + Substack vĩ mô có chart, lọc nguồn & chủ đề
│   ├── src/app/feed.xml/           # RSS 2.0 feed công khai (các tin daily_feed đã duyệt)
│   ├── src/app/storylines/         # Danh sách Storylines & /storylines/[slug] Timeline
│   ├── src/app/admin/              # Hàng đợi duyệt 5 phút + tab quản lý Deep Reports (Pin/Unpin, Show/Hide)
│   ├── src/app/api/market/         # API chỉ số (VNDirect), vĩ mô toàn cầu (Yahoo v8) & cổ phiếu (VPS), cache 2–5 phút
│   ├── src/app/api/videos/         # API Video VTV24 / TCBS / CNBC TV (YOUTUBE_API_KEY + RSS fallback)
│   └── src/app/api/admin/          # API routes bảo vệ bởi cookie admin
└── .github/workflows/ingest.yml    # Cron 3 đợt/ngày (07:30, 12:15, 18:30 giờ VN)
```

---

## 4. Trạng thái hiện tại & Lệnh chạy nhanh

- **Trạng thái:** **Đang chạy Production 0đ tại `https://finbrief-gray.vercel.app`** (Neon Postgres `sin1` + GitHub Actions cron 3 đợt/ngày); tính năng mới **`Phân tích chuyên sâu (/reports)`** đã hoàn tất & nghiệm thu trên SQLite local, chờ lệnh đồng bộ Neon/GitHub/Vercel.
- **Kiểm chứng mới nhất (2026-12-27):**
  - Python unit tests: **62/62 pass** (gồm `test_reports_ingest.py` 7/7, `test_transmission_chain.py` 4/4, `test_content_guards.py` 4/4, `test_deep_analyze.py` 6/6 và toàn bộ bộ test pipeline).
  - Next.js production build (`npm.cmd run build`): **Pass (0 lỗi TS/lint)**, route `/reports` `5.25 kB` (First Load JS `116 kB`).
  - Dữ liệu `reports` thực tế trên SQLite local: **19 báo cáo sạch** (15 báo cáo vĩ mô & chiến lược CTCK VN từ `KIS`, `BSC`, `KAFI`, `SSV`, `TCBS`, `VikkiBankS`, `MBS`, `PSI`, `ABS`, `CSI`, `SHS`, `TPS` + 4 bài Substack vĩ mô gần đây có ảnh chart từ `The Macro Compass`, `Chartbook`, `Apricitas`), tóm tắt song ngữ `VI/EN` có kiểm chứng số liệu.

```powershell
# Chạy web local (mở http://127.0.0.1:3000, /storylines, /admin — cần web/.env.local đặt ADMIN_PASSWORD)
cd "e:\Antigravity\Linh tinh\fin-news-aggregator\web"
npm.cmd run dev

# Kéo thêm 1 đợt tin mới (tự bỏ qua bài đã có trong DB)
cd "e:\Antigravity\Linh tinh\fin-news-aggregator"
.\.venv\Scripts\python.exe -m src.ingest --hours 24
```

---

## 5. Điểm tồn đọng / Gợi ý phiên tiếp theo

- **Bảo mật:** Nên xoay/tạo lại `GEMINI_API_KEY` mới trên Google AI Studio (vì key cũ từng xuất hiện trong comment file `.env`).
- **Tùy chọn ổn định Video 100%:** Feed RSS công khai YouTube (`feeds/videos.xml`) chập chờn `503` theo từng kênh; có thể thêm **`YOUTUBE_API_KEY`** miễn phí (10.000 quota/ngày, 3 kênh chỉ tốn vài lượt) vào `web/.env.local` và Vercel.
- **Nguồn cần theo dõi:** `NHNN (SBV)` (ít tin dịp lễ 24–25/12). `baodautu` (các URL `.rss` trả XML rỗng 1.235 byte) và `saigontimes` (`/feed/` trả HTML có script kiểm tra bot; `kinhtesaigon.vn` lỗi self-signed SSL) đã chuyển sang GNews RSS trực tiếp để giữ sạch log sức khỏe nguồn (không bypass chống bot). `apipubaws.tcbs.com.vn` trả Cloudflare `403` (không bypass) — web dùng **VNDirect + VPS** công khai 0đ.
- **Cần kiểm chứng thực tế trên đợt ingest mới:** Kiểm tra ngưỡng `cluster_cosine_threshold_embed: 0.74` mới hạ xem đã gộp gọn các bài cùng sự kiện (kiểu 4 bài PCE Mỹ) và ghép chéo EN ↔ VI tốt hơn chưa.
- **Deploy public (khi sẵn sàng):** Tạo Supabase free → chạy `db/schema.postgres.sql` → nạp Secrets vào GitHub Actions → deploy `web/` lên Vercel.

---

## 6. Nhật ký phiên làm việc (Session Log)

### Phiên 1 — 2026-12-24
- **Chốt Purpose & Định nghĩa "Tiêu biểu"** qua `/grill-me`: 3 cổng lọc, 4 trục điểm (35/20/25/20), ngưỡng động 70/65/45, chống xào tin VN, song ngữ EN-first, Storyline phân biệt bước ngoặt.
- **Hoàn thành Giai đoạn 1 (Spike):** Dựng pipeline Python từ đầu theo TDD (`772f8e3` → `165a0f9`), chạy thật 72h trên 23 nguồn, tinh chỉnh vòng 2 lọc rác Tier 0 & boilerplate VN (`57b9a08`), nâng cấp lên `gemini-embedding-001` (pacer 90 item/phút) + `gemini-3.5-flash-lite` batch-8 (`70c13ba`, `62fce73`) → ra 10 tin Daily Feed song ngữ EN/VI sắc nét.
- **Hoàn thành Giai đoạn 2 (MVP Website):** Dựng dual SQLite/Postgres DB (`dadff9b`), nâng cấp incremental ingest + active storylines + retry 503/JSON (`3b8bfac`), dựng hoàn chỉnh Next.js Editorial Brief + Storylines + `/admin` 5 phút + GitHub Actions cron 3 đợt/ngày (`d37906d`). Toàn bộ 34 test Python + `next build` + probe runtime đều pass.
- **Bổ sung bản đồ Agent Skills đang cài (Mục 7)** và ghi quy tắc bắt buộc load skill vào `AGENTS.md` để dùng xuyên suốt các phiên sau.

### Phiên 2 — 2026-12-24 (theo `FINBRIEF_FIX_BRIEF.md`)
- **Part A (`431b93a`):** Chuyển Purpose v2 sang *"hiểu tin vĩ mô VN có nghĩa là gì"*; trọng số `35/10/35/20`, ngưỡng `70/65/45`, mặc định **`VI`** với nút gọn `EN | VI`; loại quy định nghiệp vụ ngân hàng (rà soát tài khoản thanh toán), doanh nghiệp/cổ đông đơn lẻ, mục tiêu 2030/2045 chưa lộ trình.
- **Part B (`d1f882b`):** Thêm nguồn Tier 0 **Báo Chính phủ** (`baochinhphu.vn/rss/kinh-te.rss`), retry `429` có backoff cho Bộ Tài chính, mở rộng `sbv`; cố định **13 chủ đề `config/storylines.yaml`** kèm alias EN/VI (chỉ hiện công khai khi `>= 2` sự kiện); thêm các trường `evidence_level`, `confidence`, `facts`, `so_what`, `transmission`, `winners`, `losers`, `watch_next` song ngữ EN/VI ở cả 2 schema DB; cưỡng chế `title_only` → không sinh suy luận, hiện `"Chưa đủ dữ kiện"`.
- **Part C (`020a397`):** Thiết kế lại toàn bộ UI sang **Be Vietnam Pro** (400/500/700, bỏ serif), bảng màu `#FFFFFF`/`#0F1420` + `#1D4ED8`/`#7EA2FF` + xanh lá/đỏ chỉ cho chiều tác động (luôn kèm chữ), cột đơn 720px đường kẻ mảnh, trang chi tiết `/news/[id]`, ẩn điểm/tier/`via Google News RSS`/slug `#...`/Admin khỏi bản public, chuẩn accessibility (`color-scheme` chống chớp theme, `:focus-visible`, skip link, mobile 375px & tap target 44px).
- **Part D (`cc4f1c4`):** Bỏ mật khẩu mặc định `admin123` — thiếu `ADMIN_PASSWORD` thì `/admin` bị khóa (`503` ở API login). *Nhắc bảo mật:* cần xoay `GEMINI_API_KEY` mới trên Google AI Studio.
- **Nghiệm thu thực tế (72h live ingest v2 + Visual QA):**
  - Nguồn: `mof_vn` hết 429 (`ok`, 11 bài); `baochinhphu` hoạt động qua `ok_fallback` (25 bài); `sbv` vẫn `empty`; `saigontimes` vẫn `dead`.
  - Lọc & gom cụm: `379 bài thô` → `194 trong phạm vi` (loại `185`) → `131 cụm` (`0.74` gộp mạnh hơn hẳn `0.82`). `title_only_violations = 0`. Tin *"ngân hàng rà soát tài khoản thanh toán"* **0 xuất hiện**.
  - Lưu ý dữ liệu v2: 1 tin vào thẳng `Daily Feed` (`81.5đ`, *Xuất nhập khẩu Việt Nam chính thức vượt 1.200 tỷ USD tính đến 15/12*), 12 tin `timeline_only`, 1 `perspective`, **4 chủ đề đủ `>= 2` sự kiện** (`fed-rates-inflation: 4`, `china-macro: 3`, `global-oil-commodities: 3`, `us-china-tariffs: 2`). Hai batch Gemini gặp `503 UNAVAILABLE` nên tạm rơi về heuristic; các tin NHNN bơm ròng `24.400 tỷ` (`64.3đ`, CafeF 1 nguồn) & giải ngân `176.000 tỷ` (`62.9đ`, VnExpress 1 nguồn) đang sát ngưỡng `watchlist = 65`.
  - Visual QA: Desktop Light (`/` và `/news/...`), Desktop Dark (`/news/...`), Mobile `375px` Dark (không cuộn ngang, tap target 44px), `/storylines`, và `/admin` bị khóa đều pass.
  - Tinh chỉnh sau nghiệm thu: hạ `watchlist` `65 → 60`, bổ sung `python -m src.ingest --rescore-heuristic` (force rescore các cụm snippet đã lưu bằng Gemini, retry 503 tới 3 lần, không spam retry 429) → chấm thành công **12/12** cụm vĩ mô VN bị bỏ sót (nổi bật: NHNN bơm 24.400 tỷ `85.5đ`, 3 chương trình tín dụng `75.0đ`, VAT 10% xăng dầu `72.8đ`, huy động vốn TP.HCM `72.2đ`, giải ngân 176.000 tỷ `67.8đ`, thuế NK linh kiện xe máy điện `66.8đ`) và duyệt lên bản tin local để xem trực quan.
  - Bổ sung UI theo góp ý CafeF (thay đổi quy tắc "không thumbnail" cũ): mở rộng layout full-width **`1280px`** dạng lưới 2 cột (67% luồng tin chính có **1 tin Hero nổi bật** + danh sách có thumbnail bê từ RSS/og:image; 33% **Sidebar tổng hợp** gồm *Siêu tóm tắt hôm nay*, *Cần theo dõi tiếp* gom từ `watch_next`, và *Chủ đề đang nóng*), kèm **taskbar 6 chuyên mục trên cùng** không bị cắt ngang và **tag chuyên mục** ngay trên mỗi bài.

### Phiên 3 — 2026-12-25
- **Kiểm chứng đợt ingest ngày mới (`2026-12-25-morning`, 24h, `status=draft`):**
  - Chạy mượt trong `2m25s`, **0 lỗi 429, 0 lỗi 503**.
  - Sức khỏe nguồn: `15 ok`, `3 ok_fallback` (`yahoo_finance`, `baochinhphu`, `baodautu`), `5 empty` (Fed/WB/IMF/GSO/SBV dịp lễ 25/12), `1 dead` (`saigontimes`).
  - Lọc tăng dần: `113 trong phạm vi` (tự bỏ qua 23 bài đã lưu hôm qua) → **`90 bài mới`** → **`65 cụm`** (`100% gemini_embed`, **`59/65` chấm bằng Gemini**, `title_only_violations = 0`).
  - Thumbnail RSS tự động hoạt động: **`28/90 bài`** & **`20/65 cụm`** (4/4 cụm có snippet ở top đều có ảnh tự động).
  - Kết quả nháp chờ duyệt tại `/admin`: `daily_feed: 1` (*Hơn 10 triệu tỷ đồng tiền gửi của dân và thông điệp của Thủ tướng*, `72.2đ`, 2 nguồn), `watchlist: 1` (*Hàng hóa, dịch vụ trở lại thuế VAT 10% đầu 2027*, `78.0đ`), `timeline_only: 2`, `perspective: 1` (3 nguồn T0 Báo Chính phủ; lưu ý có 1 ký tự lỗi typo `"tạo基"` có thể sửa nhanh trong `/admin`).
- **Nâng cấp UI kiểu Bloomberg tinh gọn (đối chiếu trực tiếp `bloomberg.com`):**
  - **Masthead 2 tầng dính liền:** Tầng 1 đen tuyền `#0B0D12` (`FinBrief`, `EN | VI`, **icon kính lúp Search** mở thanh tìm kiếm khi bấm — bỏ ô tìm kiếm dài cố định trên đầu feed, nút đổi sáng/tối); Tầng 2 thanh **6 chuyên mục** dính sát ngay dưới + link `Chủ đề` bên phải.
  - **Lưới báo giấy phẳng `1180px`:** Ảnh **góc vuông `0px`**, bỏ toàn bộ thẻ card bo tròn nổi ở Sidebar, ngăn cột trái/phải bằng vạch kẻ dọc `1px`.
  - **Cột trái:** Hero ảnh trên + tiêu đề đậm chặt vừa above-the-fold → **Lưới 2 cột** chỉ chứa bài có ảnh (thẳng hàng 100%) → **Điểm tin nhanh** text-only bên dưới cho bài chưa có ảnh.
  - **Cột phải (hết lặp lại cột trái):** **`MỚI NHẤT`** kiểu Bloomberg `Latest` (mốc giờ **đỏ** `tabular-nums` + chỉ tiêu đề 2–3 dòng lấy cả `daily_feed`, `perspective`, `timeline_only`), **`CẦN THEO DÕI TIẾP`** đánh số `01–05`, **`CHỦ ĐỀ ĐANG NÓNG`** 1 dòng + số sự kiện.
- **Tinh chỉnh UI & sửa nền nguồn RSS / tự trích ảnh (`og:image`):**
  - **UI polish (`web/`):** Cân hàng lưới ảnh 2 cột (khi lẻ thẻ ảnh, thẻ cuối mở rộng ngang `sm:col-span-2` ảnh trái – chữ phải); `object-top` chống cắt đỉnh đầu ảnh chân dung; `fetchPriority="high"` + bỏ `loading="lazy"` cho ảnh Hero LCP (và `overflow-clip` thay `overflow-hidden`); viền đáy dark mode `#1E2430` dưới `#0B0D12` masthead; mở lại link **`Chủ đề`** trên mobile (`<sm`) và tăng vùng bấm `EN`/`VI` lên `44×44px`.
  - **Sửa lỗi hydration React `#418`:** Truyền `serverNowMs` từ Server Component `page.tsx` xuống `NewsBriefClient` (thay vì gọi `Date.now()` khi render) và thêm `suppressHydrationWarning` cho `<meta name="color-scheme">` do script chống chớp sáng cập nhật trước hydrate.
  - **Pipeline `src/fetch.py` + `src/ingest.py` + `config/sources.yaml` (TDD, 44/44 test pass):** Tự strip BOM/khoảng trắng đầu XML trước `feedparser.parse`; thêm `extract_page_metadata()` + `enrich_cluster_primaries()` chỉ kéo `og:image` & `meta description` cho **bài đại diện trực tiếp không paywall** (bỏ qua GNews & paywall); chuyển `baochinhphu` → `https://baochinhphu.vn/kinh-te.rss` (200, 50 bài, `gnews=False`), `yahoo_finance` → `https://feeds.finance.yahoo.com/rss/2.0/headline?s=^GSPC,^IXIC,CL=F,GC=F&region=US&lang=en-US` (200, 18 bài, `gnews=False`), `baodautu` & `saigontimes` → GNews RSS trực tiếp.
- **Market Ticker, Cổ phiếu theo dõi & Video nổi bật:**
  - **Khảo sát TCBS MCP / API:** Remote MCP chính thức của TCBS (`https://mcp.tcbs.com.vn/mcp/tcinvest/`) dùng OAuth 2.0 / iOTP cho AI agent (không gắn trực tiếp vào website); `apipubaws.tcbs.com.vn` trả Cloudflare `403` (không bypass). Chuyển sang **VNDirect finfo API** (`VN-INDEX`, `VN30`, `HNX-INDEX`) + **VPS datafeed** (giá cổ phiếu theo danh sách, tự tính dấu `+/-` từ `price - refPrice` vì VPS đôi lúc bỏ dấu âm).
  - **API mới:** `/api/market` (cache 2–3 phút, sanitize mã) & `/api/videos` (VTV24 lọc `"Tài chính Kinh doanh"` / vĩ mô, TCBS `@TechcomSecurities`, CNBC TV `@CNBCtelevision`; ưu tiên YouTube Data API v3 khi có `YOUTUBE_API_KEY`, fallback RSS cache riêng từng kênh 30p + stale fallback 24h + retry 500ms).
  - **UI mới (`MarketTickerStrip`, `StockWatchlistRail`, `VideoSection`):** Thanh Ticker `#12161F` sát dưới category strip; bảng **`CỔ PHIẾU THEO DÕI`** mặc định `VCB, FPT, HPG, TCB, MWG` cho phép tự thêm/bỏ mã kiểm tra live qua VPS và lưu `localStorage`; mục **`VIDEO NỔI BẬT`** full-width 4 cột (`aspect-[16/9]`, mở YouTube tab mới, có link kênh trực tiếp khi RSS `503`).
  - **Kiểm chứng:** `next build` pass (`/` First Load JS `117 kB`, 0 lỗi TS/lint); `/api/market` live (`VN-INDEX 1,575.22 +0.26%`, `TCB 18.25 -2.67%`); Visual & interactive QA pass (`ZZZZ` báo lỗi, `SSI` thêm + giữ sau reload + xóa, Dark mode, Mobile `375×812` không tràn ngang, `0` console errors). Ghi nhận YouTube `feeds/videos.xml` đang chập chờn `503` (1579 byte) → cần `YOUTUBE_API_KEY` free để ổn định 100%.
- **Nâng cấp tiện ích 0đ bổ sung:**
  - **Vĩ mô toàn cầu trên Ticker (`#12161F`):** kéo thêm **`USD/VND`**, **`DXY`**, **`US 10Y`**, **`BRENT`**, **`GOLD`** từ Yahoo Finance v8 chart API (miễn phí, không cần key, cache 5 phút, tự tính `prevClose` đúng 1 phiên từ mảng `closes`); nén nhãn `▲/▼%` gọn để đủ 7 chỉ số trên 1 dòng desktop `1280px`.
  - **Độ rộng & Thanh khoản HOSE + `HNX-INDEX`:** tái sử dụng dữ liệu VNDirect sẵn có (0 request phụ) để hiện thanh 3 màu `▲/·/▼`, `GTGD` (tỷ đồng) và dòng `HNX-INDEX` ngay trên danh sách cổ phiếu theo dõi; thêm nút **`Mặc định`** khôi phục watchlist.
  - **Phím tắt `/` & RSS `/feed.xml`:** nhấn `/` (hoãn `requestAnimationFrame` để không chèn ký tự `/` vào ô nhập) mở ngay thanh tìm kiếm, `Escape` đóng; bổ sung endpoint **RSS 2.0 `/feed.xml`** (`alternates.types` + link `RSS` ở footer tối giản) để theo dõi FinBrief bằng Feedly/Inoreader/bot.
  - **Sửa lỗi sticky top bar & wrap bảng giá (2026-12-26):** thêm lớp `.surface-bar` (plain hex `#FFFFFF`/`#0E1117` fallback + `box-shadow` + `z-50` + `isolate` + `translateZ(0)`) chống xuyên nền khi cuộn trên mọi trình duyệt/GPU; thu gọn Tier 1 `52px` + `overflow-y-hidden` thanh chuyên mục; đổi cột `%` của `StockWatchlistRail` sang `whitespace-nowrap` (hết xuống 2 dòng như `VCB`); gọn lại thông báo tạm khi YouTube RSS lỗi `503`. Kiểm chứng live: `next build` pass, cuộn `y=350` Light/Dark 0 xuyên nền, 5 mã cổ phiếu đều 1 dòng (`19.20px`), **2 video live** (`TCBS` + `CNBC TV`, 0 ảnh lỗi), `0` console errors *(riêng `VTV24` tạm 0 bài khớp từ khóa tài chính trong 15 video mới nhất của kênh)*.
  - **Full-screen 3 cột & đưa Video YouTube lên cột phải (2026-12-26):** bỏ giới hạn `max-w-[1180px]` trên `Masthead`, `MarketTickerStrip`, `main`, `footer`, `AdminClient` sang fluid `w-full px-4 sm:px-6 lg:px-8`; ở `2xl >=1536px` (`1920×1080`) chia **3 cột đối xứng** (Main Feed `1230.8px` với lưới ảnh cân hàng `2xl:grid-cols-6` — **Row 1: 3 thẻ, Row 2: 2 thẻ**, không ô trống; Middle Rail `290px`: `MỚI NHẤT` / `CẦN THEO DÕI TIẾP` / `CHỦ ĐỀ ĐANG NÓNG`; Far-Right Rail `320px`: **`VIDEO NỔI BẬT`** ở trên + `CỔ PHIẾU THEO DÕI` ở dưới); dùng `mqdefault.jpg` (`absolute inset-0`) cho thumbnail YouTube đúng tỉ lệ **`16:9` (`296×166.5px`)**, hết viền đen trên/dưới. Kiểm chứng `1920×1080` lề đối xứng `32px/32px`, `0` console errors.
  - **4 hiệu ứng editorial tinh tế (giữ nguyên bảng màu hiện tại):** gạch chân mảnh chạy mượt (`headline-reveal`), zoom ảnh nhẹ `scale(1.035)` trong khung `overflow-clip` (`thumb-zoom` + `play-badge` đổi xanh khi hover video), chấm đỏ **`MỚI NHẤT`** nhịp chậm (`live-dot-pulse`) + vạch tiến độ đọc `2px` trên `/news/[id]` (`reading-progress-bar`), và nháy nền xanh/đỏ 550ms khi mã cổ phiếu đổi giá (`flash-up`/`flash-down`); tất cả tôn trọng `prefers-reduced-motion`.
  - **Deep Analyst v2 (`src/deep_analyze.py`, CLI `--deep-analyze`, dual schema migration `deep_analysis_json`, UI `/news/[id]` 4 tầng):** kéo toàn văn miễn phí cho bài không paywall trực tiếp (`max 3.500` ký tự), tự nối bài đối chiếu trong DB theo số liệu đặc trưng + `storyline_slug`, ép prompt phân tích 4 tầng có nhãn trung thực (**`Dữ kiện bài báo`** / **`Tự tính từ dữ kiện`** / **`Giả thuyết & phản biện`** / **`Theo dõi & ngưỡng kiểm chứng`**). Đã chạy thật nâng cấp **7/7** bài `daily_feed` đã duyệt (**6/7 `full_text` 2.042–3.500 ký tự**; vd. `c-117` tự đối chiếu thêm CafeF `c-126`, phát hiện gói thứ 3 nông-lâm-thủy sản 185k tỷ và tính rõ tỷ lệ `23.120/153.000 ≈ 15,1%`, `22.738/500.000 ≈ 4,55%`). Kiểm chứng: **48/48 pytest pass**, `next build` pass (`/news/[id]` `114 kB`), Light/Dark/Mobile `375px` pass, `0` console errors.
  - **Tự động hóa Deep Analyst v2 + `Free Coverage Lookup` + Quy tắc cứng 0đ:**
    - Đã ghi quy tắc **chỉ dùng miễn phí (0đ)** — hạng mục tốn phí/cần thẻ phải dừng hỏi trước; không bypass paywall/CAPTCHA/chống bot — vào cả `AGENTS.md` và `PROJECT.md`.
    - `lookup_free_alternate_coverage()` trong `src/deep_analyze.py`: khi bài chính bị `paywall=True` hoặc không có `full_text`/`snippet`, tự dò **Google News RSS công khai** (lọc whitelist nguồn miễn phí uy tín, loại `bloomberg/ft/wsj/nikkei/economist`, loại stub trùng tiêu đề) để tìm bài đối chiếu miễn phí gắn nhãn **`(miễn phí đối chiếu)`**.
    - `src/ingest.py` (`[5/5]`) & `.github/workflows/ingest.yml`: tự chạy Deep Analyst v2 + Free Lookup ở cuối mỗi đợt ingest (`daily_feed` → `perspective` → `timeline_only`, mặc định `--deep-limit 12`, cờ `--no-deep` khi muốn bỏ qua).
    - Kiểm chứng: **50/50 pytest pass** (`test_deep_analyze.py` 6/6); chạy bù thêm **6/6** bài `perspective`/`timeline_only` đã duyệt (`31s`, nâng tổng **13/13** bài approved có `deep_analysis_json`, giữ trung thực `ratios=0` và không bịa khi bài paywall không tìm thấy snippet miễn phí hợp lệ).
  - **Đổi giao diện sang `Navy & Emerald Fintech-Editorial`:**
    - Bảng màu mới Light (`#F2F5F9` nền dịu, `#FFFFFF` thẻ nổi `12px`, gradient masthead `#0B192C → #0F2942 → #0D3B4C` + viền teal `#14B8A6`, nhấn `#0F766E` / amber `#B45309` / đỏ `#DC2626`) và Dark (`#090F1A` nền midnight, `#101A2B` thẻ nổi, teal `#2DD4BF` / amber `#FBBF24` / rose `#FB7185`, nút `.cta-pill` đổi chữ `#06202B` đạt tương phản cao).
    - **6 màu tag chuyên mục riêng biệt** (`cat-macro`, `cat-banking`, `cat-fiscal`, `cat-trade_fdi`, `cat-markets`, `cat-global`), badge vàng **`TIÊU ĐIỂM`** + bottom gradient scrim trên Hero, thẻ nâng nhẹ `translateY(-2px)` + viền sáng teal khi hover, animation `reveal-item` xếp tầng và đồng bộ cả `/news/[id]`.
    - Kiểm chứng: `next build` pass (`/` `118 kB`, `/news/[id]` `114 kB`); `1920×1080` Light/Dark/cuộn `y=350` (lề đối xứng `32px/32px`, Row 1: 3 thẻ `382.3px`, Row 2: 2 thẻ `583.4px`, 0 xuyên nền sticky bar), `/news/...c-117`, Mobile `375×812` (0 tràn ngang), `0` console errors.
  - **Sửa triệt để lỗi mất màu `light-dark()` & combo hiệu ứng 6 vùng (2026-12-26):** phát hiện trình duyệt người dùng không hỗ trợ `light-dark()` khiến toàn bộ màu sắc rơi về đen/trắng → thay **100%** sang biến **plain-hex** kèm `@media (prefers-color-scheme: dark)` + `data-theme="dark|light"` (không phụ thuộc `:has()`). Bổ sung hiệu ứng sống động cho 6 vùng khoanh đỏ: `TIÊU ĐIỂM` gradient vàng có **shimmer** + pill nguồn; thẻ ảnh thêm **thanh màu `3px` trên đỉnh** + **vệt sáng chéo (`.thumb-frame`)** & zoom; **`MỚI NHẤT`** thêm **`.age-pill` đỏ san hô** + **vạch đỏ trượt trái**; **`CẦN THEO DÕI TIẾP`** thêm **huy hiệu số vuông gradient teal (`.num-badge`)** + **vạch teal trượt trái**; **`CỔ PHIẾU THEO DÕI`** thêm gạch đầu gradient vàng–cam–teal + chấm xanh live + tag `nghìn đ`; từng mã cổ phiếu có **badge mã viền trái màu + giá nhuộm sắc theo chiều + pill `%` xanh/đỏ nảy mũi tên `▲/▼` khi hover** (tôn trọng `prefers-reduced-motion`). Kiểm chứng: `next build` pass (`/` `119 kB`), `0` `light-dark(` trong CSS, 6/6 vùng + Light/Dark + Mobile `375px` pass, `0` console errors.
  - **Thiết kế lại phong cách báo tài chính — Bước 1: Bố cục (2026-12-26):** bỏ card box & `box-shadow` ở tin phụ và toàn bộ sidebar (`Mới nhất`, `Cần theo dõi tiếp`, `Video nổi bật`, `Cổ phiếu theo dõi`, `/news/[id]`), thay bằng đường kẻ `1px` và khoảng trắng; chuyển Hero sang bố cục **ngang 2 cột** (tiêu đề + tóm tắt trái, ảnh `16:10` phải, nằm trọn từ `y=161..530` trong khung `1920×860` cùng Ticker và hàng tin phụ đầu tiên); nhóm **`Mới nhất`** theo mốc ngày (`Hôm nay`, `Hôm qua`, `24/12`, `23/12`… tính ổn định theo UTC+7 từ `serverNowMs`) và bỏ sạch nhãn đỏ `"2n"` lặp lại. Kiểm chứng: `next build` pass (`/` `119 kB`), Light/Dark `1920×860` & Mobile `375×812` pass (`0` tràn ngang, `0` console errors).
  - **Thiết kế lại phong cách báo tài chính — Bước 2: Màu và chữ (2026-12-26):** nạp `Source Serif 4` (tiêu đề báo + logo `FinBrief`) kết hợp `Be Vietnam Pro` (giao diện + nội dung) và `tabular-nums` cho toàn bộ số liệu; siết chặt bảng màu plain-hex (0 `light-dark()`) chỉ còn **Navy, Teal và xám trung tính**, xanh/đỏ chỉ dùng cho tăng/giảm thị trường; gỡ sạch badge gradient (`TIÊU ĐIỂM`), viền màu đầu card, ô số gradient, pill cầu vồng, pill `%` cổ phiếu và chấm pulse trang trí (`globals.css` gọn bớt 320 dòng); sửa nút đổi theme luôn gán rõ `data-theme="dark"|"light"`. Kiểm chứng: `next build` pass (`/` `118 kB`), Light/Dark `1920×860` & Mobile `375×812` pass (`0` tràn ngang, `0` console errors).
  - **Thiết kế lại phong cách báo tài chính — Bước 3: Hiệu ứng dữ liệu & tương tác (2026-12-26):** cài `@number-flow/react` (MIT) và `lightweight-charts` v5 (Apache-2.0); thêm API miễn phí `/api/market/history` kéo 25 phiên đóng cửa thật từ `api-finfo.vndirect.com.vn` (cache 15 phút, không bịa số); gắn `NumberFlow` (tôn trọng `prefers-reduced-motion`) cho toàn bộ Market Ticker, bảng `Cổ phiếu theo dõi`, `HNX-INDEX` và `GTGD`; thêm sparkline SVG inline 25 phiên cho từng mã cổ phiếu + biểu đồ mini `lightweight-charts` nổi bên trái khi rê chuột trên desktop (hoặc bấm mở inline trên mobile) tự đổi màu theo Light/Dark; giữ nháy nền xanh/đỏ nhẹ khi giá đổi (`flash-up`/`flash-down`); nâng cấp vạch trượt chuyển tab chuyên mục mượt bằng GPU (`translate3d` + `ResizeObserver`). Kiểm chứng: `next build` pass (`0` lỗi TS/lint), Light/Dark `1920×860` (hover `VCB`/`FPT` hiện biểu đồ `280×231px` không cắt mép, `.tab-indicator` trượt chính xác) & Mobile `375×812` (chạm mở/đóng biểu đồ inline, `0` tràn ngang), `0` console errors.
  - **Sửa lỗi dữ liệu & chống nhầm năm (`CURRENT_DATE`) + đồng bộ tiêu đề `VI` (2026-12-26):** truyền `CURRENT_DATE (Vietnam UTC+7)` + luật cấm ghi năm/quý quá khứ vào prompt của cả `src/score.py` và `src/deep_analyze.py`; cho phép `deep_analyze_cluster` & `NewsDB.save_deep_analysis` tự đồng bộ `title_vi` khi bài nguồn heuristic còn tiêu đề tiếng Anh; sửa trực tiếp `Q1/2025 → Q1/2027` ở mục 03 (`c-110`) và dịch chuẩn 12 tiêu đề tiếng Anh trong `data/finnews.db` (giữ nguyên `title_only` trung thực, không bịa dữ kiện). Kiểm chứng: **50/50 pytest pass**, kiểm tra trực quan `http://127.0.0.1:3000` (VI/EN) sạch lỗi.
  - **Kéo & phát hành bản tin mới 25–26/12 (`2026-12-26-evening` + `2026-12-25-morning`):** chạy live `src.ingest --hours 24 --slot evening` (`63` bài mới → `48` cụm, `7` ảnh tự trích, `0` lỗi nhầm năm `2025`, `0` tiêu đề tiếng Anh ở bản `VI`); duyệt & publish **10 bài mới** (4 `daily_feed` nổi bật: NHNN bơm ròng `36.555 tỷ` OMO, VAT 10% từ `1/1/2027`, khôi phục thuế xăng dầu 2027, `>10 triệu tỷ` tiền gửi dân — **100% đạt `full_text` 2.115–3.500 ký tự** + 2–3 bài đối chiếu mỗi bài qua Deep Analyst v2). `Mới nhất` đã hiện đúng nhóm `Hôm nay` / `Hôm qua`.
  - **Đồng bộ `/storylines` & mở rộng bộ lọc Video VTV24 (2026-12-26):** đồng bộ font `Source Serif 4`, đường kẻ `border-b-2` Navy/Teal và `.headline-reveal` cho `/storylines` & `/storylines/[slug]`; mở rộng `strictKeywords` tài chính cho VTV24 và tăng `maxResults=35` (vẫn 1 quota unit) khi có `YOUTUBE_API_KEY`. `next build` pass (`0` lỗi TS/lint).
  - **Deploy công khai 0đ (2026-12-27):** đẩy repo lên GitHub (`hongnguyennguyen746-star/fin-news-aggregator`), tạo project Vercel **`hong-nguyen3/finbrief`** và cấp database **Neon Postgres Free (`free_v3`, vùng Singapore `sin1`, 0đ)** qua Vercel Marketplace (tự nối `DATABASE_URL`); chuyển toàn bộ dữ liệu từ SQLite sang Neon (**`3` đợt tin, `13` chủ đề, `244` cụm, `347` bài, `72` log nguồn, `30` bài public đã duyệt**); chuyển `web/src/app/layout.tsx` sang nạp Google Fonts `<link>` để tránh lỗi regex `next/font/google` trên Next.js 15.5 ở build server `iad1`; deploy production thành công tại **`https://finbrief-gray.vercel.app`**. **Kiểm chứng cron tự động end-to-end (2026-12-27 18:59 ICT):** GitHub Actions lượt `#1` (`Triggered via schedule`, commit `363e790`) chạy xanh trong **`3m 41s`** với `GEMINI_API_KEY` mới → ghi đợt **`2026-12-27-evening` (`draft`)** thẳng vào Neon (`214` bài thô → `34` trong phạm vi → `30` cụm, `20` Gemini / `10` heuristic, **`16 ok / 8 empty / 0 dead`**, `3` cụm `timeline_only`, `1` `full_text` Deep Analyst v2).
  - **Thiết kế lại theo brief mới — Giai đoạn 1: Độ đúng nội dung (2026-12-27):** sửa `c-113`/`c-052` (tín dụng/GDP `146%` 2025 → dự kiến `~155%` 2026 theo VnEconomy, sửa nguồn `Báo Chính phủ → VnEconomy`, giữ chú thích VnExpress `135–146%` không nêu rõ năm); thêm **`"ước"`** cho tăng trưởng tín dụng cả năm `>17%` ở cả `c-052` và `c-045` + quy tắc cấm rơi từ `"ước"`/`"dự kiến"` trong `src/score.py` & `src/deep_analyze.py`; sửa `"sinh ức biển" → "sinh vật biển"` (`c-008`) và `"mặt hàng lãi suất" → "mặt bằng lãi suất"` (`c-045`); gộp `c-114` vào `c-042`; thêm `web/src/lib/format.ts` chống trùng sự kiện và định dạng ngày kiểu VN `dd/mm/yyyy` toàn bộ UI. Kiểm chứng: **`51/51 pytest` pass**.
  - **Thiết kế lại theo brief mới — Giai đoạn 3: Chuỗi truyền dẫn có cấu trúc (2026-12-27):** thêm cột `transmission_chain_json` (`db/schema.sqlite.sql`, `db/schema.postgres.sql`, auto-migration ở `src/db.py`); viết validator chặt **`validate_transmission_chain()`** (`src/deep_analyze.py`) chuẩn hóa số VN/EN, loại bỏ bước `fact` có con số không tồn tại trong bài nguồn, chặn `title_only`; thêm `4` test mới (`tests/test_transmission_chain.py`); nối CRUD & trình sửa từng bước vào `web/src/lib/db.ts`, `/api/admin/clusters/[id]`, `AdminClient.tsx` và hiển thị nền sáng trên `NewsDetailClient.tsx`; nạp `3` chuỗi đã kiểm chứng số thật (`c-045`, `c-026`, `c-040`). Kiểm chứng: **`55/55 pytest` pass**.
  - **Chốt bố cục 3 cột cũ (`363e790`) + nâng cấp màu & hiệu ứng + SEO + deploy (2026-12-27):** khôi phục layout báo 3 cột từ `363e790`, nâng cấp bảng màu plain-hex (`#081829 → #0C2540 → #0D3548` masthead gradient + vạch quét teal/amber `7.5s`, nền giấy dịu `#F3F6F9` / Dark `#07111E`, nhấn `#0B6B63`/`#4FE0CC` và amber tiết chế `#B45309`/`#FFD27A`, xanh/đỏ chỉ dùng cho tăng/giảm); nâng cấp hiệu ứng mượt (tôn trọng `prefers-reduced-motion`), giữ `NumberFlow` + sparkline + `lightweight-charts`; bổ sung SEO `title` & `meta description` riêng cho `/`, `/news/[id]`, `/storylines`, `/storylines/[slug]`, `/admin` (`noindex`); đồng bộ toàn bộ sửa dữ liệu + `transmission_chain_json` + đợt `2026-12-27-evening` lên **Neon Postgres**, push GitHub & deploy production **`https://finbrief-gray.vercel.app`**.
  - **Mở luồng `Phân tích chuyên sâu (/reports)` 0đ — Báo cáo CTCK VN & Substack Vĩ mô (2026-12-27, local SQLite):**
    - Qua `/grill-me` chốt 3 quyết định: (1) kết hợp cổng công khai **Vietstock Vĩ mô - Chiến lược** + **CafeF Báo cáo Vĩ mô/Chiến lược** (lọc bỏ cổ phiếu đơn lẻ; bỏ qua `vinacapital.com` do Cloudflare `403`, không bypass) với **3 Substack vĩ mô có RSS & ảnh chart** (`Chartbook`, `The Macro Compass`, `Apricitas`, giới hạn bài trong ~65 ngày gần nhất và lọc bài ngoài kinh tế); (2) mở trang riêng **`/reports` ("Phân tích")** trên thanh điều hướng cạnh `"Chủ đề"`, kèm dải gọn **4 báo cáo mới nhất** cuối trang chủ (giữ nguyên 100% bố cục 3 cột phía trên); (3) AI tóm tắt song ngữ `VI/EN` + 2–3 ý chính có bộ lọc `filter_grounded_takeaways()` chặn mọi con số không có trong nguồn (`title_only` không sinh takeaways), tự đăng lên `/reports` và cho phép **Pin/Unpin, Show/Hide** trong `/admin`.
    - Kiểm chứng local: **`62/62 pytest` pass**, `next build` pass (`0` lỗi TS/lint, `/` `179 kB`), kéo thực tế **19 báo cáo sạch** vào `data/finnews.db`, Visual QA Desktop `1920×900` & Mobile `375×812` (Light/Dark, `VI/EN`) pass (`0` tràn ngang, `0` console errors). Đã sửa lỗi biến CSS font chưa định nghĩa (`globals.css`), thay `NumberFlow` bằng `AnimatedNumber` thuần DOM (`MarketTickerStrip.tsx`, `StockWatchlistRail.tsx`), nâng bộ font sang **`Lora` + `Be Vietnam Pro` + `JetBrains Mono`**, tối ưu bố cục 3 cột cô đọng, và bổ sung khối 3 tab **`Dòng tiền & Góc nhìn`** (`/api/market/flows`, `MarketFlowsRail.tsx`: **Khối ngoại** live 5 phiên + Top 3 gom/xả từ VNDirect, **Tự doanh** 5 phiên + HSX PDF từ CafeF ghi rõ ngày phiên gốc, **Ngành CTCK** tổng hợp có nguồn từ bảng `reports`) ngay dưới `Cổ phiếu theo dõi` co gọn 5 mã mặc định.
  - **Sửa bộ lọc tab chuyên mục + thêm tab `Chính trị` tách riêng + viết lại `README.md` + Deploy Production (2026-12-28):**
    - Phát hiện tab `Tài chính quốc tế` và `Chứng khoán & Dòng vốn` trống do `NewsBriefClient.tsx` chỉ lọc `daily_feed`, bỏ qua `perspective` & `timeline_only` (`13` bài quốc tế + `1` bài chứng khoán đã duyệt). Đã mở rộng bộ lọc khi chọn tab khác `"Tất cả"` sang cả 3 bucket đã duyệt, và hiển thị kèm báo cáo `markets` CTCK/Substack ngay trong tab `Chứng khoán & Dòng vốn`.
    - Thêm luồng **`Chính trị & Địa chính trị`** tách biệt hoàn toàn khỏi tab `Tất cả`: bảng `politics_items`, `config/politics_sources.yaml` (7 nguồn RSS 0đ: *Báo Chính phủ*, *VnExpress*, *Reuters World*, *AP News*, *Nikkei Asia*), `src/politics_ingest.py` (lọc bỏ tai nạn/hình sự/từ thiện, nối bước `[7/7]` vào `src/ingest.py`), nút lọc **Tất cả / Việt Nam / Quốc tế** trên tab `Chính trị`.
    - Viết lại `README.md` cô đọng, chân thực (ghi rõ lý do làm, chống xào tin, chặn AI bịa số, các vấp váp thực tế về Next.js font/`light-dark()`/`NumberFlow`/độ trễ tự doanh).
    - Kiểm chứng: **`66/66 pytest` pass**, `next build` pass (`/` `69.3 kB`), đồng bộ **Neon Postgres** (`editions=7`, `clusters=375`, `reports=19`, `politics_items=23`), push GitHub (`11fa3d8`) & deploy Vercel **`https://finbrief-gray.vercel.app`** (`9/9 HTTP 200`).
  - **Bộ 4 hiệu ứng hiểu nhanh bằng CSS thuần (2026-12-29, local):**
    - Bước 1 (`#6` Skeleton): `.skeleton-bar` / `.skeleton-bar-dark` chỉ animate `transform` thay chữ `"Đang tải…"` trên `MarketTickerStrip` (`40.8px`) và `MarketFlowsRail` (`Khối ngoại` 5 cột + 2×3 dòng, `Tự doanh` 5 cột + PDF).
    - Bước 2 (`#2` Tab stagger `80ms`): `.stagger-item` (`translate3d(0,6px,0)` + `opacity`, trần `320ms`) chỉ chạy sau khi bấm đổi tab trên thanh chuyên mục trang chủ, `Dòng tiền & Góc nhìn` và `/reports` (`0` fade-in lúc load).
    - Bước 3 (`#1` Chuỗi truyền dẫn): `TransmissionChain.tsx` vào nhịp `01→04` (`110ms`), viền đỉnh vẽ ngang, `.chain-connector-v` trên mobile `375px`, hover/Tab spotlight (`0px` layout shift) làm nổi dòng nguồn (`Nguồn: <source> · Đã đối chiếu` / `Suy luận AI · Chưa phải dữ kiện`).
    - Bước 4 (`#3` Sparkline tự vẽ 1 lần): `InlineSparkline` thêm `pathLength={100}` + `.sparkline-draw` (`stroke-dashoffset: 100→0`, `650ms`), tất cả đều tắt sạch khi bật `prefers-reduced-motion: reduce`. Chờ người dùng duyệt để commit/push GitHub & deploy Vercel.

---

## 7. Bản đồ Agent Skills đang cài (dùng xuyên suốt)

| Giai đoạn / Tác vụ | Skill cần nạp | Ghi chú áp dụng cho FinBrief |
| :--- | :--- | :--- |
| Chỉnh giao diện `web/` (HTML/CSS/DOM, dark mode, accessibility, CWV) | `modern-web-guidance` | Bắt buộc nạp trước khi sửa UI client |
| Tối ưu Next.js App Router / React 19 (caching, bundle, data fetching) | `react-best-practices` | Tránh waterfall & dư JS trên trang `/` và `/storylines` |
| Kiểm chứng end-to-end khi bật server hoặc sửa lỗi | `verification` | Test xuyên suốt Browser/UI → API → DB → Response |
| Thay đổi `Purpose`, thêm tính năng lớn | `brainstorming` → `writing-plans` → `executing-plans` | Giữ thiết kế khớp mục tiêu trước khi code |
| Mọi chỉnh sửa logic Python (`src/`), DB, scoring, merge | `test-driven-development` | Viết test đỏ → xanh trước khi sửa |
| Gỡ lỗi RSS/429/503/SQLite/Postgres/UI | `systematic-debugging` | Tìm nguyên nhân gốc trước khi vá |
| Review & chốt trước khi hoàn thành | `requesting-code-review`, `verification-before-completion` | Chạy lại `pytest`, `next build`, probe thật |
| Đưa lên Public (Vercel + Supabase) | `vercel-storage`, `env-vars`, `deployments-cicd`, `vercel-cli`, `client-side-security` | Cấu hình DB, secrets an toàn, CSP header khi hiển thị tin ngoài |
| Nâng cấp về sau (nếu cần) | `auth`, `custom-metrics`, `vercel-tracing`, `vercel-schedules` | Multi-editor auth, monitoring API, hoặc chuyển cron khỏi GitHub Actions |

*Subagents tích hợp sẵn có thể tận dụng:* `browser` (kiểm tra trực quan `localhost:3000`), `performance-optimizer` (tối ưu Web Vitals), `deployment-expert` (CI/CD & deploy Vercel).
