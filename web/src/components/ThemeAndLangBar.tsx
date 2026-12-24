"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

export type LangMode = "vi" | "en";

export function useLangAndTheme() {
  const [lang, setLang] = useState<LangMode>("vi");

  useEffect(() => {
    try {
      const savedLang = window.localStorage.getItem("finbrief_lang");
      if (savedLang === "vi" || savedLang === "en") {
        setLang(savedLang);
        document.documentElement.lang = savedLang;
      }
    } catch {
      // Ignore storage access errors in restricted browsers.
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key === "finbrief_scheme") {
        const meta = document.querySelector('meta[name="color-scheme"]');
        if (meta) {
          meta.setAttribute("content", e.newValue === "light" || e.newValue === "dark" ? e.newValue : "light dark");
        }
      }
      if (e.key === "finbrief_lang" && (e.newValue === "vi" || e.newValue === "en")) {
        setLang(e.newValue);
        document.documentElement.lang = e.newValue;
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const updateLang = (next: LangMode) => {
    setLang(next);
    document.documentElement.lang = next;
    try {
      window.localStorage.setItem("finbrief_lang", next);
    } catch {
      // Ignore storage errors.
    }
  };

  const toggleTheme = () => {
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (!meta) return;
    const osDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const currentMeta = meta.getAttribute("content");
    const currentlyDark = currentMeta === "dark" || (currentMeta !== "light" && osDark);
    const target = currentlyDark ? "light" : "dark";
    const matchesOs = (target === "dark") === osDark;

    meta.setAttribute("content", matchesOs ? "light dark" : target);
    try {
      if (matchesOs) {
        window.localStorage.removeItem("finbrief_scheme");
      } else {
        window.localStorage.setItem("finbrief_scheme", target);
      }
    } catch {
      // Ignore storage errors.
    }
  };

  return { lang, updateLang, toggleTheme };
}

export function Masthead({
  activeNav,
  lang,
  onLangChange,
  onToggleTheme,
  showAdminNav = false,
}: {
  activeNav: "brief" | "storylines" | "admin";
  lang: LangMode;
  onLangChange: (l: LangMode) => void;
  onToggleTheme: () => void;
  showAdminNav?: boolean;
}) {
  return (
    <header className="border-b pb-3 mb-8" style={{ borderColor: "var(--line)" }}>
      <div className="flex items-center justify-between gap-3 min-h-[44px]">
        <Link
          href="/"
          className="text-[20px] font-bold tracking-tight inline-flex items-center min-h-[44px]"
          style={{ color: "var(--ink)" }}
        >
          FinBrief
        </Link>

        <div className="flex items-center gap-2">
          <div
            className="inline-flex items-center text-sm font-medium"
            role="group"
            aria-label={lang === "vi" ? "Chọn ngôn ngữ" : "Select language"}
          >
            <button
              type="button"
              onClick={() => onLangChange("en")}
              aria-pressed={lang === "en"}
              className="px-2.5 min-h-[44px] min-w-[44px] cursor-pointer transition-colors"
              style={{
                color: lang === "en" ? "var(--accent)" : "var(--muted)",
                fontWeight: lang === "en" ? 700 : 400,
              }}
            >
              EN
            </button>
            <span aria-hidden="true" style={{ color: "var(--line)" }}>
              |
            </span>
            <button
              type="button"
              onClick={() => onLangChange("vi")}
              aria-pressed={lang === "vi"}
              className="px-2.5 min-h-[44px] min-w-[44px] cursor-pointer transition-colors"
              style={{
                color: lang === "vi" ? "var(--accent)" : "var(--muted)",
                fontWeight: lang === "vi" ? 700 : 400,
              }}
            >
              VI
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-md cursor-pointer"
            style={{ color: "var(--muted)" }}
            aria-label={lang === "vi" ? "Đổi giao diện sáng tối" : "Toggle light or dark theme"}
          >
            <span className="icon-for-light" aria-hidden="true">
              <Moon size={18} />
            </span>
            <span className="icon-for-dark" aria-hidden="true">
              <Sun size={18} />
            </span>
          </button>
        </div>
      </div>

      <nav aria-label={lang === "vi" ? "Chính" : "Primary"} className="flex items-center gap-6 -mb-3">
        <Link
          href="/"
          className="inline-flex items-center min-h-[44px] text-[15px] border-b-2 transition-colors"
          style={{
            borderColor: activeNav === "brief" ? "var(--accent)" : "transparent",
            color: activeNav === "brief" ? "var(--ink)" : "var(--muted)",
            fontWeight: activeNav === "brief" ? 700 : 500,
          }}
        >
          {lang === "vi" ? "Bản tin" : "Brief"}
        </Link>
        <Link
          href="/storylines"
          className="inline-flex items-center min-h-[44px] text-[15px] border-b-2 transition-colors"
          style={{
            borderColor: activeNav === "storylines" ? "var(--accent)" : "transparent",
            color: activeNav === "storylines" ? "var(--ink)" : "var(--muted)",
            fontWeight: activeNav === "storylines" ? 700 : 500,
          }}
        >
          {lang === "vi" ? "Chủ đề" : "Topics"}
        </Link>
        {showAdminNav ? (
          <Link
            href="/admin"
            className="inline-flex items-center min-h-[44px] text-[15px] border-b-2 transition-colors"
            style={{
              borderColor: activeNav === "admin" ? "var(--accent)" : "transparent",
              color: activeNav === "admin" ? "var(--ink)" : "var(--muted)",
              fontWeight: activeNav === "admin" ? 700 : 500,
            }}
          >
            Admin
          </Link>
        ) : null}
      </nav>
    </header>
  );
}
