"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowUpRight, Check, EyeOff, GitMerge, LogOut, Pencil, Pin, Send } from "lucide-react";
import type { ClusterRecord, EditionRecord, FeedHealthRow, ReportRecord } from "@/lib/db";
import type { TransmissionStep } from "@/lib/topics";
import { Masthead, useLangAndTheme } from "./ThemeAndLangBar";

type AdminTab = "daily_feed" | "watchlist" | "perspective" | "timeline_only" | "filtered_out" | "reports" | "health";

export function AdminClient({
  authenticated,
  adminLocked = false,
  edition,
  clusters,
  health,
  reports = [],
}: {
  authenticated: boolean;
  adminLocked?: boolean;
  edition: EditionRecord | null;
  clusters: ClusterRecord[];
  health: FeedHealthRow[];
  reports?: ReportRecord[];
}) {
  const router = useRouter();
  const { lang, updateLang, toggleTheme } = useLangAndTheme();
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [tab, setTab] = useState<AdminTab>("daily_feed");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<{
    title_en: string;
    title_vi: string;
    storyline_slug: string;
    transmission_chain: TransmissionStep[];
  }>({ title_en: "", title_vi: "", storyline_slug: "", transmission_chain: [] });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const counts = useMemo(() => {
    const c: Record<string, number> = {
      daily_feed: 0,
      watchlist: 0,
      perspective: 0,
      timeline_only: 0,
      filtered_out: 0,
    };
    for (const item of clusters) {
      if (c[item.bucket] !== undefined) c[item.bucket] += 1;
    }
    return c;
  }, [clusters]);

  const visible = useMemo(
    () => (tab === "health" || tab === "reports" ? [] : clusters.filter((c) => c.bucket === tab)),
    [clusters, tab]
  );

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError("");
    setBusy(true);
    const res = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    setBusy(false);
    if (!res.ok) {
      setLoginError("Incorrect admin password.");
      return;
    }
    router.refresh();
  }

  async function handleLogout() {
    await fetch("/api/admin/logout", { method: "POST" });
    router.refresh();
  }

  async function patchCluster(id: string, body: Record<string, unknown>, msg: string) {
    setBusy(true);
    setNotice("");
    const res = await fetch(`/api/admin/clusters/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setBusy(false);
    if (res.ok) {
      setNotice(msg);
      setEditingId(null);
      router.refresh();
    } else {
      setNotice("Action failed.");
    }
  }

  async function patchReport(id: string, body: Record<string, unknown>, msg: string) {
    setBusy(true);
    setNotice("");
    const res = await fetch(`/api/admin/reports/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setBusy(false);
    if (res.ok) {
      setNotice(msg);
      router.refresh();
    } else {
      setNotice("Report action failed.");
    }
  }

  async function handleMerge() {
    if (selectedIds.length < 2) return;
    const [targetId, ...sourceIds] = selectedIds;
    setBusy(true);
    setNotice("");
    const res = await fetch("/api/admin/merge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ target_id: targetId, source_ids: sourceIds }),
    });
    setBusy(false);
    if (res.ok) {
      setSelectedIds([]);
      setNotice(`Merged ${sourceIds.length + 1} clusters into ${targetId}.`);
      router.refresh();
    } else {
      setNotice("Merge failed.");
    }
  }

  async function handlePublish() {
    if (!edition) return;
    setBusy(true);
    setNotice("");
    const res = await fetch(`/api/admin/editions/${encodeURIComponent(edition.id)}/publish`, {
      method: "POST",
    });
    setBusy(false);
    if (res.ok) {
      setNotice(`Published edition ${edition.id}.`);
      router.refresh();
    }
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function openEdit(c: ClusterRecord) {
    setEditingId(c.id);
    setEditForm({
      title_en: c.title_en,
      title_vi: c.title_vi,
      storyline_slug: c.storyline_slug || "",
      transmission_chain: c.transmission_chain ? c.transmission_chain.map((s) => ({ ...s })) : [],
    });
  }

  if (adminLocked) {
    return (
      <div className="min-h-screen">
        <Masthead activeNav="admin" lang={lang} onLangChange={updateLang} onToggleTheme={toggleTheme} showAdminNav={true} />
        <div className="max-w-[960px] mx-auto px-4 sm:px-6 py-8">
          <div
            className="max-w-md mx-auto mt-12 rounded-md border p-6 space-y-2"
          style={{ borderColor: "var(--line)", background: "var(--surface)" }}
        >
          <h1 className="text-xl font-bold">/admin đang bị khóa</h1>
          <p className="text-sm" style={{ color: "var(--muted)" }}>
            Máy chủ chưa cấu hình biến môi trường <code>ADMIN_PASSWORD</code>. Hãy đặt mật khẩu trong{" "}
            <code>web/.env.local</code> (hoặc Vercel Environment Variables) để mở trang duyệt bài.
          </p>
          </div>
        </div>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="min-h-screen">
        <Masthead activeNav="admin" lang={lang} onLangChange={updateLang} onToggleTheme={toggleTheme} showAdminNav={true} />
        <div className="max-w-[960px] mx-auto px-4 sm:px-6 py-8">
          <form
          onSubmit={handleLogin}
          className="max-w-sm mx-auto mt-12 rounded-lg border p-6 space-y-4"
          style={{ borderColor: "var(--line)", background: "var(--surface)" }}
        >
          <h1 className="text-xl font-bold">Admin Review Queue</h1>
          <p className="text-xs" style={{ color: "var(--muted)" }}>
            Nhập <code>ADMIN_PASSWORD</code> được cấu hình trên máy chủ.
          </p>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Admin password"
            className="w-full px-3 py-2 text-sm rounded-md border"
            style={{ borderColor: "var(--line)", background: "var(--bg)", color: "var(--ink)" }}
            required
          />
          {loginError && (
            <p className="text-xs font-semibold" style={{ color: "var(--negative)" }}>
              {loginError}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="w-full py-2 rounded-md text-sm font-semibold cursor-pointer"
            style={{ background: "var(--accent)", color: "#ffffff" }}
          >
            {busy ? "Signing in…" : "Sign in"}
          </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <Masthead activeNav="admin" lang={lang} onLangChange={updateLang} onToggleTheme={toggleTheme} showAdminNav={true} />
      <div className="w-full px-4 sm:px-6 lg:px-8 py-8">

      <div
        className="rounded-lg border p-4 mb-6 flex flex-wrap items-center justify-between gap-3"
        style={{ borderColor: "var(--line)", background: "var(--surface)" }}
      >
        <div>
          <div className="text-xs uppercase tracking-wider font-semibold" style={{ color: "var(--accent)" }}>
            5-Minute Review Queue
          </div>
          {edition ? (
            <div className="text-sm mt-0.5">
              Edition <strong>{edition.id}</strong> · Status:{" "}
              <span
                className="px-2 py-0.5 rounded text-xs font-semibold"
                style={
                  edition.status === "published"
                    ? { background: "var(--surface)", color: "var(--positive)" }
                    : { background: "var(--surface)", color: "var(--muted)" }
                }
              >
                {edition.status}
              </span>{" "}
              · {edition.cluster_count} clusters
            </div>
          ) : (
            <div className="text-sm mt-0.5" style={{ color: "var(--muted)" }}>
              No editions in DB yet. Run <code>python -m src.ingest</code>.
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedIds.length >= 2 && (
            <button
              type="button"
              disabled={busy}
              onClick={handleMerge}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer"
              style={{ background: "var(--surface)", color: "var(--ink)", border: "1px solid var(--line)" }}
            >
              <GitMerge size={14} /> Merge {selectedIds.length} selected
            </button>
          )}
          {edition && (
            <button
              type="button"
              disabled={busy}
              onClick={handlePublish}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer"
              style={{ background: "var(--accent)", color: "#ffffff" }}
            >
              <Send size={13} /> Publish Edition
            </button>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border text-xs cursor-pointer"
            style={{ borderColor: "var(--line)", color: "var(--muted)" }}
          >
            <LogOut size={13} /> Sign out
          </button>
        </div>
      </div>

      {notice && (
        <div
          className="mb-4 px-3 py-2 rounded-md text-xs font-semibold"
          style={{ background: "var(--surface)", color: "var(--accent)" }}
        >
          {notice}
        </div>
      )}

      <div className="flex flex-wrap gap-2 mb-5">
        {(
          [
            ["daily_feed", `Daily Feed (${counts.daily_feed})`],
            ["watchlist", `Watchlist (${counts.watchlist})`],
            ["perspective", `Perspective (${counts.perspective})`],
            ["timeline_only", `Timeline Only (${counts.timeline_only})`],
            ["filtered_out", `Filtered Out (${counts.filtered_out})`],
            ["reports", `Deep Reports (${reports.length})`],
            ["health", `Source Health (${health.length})`],
          ] as [AdminTab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className="px-3.5 py-1.5 rounded-full text-xs font-semibold border cursor-pointer"
            style={
              tab === key
                ? { background: "var(--ink)", color: "var(--bg)", borderColor: "var(--ink)" }
                : { background: "var(--surface)", color: "var(--ink)", borderColor: "var(--line)" }
            }
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "reports" ? (
        <div className="space-y-3">
          {reports.length === 0 ? (
            <div className="rounded-lg border p-6 text-sm" style={{ borderColor: "var(--line)", background: "var(--surface)", color: "var(--muted)" }}>
              Chưa có báo cáo chuyên sâu nào trong DB. Chạy <code>python -m src.reports_ingest</code> để kéo.
            </div>
          ) : (
            reports.map((rep) => (
              <div
                key={rep.id}
                className="rounded-lg border p-4 flex flex-wrap items-start justify-between gap-3"
                style={{
                  borderColor: rep.is_pinned ? "var(--accent)" : "var(--line)",
                  background: "var(--surface)",
                  opacity: rep.review_status === "hidden" ? 0.55 : 1,
                }}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs mb-1">
                    <span className="font-bold uppercase" style={{ color: "var(--accent)" }}>
                      {rep.author_or_firm}
                    </span>
                    <span className="px-1.5 py-0.5 border text-[10px] font-semibold uppercase" style={{ borderColor: "var(--line)", color: "var(--muted)" }}>
                      {rep.source_type === "vn_brokerage" ? "CTCK VN" : "Substack"}
                    </span>
                    {rep.is_pinned ? (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase" style={{ background: "var(--amber-soft)", color: "var(--amber)" }}>
                        Pinned
                      </span>
                    ) : null}
                    <span
                      className="text-[10px] font-semibold uppercase"
                      style={{ color: rep.review_status === "approved" ? "var(--positive)" : "var(--negative)" }}
                    >
                      {rep.review_status}
                    </span>
                    {rep.published_at ? (
                      <span className="tabular-nums" style={{ color: "var(--muted)" }}>
                        {rep.published_at.slice(0, 10)}
                      </span>
                    ) : null}
                  </div>
                  <a
                    href={rep.report_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-bold text-base leading-snug hover:underline block"
                  >
                    {rep.title_vi || rep.title_en}
                  </a>
                  {rep.summary_vi ? (
                    <p className="text-xs mt-1 line-clamp-2" style={{ color: "var(--muted)" }}>
                      {rep.summary_vi}
                    </p>
                  ) : null}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      patchReport(
                        rep.id,
                        { is_pinned: !rep.is_pinned },
                        rep.is_pinned ? "Unpinned report." : "Pinned report to top."
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold border cursor-pointer"
                    style={{
                      borderColor: "var(--line)",
                      color: rep.is_pinned ? "var(--amber)" : "var(--ink)",
                      background: "var(--surface)",
                    }}
                  >
                    <Pin size={12} /> {rep.is_pinned ? "Unpin" : "Pin"}
                  </button>
                  {rep.review_status === "hidden" ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => patchReport(rep.id, { review_status: "approved" }, "Restored report.")}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold border cursor-pointer"
                      style={{ borderColor: "var(--line)", color: "var(--positive)", background: "var(--surface)" }}
                    >
                      <Check size={13} /> Show
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => patchReport(rep.id, { review_status: "hidden" }, "Hidden report.")}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold border cursor-pointer"
                      style={{ borderColor: "var(--line)", color: "var(--negative)", background: "var(--surface)" }}
                    >
                      <EyeOff size={13} /> Hide
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      ) : tab === "health" ? (
        <div className="rounded-lg border overflow-x-auto" style={{ borderColor: "var(--line)", background: "var(--surface)" }}>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--muted)" }}>
                <th className="text-left p-2.5">Source</th>
                <th className="text-left p-2.5">Region</th>
                <th className="text-left p-2.5">Tier</th>
                <th className="text-left p-2.5">Transport</th>
                <th className="text-left p-2.5">Status</th>
                <th className="text-left p-2.5">Kept</th>
                <th className="text-left p-2.5">Notes</th>
              </tr>
            </thead>
            <tbody>
              {health.map((h) => (
                <tr key={h.source_id} className="border-b last:border-0" style={{ borderColor: "var(--line)" }}>
                  <td className="p-2.5 font-semibold">{h.source_name}</td>
                  <td className="p-2.5 uppercase">{h.region}</td>
                  <td className="p-2.5">T{h.tier}</td>
                  <td className="p-2.5">{h.via_google_news_rss ? "via Google News RSS" : "Direct RSS"}</td>
                  <td className="p-2.5 font-semibold">{h.status}</td>
                  <td className="p-2.5 tabular-nums">{h.item_count_kept}</td>
                  <td className="p-2.5" style={{ color: "var(--muted)" }}>{h.error}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((c) => {
            const checked = selectedIds.includes(c.id);
            const isEditing = editingId === c.id;
            return (
              <div
                key={c.id}
                className="rounded-lg border p-4"
                style={{
                  borderColor: checked ? "var(--accent)" : "var(--line)",
                  background: "var(--surface)",
                  opacity: c.review_status === "hidden" ? 0.55 : 1,
                }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 flex-1 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSelect(c.id)}
                      title="Select to merge"
                      className="mt-1.5 cursor-pointer"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs mb-1">
                        <span className="font-mono font-bold" style={{ color: "var(--accent)" }}>
                          {c.total_score.toFixed(1)}
                        </span>
                        <span
                          className="px-1.5 py-0.5 rounded font-semibold uppercase text-[10px]"
                          style={
                            c.review_status === "approved"
                              ? { background: "var(--surface)", color: "var(--positive)" }
                              : c.review_status === "hidden"
                                ? { background: "var(--surface)", color: "var(--negative)" }
                                : { background: "var(--surface)", color: "var(--muted)" }
                          }
                        >
                          {c.review_status}
                        </span>
                        <span className="font-semibold">{c.primary_source_name}</span>
                        <span style={{ color: "var(--muted)" }}>
                          T{c.best_tier} · {c.independent_source_count} indep.
                        </span>
                        {c.storyline_slug && (
                          <span className="font-mono" style={{ color: "var(--accent)" }}>
                            #{c.storyline_slug}
                          </span>
                        )}
                        <span className="font-mono" style={{ color: "var(--muted)" }}>
                          {c.evidence_level}
                        </span>
                      </div>

                      {isEditing ? (
                        <div className="space-y-2 mt-2">
                          <input
                            className="w-full px-2.5 py-1.5 text-sm rounded border"
                            style={{ borderColor: "var(--line)", background: "var(--bg)" }}
                            value={editForm.title_en}
                            onChange={(e) => setEditForm((f) => ({ ...f, title_en: e.target.value }))}
                            placeholder="Title EN"
                          />
                          <input
                            className="w-full px-2.5 py-1.5 text-sm rounded border"
                            style={{ borderColor: "var(--line)", background: "var(--bg)" }}
                            value={editForm.title_vi}
                            onChange={(e) => setEditForm((f) => ({ ...f, title_vi: e.target.value }))}
                            placeholder="Title VI"
                          />
                          <input
                            className="w-full px-2.5 py-1.5 text-xs font-mono rounded border"
                            style={{ borderColor: "var(--line)", background: "var(--bg)" }}
                            value={editForm.storyline_slug}
                            onChange={(e) => setEditForm((f) => ({ ...f, storyline_slug: e.target.value }))}
                            placeholder="storyline-slug (optional)"
                          />

                          <div className="pt-2 border-t space-y-2" style={{ borderColor: "var(--line)" }}>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: "var(--muted)" }}>
                                Chuỗi truyền dẫn ({editForm.transmission_chain.length}/4 bước)
                              </span>
                              {editForm.transmission_chain.length < 4 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditForm((f) => ({
                                      ...f,
                                      transmission_chain: [
                                        ...f.transmission_chain,
                                        { label_vi: "", detail_vi: "", label_en: "", detail_en: "", kind: "inference" },
                                      ],
                                    }))
                                  }
                                  className="text-xs font-semibold px-2 py-0.5 border cursor-pointer"
                                  style={{ borderColor: "var(--line)", color: "var(--accent)" }}
                                >
                                  + Thêm bước
                                </button>
                              )}
                            </div>

                            {editForm.transmission_chain.map((step, sIdx) => (
                              <div
                                key={sIdx}
                                className="p-2.5 border space-y-1.5 text-xs"
                                style={{ borderColor: "var(--line)", background: "var(--bg)" }}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <select
                                    value={step.kind}
                                    onChange={(e) => {
                                      const nextKind = e.target.value === "fact" ? "fact" : "inference";
                                      setEditForm((f) => ({
                                        ...f,
                                        transmission_chain: f.transmission_chain.map((it, i) =>
                                          i === sIdx ? { ...it, kind: nextKind } : it
                                        ),
                                      }));
                                    }}
                                    className="px-2 py-1 border text-xs"
                                    style={{ borderColor: "var(--line)", background: "var(--surface)" }}
                                  >
                                    <option value="fact">Bước {sIdx + 1}: Dữ kiện (fact)</option>
                                    <option value="inference">Bước {sIdx + 1}: Suy luận (inference)</option>
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setEditForm((f) => ({
                                        ...f,
                                        transmission_chain: f.transmission_chain.filter((_, i) => i !== sIdx),
                                      }))
                                    }
                                    className="text-xs cursor-pointer hover:underline"
                                    style={{ color: "var(--negative)" }}
                                  >
                                    Xóa
                                  </button>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                  <input
                                    className="px-2 py-1 border text-xs"
                                    style={{ borderColor: "var(--line)", background: "var(--surface)" }}
                                    value={step.label_vi}
                                    onChange={(e) =>
                                      setEditForm((f) => ({
                                        ...f,
                                        transmission_chain: f.transmission_chain.map((it, i) =>
                                          i === sIdx ? { ...it, label_vi: e.target.value } : it
                                        ),
                                      }))
                                    }
                                    placeholder="Nhãn VI (2-5 từ)"
                                  />
                                  <input
                                    className="px-2 py-1 border text-xs"
                                    style={{ borderColor: "var(--line)", background: "var(--surface)" }}
                                    value={step.detail_vi}
                                    onChange={(e) =>
                                      setEditForm((f) => ({
                                        ...f,
                                        transmission_chain: f.transmission_chain.map((it, i) =>
                                          i === sIdx ? { ...it, detail_vi: e.target.value } : it
                                        ),
                                      }))
                                    }
                                    placeholder="Giải thích VI (1 dòng)"
                                  />
                                  <input
                                    className="px-2 py-1 border text-xs"
                                    style={{ borderColor: "var(--line)", background: "var(--surface)" }}
                                    value={step.label_en}
                                    onChange={(e) =>
                                      setEditForm((f) => ({
                                        ...f,
                                        transmission_chain: f.transmission_chain.map((it, i) =>
                                          i === sIdx ? { ...it, label_en: e.target.value } : it
                                        ),
                                      }))
                                    }
                                    placeholder="Label EN (2-5 words)"
                                  />
                                  <input
                                    className="px-2 py-1 border text-xs"
                                    style={{ borderColor: "var(--line)", background: "var(--surface)" }}
                                    value={step.detail_en}
                                    onChange={(e) =>
                                      setEditForm((f) => ({
                                        ...f,
                                        transmission_chain: f.transmission_chain.map((it, i) =>
                                          i === sIdx ? { ...it, detail_en: e.target.value } : it
                                        ),
                                      }))
                                    }
                                    placeholder="Detail EN (1 line)"
                                  />
                                </div>
                              </div>
                            ))}
                          </div>

                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                patchCluster(
                                  c.id,
                                  {
                                    title_en: editForm.title_en,
                                    title_vi: editForm.title_vi,
                                    storyline_slug: editForm.storyline_slug.trim() || null,
                                    transmission_chain: editForm.transmission_chain,
                                  },
                                  "Saved edits."
                                )
                              }
                              className="px-3 py-1 rounded text-xs font-semibold cursor-pointer"
                              style={{ background: "var(--accent)", color: "#fff" }}
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="px-3 py-1 rounded text-xs border cursor-pointer"
                              style={{ borderColor: "var(--line)" }}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <h3 className="font-bold text-base leading-snug">{c.title_vi || c.title_en}</h3>
                          {c.title_en && c.title_en !== c.title_vi && (
                            <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                              {c.title_en}
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {c.bucket === "watchlist" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          patchCluster(
                            c.id,
                            { bucket: "daily_feed", review_status: "approved" },
                            "Promoted from Watchlist to Daily Feed."
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold cursor-pointer"
                        style={{ background: "var(--accent)", color: "#fff" }}
                      >
                        <ArrowUpRight size={13} /> Promote
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => patchCluster(c.id, { review_status: "approved" }, "Approved cluster.")}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold cursor-pointer"
                      style={{ background: "var(--surface)", color: "var(--positive)", border: "1px solid var(--line)" }}
                    >
                      <Check size={13} /> Approve
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => patchCluster(c.id, { review_status: "hidden" }, "Hidden cluster.")}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold cursor-pointer"
                      style={{ background: "var(--surface)", color: "var(--negative)", border: "1px solid var(--line)" }}
                    >
                      <EyeOff size={13} /> Hide
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => openEdit(c)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border text-xs cursor-pointer"
                      style={{ borderColor: "var(--line)" }}
                      title="Quick edit"
                    >
                      <Pencil size={12} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      </div>
    </div>
  );
}
