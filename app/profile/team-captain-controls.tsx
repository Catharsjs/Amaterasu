"use client";
import { confirmAction } from "../confirmation";
import { useState } from "react";
import type { ProfileTeamData } from "./team-panels";
type Act = (body: Record<string, unknown>) => Promise<boolean>;
export function TeamCaptainControls({
  team,
  en,
  busy,
  act,
}: {
  team: ProfileTeamData["teams"][number];
  en: boolean;
  busy: boolean;
  act: Act;
}) {
  const [starter, setStarter] = useState(0),
    [reserve, setReserve] = useState(0);
  const accepted = team.members.filter((member) => member.status === "accepted");
  const starters = accepted.filter((member) => member.slot < 5),
    reserves = accepted.filter((member) => member.slot >= 5);
  if (!reserves.length) return null;
  return (
    <div className="team-management-controls">
      {!!reserves.length && (
        <>
          <label>
            {en ? "Starter" : "Основний гравець"}
            <select value={starter} onChange={(e) => setStarter(Number(e.target.value))}>
              <option value="">{en ? "Choose" : "Оберіть"}</option>
              {starters.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.nickname}
                </option>
              ))}
            </select>
          </label>
          <label>
            {en ? "Reserve" : "Запасний гравець"}
            <select value={reserve} onChange={(e) => setReserve(Number(e.target.value))}>
              <option value="">{en ? "Choose" : "Оберіть"}</option>
              {reserves.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.nickname}
                </option>
              ))}
            </select>
          </label>
          <button
            className="text-btn"
            type="button"
            disabled={
              busy ||
              !starters.some((row) => row.id === starter) ||
              !reserves.some((row) => row.id === reserve)
            }
            onClick={async () => {
              if (
                await confirmAction(
                  en
                    ? "Swap the team lineup? Pending tournament invitations will be cancelled; confirmed tournament lineups stay unchanged."
                    : "Поміняти склад команди? Поточні запрошення на турніри буде скасовано; підтверджені турнірні склади не зміняться.",
                  { en },
                )
              )
                void act({
                  action: "swap-team",
                  id: team.id,
                  starterId: starter,
                  reserveId: reserve,
                });
            }}
          >
            {en ? "Swap team positions" : "Поміняти місцями в команді"}
          </button>
        </>
      )}
    </div>
  );
}
export function TournamentRosterControls({
  entry,
  en,
  busy,
  act,
}: {
  entry: ProfileTeamData["teams"][number]["entries"][number];
  en: boolean;
  busy: boolean;
  act: Act;
}) {
  const [invite, setInvite] = useState(0),
    [starter, setStarter] = useState(0),
    [reserve, setReserve] = useState(0);
  const starters = entry.roster.filter((row) => !row.reserve),
    reserves = entry.roster.filter((row) => row.reserve && !row.noShow);
  return (
    <section className="tournament-roster-controls">
      <ul className="profile-team-roster">
        {entry.roster.map((row) => (
          <li key={row.id}>
            <span>{row.nickname}</span>
            <span>
              {row.noShow
                ? en
                  ? "Absent · locked reserve"
                  : "Не з’явився · закріплений у запасі"
                : row.reserve
                  ? en
                    ? "Reserve"
                    : "Запасний"
                  : en
                    ? "Starter"
                    : "Основний"}
            </span>
          </li>
        ))}
      </ul>
      {entry.roster.some((row) => row.reserve && !row.noShow) && entry.replacementOpen && (
        <p role="note">
          {en
            ? "A reserve is ready. Remember to swap them with the absent starter."
            : "Запасний готовий до участі. Не забудьте поміняти його місцями з гравцем, який не з’явився."}
        </p>
      )}
      {entry.replacementOpen ? (
        <div className="team-management-controls">
          {entry.availableReserves.length > 0 && (
            <>
              <label>
                {en
                  ? "Invite a team reserve to this tournament"
                  : "Запросити запасного з команди на цей турнір"}
                <select value={invite} onChange={(e) => setInvite(Number(e.target.value))}>
                  <option value="">{en ? "Choose" : "Оберіть"}</option>
                  {entry.availableReserves.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.nickname}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="text-btn"
                disabled={busy || !entry.availableReserves.some((row) => row.id === invite)}
                onClick={() =>
                  void act({ action: "invite-reserve", id: entry.id, memberId: invite })
                }
              >
                {en ? "Send tournament invitation" : "Надіслати запрошення на участь"}
              </button>
            </>
          )}
          <label>
            {en ? "Absent starter" : "Основний гравець, який не з’явився"}
            <select value={starter} onChange={(e) => setStarter(Number(e.target.value))}>
              <option value="">{en ? "Choose" : "Оберіть"}</option>
              {starters.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.nickname}
                </option>
              ))}
            </select>
          </label>
          <label>
            {en ? "Confirmed reserve" : "Запасний із підтвердженою участю"}
            <select value={reserve} onChange={(e) => setReserve(Number(e.target.value))}>
              <option value="">{en ? "Choose" : "Оберіть"}</option>
              {reserves.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.nickname}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="text-btn"
            disabled={
              busy ||
              !starters.some((row) => row.id === starter) ||
              !reserves.some((row) => row.id === reserve)
            }
            onClick={async () => {
              if (
                await confirmAction(
                  en
                    ? "Replace the absent starter? They will stay locked as a reserve until the tournament ends."
                    : "Замінити гравця, який не з’явився? Він залишиться закріпленим у запасі до завершення турніру.",
                  { en },
                )
              )
                void act({
                  action: "swap-event",
                  id: entry.id,
                  starterId: starter,
                  reserveId: reserve,
                });
            }}
          >
            {en ? "Apply tournament substitution" : "Провести заміну в турнірі"}
          </button>
          <p>
            {en
              ? "New reserves must first accept a team invitation. Add them through Edit team."
              : "Новий запасний спершу має прийняти запрошення в команду. Додайте його через «Редагувати»."}
          </p>
        </div>
      ) : (
        <p>{en ? "The substitution window is closed." : "Період замін закрито."}</p>
      )}
    </section>
  );
}
