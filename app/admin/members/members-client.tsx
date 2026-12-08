"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLanguage } from "../../use-language";
import type { EffectiveRole, StoredRole } from "../../lib/access";
import { memberName } from "../../lib/cms/content-model";
import { AdminSidebar } from "../admin-sidebar";
import { AdminSearch } from "../admin-search";
import { memberPageSize, memberPages, type MemberRow } from "./member-list";
import { AdminLoadingContent } from "../loading-content";
import { useAdminSnapshot } from "../draft-session";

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
  const snapshot = useAdminSnapshot<{
    users: MemberRow[];
    total: number;
    filteredTotal: number;
    pageSize: number;
  }>("members");
  const initial = preview ? null : snapshot.current;
  const [serverRows, setRows] = useState<MemberRow[]>(initial?.users ?? []);
  const [query, setQuery] = useState(""),
    [sort, setSort] = useState(""),
    [page, setPage] = useState(1),
    [pageSize, setPageSize] = useState(initial?.pageSize ?? 0);
  const [serverTotal, setTotal] = useState(initial?.total ?? 0),
    [serverFilteredTotal, setFilteredTotal] = useState(initial?.filteredTotal ?? 0),
    [loading, setLoading] = useState(!preview && !initial),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState<number | null>(null),
    [refresh, setRefresh] = useState(0);
  const changingRole = useRef(false);
  const table = useRef<HTMLDivElement>(null),
    footer = useRef<HTMLDivElement>(null),
    measuredSize = useRef(0);
  const previousQuery = useRef(query);
  const total = serverTotal,
    filteredTotal = serverFilteredTotal,
    rows = serverRows;
  const hasRows = rows.length > 0;
  useLayoutEffect(() => {
    const measure = () => {
      if (!table.current) return;
      const measuredTable =
        table.current.querySelector<HTMLElement>(".cms-members-table") || table.current;
      const row = measuredTable.querySelector<HTMLElement>(".cms-member-row"),
        head = measuredTable.querySelector<HTMLElement>(".cms-member-head");
      // Keep the measured size when the table is replaced by its empty state.
      if (!row || !head) return;
      const top = measuredTable.getBoundingClientRect().top + window.scrollY;
      const rowGap = Number.parseFloat(window.getComputedStyle(measuredTable).rowGap) || 0;
      const size = memberPageSize(
        window.innerHeight,
        top,
        row.getBoundingClientRect().height + rowGap,
        head.getBoundingClientRect().height,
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
  }, [hasRows]);
  useEffect(() => {
    if (preview || pageSize === 0) return;
    const delay = previousQuery.current === query ? 0 : 180;
    previousQuery.current = query;
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      setLoading(!(snapshot.current && !query && !sort && page === 1));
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
          if (!query && !sort && page === 1) snapshot.current = { ...data, pageSize };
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
    }, delay);
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [preview, query, sort, page, pageSize, refresh, snapshot]);
  async function changeRole(member: MemberRow, next: StoredRole) {
    if (
      role !== "owner" ||
      preview ||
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
      const response = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: member.email, role: next }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setRefresh((value) => value + 1);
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
  const pages = Math.max(1, Math.ceil(filteredTotal / Math.max(1, pageSize))),
    start = filteredTotal ? (page - 1) * pageSize + 1 : 0,
    end = Math.min(page * pageSize, filteredTotal);
  return (
    <>
      <main className="cms">
        <div className="cms-layout">
          <AdminSidebar section="members" role={role} busy={busy !== null} />
          <section className="cms-workspace cms-members-workspace">
            <div className="cms-section-heading">
              <div>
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
            </div>
            <div className="cms-list-heading cms-section-controls">
              <p className="cms-section-note">
                {copy(
                  "Переглядайте учасників спільноти та їхні ролі.",
                  "View community members and their roles.",
                )}
              </p>
              <div className="cms-admin-search-row">
                <AdminSearch
                  label={copy("Пошук учасників", "Search members")}
                  placeholder={copy("Ім’я, нікнейм, email або ID", "Name, nickname, email or ID")}
                  value={query}
                  onChange={(value) => {
                    setQuery(value);
                    setPage(1);
                  }}
                />
              </div>
              <div className="cms-members-tools cms-members-actions">
                <select
                  aria-label={copy("Сортування", "Sort")}
                  value={sort}
                  onChange={(event) => {
                    setSort(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">{copy("Вибрати", "Select")}</option>
                  <option value="newest">{copy("Спочатку нові", "Newest first")}</option>
                  <option value="oldest">{copy("Спочатку давні", "Oldest first")}</option>
                  <option value="name">{copy("За ім’ям", "By name")}</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setSort("");
                    setPage(1);
                  }}
                >
                  {copy("Очистити", "Clear")}
                </button>
              </div>
            </div>
            {notice && (
              <p className="cms-notice" role="alert">
                {notice}
              </p>
            )}
            <div className="cms-content-start" ref={table}>
              {!hasRows ? (
                loading ? (
                  <AdminLoadingContent members />
                ) : notice ? null : (
                  <div className="cms-empty" role="status">
                    <span aria-hidden="true">
                      <svg
                        width="28"
                        height="28"
                        viewBox="0 0 32 32"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.2"
                      >
                        <circle cx="16" cy="10" r="5" />
                        <path d="M6 28v-3a10 10 0 0 1 20 0v3" />
                      </svg>
                    </span>
                    <h2>
                      {query.trim()
                        ? copy("Учасників не знайдено", "No members found")
                        : copy("Учасників поки немає", "No members yet")}
                    </h2>
                    <p>
                      {query.trim()
                        ? copy(
                            "Спробуйте інше ім’я, нікнейм, email або ID.",
                            "Try another name, nickname, email or ID.",
                          )
                        : copy(
                            "Після реєстрації учасники з’являться тут.",
                            "Members will appear here after they register.",
                          )}
                    </p>
                  </div>
                )
              ) : (
                <div className="cms-members-card">
                  <div
                    className="cms-members-table"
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
                          <span className="cms-member-avatar">
                            {member.photoUrl ? (
                              // Profile photos are served from authenticated media storage.
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={member.photoUrl} alt="" />
                            ) : (
                              <svg
                                viewBox="0 0 32 32"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1"
                                aria-hidden="true"
                              >
                                <circle cx="16" cy="10" r="5" />
                                <path d="M6 28v-3a10 10 0 0 1 20 0v3" />
                              </svg>
                            )}
                          </span>
                          <div>
                            <small>ID: #{member.publicId}</small>
                            <strong title={participantName(member) || member.displayName}>
                              {participantName(member) || member.displayName || labels.user}
                            </strong>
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
                  </div>
                  <div className="cms-members-footer" ref={footer}>
                    <div>
                      <span>
                        {copy("Зареєстровано учасників:", "Registered members:")} <b>{total}</b>
                      </span>
                      <small>
                        {start}–{end} / {filteredTotal}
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
              )}
            </div>
          </section>
        </div>
      </main>
    </>
  );
}
