# FinBrief

Trang tổng hợp và phân tích tin vĩ mô Việt Nam (kèm dòng tiền thị trường, báo cáo CTCK và tin chính trị tách riêng) — **chạy hoàn toàn ở mức 0đ** bằng GitHub Actions, Gemini Free, Neon Postgres Free và Vercel Hobby.

**Bản đang chạy:** https://finbrief-gray.vercel.app

---

## Vì sao mình làm project này?

Đọc tin tài chính ở Việt Nam mỗi sáng thường gặp hai vấn đề: **một sự kiện bị xào lại thành 10 bài giống nhau**, và **tin chính sách quan trọng bị chìm giữa tin doanh nghiệp lẻ, bảng lãi suất/giá vàng hằng ngày**.

FinBrief là project cá nhân mình dựng để trả lời một câu hỏi gọn: *hôm nay có biến động vĩ mô nào đáng chú ý, nó truyền dẫn tới Việt Nam ra sao, và dữ liệu thị trường thực tế đang phản ứng thế nào?*

---

## Những gì trang đang có

- **Bản tin vĩ mô (`/`)** — 24 nguồn quốc tế và Việt Nam (`Tier 0`: Fed, ECB, World Bank, IMF, NHNN, GSO, Bộ Tài chính, Báo Chính phủ; `Tier 1–2`: Reuters, Bloomberg, FT, WSJ, AP, Nikkei Asia, VnExpress, VnEconomy, CafeF, Vietstock, Báo Đầu Tư, TBKTSG). Có bộ lọc chuyên mục, song ngữ **VI / EN** (mặc định VI), Dark Mode và RSS tại `/feed.xml`.
- **Phân tích chuyên sâu (`/reports`)** — Kéo tự động báo cáo vĩ mô & chiến lược từ cổng công khai Vietstock/CafeF (TCBS, SSI, MBS, BSC, KIS, KAFI, SSV…) cùng các Substack vĩ mô có biểu đồ (*Chartbook*, *The Macro Compass*, *Apricitas Economics*).
- **Bảng giá & Dòng tiền 0đ** — Ticker `VN-INDEX`, `VN30`, `USD/VND`, `DXY`, `US 10Y`, `BRENT`, `GOLD`; danh sách cổ phiếu theo dõi lưu trên trình duyệt kèm sparkline + biểu đồ mini `lightweight-charts` 25 phiên; khối 3 tab **Khối ngoại** (live + Top 3 gom/xả), **Tự doanh** (ghi rõ ngày công bố gốc từ HSX/CafeF) và **Ngành CTCK**.
- **Tab Chính trị tách riêng** — Lấy từ *Báo Chính phủ*, *VnExpress*, *Reuters World*, *AP News*, *Nikkei Asia*; lọc bỏ tai nạn/hình sự/đời sống và tách biệt khỏi tab `Tất cả` để không làm loãng bản tin vĩ mô.
- **Chủ đề theo dõi (`/storylines`)** — Gom các sự kiện liên quan qua nhiều ngày (chỉ hiện công khai khi đủ ≥ 2 sự kiện).
- **Trang duyệt nội bộ (`/admin`)** — Khóa bằng `ADMIN_PASSWORD` + cookie HMAC: duyệt/ẩn/gộp cụm tin, sửa chuỗi truyền dẫn, ghim/ẩn báo cáo `/reports`.

---

## Cách pipeline hoạt động

```mermaid
flowchart LR
    A["24 nguồn RSS + CTCK + Substack + Chính trị"] --> B["Lọc phạm vi & chống xào tin"]
    B --> C["Gom cụm (gemini-embedding-001 / TF-IDF)"]
    C --> D["Chấm 4 trục & tóm tắt VI/EN (Gemini Free)"]
    D --> E["Kiểm chứng số liệu (grounding guard)"]
    E --> F["Neon Postgres Free"]
    F --> G["Next.js 15 trên Vercel"]
```

### Vài nguyên tắc mình cố giữ chặt

1. **Chống xào tin:** Bài trích lại nguồn kiểu *"Theo Bloomberg / Reuters / CafeF"* hoặc trùng 5-gram Jaccard `> 0.85` đều quy về **1 nguồn gốc** khi tính độ đồng thuận.
2. **Thang điểm thiên về vĩ mô VN:** `Tác động (35) · Liên đới vĩ mô VN (35) · Tính mới (20) · Đồng thuận nguồn (10)`. Ngưỡng cắt nằm trong [`config/weights.yaml`](config/weights.yaml). *(Khi lọc theo từng tab như `Tài chính quốc tế`, giao diện hiển thị cả cụm `timeline_only` và `perspective` đã duyệt để không bỏ sót tin quốc tế hay.)*
3. **Không để AI tự bịa số:**
   - Bài chỉ có tiêu đề (`title_only`) thì **không sinh tóm tắt hay suy luận**, hiện thẳng *"Chưa đủ dữ kiện"*.
   - Các bước `fact` trong **chuỗi truyền dẫn** (`src/deep_analyze.py`) và gạch đầu dòng báo cáo (`/reports`, `src/reports_ingest.py`) đều đi qua hàm kiểm tra số — con số nào không có trong văn bản nguồn sẽ bị loại.
   - Bắt buộc truyền `CURRENT_DATE` theo giờ Việt Nam và giữ nguyên từ định tính (`ước`, `dự kiến`).
4. **0đ & không vượt rào:** Không bypass paywall, CAPTCHA hay Cloudflare. Nguồn nào chặn (`vinacapital.com`, `apipubaws.tcbs.com.vn` trả `403`) thì bỏ qua và chuyển sang nguồn công khai hợp pháp khác.

---

## Vài ghi chú thực tế khi làm (để khỏi mất công dẫm lại)

- **Chống lỗi font trên Next.js 15.5:** `next/font/google` gặp lỗi build trên Vercel (`iad1`), nên chuyển sang nạp `Lora`, `Be Vietnam Pro` và `JetBrains Mono` qua Google Fonts `<link>`.
- **Tương thích trình duyệt cũ hơn:** Không dùng CSS `light-dark()` (khai báo biến plain-hex rõ cho cả Light/Dark) và thay `NumberFlow` (Shadow DOM làm dính ký tự mũi tên/phần trăm) bằng `AnimatedNumber` thuần DOM (`requestAnimationFrame`).
- **Trung thực với độ trễ dữ liệu:** API Khối ngoại từ VNDirect trả số theo phiên hiện tại, còn API Tự doanh công khai từ HSX/CafeF trễ hơn vài phiên — giao diện luôn in rõ ngày phiên gốc thay vì gắn mác "live" chung.

---

## Công nghệ & Chi phí

| Thành phần | Công cụ | Chi phí |
| :--- | :--- | :--- |
| Pipeline thu thập & phân tích | Python 3.12 (`httpx`, `feedparser`, `bs4`, `scikit-learn`, `google-genai`) | 0đ |
| AI Embedding & Tóm tắt | Google Gemini Free (`gemini-embedding-001`, `gemini-3.5-flash-lite`) | 0đ |
| Lịch chạy tự động | GitHub Actions (`07:30`, `12:15`, `18:30` giờ VN — `.github/workflows/ingest.yml`) | 0đ |
| Cơ sở dữ liệu | SQLite (local) / Neon Postgres Free (production) | 0đ |
| Web frontend & API | Next.js 15 App Router, TypeScript, Tailwind CSS v4, `lightweight-charts` | 0đ (Vercel Hobby) |

---

## Cấu trúc chính

```text
fin-news-aggregator/
├── config/
│   ├── sources.yaml            # 24 nguồn tin vĩ mô (Quốc tế + VN)
│   ├── reports_sources.yaml    # Nguồn báo cáo CTCK (Vietstock/CafeF) & Substack
│   ├── politics_sources.yaml   # Nguồn RSS chính trị & địa chính trị tách riêng
│   ├── storylines.yaml         # 13 chủ đề vĩ mô cố định kèm alias VI/EN
│   └── weights.yaml            # Trọng số 4 trục & bộ từ khóa lọc phạm vi
├── db/                         # Schema SQLite & PostgreSQL (7 bảng)
├── src/                        # Pipeline ingest, cluster, score, deep_analyze, reports, politics
├── tests/                      # 66 unit tests (pytest)
└── web/                        # Ứng dụng Next.js 15 + API thị trường, dòng tiền & /admin
```

---

## Chạy thử trên máy (local)

Yêu cầu: Python 3.11+, Node.js 22+ (dùng `node:sqlite` tích hợp sẵn khi chạy local).

```powershell
# 1. Cài môi trường Python & chạy test
python -m venv .venv
.\.venv\Scripts\pip install -e ".[dev]"
.\.venv\Scripts\python -m pytest

# 2. Tạo file .env ở thư mục gốc (điền GEMINI_API_KEY nếu muốn tóm tắt AI)
#    Sau đó kéo tin mẫu vào SQLite local: data/finnews.db
.\.venv\Scripts\python -m src.ingest --hours 24 --auto-publish

# 3. (Tuỳ chọn) Kéo riêng báo cáo CTCK/Substack và tin Chính trị
.\.venv\Scripts\python -m src.reports_ingest --sqlite-only
.\.venv\Scripts\python -m src.politics_ingest --sqlite-only

# 4. Chạy website Next.js
cd web
npm.cmd install
npm.cmd run dev
```

Mở `http://localhost:3000` (bản tin), `http://localhost:3000/reports` (báo cáo), `http://localhost:3000/storylines` (chủ đề), và `http://localhost:3000/admin` *(tự khóa cho tới khi bạn đặt `ADMIN_PASSWORD` trong `web/.env.local`)*.

---

## Ghi chú tự triển khai (0đ)

1. Tạo một database Postgres miễn phí (Neon hoặc Supabase) và chạy [`db/schema.postgres.sql`](db/schema.postgres.sql).
2. Thêm `DATABASE_URL` và `GEMINI_API_KEY` vào **GitHub Repository Secrets** cho [`.github/workflows/ingest.yml`](.github/workflows/ingest.yml).
3. Import repo vào **Vercel** với Root Directory là `web`, đặt env `DATABASE_URL`, `ADMIN_PASSWORD`, `ADMIN_SECRET`.

> *Tuyên bố miễn trừ:* Các phần tóm tắt và chuỗi truyền dẫn trên FinBrief có AI hỗ trợ từ nguồn công khai, chỉ phục vụ mục đích tổng hợp thông tin và tham khảo — không phải khuyến nghị đầu tư.
