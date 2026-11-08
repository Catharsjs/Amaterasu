"use client";
import { useEffect, useRef, useState } from "react";
import { SiteHeader, SiteFooter } from "../../site-chrome";
import { useLanguage } from "../../use-language";
import type { EffectiveRole, StoredRole } from "../../lib/access";
import { memberName } from "../../lib/cms/content-model";
import { appendPreviewAudit } from "../../lib/cms/audit";
import { AdminSidebar } from "../admin-sidebar";
import { memberPageSize, memberPages, previewMembers, type MemberRow } from "./member-list";

function participantName(member: MemberRow) {
  return (
    memberName({
      firstName: member.firstName,
      lastName: member.lastName,
      nickname: member.nickname,
    }) || member.displayName
  );
}

export default function MembersClient({
  role,
  preview = false,
}: {
  role: EffectiveRole;
  preview?: boolean;
}) {
  const { lang } = useLanguage(),
    en = lang === "en";
  const copy = (uk: string, english: string) => (en ? english : uk);
  const labels: Record<EffectiveRole, string> = {
    owner: copy("Власник", "Owner"),
    admin: copy("Адміністратор", "Administrator"),
    editor: copy("Редактор", "Editor"),
    user: copy("Учасник", "Member"),
  };
  const [demo, setDemo] = useState<MemberRow[]>(previewMembers),
    [serverRows, setRows] = useState<MemberRow[]>([]);
  const [query, setQuery] = useState(""),
    [sort, setSort] = useState("newest"),
    [page, setPage] = useState(1),
    [pageSize, setPageSize] = useState(1);
  const [serverTotal, setTotal] = useState(0),
    [serverFilteredTotal, setFilteredTotal] = useState(0),
    [loading, setLoading] = useState(!preview),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState<number | null>(null),
    [refresh, setRefresh] = useState(0);
  const changingRole = useRef(false);
  const table = useRef<HTMLDivElement>(null),
    footer = useRef<HTMLDivElement>(null),
    measuredSize = useRef(1);
  const q = query.trim().toLowerCase().replace(/^#/, ""),
    matches = demo
      .filter((row) => `${participantName(row)} ${row.email} ${row.id}`.toLowerCase().includes(q))
      .sort((a, b) =>
        sort === "name"
          ? participantName(a).localeCompare(participantName(b))
          : sort === "oldest"
            ? a.createdAt.localeCompare(b.createdAt)
            : b.createdAt.localeCompare(a.createdAt),
      );
  const total = preview ? demo.length : serverTotal,
    filteredTotal = preview ? matches.length : serverFilteredTotal,
    rows = preview ? matches.slice((page - 1) * pageSize, page * pageSize) : serverRows;
  useEffect(() => {
    if (!preview) return;
    const timeout = setTimeout(() => {
      try {
        const saved = JSON.parse(sessionStorage.getItem("amaterasu-preview-members") || "null");
        if (Array.isArray(saved) && saved.length === previewMembers.length)
          setDemo(
            previewMembers.map((row) => ({
              ...row,
              role:
                row.role === "owner"
                  ? "owner"
                  : saved.find(
                      (item) =>
                        item.id === row.id && ["user", "editor", "admin"].includes(item.role),
                    )?.role || row.role,
            })),
          );
      } catch {}
    }, 0);
    return () => clearTimeout(timeout);
  }, [preview]);
  useEffect(() => {
    const measure = () => {
      if (!table.current) return;
      const row = table.current.querySelector<HTMLElement>(".cms-member-row"),
        head = table.current.querySelector<HTMLElement>(".cms-member-head");
      const top = table.current.getBoundingClientRect().top + window.scrollY;
      const size = memberPageSize(
        window.innerHeight,
        top,
        row?.getBoundingClientRect().height || 68,
        head?.getBoundingClientRect().height || 48,
      );
      if (measuredSize.current !== size) {
        measuredSize.current = size;
        setPageSize(size);
        setPage(1);
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (table.current) observer.observe(table.current);
    if (footer.current) observer.observe(footer.current);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);
  useEffect(() => {
    if (preview) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      setLoading(true);
      const params = new URLSearchParams({
        q: query,
        sort,
        page: String(page),
        pageSize: String(pageSize),
      });
      fetch(`/api/admin/users?${params}`, { signal: controller.signal, cache: "no-store" })
        .then(async (response) => {
          const data = await response.json();
          if (!response.ok) throw new Error(data.error);
          return data;
        })
        .then((data) => {
          setRows(data.users);
          setTotal(data.total);
          setFilteredTotal(data.filteredTotal);
          setPage(data.page);
          setNotice("");
        })
        .catch((error) => {
          if (error.name !== "AbortError") {
            setNotice(error.message);
            setRows([]);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 180);
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [preview, demo, query, sort, page, pageSize, refresh]);
  async function changeRole(member: MemberRow, next: StoredRole) {
    if (
      role !== "owner" ||
      member.role === "owner" ||
      member.role === next ||
      busy !== null ||
      changingRole.current
    )
      return;
    changingRole.current = true;
    setBusy(member.id);
    setNotice("");
    try {
      if (preview) {
        const updated = demo.map((row) => (row.id === member.id ? { ...row, role: next } : row));
        sessionStorage.setItem("amaterasu-preview-members", JSON.stringify(updated));
        setDemo(updated);
        appendPreviewAudit({
          action: "role_change",
          targetKind: "users",
          targetId: member.id,
          targetName: member.email,
          details: { beforeRole: member.role, afterRole: next },
        });
      } else {
        const response = await fetch("/api/admin/users", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: member.email, role: next }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        setRefresh((value) => value + 1);
      }
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : copy("Не вдалося змінити права.", "Could not change permissions."),
      );
    } finally {
      changingRole.current = false;
      setBusy(null);
    }
  }
  const pages = Math.max(1, Math.ceil(filteredTotal / pageSize)),
    start = filteredTotal ? (page - 1) * pageSize + 1 : 0,
    end = Math.min(page * pageSize, filteredTotal);
  return (
    <>
      <SiteHeader />
      <main className="cms">
        <div className="cms-layout">
          <AdminSidebar section="members" role={role} busy={busy !== null} />
          <section className="cms-workspace cms-members-workspace">
            <div className="cms-section-heading">
              <div className="cms-section-title">
                <span
                  className="cms-heading-mark"
                  aria-hidden="true"
                  style={{
                    maskImage: "url(/icons/geometric/people.svg)",
                    WebkitMaskImage: "url(/icons/geometric/people.svg)",
                  }}
                />
                <h1>{copy("Учасники", "Members")}</h1>
              </div>
            </div>
            <div className="cms-list-heading cms-section-controls">
              <p className="cms-section-note">
                {copy(
                  "Переглядайте учасників спільноти та їхні ролі.",
                  "View community members and their roles.",
                )}
              </p>
            </div>
            {notice && (
              <p className="cms-notice" role="alert">
                {notice}
              </p>
            )}
            <div className="cms-content-start">
              <div className="cms-members-card">
                <div className="cms-members-tools">
                  <label className="cms-field">
                    <input
                      aria-label={copy("Пошук учасників", "Search members")}
                      placeholder={copy(
                        "Ім’я, нікнейм, email або ID",
                        "Name, nickname, email or ID",
                      )}
                      value={query}
                      onChange={(event) => {
                        setQuery(event.target.value);
                        setPage(1);
                      }}
                    />
                  </label>
                  <select
                    aria-label={copy("Сортування", "Sort")}
                    value={sort}
                    onChange={(event) => {
                      setSort(event.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="newest">{copy("Спочатку нові", "Newest first")}</option>
                    <option value="oldest">{copy("Спочатку давні", "Oldest first")}</option>
                    <option value="name">{copy("За ім’ям", "By name")}</option>
                  </select>
                  <button
                    onClick={() => {
                      setQuery("");
                      setSort("newest");
                      setPage(1);
                    }}
                  >
                    {copy("Очистити", "Clear")}
                  </button>
                </div>
                <div
                  className="cms-members-table"
                  ref={table}
                  role="table"
                  aria-label={copy("Зареєстровані учасники", "Registered members")}
                  aria-busy={loading}
                >
                  <div className="cms-member-head" role="row">
                    <span role="columnheader">{copy("Учасник", "Member")}</span>
                    <span role="columnheader">Email</span>
                    <span role="columnheader">{copy("Роль", "Role")}</span>
                    <span role="columnheader">{copy("Реєстрація", "Registered")}</span>
                  </div>
                  {rows.map((member) => (
                    <div className="cms-member-row" role="row" key={member.id}>
                      <div className="cms-member-identity" role="cell">
                        <svg
                          className="cms-member-avatar"
                          viewBox="0 0 32 32"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1"
                          aria-hidden="true"
                        >
                          <circle cx="16" cy="10" r="5" />
                          <path d="M6 28v-3a10 10 0 0 1 20 0v3" />
                        </svg>
                        <div>
                          <strong title={participantName(member) || member.displayName}>
                            {participantName(member) || member.displayName || labels.user}
                          </strong>
                          <small>ID: {member.id}</small>
                        </div>
                      </div>
                      <span className="cms-member-email" role="cell" title={member.email}>
                        {member.email}
                      </span>
                      <div role="cell" className={`cms-member-role role-${member.role}`}>
                        {role === "owner" && member.role !== "owner" ? (
                          <select
                            aria-label={`${copy("Роль учасника", "Role for")} ${participantName(member)}`}
                            disabled={busy !== null || loading}
                            value={member.role}
                            onChange={(event) =>
                              void changeRole(member, event.target.value as StoredRole)
                            }
                          >
                            {(["user", "editor", "admin"] as const).map((value) => (
                              <option value={value} key={value}>
                                {labels[value]}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span>{labels[member.role]}</span>
                        )}
                      </div>
                      <time role="cell" dateTime={member.createdAt}>
                        {new Intl.DateTimeFormat(en ? "en-GB" : "uk-UA", {
                          day: "2-digit",
                          month: "2-digit",
                          year: "numeric",
                          timeZone: "Europe/Kyiv",
                        }).format(new Date(member.createdAt))}
                      </time>
                    </div>
                  ))}
                  {!rows.length && (
                    <p className="cms-members-empty" role="status">
                      {loading
                        ? copy("Завантаження…", "Loading…")
                        : copy("Учасників не знайдено.", "No members found.")}
                    </p>
                  )}
                </div>
                <div className="cms-members-footer" ref={footer}>
                  <div>
                    <span>
                      {copy("Зареєстровано учасників:", "Registered members:")} <b>{total}</b>
                    </span>
                    <small>
                      {start}–{end} / {filteredTotal}
                      {preview ? copy(" · Демонстраційні дані", " · Demo data") : ""}
                    </small>
                  </div>
                  <nav
                    className="cms-member-pagination"
                    aria-label={copy("Сторінки учасників", "Member pages")}
                  >
                    <button
                      disabled={page <= 1 || loading || busy !== null}
                      onClick={() => setPage((value) => value - 1)}
                      aria-label={copy("Попередня сторінка", "Previous page")}
                    >
                      ‹
                    </button>
                    {memberPages(page, pages).map((value, index) =>
                      value === "…" ? (
                        <span key={`gap-${index}`}>…</span>
                      ) : (
                        <button
                          key={value}
                          aria-current={page === value ? "page" : undefined}
                          disabled={loading || busy !== null}
                          className={page === value ? "active" : ""}
                          onClick={() => setPage(value)}
                        >
                          {value}
                        </button>
                      ),
                    )}
                    <button
                      disabled={page >= pages || loading || busy !== null}
                      onClick={() => setPage((value) => value + 1)}
                      aria-label={copy("Наступна сторінка", "Next page")}
                    >
                      ›
                    </button>
                  </nav>
                </div>
              </div>
            </div>
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
