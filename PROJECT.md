# FinBrief — Hồ sơ Tổng quan Dự án (Living Project Doc)

> **Quy tắc cập nhật:** Tài liệu này là **nguồn sự thật trung tâm** của toàn bộ dự án `fin-news-aggregator`. **Cập nhật sau mỗi phiên làm việc** — đặc biệt khi thay đổi *Mục tiêu (Purpose)*, định nghĩa *"Tin tiêu biểu"*, rổ nguồn, trọng số, kiến trúc, hoặc trạng thái triển khai.

---

## 1. Mục tiêu & Định hướng (Purpose — Có thể thay đổi theo thực tế)

- **Phiên bản mục tiêu hiện tại (v1 — 2026-12-24):**
  - Xây dựng website tổng hợp tin tức tài chính từ các nguồn uy tín cả **Thế giới và Việt Nam**, ban đầu dùng cá nhân để tinh chỉnh bộ lọc, hướng tới **sản phẩm public** cho người đọc quan tâm tài chính/đầu tư tại VN.
  - **3 giá trị cốt lõi:**
    1. **Điểm tin nhanh, sạch nhiễu, không trùng lặp** (Vĩ mô & Thị trường; mở rộng VN gồm M&A/KQKD lớn, chính sách/dự án BĐS trọng điểm, biến động cổ đông lớn; tin Thế giới ưu tiên liên đới trực tiếp đến VN).
    2. **Giao diện Editorial Brief dễ đọc, uy tín cao** — song ngữ **EN / VI** (mặc định **EN** để giữ chuẩn thuật ngữ tài chính), trích nguồn rõ ràng, tôn trọng paywall.
    3. **Theo dõi xu hướng dài hạn theo dòng thời gian (`Storylines`)** — phân biệt *Bước ngoặt mới* (lên Daily Feed) vs. *Cập nhật nền* (lưu âm thầm vào Timeline).
- **Ràng buộc cứng hiện tại:**
  - **0đ phí API tin tức & vận hành:** RSS chính thức + `via Google News RSS` (ghi nhãn rõ) + **Gemini API free tier** (`gemini-embedding-001` & `gemini-3.5-flash-lite`) + SQLite local / Supabase free + Vercel free + GitHub Actions cron 3 đợt/ngày.
  - **Bán tự động giai đoạn đầu:** Pipeline tự xếp hạng ra Bản nháp → duyệt nhanh **5 phút/đợt** tại `/admin` trước khi xuất bản.

---

## 2. Định nghĩa "Tin tiêu biểu" hiện hành

Đi qua **3 cổng lọc nối tiếp**:

1. **Cổng 1 — Phạm vi & Độ tin cậy nguồn:**
   - **Phạm vi:** Vĩ mô & Thị trường (lãi suất, lạm phát, tỷ giá, chứng khoán, trái phiếu, ngân hàng, hàng hóa lớn, chính sách kinh tế) + Doanh nghiệp/BĐS lớn VN. Loại thẳng: PR doanh nghiệp nhỏ, crypto lướt sóng, bảng lãi suất/giá vàng hằng ngày, tin *"cổ phiếu nên mua"*, rác hành chính Tier 0 (danh sách thẩm định viên, trang chỉ số DataBank/phân trang).
   - **Tầng nguồn:**
     - **Tier 0** (Fed, ECB, World Bank, IMF, NHNN, GSO, Bộ Tài chính VN) & **Tier 1** (Reuters, Bloomberg, FT, WSJ, AP, Nikkei Asia): **≥ 1 nguồn** qua cửa.
     - **Tier 2–3** (CNBC, Yahoo Finance, MarketWatch, Investing, VnExpress KD, VnEconomy, CafeF, Vietstock, Báo Đầu Tư, TBKTSG): **≥ 2 nguồn độc lập** cùng đưa mới vào luồng chính.
   - **Chống "xào tin":** Trích nguồn kiểu *"Theo Bloomberg / CafeF / Reuters"* hoặc trùng nội dung 5-gram Jaccard `> 0.85` → quy về **1 nguồn gốc**, không cộng điểm đồng thuận.
   - **Tách luồng:** `Hard Event` (quyết định, số liệu, biến động thật) vào luồng chính; `Perspective` (nhận định/dự báo/góc nhìn) **chỉ giữ nếu từ Tier 0/1**, tách tab riêng.
2. **Cổng 2 — Gom trùng & Storyline:**
   - **Event Cluster:** Gom bài cùng sự kiện (`cluster_cosine_threshold_embed: 0.74`, TF-IDF fallback `0.32`). Chọn **1 bài đại diện** theo ưu tiên: **Không paywall → Tier thấp nhất → Giàu số liệu nhất → RSS trực tiếp**. Nguồn còn lại (kể cả paywall) đưa vào `Sources / Nguồn đối chiếu`.
   - **Storyline:** Truyền top 20 `storylines` đang mở vào prompt Gemini để dùng chung `storyline_slug`. Nếu `is_inflection_point = false` → hạ xuống `timeline_only` thay vì làm loãng `daily_feed`.
3. **Cổng 3 — Thang 4 trục (100 điểm) & Ngưỡng phân loại:**
   - **Trọng số mặc định (`config/weights.yaml`):** Tác động định lượng/chính sách **35** · Đồng thuận nguồn độc lập **20** · Liên đới VN/thị trường lõi **25** · Tính mới/Bước ngoặt **20**.
   - **Ngưỡng:** `Daily Feed >= 70` (trần mềm 20–25 tin/ngày; ngày yên chỉ 5–8 tin) · `Single-Source Watchlist >= 65` (Tier 2 mới 1 nguồn, hiện riêng ở `/admin` để vớt nếu cần) · `Timeline Only 45–69` (khi gắn Storyline) · `< 45` loại.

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
│   ├── sources.yaml                # 23 nguồn Global + VN (Tier 0/1/2, paywall, GNews fallback)
│   └── weights.yaml                # Trọng số 4 trục, ngưỡng cắt, từ khóa phạm vi/loại trừ
├── db/
│   ├── schema.sqlite.sql           # Schema 5 bảng cho SQLite local (data/finnews.db)
│   └── schema.postgres.sql         # Schema 5 bảng tương đương cho Supabase Postgres
├── src/                            # Python Pipeline (34 unit tests pass)
│   ├── models.py                   # Dataclasses & YAML loaders
│   ├── fetch.py                    # Kéo RSS/Atom, fallback GNews, delay 0.7s chống 429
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
│   ├── src/app/page.tsx            # Trang chủ Editorial Brief (Daily Brief + Perspective)
│   ├── src/app/storylines/         # Danh sách Storylines & /storylines/[slug] Timeline
│   ├── src/app/admin/              # Hàng đợi duyệt 5 phút (Approve/Hide/Promote/Merge/Edit/Publish)
│   └── src/app/api/admin/          # API routes bảo vệ bởi cookie admin
└── .github/workflows/ingest.yml    # Cron 3 đợt/ngày (07:30, 12:15, 18:30 giờ VN)
```

---

## 4. Trạng thái hiện tại & Lệnh chạy nhanh

- **Trạng thái:** **Hoàn thành Giai đoạn 1 (Spike)** và **Giai đoạn 2 (MVP Website chạy local, sẵn sàng deploy 0đ)**.
- **Kiểm chứng mới nhất:**
  - Python unit tests: **34/34 pass**.
  - Next.js production build (`npm.cmd run build`): **Pass (0 lỗi TS/lint)**.
  - Live runtime probe: `/`, `/storylines`, `/storylines/us-china-trade-truce`, `/admin` trả `200`; `/api/admin/merge` chưa đăng nhập trả `401`; `/api/admin/login` cấp cookie `finbrief_admin_session`.
  - Dữ liệu thật đã nạp sẵn vào `data/finnews.db` (từ đợt Spike Gemini 72h: 10 tin `Daily Feed`, 7 `Watchlist`, 33 `Timeline Only`, 7 `Perspective`).

```powershell
# Chạy web local (mở http://localhost:3000, /storylines, /admin — pass mặc định: admin123)
cd "e:\Antigravity\Linh tinh\fin-news-aggregator\web"
npm.cmd run dev

# Kéo thêm 1 đợt tin mới (tự bỏ qua bài đã có trong DB)
cd "e:\Antigravity\Linh tinh\fin-news-aggregator"
.\.venv\Scripts\python.exe -m src.ingest --hours 24
```

---

## 5. Điểm tồn đọng / Gợi ý phiên tiếp theo

- **Bảo mật:** Nên xoay/tạo lại `GEMINI_API_KEY` mới trên Google AI Studio (vì key cũ từng xuất hiện trong comment file `.env`).
- **Nguồn cần theo dõi:** `NHNN (SBV)` (thường ít tin trong cửa sổ 3 ngày) và `TBKTSG (Saigon Times)` (RSS gốc lỗi XML).
- **Cần kiểm chứng thực tế trên đợt ingest mới:** Kiểm tra ngưỡng `cluster_cosine_threshold_embed: 0.74` mới hạ xem đã gộp gọn các bài cùng sự kiện (kiểu 4 bài PCE Mỹ) và ghép chéo EN ↔ VI tốt hơn chưa.
- **Deploy public (khi sẵn sàng):** Tạo Supabase free → chạy `db/schema.postgres.sql` → nạp Secrets vào GitHub Actions → deploy `web/` lên Vercel.

---

## 6. Nhật ký phiên làm việc (Session Log)

### Phiên 1 — 2026-12-24
- **Chốt Purpose & Định nghĩa "Tiêu biểu"** qua `/grill-me`: 3 cổng lọc, 4 trục điểm (35/20/25/20), ngưỡng động 70/65/45, chống xào tin VN, song ngữ EN-first, Storyline phân biệt bước ngoặt.
- **Hoàn thành Giai đoạn 1 (Spike):** Dựng pipeline Python từ đầu theo TDD (`772f8e3` → `165a0f9`), chạy thật 72h trên 23 nguồn, tinh chỉnh vòng 2 lọc rác Tier 0 & boilerplate VN (`57b9a08`), nâng cấp lên `gemini-embedding-001` (pacer 90 item/phút) + `gemini-3.5-flash-lite` batch-8 (`70c13ba`, `62fce73`) → ra 10 tin Daily Feed song ngữ EN/VI sắc nét.
- **Hoàn thành Giai đoạn 2 (MVP Website):** Dựng dual SQLite/Postgres DB (`dadff9b`), nâng cấp incremental ingest + active storylines + retry 503/JSON (`3b8bfac`), dựng hoàn chỉnh Next.js Editorial Brief + Storylines + `/admin` 5 phút + GitHub Actions cron 3 đợt/ngày (`d37906d`). Toàn bộ 34 test Python + `next build` + probe runtime đều pass.
- **Bổ sung bản đồ Agent Skills đang cài (Mục 7)** và ghi quy tắc bắt buộc load skill vào `AGENTS.md` để dùng xuyên suốt các phiên sau.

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
