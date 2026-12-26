import type { Metadata } from "next";
import { Be_Vietnam_Pro, Source_Serif_4 } from "next/font/google";
import "./globals.css";

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ["vietnamese", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-be-vietnam-pro",
  display: "swap",
});

const sourceSerif4 = Source_Serif_4({
  subsets: ["vietnamese", "latin"],
  weight: ["600", "700"],
  variable: "--font-source-serif-4",
  display: "swap",
});

export const metadata: Metadata = {
  title: "FinBrief — Phân tích vĩ mô Việt Nam",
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
    <html lang="vi" className={`${beVietnamPro.variable} ${sourceSerif4.variable}`} suppressHydrationWarning>
      <head>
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
