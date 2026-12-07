export function ProfileEmptyState({
  kind,
  en,
}: {
  kind: "teams" | "requests" | "integrations" | "matches";
  en: boolean;
}) {
  const titles = {
    teams: ["Команд поки немає", "No teams yet"],
    requests: ["Запитів поки немає", "No requests yet"],
    integrations: ["Інтеграції", "Integrations"],
    matches: ["Історія матчів", "Match history"],
  };
  const descriptions = {
    teams: [
      "Створіть команду або прийміть запрошення у вкладці «Запити».",
      "Create a team or accept an invitation in Requests.",
    ],
    requests: [
      "Запрошення в команди та на турніри з’являться тут.",
      "Team and tournament invitations will appear here.",
    ],
    integrations: ["В розробці", "In development"],
    matches: ["В розробці", "In development"],
  };
  return (
    <section className="profile-empty-state" role="status">
      <span aria-hidden="true">
        <svg
          width="28"
          height="28"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {kind === "teams" ? (
            <>
              <circle cx="9" cy="7" r="3" />
              <path d="M3 21v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6M17 13a5 5 0 0 1 4 5v3" />
            </>
          ) : kind === "requests" ? (
            <>
              <path d="M4 4h16l2 10v6H2v-6L4 4Z" />
              <path d="M2 14h6l2 3h4l2-3h6" />
            </>
          ) : (
            <path d="m14.7 6.3 3 3a1 1 0 0 0 1.4 0l2.7-2.7a6 6 0 0 1-7.9 7.9l-7.6 7.6a2.1 2.1 0 0 1-3-3l7.6-7.6a6 6 0 0 1 7.9-7.9l-2.7 2.7a1 1 0 0 0 0 1.4Z" />
          )}
        </svg>
      </span>
      <h2>{titles[kind][en ? 1 : 0]}</h2>
      <p>{descriptions[kind][en ? 1 : 0]}</p>
    </section>
  );
}
