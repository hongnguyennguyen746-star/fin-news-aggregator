# Financial News Aggregator — Stage 2 MVP Website Design Doc

**Ngày chốt:** 2026-12-24  
**Trạng thái:** Đã duyệt (2026-12-24) — đang triển khai MVP Website  
**Tiền đề:** Giai đoạn 1 (Spike) đã xác thực thành công trên 23 nguồn thực tế, `gemini-embedding-001` (100% thành công), và `gemini-3.5-flash-lite` (bản tin song ngữ EN/VI sắc nét). Xem [design.md](design.md).

---

## 1. Mục tiêu Giai đoạn 2 (MVP Website)

Chuyển Spike từ file `report.html` tĩnh sang một **website tổng hợp tin tài chính công khai** vận hành chi phí **0đ** (chạy thử 100% trên máy trước, sẵn sàng deploy lên **Vercel + Supabase + GitHub Actions**):
1. **Trang công khai (Reader):** Phong cách **Editorial Brief tối giản** (FT / Axios / Economist) — nền giấy sáng sạch + Dark Mode, phân chia theo đợt Sáng / Trưa / Chiều, mặc định **tiếng Anh (`EN`)** với nút chuyển 1 bấm `EN` / `VI` / `EN + VI`.
2. **Dòng thời gian dài hạn (Storylines):** Bảng `storylines` có ngữ cảnh xuyên nhiều ngày/tuần; chỉ đẩy lên **Daily Feed** khi có **bước ngoặt mới (`is_inflection_point`)**, cập nhật nhỏ lưu âm thầm vào `/storylines/[slug]`.
3. **Trang duyệt nhanh `/admin` (5 phút/đợt):** Bảo vệ bằng `ADMIN_PASSWORD` (cookie HTTP-only ký HMAC), cho phép Duyệt/Ẩn 1 bấm, vớt bài từ `Single-Source Watchlist`, **gộp 2 cụm bị tách nhầm** (như 4 bài PCE Mỹ ở Spike), sửa nhanh tiêu đề EN/VI hoặc `storyline_slug`, và bấm **Xuất bản đợt này**.
4. **Nâng cấp pipeline từ bài học Spike:** Bỏ qua bài đã tồn tại trong DB (tiết kiệm ~80% quota Gemini free tier), hạ ngưỡng `cluster_cosine_threshold_embed` từ `0.82` → `0.74`, retry 1 lần khi Gemini gặp 503/JSON lỗi.

## 2. Kiến trúc & Cấu trúc Monorepo

Giữ nguyên thư mục `src/`, `config/`, `tests/` ở gốc để không phá vỡ lịch sử git & 31 unit tests hiện có, bổ sung thêm `db/`, `web/` và `.github/workflows/`:

```text
fin-news-aggregator/
├── config/                    # sources.yaml, weights.yaml (đã tinh chỉnh từ Spike)
├── src/                       # Python ingestion & scoring pipeline
│   ├── db.py                  # NEW: lớp lưu trữ SQLite (local) / Postgres (DATABASE_URL)
│   ├── ingest.py              # NEW: chạy 1 đợt (morning/midday/evening), đọc active storylines, ghi draft vào DB
│   └── ...                    # fetch.py, clean.py, cluster.py, score.py, report.py, main.py
├── db/
│   ├── schema.sqlite.sql      # Schema chạy local không cần cài DB server
│   └── schema.postgres.sql    # Schema cho Supabase Postgres (tương đương 1-1)
├── web/                       # NEW: Next.js (App Router, TypeScript)
│   ├── src/
│   │   ├── lib/db.ts          # Tự chọn Node 26 `node:sqlite` (local) hoặc `pg` (DATABASE_URL)
│   │   ├── lib/auth.ts        # Cookie HTTP-only ký HMAC-SHA256 từ ADMIN_PASSWORD
│   │   ├── app/page.tsx       # Public Daily Feed + tab Perspective + chuyển EN/VI/EN+VI + Dark Mode
│   │   ├── app/storylines/    # Danh sách Storylines & trang `/storylines/[slug]` Timeline
│   │   ├── app/admin/         # Hàng đợi duyệt 5 phút/đợt (Approve/Hide/Promote/Merge/Edit/Publish)
│   │   └── app/api/admin/     # API routes bảo vệ bởi cookie admin
│   └── package.json
├── .github/workflows/
│   └── ingest.yml             # Cron 3 đợt/ngày (07:30, 12:15, 18:30 giờ VN) → ghi vào Supabase
└── data/                      # Gitignored: finnews.db khi chạy local
```

## 3. Lược đồ Cơ sở Dữ liệu (5 bảng cốt lõi)

1. **`editions`** — Mỗi đợt chạy pipeline (`id`, `edition_date`, `slot` = `morning|midday|evening`, `status` = `draft|published`, `raw_count`, `in_scope_count`, `cluster_count`, `published_at`, `created_at`).
2. **`storylines`** — Chủ đề vĩ mô kéo dài nhiều ngày (`slug` PK, `title_en`, `title_vi`, `summary_en`, `summary_vi`, `status` = `active|archived`, `last_event_at`, `created_at`).
3. **`clusters`** — Cụm sự kiện đã chấm điểm (`id`, `edition_id`, `storyline_slug`, `is_inflection_point`, `bucket` = `daily_feed|watchlist|timeline_only|perspective|filtered_out`, `review_status` = `draft|approved|hidden|merged`, `merged_into_id`, `event_type`, `best_tier`, `trust_passed`, `independent_source_count`, `independent_source_names_json`, `rehash_count`, `impact_norm`, `consensus_norm`, `vn_relevance_norm`, `novelty_norm`, `total_score`, `scoring_mode`, `title_en`, `title_vi`, `bullets_en_json`, `bullets_vi_json`, `vn_implication_en`, `vn_implication_vi`, `reason_en`, `reason_vi`, `primary_source_name`, `primary_tier`, `primary_paywall`, `primary_via_gnews`, `primary_url`, `published_at`, `created_at`).
4. **`articles`** — Kho bài thô đã làm sạch để chống xử lý lặp & làm `reference_sources` (`canonical_url` PK, `cluster_id`, `source_id`, `source_name`, `region`, `tier`, `paywall`, `lang`, `title`, `url`, `summary`, `cited_outlet`, `via_google_news_rss`, `published_at`, `first_seen_at`).
5. **`feed_health_logs`** — Lịch sử sức khỏe nguồn của từng đợt (`id`, `edition_id`, `source_id`, `status`, `http_status`, `item_count_raw`, `item_count_kept`, `via_google_news_rss`, `error`, `created_at`).

## 4. Luồng vận hành 3 đợt/ngày

1. **Thu thập & Chống trùng lịch sử (`src/ingest.py`):**
   - Kéo 23 nguồn (cửa sổ 24h cho đợt thường, 72h cho lần đầu tiên hoặc `--hours 72`).
   - Lọc bỏ các bài có `canonical_url` đã nằm trong bảng `articles` → chỉ embed và chấm điểm **bài mới**.
   - Đọc tối đa **20 Storyline `active` gần nhất** từ bảng `storylines` truyền vào prompt Gemini để tái sử dụng đúng `storyline_slug` và đánh dấu `is_inflection_point`.
   - Nếu `storyline_slug` mới xuất hiện và có điểm `>= 65`, tự tạo dòng mới trong `storylines`.
   - Lưu toàn bộ cụm vào `clusters` với `review_status = 'draft'` (riêng cụm `timeline_only` điểm `45–69` gắn vào `storylines` có thể tự duyệt hoặc hiện ở tab phụ trong `/admin`).
2. **Duyệt nhanh 5 phút tại `/admin`:**
   - Mở `/admin` → nhập `ADMIN_PASSWORD`.
   - Màn hình hiển thị đợt mới nhất với các tab: `Daily Feed Draft`, `Watchlist`, `Perspective`, `Timeline Only`, `Source Health`.
   - Thao tác 1 bấm: **Approve / Hide**, **Promote to Daily** (từ Watchlist), **Select 2+ clusters → Merge** (gộp nguồn đối chiếu & tăng `independent_source_count`, giữ bài đại diện không paywall tốt nhất), **Quick Edit** (sửa `title_en`/`title_vi`/`storyline_slug`), và nút **Publish Edition** (chuyển đợt sang `published`, chỉ các cụm `approved` mới hiện trên trang chủ).
3. **Trải nghiệm người đọc công khai (`/` và `/storylines`):**
   - `/`: Header tối giản + thanh chuyển **EN / VI / EN+VI** (mặc định **EN**) + nút Dark/Light + 3 tab: **Daily Brief**, **Perspective**, **Storylines**.
   - Mỗi thẻ tin hiển thị: tiêu đề (link gốc không paywall), thời gian + đợt (Morning/Midday/Evening), badge Tier + số nguồn độc lập + `#storyline` (bấm vào mở dòng thời gian), 2–3 gạch đầu dòng số liệu, dòng *Vietnam Impact*, điểm 4 trục (thu gọn gọn gàng) và danh sách *Sources / Nguồn đối chiếu* (kể cả nguồn paywall).
   - `/storylines`: Danh sách các chủ đề vĩ mô đang nóng (số sự kiện, ngày cập nhật gần nhất).
   - `/storylines/[slug]`: Trang dòng thời gian sắp xếp theo ngày giảm dần — phân biệt rõ **Bước ngoặt (Major)** vs. **Cập nhật nền (Update)** kèm nguồn trích dẫn chuẩn.

## 5. Điểm để người triển khai tự quyết (Builder Calls)

- **Chạy Next.js trên Windows:** Hệ thống dùng Node `v26.13.1` (có sẵn `node:sqlite` tích hợp, không cần build C++ cho `better-sqlite3`), và dùng `npm.cmd` do PowerShell ExecutionPolicy chặn `npm.ps1`.
- **Styling:** Tailwind CSS v4 (hoặc CSS modules tối giản) theo bảng màu giấy Editorial (nền `#faf9f5` / chữ `#14161a` ở Light; `#111317` / `#ecebe4` ở Dark), font chữ serif cho tiêu đề kết hợp sans-serif sạch cho thân bài & tabular-nums cho số liệu tài chính.
- **Bảo mật `/admin`:** Cookie `HttpOnly; SameSite=Lax; Path=/` ký bằng `HMAC-SHA256` với `ADMIN_PASSWORD` (và `ADMIN_SECRET` tùy chọn); không lộ `GEMINI_API_KEY` hay `DATABASE_URL` ra phía client.
- **Xử lý khi DB chưa có dữ liệu xuất bản:** Trang chủ hiển thị trạng thái rỗng lịch sự + hướng dẫn chạy lệnh `ingest`, và cung cấp lệnh `--auto-publish` cho lần seed dữ liệu local đầu tiên để xem ngay giao diện có tin thật.
