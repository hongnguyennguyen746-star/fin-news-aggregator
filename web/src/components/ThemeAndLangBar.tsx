"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Moon, Search, Sun, X } from "lucide-react";
import { CATEGORIES, type CategoryId } from "@/lib/categories";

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
      // Ignore storage errors in restricted browsers.
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key === "finbrief_scheme") {
        const meta = document.querySelector('meta[name="color-scheme"]');
        if (meta) {
          meta.setAttribute(
            "content",
            e.newValue === "light" || e.newValue === "dark" ? e.newValue : "light dark"
          );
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
  selectedCategory,
  onSelectCategory,
  searchQuery,
  onSearchChange,
}: {
  activeNav: "brief" | "storylines" | "admin";
  lang: LangMode;
  onLangChange: (l: LangMode) => void;
  onToggleTheme: () => void;
  showAdminNav?: boolean;
  selectedCategory?: CategoryId;
  onSelectCategory?: (id: CategoryId) => void;
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
}) {
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && searchOpen) {
        setSearchOpen(false);
        return;
      }
      if (e.key === "/" && onSearchChange && !searchOpen && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const el = e.target as HTMLElement | null;
        const tag = el?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el?.isContentEditable) {
          return;
        }
        e.preventDefault();
        window.requestAnimationFrame(() => setSearchOpen(true));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [searchOpen, onSearchChange]);

  const showCategoryStrip = activeNav === "brief" && Boolean(onSelectCategory);

  return (
    <header className="w-full sticky top-0 z-40">
      {/* Tier 1: Authoritative Jet-Black Masthead (Bloomberg-inspired) */}
      <div
        className="w-full border-b"
        style={{ background: "#0B0D12", color: "#FFFFFF", borderColor: "var(--masthead-border)" }}
      >
        <div className="max-w-[1180px] mx-auto px-4 sm:px-6 h-[56px] flex items-center justify-between gap-4">
          <div className="flex items-baseline gap-3 min-w-0">
            <Link
              href="/"
              className="text-[24px] font-bold tracking-[-0.03em] leading-none inline-flex items-center min-h-[44px] text-white hover:opacity-85"
            >
              FinBrief
            </Link>
            <span className="hidden sm:inline text-[11px] font-medium uppercase tracking-[0.12em] text-[#9BA4B5] border-l border-[#2D3340] pl-3">
              {lang === "vi" ? "Vĩ mô Việt Nam" : "Vietnam Macro"}
            </span>
          </div>

          <div className="flex items-center gap-1">
            <div
              className="inline-flex items-center text-[13px]"
              role="group"
              aria-label={lang === "vi" ? "Chọn ngôn ngữ" : "Select language"}
            >
              <button
                type="button"
                onClick={() => onLangChange("en")}
                aria-pressed={lang === "en"}
                className="min-h-[44px] min-w-[44px] px-2 cursor-pointer transition-colors"
                style={{
                  color: lang === "en" ? "#FFFFFF" : "#8B94A6",
                  fontWeight: lang === "en" ? 700 : 400,
                }}
              >
                EN
              </button>
              <span aria-hidden="true" className="text-[#353C4B]">|</span>
              <button
                type="button"
                onClick={() => onLangChange("vi")}
                aria-pressed={lang === "vi"}
                className="min-h-[44px] min-w-[44px] px-2 cursor-pointer transition-colors"
                style={{
                  color: lang === "vi" ? "#FFFFFF" : "#8B94A6",
                  fontWeight: lang === "vi" ? 700 : 400,
                }}
              >
                VI
              </button>
            </div>

            {onSearchChange ? (
              <button
                type="button"
                onClick={() => setSearchOpen((prev) => !prev)}
                aria-expanded={searchOpen}
                aria-label={lang === "vi" ? "Tìm kiếm" : "Search"}
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] text-[#D2D7E2] hover:text-white cursor-pointer"
              >
                {searchOpen ? <X size={18} aria-hidden="true" /> : <Search size={18} aria-hidden="true" />}
              </button>
            ) : null}

            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] text-[#D2D7E2] hover:text-white cursor-pointer"
              aria-label={lang === "vi" ? "Đổi giao diện sáng tối" : "Toggle light or dark theme"}
            >
              <span className="icon-for-light" aria-hidden="true">
                <Moon size={17} />
              </span>
              <span className="icon-for-dark" aria-hidden="true">
                <Sun size={17} />
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Tier 2: Flush Category & Primary Navigation Strip */}
      <div
        className="w-full border-b"
        style={{ background: "var(--bg)", borderColor: "var(--line)" }}
      >
        <div className="max-w-[1180px] mx-auto px-4 sm:px-6 flex items-center justify-between gap-2 sm:gap-4">
          {showCategoryStrip && onSelectCategory ? (
            <nav
              aria-label={lang === "vi" ? "Chuyên mục" : "Categories"}
              className="flex-1 flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0"
            >
              {CATEGORIES.map((cat) => {
                const active = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => onSelectCategory(cat.id)}
                    aria-pressed={active}
                    className="shrink-0 min-h-[44px] px-2.5 sm:px-3 text-[13px] whitespace-nowrap border-b-2 cursor-pointer transition-colors"
                    style={{
                      color: active ? "var(--ink)" : "var(--muted)",
                      borderColor: active ? "var(--ink)" : "transparent",
                      fontWeight: active ? 700 : 500,
                    }}
                  >
                    {lang === "vi" ? cat.vi : cat.en}
                  </button>
                );
              })}
            </nav>
          ) : (
            <nav aria-label={lang === "vi" ? "Chính" : "Primary"} className="flex items-center gap-5">
              <Link
                href="/"
                className="inline-flex items-center min-h-[44px] text-[13px] border-b-2 transition-colors"
                style={{
                  borderColor: activeNav === "brief" ? "var(--ink)" : "transparent",
                  color: activeNav === "brief" ? "var(--ink)" : "var(--muted)",
                  fontWeight: activeNav === "brief" ? 700 : 500,
                }}
              >
                {lang === "vi" ? "Bản tin" : "Brief"}
              </Link>
              <Link
                href="/storylines"
                className="inline-flex items-center min-h-[44px] text-[13px] border-b-2 transition-colors"
                style={{
                  borderColor: activeNav === "storylines" ? "var(--ink)" : "transparent",
                  color: activeNav === "storylines" ? "var(--ink)" : "var(--muted)",
                  fontWeight: activeNav === "storylines" ? 700 : 500,
                }}
              >
                {lang === "vi" ? "Chủ đề" : "Topics"}
              </Link>
              {showAdminNav ? (
                <Link
                  href="/admin"
                  className="inline-flex items-center min-h-[44px] text-[13px] border-b-2 transition-colors"
                  style={{
                    borderColor: activeNav === "admin" ? "var(--ink)" : "transparent",
                    color: activeNav === "admin" ? "var(--ink)" : "var(--muted)",
                    fontWeight: activeNav === "admin" ? 700 : 500,
                  }}
                >
                  Admin
                </Link>
              ) : null}
            </nav>
          )}

          {showCategoryStrip ? (
            <Link
              href="/storylines"
              className="shrink-0 inline-flex items-center min-h-[44px] pl-3 sm:pl-4 border-l text-[13px] font-semibold whitespace-nowrap hover:underline"
              style={{ borderColor: "var(--line)", color: "var(--ink)" }}
            >
              {lang === "vi" ? "Chủ đề" : "Topics"}
            </Link>
          ) : null}
        </div>
      </div>

      {/* Collapsible Search Drawer (hidden by default like Bloomberg) */}
      {searchOpen && onSearchChange ? (
        <div
          className="w-full border-b"
          style={{ background: "var(--surface)", borderColor: "var(--line)" }}
        >
          <div className="max-w-[1180px] mx-auto px-4 sm:px-6 py-2.5 flex items-center gap-3">
            <label htmlFor="masthead-search" className="sr-only">
              {lang === "vi" ? "Tìm kiếm bản tin" : "Search briefing"}
            </label>
            <Search size={16} aria-hidden="true" style={{ color: "var(--muted)" }} className="shrink-0" />
            <input
              id="masthead-search"
              type="search"
              autoFocus
              value={searchQuery || ""}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={
                lang === "vi"
                  ? "Tìm tiêu đề, chuyên mục, nguồn tin…"
                  : "Search headline, category, or source…"
              }
              className="w-full min-h-[38px] bg-transparent text-[15px] focus:outline-none"
              style={{ color: "var(--ink)" }}
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                className="text-[12px] font-medium px-2 min-h-[36px] cursor-pointer"
                style={{ color: "var(--muted)" }}
              >
                {lang === "vi" ? "Xóa" : "Clear"}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </header>
  );
}
