import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FinBrief — Global & Vietnam Financial News Intelligence",
  description:
    "Curated, deduplicated macro & markets briefing from trusted global and Vietnamese sources with Storyline timelines.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
