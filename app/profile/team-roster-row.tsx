"use client";
import { confirmAction } from "../confirmation";
import Image from "next/image";
import type { RegistrationPlayer } from "../../db/schema";
import "./team-roster-row.css";
export function TeamRosterRow({
  player,
  role,
  status,
  verified = false,
  en,
  busy = false,
  onInvite,
  onTransfer,
  onRemove,
  ready,
}: {
  player: Partial<RegistrationPlayer>;
  role: "captain" | "player" | "reserve";
  status: "accepted" | "pending" | "declined" | "empty";
  verified?: boolean;
  en: boolean;
  busy?: boolean;
  onInvite?: () => void;
  onTransfer?: () => void;
  onRemove?: () => void;
  ready?: boolean;
}) {
  const name =
    status === "accepted"
      ? [player.firstName, player.nickname ? `«${player.nickname}»` : "", player.lastName]
          .filter(Boolean)
          .join(" ")
      : player.email || (en ? "Available position" : "Вільне місце");
  const confirmation = en
    ? "Email verified"
    : "\u041f\u043e\u0448\u0442\u0443 \u043f\u0456\u0434\u0442\u0432\u0435\u0440\u0434\u0436\u0435\u043d\u043e";
  return (
    <article className={`team-roster-row team-roster-row-${status}`}>
      <div className="team-roster-photo">
        {player.photoUrl && status === "accepted" ? (
          <Image src={player.photoUrl} alt="" width={80} height={96} unoptimized />
        ) : (
          <svg
            viewBox="0 0 64 80"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            aria-hidden="true"
          >
            {status === "empty" ? (
              <path d="M28 14h8v22h22v8H36v22h-8V44H6v-8h22Z" />
            ) : (
              <>
                <circle cx="32" cy="23" r="12" />
                <path d="M10 70v-8a22 22 0 0 1 44 0v8" />
              </>
            )}
          </svg>
        )}
      </div>
      <div className="team-roster-identity">
        <h3 title={name}>
          <span className="team-roster-name">
            {name ||
              (en
                ? "Team member"
                : "\u0413\u0440\u0430\u0432\u0435\u0446\u044c \u043a\u043e\u043c\u0430\u043d\u0434\u0438")}
          </span>
          {status === "accepted" && verified && (
            <span
              className="team-account-badge is-verified"
              role="img"
              aria-label={confirmation}
              title={confirmation}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="9" />
                <path d="m7 12 3 3 7-7" />
              </svg>
            </span>
          )}
        </h3>
        <p>
          {role === "captain"
            ? en
              ? "Captain"
              : "Капітан"
            : role === "reserve"
              ? en
                ? "Reserve"
                : "Запасний"
              : en
                ? "Player"
                : "Гравець"}
        </p>
      </div>
      <div className="team-roster-actions">
        {ready !== undefined && (
          <span className="team-player-readiness" data-ready={ready}>
            <span aria-hidden="true">{ready ? "✓" : "○"}</span>
            {ready ? (en ? "Ready" : "Готовий") : en ? "Not ready" : "Не готовий"}
          </span>
        )}
        {onRemove && status === "accepted" && role !== "captain" && (
          <button
            type="button"
            className="text-btn team-roster-kick"
            disabled={busy}
            onClick={onRemove}
          >
            {en ? "Kick player" : "Вигнати гравця"}
          </button>
        )}
        {onInvite && status !== "accepted" && (
          <button type="button" className="text-btn" disabled={busy} onClick={onInvite}>
            {status === "empty"
              ? en
                ? "Invite player"
                : "Запросити гравця"
              : en
                ? "Invite again"
                : "Запросити повторно"}
          </button>
        )}
        {onTransfer && role !== "captain" && (
          <button
            type="button"
            className="text-btn"
            disabled={busy || status !== "accepted" || !verified}
            title={
              status !== "accepted"
                ? en
                  ? "The player must join the team first."
                  : "Гравець має спочатку долучитися до команди."
                : !verified
                  ? en
                    ? "The player must verify their email."
                    : "Гравець має підтвердити електронну пошту."
                  : undefined
            }
            onClick={async () => {
              if (busy || status !== "accepted" || !verified) return;
              if (
                await confirmAction(
                  en
                    ? 'Make this player captain? Click "Confirm" if you are sure you want to do this.'
                    : 'Зробити цього гравця капітаном? Натисніть "Підтвердити", якщо певні що хочете це зробити.',
                  { en },
                )
              )
                await onTransfer();
            }}
          >
            {en ? "Make captain" : "Зробити капітаном"}
          </button>
        )}
        {onRemove && status !== "accepted" && (
          <button
            type="button"
            className="team-roster-remove"
            disabled={busy}
            onClick={onRemove}
            aria-label={en ? "Remove player" : "Прибрати гравця"}
            title={en ? "Remove player" : "Прибрати гравця"}
          >
            ✕
          </button>
        )}
      </div>
    </article>
  );
}
