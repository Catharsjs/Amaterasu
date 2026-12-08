"use client";
import { useEffect, useState } from "react";
import { useLanguage } from "../../use-language";
import type { EffectiveRole } from "../../lib/access";
import { readPreviewAudit, type AuditEntry, type AuditAction } from "../../lib/cms/audit";
import { AdminSidebar } from "../admin-sidebar";
import { AdminSearch } from "../admin-search";
import { memberPages } from "../members/member-list";
import { useAdminSnapshot } from "../draft-session";

export default function LogsClient({
  role,
  preview = false,
}: {
  role: EffectiveRole;
  preview?: boolean;
}) {
  const { lang } = useLanguage(),
    en = lang === "en",
    copy = (uk: string, english: string) => (en ? english : uk);
  const snapshot = useAdminSnapshot<{ logs: AuditEntry[]; total: number }>("logs");
  const initial = preview ? null : snapshot.current;
  const [local, setLocal] = useState<AuditEntry[]>([]),
    [serverRows, setServerRows] = useState<AuditEntry[]>(initial?.logs ?? []),
    [serverTotal, setServerTotal] = useState(initial?.total ?? 0);
  const [query, setQuery] = useState(""),
    [action, setAction] = useState(""),
    [kind, setKind] = useState(""),
    [page, setPage] = useState(1),
    [refresh, setRefresh] = useState(0),
    [loading, setLoading] = useState(!preview && !initial),
    [notice, setNotice] = useState("");
  const actions: Record<AuditAction, string> = {
    create: copy("Додавання", "Added"),
    update: copy("Редагування", "Edited"),
    delete: copy("Видалення", "Deleted"),
    role_change: copy("Зміна ролі", "Role changed"),
    user_delete: copy("Видалення користувача", "User deleted"),
  };
  const kinds: Record<string, string> = {
    advertising: copy("Реклама", "Advertising"),
    users: copy("Учасники", "Members"),
    news: copy("Новини", "News"),
    sponsors: copy("Партнери", "Partners"),
    team: copy("Команда", "Team"),
    events: copy("Події", "Events"),
    pantheon: copy("Пантеон", "Pantheon"),
    settings: copy("Соцмережі", "Social media"),
  };
  const roles: Record<string, string> = {
    owner: copy("Власник", "Owner"),
    admin: copy("Адміністратор", "Administrator"),
    editor: copy("Редактор", "Editor"),
    user: copy("Учасник", "Member"),
  };
  const matches = local.filter(
    (row) =>
      (!action || row.action === action) &&
      (!kind || row.targetKind === kind) &&
      `${row.actorName} ${row.actorEmail} ${row.targetName}`
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const pageSize = 10,
    total = preview ? matches.length : serverTotal,
    pages = Math.max(1, Math.ceil(total / pageSize));
  const rows = preview ? matches.slice((page - 1) * pageSize, page * pageSize) : serverRows;
  useEffect(() => {
    if (!preview) return;
    const load = () => setLocal(readPreviewAudit());
    const timeout = setTimeout(load, 0);
    window.addEventListener("amaterasu-audit", load);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener("amaterasu-audit", load);
    };
  }, [preview, refresh]);
  useEffect(() => {
    if (preview) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      setLoading(!(snapshot.current && !query && !action && !kind && page === 1));
      const params = new URLSearchParams({
        q: query,
        action,
        kind,
        page: String(page),
        pageSize: String(pageSize),
      });
      fetch(`/api/admin/logs?${params}`, { signal: controller.signal, cache: "no-store" })
        .then(async (response) => {
          const data = await response.json();
          if (!response.ok) throw new Error(data.error);
          return data;
        })
        .then((data) => {
          if (!query && !action && !kind && page === 1) snapshot.current = data;
          setServerRows(data.logs);
          setServerTotal(data.total);
          setPage(data.page);
          setNotice("");
        })
        .catch((error) => {
          if (error.name !== "AbortError") {
            setNotice(error.message);
            setServerRows([]);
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
  }, [preview, query, action, kind, page, refresh, snapshot]);
  return (
    <>
      <main className="cms">
        <div className="cms-layout">
          <AdminSidebar section="logs" role={role} />
          <section className="cms-workspace cms-logs-workspace">
            <div className="cms-section-heading">
              <div>
                <div className="cms-section-title">
                  <span
                    className="cms-heading-mark"
                    aria-hidden="true"
                    style={{
                      maskImage: "url(/icons/geometric/feed.svg)",
                      WebkitMaskImage: "url(/icons/geometric/feed.svg)",
                    }}
                  />
                  <h1>{copy("Логи", "Logs")}</h1>
                </div>
              </div>
            </div>
            <div className="cms-list-heading cms-section-controls">
              <p className="cms-section-note">
                {copy(
                  "Історія змін контенту та прав доступу.",
                  "History of content and access changes.",
                )}
              </p>
              <div className="cms-admin-search-row">
                <AdminSearch
                  value={query}
                  label={copy("Пошук у логах", "Search logs")}
                  placeholder={copy("Автор або назва запису", "Author or record name")}
                  onChange={(value) => {
                    setQuery(value);
                    setPage(1);
                  }}
                />
              </div>
              <div className="cms-members-tools cms-members-actions">
                <select
                  aria-label={copy("Дія", "Action")}
                  value={action}
                  onChange={(event) => {
                    setAction(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">{copy("Вибрати", "Select")}</option>
                  {Object.entries(actions).map(([value, label]) => (
                    <option value={value} key={value}>
                      {label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={copy("Розділ", "Section")}
                  value={kind}
                  onChange={(event) => {
                    setKind(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">{copy("Вибрати", "Select")}</option>
                  {Object.entries(kinds).map(([value, label]) => (
                    <option value={value} key={value}>
                      {label}
                    </option>
                  ))}
                </select>
                <button onClick={() => setRefresh((value) => value + 1)}>
                  {copy("Оновити", "Refresh")}
                </button>
              </div>
            </div>
            <div className="cms-content-start">
              {notice && (
                <p className="cms-notice" role="alert">
                  {notice}
                </p>
              )}
              {!rows.length ? (
                loading ? (
                  <p className="cms-members-empty" role="status">
                    {copy("Завантаження…", "Loading…")}
                  </p>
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
                        <path d="M8 4h16v24H8zM12 10h8M12 16h8M12 22h5" />
                      </svg>
                    </span>
                    <h2>
                      {query.trim() || action || kind
                        ? copy("Записів не знайдено", "No entries found")
                        : copy("Історія дій поки порожня", "No activity yet")}
                    </h2>
                    <p>
                      {query.trim() || action || kind
                        ? copy(
                            "Спробуйте інший пошуковий запит або змініть фільтри.",
                            "Try another search or change the filters.",
                          )
                        : copy(
                            "Тут з’являтимуться зміни контенту та прав доступу.",
                            "Content and access changes will appear here.",
                          )}
                    </p>
                  </div>
                )
              ) : (
                <div className="cms-members-card cms-audit-card">
                  <div
                    className="cms-audit-table"
                    role="table"
                    aria-label={copy("Дії адміністраторів", "Administrator actions")}
                    aria-busy={loading}
                  >
                    <div className="cms-audit-head" role="row">
                      <span role="columnheader">{copy("Автор", "Author")}</span>
                      <span role="columnheader">{copy("Дія", "Action")}</span>
                      <span role="columnheader">{copy("Запис", "Record")}</span>
                      <span role="columnheader">{copy("Дата й час", "Date and time")}</span>
                    </div>
                    {rows.map((row) => (
                      <div className="cms-audit-row" role="row" key={row.id}>
                        <div role="cell">
                          <strong>{row.actorName}</strong>
                          <small>
                            {roles[row.actorRole] || row.actorRole}
                            {row.actorEmail && <> · {row.actorEmail}</>}
                          </small>
                        </div>
                        <span role="cell" className={`cms-audit-action action-${row.action}`}>
                          {actions[row.action] || row.action}
                        </span>
                        <div role="cell">
                          <strong>{row.targetName}</strong>
                          <small>
                            {kinds[row.targetKind] || row.targetKind} · ID: {row.targetId}
                          </small>
                          {row.action === "role_change" && (
                            <small>
                              {roles[row.details.beforeRole] || row.details.beforeRole} →{" "}
                              {roles[row.details.afterRole] || row.details.afterRole}
                            </small>
                          )}
                        </div>
                        <time role="cell" dateTime={row.createdAt}>
                          {new Intl.DateTimeFormat(en ? "en-GB" : "uk-UA", {
                            day: "2-digit",
                            month: "2-digit",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                            second: "2-digit",
                            timeZone: "Europe/Kyiv",
                          }).format(new Date(row.createdAt))}
                        </time>
                      </div>
                    ))}
                  </div>
                  <div className="cms-members-footer">
                    <div>
                      <span>
                        {copy("Записів:", "Entries:")} <b>{total}</b>
                      </span>
                    </div>
                    <nav
                      className="cms-member-pagination"
                      aria-label={copy("Сторінки логів", "Log pages")}
                    >
                      <button
                        disabled={page <= 1 || loading}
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
                            disabled={loading}
                            aria-current={page === value ? "page" : undefined}
                            className={page === value ? "active" : ""}
                            key={value}
                            onClick={() => setPage(value)}
                          >
                            {value}
                          </button>
                        ),
                      )}
                      <button
                        disabled={page >= pages || loading}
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
