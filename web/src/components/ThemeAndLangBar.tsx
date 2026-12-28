"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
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
        if (e.newValue === "light" || e.newValue === "dark") {
          document.documentElement.dataset.theme = e.newValue;
          if (meta) meta.setAttribute("content", e.newValue);
        } else {
          delete document.documentElement.dataset.theme;
          if (meta) meta.setAttribute("content", "light dark");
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
    const osDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const explicit = document.documentElement.dataset.theme;
    const currentlyDark = explicit === "dark" || (explicit !== "light" && osDark);
    const target = currentlyDark ? "light" : "dark";

    document.documentElement.dataset.theme = target;
    if (meta) meta.setAttribute("content", target);
    try {
      window.localStorage.setItem("finbrief_scheme", target);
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
  activeNav: "brief" | "reports" | "storylines" | "admin";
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
  const navRef = useRef<HTMLElement | null>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [indicator, setIndicator] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  const showCategoryStrip = activeNav === "brief" && Boolean(onSelectCategory);

  useLayoutEffect(() => {
    if (!showCategoryStrip || !selectedCategory) return;
    const navEl = navRef.current;
    const activeBtn = tabRefs.current[selectedCategory];
    if (!navEl || !activeBtn) return;

    const measure = () => {
      setIndicator({
        left: activeBtn.offsetLeft,
        width: activeBtn.offsetWidth,
        ready: true,
      });
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(navEl);
    ro.observe(activeBtn);
    return () => ro.disconnect();
  }, [showCategoryStrip, selectedCategory, lang]);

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

  return (
    <header
      className="w-full sticky top-0 z-50 isolate"
      style={{ backgroundColor: "#081829", transform: "translateZ(0)" }}
    >
      {/* Tier 1: Solid Editorial Navy Masthead */}
      <div className="w-full masthead-bar text-white">
        <div className="w-full px-4 sm:px-6 lg:px-8 h-[54px] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/"
              className="font-editorial text-[26px] font-bold tracking-[-0.02em] leading-none inline-flex items-center min-h-[44px] text-white hover:opacity-90"
            >
              <span>
                Fin<span style={{ color: "#4FE0CC" }}>Brief</span>
              </span>
            </Link>
            <span className="hidden sm:inline text-[11px] font-semibold uppercase tracking-[0.12em] text-[#CBD5E1] border-l border-white/20 pl-3">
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

      {/* Tier 2: Solid Opaque Category & Primary Navigation Strip */}
      <div className="w-full border-b surface-bar">
        <div className="w-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-4">
          {showCategoryStrip && onSelectCategory ? (
            <nav
              ref={navRef}
              aria-label={lang === "vi" ? "Chuyên mục" : "Categories"}
              className="relative flex-1 flex items-center gap-1 overflow-x-auto overflow-y-hidden no-scrollbar min-w-0"
            >
              {CATEGORIES.map((cat) => {
                const active = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    ref={(el) => {
                      tabRefs.current[cat.id] = el;
                    }}
                    type="button"
                    onClick={() => onSelectCategory(cat.id)}
                    aria-pressed={active}
                    className="relative shrink-0 min-h-[44px] px-2.5 sm:px-3 text-[13px] whitespace-nowrap cursor-pointer transition-colors"
                    style={{
                      color: active ? "var(--accent)" : "var(--muted)",
                      fontWeight: active ? 700 : 500,
                    }}
                  >
                    {lang === "vi" ? cat.vi : cat.en}
                  </button>
                );
              })}
              {indicator.ready ? (
                <span
                  aria-hidden="true"
                  className="tab-indicator pointer-events-none absolute bottom-0 left-0 h-[2.5px]"
                  style={{
                    backgroundColor: "var(--accent)",
                    width: `${indicator.width}px`,
                    transform: `translate3d(${indicator.left}px, 0, 0)`,
                  }}
                />
              ) : null}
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
                href="/reports"
                className="inline-flex items-center min-h-[44px] text-[13px] border-b-2 transition-colors"
                style={{
                  borderColor: activeNav === "reports" ? "var(--ink)" : "transparent",
                  color: activeNav === "reports" ? "var(--ink)" : "var(--muted)",
                  fontWeight: activeNav === "reports" ? 700 : 500,
                }}
              >
                {lang === "vi" ? "Phân tích" : "Analysis"}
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
            <div
              className="shrink-0 flex items-center gap-3 pl-3 border-l"
              style={{ borderColor: "var(--line)" }}
            >
              <Link
                href="/reports"
                className="inline-flex items-center min-h-[44px] text-[12.5px] font-semibold whitespace-nowrap hover:underline"
                style={{ color: "var(--accent)" }}
              >
                {lang === "vi" ? "Phân tích" : "Analysis"}
              </Link>
              <span aria-hidden="true" className="text-[11px]" style={{ color: "var(--line)" }}>
                ·
              </span>
              <Link
                href="/storylines"
                className="inline-flex items-center min-h-[44px] text-[12.5px] font-semibold whitespace-nowrap hover:underline"
                style={{ color: "var(--ink)" }}
              >
                {lang === "vi" ? "Chủ đề" : "Topics"}
              </Link>
            </div>
          ) : null}
        </div>
      </div>

      {/* Collapsible Search Drawer (hidden by default like Bloomberg) */}
      {searchOpen && onSearchChange ? (
        <div
          className="w-full border-b surface-bar"
        >
          <div className="w-full px-4 sm:px-6 lg:px-8 py-2.5 flex items-center gap-3">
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
