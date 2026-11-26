"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { EffectiveRole } from "../../lib/access";
import { percentage, type AnalyticsStats, type AnalyticsPeriod } from "../../lib/analytics/model";
import { AdminSidebar } from "../admin-sidebar";
import { useAdminTranslation } from "../admin-i18n";
import { TrendChart, StatusChart } from "./charts";
import "./analytics.css";

export default function AnalyticsClient({
  role,
  stats: initialStats,
  preview = false,
}: {
  role: EffectiveRole;
  stats: AnalyticsStats | null;
  preview?: boolean;
}) {
  const { t, interfaceLanguage } = useAdminTranslation();
  const en = interfaceLanguage === "en";
  const copy = (uk: string, english: string) => (en ? english : uk);
  const [stats, setStats] = useState(initialStats);
  const [period, setPeriod] = useState<AnalyticsPeriod>(initialStats?.period ?? "30");
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(!initialStats && !preview);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  async function load(next: AnalyticsPeriod) {
    if (preview) {
      setPeriod(next);
      return;
    }
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setPeriod(next);
    setLoading(true);
    setFailed(false);
    try {
      const response = await fetch(`/api/admin/analytics?period=${next}`, {
        signal: controller.signal,
        cache: "no-store",
      });
      if (!response.ok) throw new Error();
      const data: AnalyticsStats = await response.json();
      if (!controller.signal.aborted) setStats(data);
    } catch {
      if (!controller.signal.aborted) {
        setFailed(true);
        setPeriod(stats?.period ?? "30");
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }
  const number = (value: number | undefined) =>
    value === undefined ? "—" : new Intl.NumberFormat(en ? "en-GB" : "uk-UA").format(value);
  const percent = (part: number, total: number) => `${number(percentage(part, total))}%`;
  const statusLabels: Record<string, string> = {
    upcoming: copy("Майбутня подія", "Upcoming"),
    registration: copy("Реєстрація", "Registration"),
    live: copy("В процесі", "In progress"),
    finished: copy("Завершена подія", "Finished"),
  };
  const metrics: { title: string; value: number | undefined; description: string }[] = [
    {
      title: copy("Зареєстровані користувачі", "Registered users"),
      value: stats?.registeredUsers,
      description: copy(
        `Усього. Нових за період: ${number(stats?.newUsers)}.`,
        `Total. New in period: ${number(stats?.newUsers)}.`,
      ),
    },
    {
      title: copy("Підтверджені акаунти", "Verified accounts"),
      value: stats?.verifiedUsers,
      description: stats
        ? `${percent(stats.verifiedUsers, stats.registeredUsers)} ${copy("від усіх акаунтів", "of all accounts")}`
        : "—",
    },
    {
      title: copy("Унікальні учасники", "Unique participants"),
      value: stats?.activeParticipants,
      description: copy(
        "Акаунти з реєстрацією на подію за період.",
        "Accounts with an event registration in the period.",
      ),
    },
    {
      title: copy("Нові учасники подій", "First-time participants"),
      value: stats?.newParticipants,
      description: copy(
        "Перша реєстрація на подію відбулася за вибраний період.",
        "First-ever event registration occurred in the selected period.",
      ),
    },
    {
      title: copy("Повторна участь", "Repeat participation"),
      value: stats?.returningParticipants,
      description: stats
        ? `${percent(stats.returningParticipants, stats.activeParticipants)} — ${copy("учасники періоду, які реєструвались на 2+ різні події за весь час.", "participants in this period registered for 2+ events overall.")}`
        : "—",
    },
    {
      title: copy("Заявки гравців", "Player entries"),
      value: stats?.registrations,
      description: copy(
        "Кожен гравець командної заявки рахується окремо.",
        "Each player in a team entry counts separately.",
      ),
    },
    {
      title: copy("Командні заявки", "Team entries"),
      value: stats?.teams,
      description: copy(
        "Заявки на різні події рахуються окремо.",
        "Entries for different events count separately.",
      ),
    },
    {
      title: copy("Відвідувачі", "Visitors"),
      value: stats?.visitors,
      description: copy(
        "Унікальні анонімні браузери за період.",
        "Unique anonymous browsers in the period.",
      ),
    },
    {
      title: copy("Перегляди сторінок", "Page views"),
      value: stats?.views,
      description: copy(
        "Публічні сторінки сайту за вибраний період.",
        "Public website pages in the selected period.",
      ),
    },
  ];
  const statuses = Object.entries(statusLabels).map(([key, label], index) => ({
    label,
    value: stats?.eventRows.filter((row) => row.status === key).length ?? 0,
    color: ["#817777", "#cc0000", "#f5f2ef", "#803a3a"][index],
  }));
  const funnel = [
    {
      label: copy("Відвідали сторінку події", "Viewed an event"),
      value: stats?.eventVisitors ?? 0,
    },
    {
      label: copy("Перейшли до форми реєстрації", "Opened registration"),
      value: stats?.registrationVisitors ?? 0,
    },
    {
      label: copy("Успішно подали заявку", "Submitted an entry"),
      value: stats?.convertedVisitors ?? 0,
    },
  ];
  return (
    <main className="cms">
      <div className="cms-layout">
        <AdminSidebar section="analytics" role={role} />
        <section className="cms-workspace cms-analytics-workspace">
          <div className="cms-section-heading">
            <div>
              <div className="cms-section-title">
                <span
                  className="cms-heading-mark"
                  aria-hidden="true"
                  style={{
                    maskImage: "url(/icons/geometric/analytics.svg)",
                    WebkitMaskImage: "url(/icons/geometric/analytics.svg)",
                  }}
                />
                <h1>{t("Аналітика")}</h1>
              </div>
            </div>
          </div>
          <div className="analytics-controls">
            <p className="cms-section-note">
              {copy(
                "Спільнота, участь у подіях і активність на сайті.",
                "Community, event participation and website activity.",
              )}
            </p>
            <div
              className="analytics-periods"
              role="group"
              aria-label={copy("Період статистики", "Statistics period")}
            >
              {(["30", "90", "all"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={period === value}
                  onClick={() => void load(value)}
                >
                  {value === "all"
                    ? copy("Увесь час", "All time")
                    : `${value} ${copy("днів", "days")}`}
                </button>
              ))}
              <button type="button" disabled={loading || preview} onClick={() => void load(period)}>
                {copy("Оновити", "Refresh")}
              </button>
            </div>
          </div>
          <div className="analytics-request-status" role="status">
            {loading ? copy("Оновлення статистики…", "Updating statistics…") : ""}
          </div>
          {failed && (
            <p className="form-notice" role="alert">
              {copy(
                "Не вдалося оновити статистику. Натисніть «Оновити», щоб спробувати ще раз.",
                "Could not update statistics. Select Refresh to try again.",
              )}
            </p>
          )}
          {stats && (
            <p className="analytics-footnote">
              {stats.trackingSince
                ? copy(
                    `Перегляди збираються з ${new Intl.DateTimeFormat("uk-UA", { timeZone: "Europe/Kyiv" }).format(new Date(stats.trackingSince))}.`,
                    `Page views tracked since ${new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Kyiv" }).format(new Date(stats.trackingSince))}.`,
                  )
                : copy("Переглядів поки не зафіксовано.", "No page views recorded yet.")}
            </p>
          )}
          <div
            aria-busy={loading}
            className={loading ? "analytics-content is-updating" : "analytics-content"}
          >
            <dl className="cms-analytics-grid">
              {metrics.map((metric) => (
                <div className="cms-analytics-card" key={metric.title}>
                  <dt>{metric.title}</dt>
                  <dd>{number(metric.value)}</dd>
                  <dd className="cms-analytics-description">{metric.description}</dd>
                </div>
              ))}
            </dl>
            <div className="analytics-panels">
              <section className="analytics-panel">
                <h2>{copy("Зростання та участь", "Growth and participation")}</h2>
                <TrendChart
                  rows={stats?.trend ?? []}
                  monthly={period === "all"}
                  en={en}
                  series={[
                    { key: "users", label: copy("Нові акаунти", "New accounts"), color: "#f5f2ef" },
                    {
                      key: "registrations",
                      label: copy("Заявки гравців", "Player entries"),
                      color: "#ed2828",
                    },
                  ]}
                />
              </section>
              <section className="analytics-panel">
                <h2>{copy("Перегляди сайту", "Website page views")}</h2>
                <TrendChart
                  rows={stats?.trend ?? []}
                  monthly={period === "all"}
                  en={en}
                  series={[
                    { key: "views", label: copy("Перегляди", "Page views"), color: "#ed2828" },
                  ]}
                />
              </section>
              <section className="analytics-panel">
                <h2>{copy("Події за статусом", "Events by status")}</h2>
                <p>
                  {copy(
                    "Усі збережені події та їхній поточний статус.",
                    "All saved events and their current status.",
                  )}
                </p>
                <StatusChart
                  items={statuses}
                  total={stats?.events ?? 0}
                  label={copy("Кількість подій за статусом", "Event counts by status")}
                />
              </section>
              <section className="analytics-panel">
                <h2>{copy("Шлях до реєстрації", "Registration funnel")}</h2>
                <p>
                  {copy(
                    "Один браузер на кожну подію рахується один раз. Успішна заявка фіксується після збереження.",
                    "One browser per event counts once. Successful entries are recorded after saving.",
                  )}
                </p>
                <ol className="analytics-funnel">
                  {funnel.map((step) => (
                    <li key={step.label}>
                      <div>
                        <span>{step.label}</span>
                        <strong>{number(stats ? step.value : undefined)}</strong>
                      </div>
                      <div className="analytics-track">
                        <i
                          style={{ width: `${percentage(step.value, stats?.eventVisitors ?? 0)}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ol>
                <p className="analytics-conversion">
                  {copy("Конверсія у заявку", "Entry conversion")}:{" "}
                  <strong>
                    {stats ? percent(stats.convertedVisitors, stats.eventVisitors) : "—"}
                  </strong>
                </p>
              </section>
            </div>
            <section className="analytics-panel">
              <h2>{copy("Статистика подій", "Event statistics")}</h2>
              <p>
                {copy(
                  "Заявки й перегляди — за вибраний період. Заповненість — за всіма збереженими заявками.",
                  "Entries and views cover the selected period. Occupancy includes all saved entries.",
                )}
              </p>
              <div className="analytics-table-wrap">
                <table>
                  <thead>
                    <tr>
                      {[
                        copy("Подія", "Event"),
                        copy("Статус", "Status"),
                        copy("Гравці", "Players"),
                        copy("Команди", "Teams"),
                        copy("Заповненість", "Occupancy"),
                        copy("Перегляди", "Views"),
                      ].map((label) => (
                        <th key={label}>{label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {stats?.eventRows.map((row) => (
                      <tr key={row.id}>
                        <td>
                          <Link href={`/admin/events/${row.id}/edit`} scroll={false}>
                            {row.name}
                          </Link>
                          {!row.visible && <small>{copy("Прихована", "Hidden")}</small>}
                        </td>
                        <td>{statusLabels[row.status] ?? row.status}</td>
                        <td>{number(row.players)}</td>
                        <td>{number(row.teams)}</td>
                        <td>
                          {row.capacity > 0 ? (
                            <>
                              {number(row.occupied)} / {number(row.capacity)}
                              <div className="analytics-track">
                                <i
                                  style={{
                                    width: `${Math.min(100, percentage(row.occupied, row.capacity))}%`,
                                  }}
                                />
                              </div>
                            </>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td>{number(row.views)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!stats?.eventRows.length && (
                <p className="analytics-empty">{copy("Подій поки немає.", "No events yet.")}</p>
              )}
            </section>
            <section className="analytics-panel">
              <h2>{copy("Популярні новини та події", "Popular news and events")}</h2>
              <div className="analytics-table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>{copy("Матеріал", "Content")}</th>
                      <th>{copy("Перегляди", "Views")}</th>
                      <th>{copy("Відвідувачі", "Visitors")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats?.popular.map((row) => (
                      <tr key={row.path}>
                        <td>
                          <Link href={row.path} scroll={false}>
                            {row.title}
                          </Link>
                          <small>{row.path}</small>
                        </td>
                        <td>{number(row.views)}</td>
                        <td>{number(row.visitors)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!stats?.popular.length && (
                <p className="analytics-empty">
                  {copy("Переглядів матеріалів поки немає.", "No content views yet.")}
                </p>
              )}
            </section>
          </div>
        </section>
      </div>
    </main>
  );
}
