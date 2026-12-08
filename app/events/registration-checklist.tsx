import type { RegistrationTeam } from "./team-readiness";
import { teamRequirements, tournamentMemberReady } from "./team-readiness";

export function RegistrationChecklist({
  team,
  eventId,
  accepted,
  en,
}: {
  team?: RegistrationTeam;
  eventId: number;
  accepted: boolean;
  en: boolean;
}) {
  const requirements = team && teamRequirements(team);
  const players =
    team?.members.filter((member) => member.status === "accepted" && !member.captain) || [];
  const items = [
    { done: Boolean(team), text: en ? "Team selected" : "Вибрано команду" },
    {
      done: Boolean(requirements?.complete),
      text: en
        ? "All five starting positions filled"
        : "Команда в повному складі: 5 основних гравців",
    },
    {
      done: Boolean(requirements?.verified),
      text: en ? "All team members verified" : "Усі гравці верифіковані",
    },
    {
      done: Boolean(
        team &&
        players.length >= 4 &&
        players.every((member) => tournamentMemberReady(team, member, eventId, true)),
      ),
      text: en
        ? "All players accepted participation and agreed to the rules"
        : "Усі гравці прийняли запит на участь і погодилися з умовами",
    },
    {
      done: Boolean(team && accepted),
      text: en
        ? "Captain agreed to the requirements and regulations"
        : "Капітан погодився з умовами участі та регламентом",
    },
  ];
  return (
    <section className="registration-readiness">
      <h2>{en ? "Registration checklist" : "Готовність до реєстрації"}</h2>
      <ul>
        {items.map((item) => (
          <li key={item.text} data-complete={item.done}>
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              role="img"
              aria-label={
                item.done ? (en ? "Completed" : "Виконано") : en ? "Not completed" : "Не виконано"
              }
            >
              <circle cx="12" cy="12" r="9" />
              {item.done && <path d="m7 12 3 3 7-7" />}
            </svg>
            <span>{item.text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
