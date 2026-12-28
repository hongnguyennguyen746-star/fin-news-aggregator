import type { Metadata } from "next";
import "./globals.css";

const GOOGLE_FONTS_HREF =
  "https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600;700&family=Lora:wght@600;700&display=swap";

export const metadata: Metadata = {
  title: {
    default: "FinBrief — Phân tích vĩ mô Việt Nam",
    template: "%s | FinBrief",
  },
  description:
    "Bản tin phân tích giúp bạn hiểu tin vĩ mô Việt Nam có nghĩa là gì: tăng trưởng, lạm phát, lãi suất, tỷ giá và dòng vốn lớn.",
  alternates: {
    types: {
      "application/rss+xml": "/feed.xml",
    },
  },
};

const COLOR_SCHEME_INIT = `try{var m=document.querySelector('meta[name="color-scheme"]');var v=localStorage.getItem('finbrief_scheme');if(v==='light'||v==='dark'){document.documentElement.dataset.theme=v;if(m)m.content=v;}else{delete document.documentElement.dataset.theme;if(m)m.content='light dark';}}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="stylesheet" href={GOOGLE_FONTS_HREF} />
        <meta name="color-scheme" content="light dark" suppressHydrationWarning />
        <script dangerouslySetInnerHTML={{ __html: COLOR_SCHEME_INIT }} />
      </head>
      <body className="min-h-screen antialiased">
        <a href="#main-content" className="skip-link">
          Bỏ qua tới nội dung chính
        </a>
        {children}
      </body>
    </html>
  );
}
