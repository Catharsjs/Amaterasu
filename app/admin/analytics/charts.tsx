"use client";
import { useState } from "react";
import type { AnalyticsStats } from "../../lib/analytics/model";

type Series = { key: "users" | "registrations" | "views"; label: string; color: string };
export function TrendChart({
  rows,
  series,
  monthly,
  en,
}: {
  rows: AnalyticsStats["trend"];
  series: Series[];
  monthly: boolean;
  en: boolean;
}) {
  const [hidden, setHidden] = useState<string[]>([]);
  const active = series.filter((item) => !hidden.includes(item.key));
  const max = Math.max(1, ...rows.flatMap((row) => active.map((item) => row[item.key])));
  const ceiling = Math.max(4, Math.ceil(max / 4) * 4);
  const x = (index: number) =>
    48 + (rows.length === 1 ? 260 : (index * 520) / Math.max(1, rows.length - 1));
  const y = (value: number) => 200 - (value / ceiling) * 170;
  const date = (value: string) =>
    new Intl.DateTimeFormat(en ? "en-GB" : "uk-UA", {
      day: monthly ? undefined : "numeric",
      month: "short",
      year: monthly ? "numeric" : undefined,
      timeZone: "Europe/Kyiv",
    }).format(new Date(`${value}T12:00:00Z`));
  return (
    <>
      <div className="analytics-legend">
        {series.map((item) => (
          <button
            key={item.key}
            type="button"
            aria-pressed={!hidden.includes(item.key)}
            onClick={() =>
              setHidden((previous) =>
                previous.includes(item.key)
                  ? previous.filter((key) => key !== item.key)
                  : [...previous, item.key],
              )
            }
          >
            <i style={{ background: item.color }} />
            {item.label}
          </button>
        ))}
      </div>
      {rows.length ? (
        <>
          <svg
            className="analytics-trend"
            viewBox="0 0 600 240"
            role="img"
            aria-label={series.map((item) => item.label).join(", ")}
          >
            {[0, 1, 2, 3, 4].map((step) => (
              <g key={step}>
                <line
                  x1="48"
                  x2="568"
                  y1={y((step * ceiling) / 4)}
                  y2={y((step * ceiling) / 4)}
                  stroke="#302525"
                />
                <text x="38" y={y((step * ceiling) / 4) + 4} textAnchor="end">
                  {(step * ceiling) / 4}
                </text>
              </g>
            ))}
            {rows.map((row, index) =>
              index % Math.max(1, Math.ceil((rows.length - 1) / 4)) === 0 ||
              index === rows.length - 1 ? (
                <text
                  key={row.date}
                  x={x(index)}
                  y="226"
                  textAnchor={index === 0 ? "start" : index === rows.length - 1 ? "end" : "middle"}
                >
                  {date(row.date)}
                </text>
              ) : null,
            )}
            {active.map((item) => (
              <g key={item.key}>
                <polyline
                  points={rows.map((row, index) => `${x(index)},${y(row[item.key])}`).join(" ")}
                  fill="none"
                  stroke={item.color}
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                />
                {rows.map((row, index) => (
                  <circle
                    key={row.date}
                    cx={x(index)}
                    cy={y(row[item.key])}
                    r={rows.length > 60 ? 2 : 3}
                    fill={item.color}
                    tabIndex={0}
                    aria-label={`${date(row.date)}: ${item.label} — ${row[item.key]}`}
                  >
                    <title>{`${date(row.date)}: ${item.label} — ${row[item.key]}`}</title>
                  </circle>
                ))}
              </g>
            ))}
          </svg>
          <details className="analytics-chart-data">
            <summary>{en ? "Chart data" : "Дані графіка"}</summary>
            <div className="analytics-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{en ? "Date" : "Дата"}</th>
                    {series.map((item) => (
                      <th key={item.key}>{item.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.date}>
                      <td>{date(row.date)}</td>
                      {series.map((item) => (
                        <td key={item.key}>{row[item.key]}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      ) : (
        <p className="analytics-empty">{en ? "No data yet." : "Даних поки немає."}</p>
      )}
    </>
  );
}

export function StatusChart({
  items,
  total,
  label,
}: {
  items: { label: string; value: number; color: string }[];
  total: number;
  label: string;
}) {
  const segments = items.filter((item) => item.value > 0);
  return (
    <div className="analytics-status-chart">
      <svg viewBox="0 0 160 160" role="img" aria-label={label}>
        <circle cx="80" cy="80" r="60" fill="none" stroke="#302525" strokeWidth="16" />
        {segments.map((item, index) => {
          const length = (item.value / Math.max(1, total)) * 100;
          const start =
            (segments.slice(0, index).reduce((sum, segment) => sum + segment.value, 0) /
              Math.max(1, total)) *
            100;
          return (
            <circle
              key={item.label}
              cx="80"
              cy="80"
              r="60"
              fill="none"
              stroke={item.color}
              strokeWidth="16"
              pathLength="100"
              strokeDasharray={`${length} ${100 - length}`}
              strokeDashoffset={-start}
              transform="rotate(-90 80 80)"
            >
              <title>{`${item.label}: ${item.value}`}</title>
            </circle>
          );
        })}
        <text x="80" y="89" textAnchor="middle" fill="#f5f2ef" fontSize="28" fontWeight="700">
          {total}
        </text>
      </svg>
      <ul>
        {items.map((item) => (
          <li key={item.label}>
            <i style={{ background: item.color }} />
            <span>{item.label}</span>
            <strong>{item.value}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
