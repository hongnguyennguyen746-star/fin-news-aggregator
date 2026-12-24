"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

export type LangMode = "en" | "vi" | "both";

export function useLangAndTheme() {
  const [lang, setLang] = useState<LangMode>("en");
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const savedLang = window.localStorage.getItem("finbrief_lang") as LangMode | null;
    if (savedLang === "en" || savedLang === "vi" || savedLang === "both") {
      setLang(savedLang);
    }
    const savedTheme = window.localStorage.getItem("finbrief_theme");
    if (savedTheme === "dark") {
      setDark(true);
      document.documentElement.classList.add("dark");
    }
  }, []);

  const updateLang = (next: LangMode) => {
    setLang(next);
    window.localStorage.setItem("finbrief_lang", next);
  };

  const toggleDark = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    window.localStorage.setItem("finbrief_theme", next ? "dark" : "light");
  };

  return { lang, updateLang, dark, toggleDark };
}

export function Masthead({
  activeNav,
  lang,
  onLangChange,
  dark,
  onToggleDark,
}: {
  activeNav: "brief" | "storylines" | "admin";
  lang: LangMode;
  onLangChange: (l: LangMode) => void;
  dark: boolean;
  onToggleDark: () => void;
}) {
  return (
    <header
      className="border-b-2 pb-4 mb-8 flex flex-wrap items-end justify-between gap-4"
      style={{ borderColor: "var(--ink)" }}
    >
      <div>
        <div className="flex items-baseline gap-3">
          <Link href="/" className="font-editorial text-3xl font-bold tracking-tight hover:opacity-80">
            FinBrief
          </Link>
          <span className="text-xs uppercase tracking-widest" style={{ color: "var(--muted)" }}>
            Global &amp; Vietnam Markets
          </span>
        </div>
        <nav className="mt-2 flex items-center gap-5 text-sm font-medium">
          <Link
            href="/"
            className={activeNav === "brief" ? "underline underline-offset-4 font-semibold" : "opacity-70 hover:opacity-100"}
          >
            Daily Brief
          </Link>
          <Link
            href="/storylines"
            className={activeNav === "storylines" ? "underline underline-offset-4 font-semibold" : "opacity-70 hover:opacity-100"}
          >
            Storylines
          </Link>
          <Link
            href="/admin"
            className={activeNav === "admin" ? "underline underline-offset-4 font-semibold" : "opacity-70 hover:opacity-100"}
          >
            Admin Queue
          </Link>
        </nav>
      </div>

      <div className="flex items-center gap-2">
        <div
          className="inline-flex rounded-md border overflow-hidden text-xs font-semibold"
          style={{ borderColor: "var(--line)", background: "var(--surface)" }}
          role="group"
          aria-label="Language"
        >
          {(["en", "vi", "both"] as LangMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => onLangChange(mode)}
              className="px-2.5 py-1.5 cursor-pointer transition-colors"
              style={
                lang === mode
                  ? { background: "var(--accent)", color: "#ffffff" }
                  : { color: "var(--muted)" }
              }
            >
              {mode === "both" ? "EN + VI" : mode.toUpperCase()}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onToggleDark}
          aria-label="Toggle color theme"
          className="p-2 rounded-md border cursor-pointer"
          style={{ borderColor: "var(--line)", background: "var(--surface)", color: "var(--ink)" }}
        >
          {dark ? <Sun size={15} /> : <Moon size={15} />}
        </button>
      </div>
    </header>
  );
}
