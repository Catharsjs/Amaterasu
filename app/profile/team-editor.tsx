"use client";
import { useState, type FormEvent } from "react";
import type { RegistrationPlayer } from "../../db/schema";
import { RegistrationFields, RegistrationImage } from "../events/registration-fields";
import {
  emptyRegistrationPlayer,
  registrationPlayerHasData,
} from "../lib/events/team-registration-model";
import type { ProfileTeamData } from "./team-panels";

export function TeamEditor({
  data,
  team,
  en,
  busy,
  onSave,
  onCancel,
}: {
  data: ProfileTeamData;
  team?: ProfileTeamData["teams"][number];
  en: boolean;
  busy: boolean;
  onSave: (body: Record<string, unknown>) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(team?.name || "");
  const [logo, setLogo] = useState(team?.logoUrl || "");
  const [uploads, setUploads] = useState(0);
  const [players, setPlayers] = useState<RegistrationPlayer[]>(() =>
    Array.from({ length: 7 }, (_, slot) => {
      const index = team?.members.findIndex((member) => member.slot === slot) ?? -1;
      return index >= 0
        ? team!.roster[index]
        : { ...emptyRegistrationPlayer(), ...(slot === 0 ? data.viewer : {}) };
    }),
  );
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || uploads) return;
    if (!logo) {
      setError(en ? "Add a team logo." : "Додайте лого команди.");
      return;
    }
    setError("");
    if (
      await onSave({
        action: "save",
        ...(team ? { id: team.id } : {}),
        teamName: name,
        logoUrl: logo,
        players: players.filter((player, index) => index < 5 || registrationPlayerHasData(player)),
      })
    )
      onCancel();
  }
  return (
    <form
      className="event-registration-form profile-team-editor"
      onSubmit={submit}
      onInvalidCapture={(event) => {
        const details = (event.target as HTMLElement).closest("details");
        if (details) details.open = true;
      }}
    >
      <fieldset disabled={busy}>
        <h3>
          {team
            ? en
              ? "Edit team"
              : "Редагувати команду"
            : en
              ? "Create team"
              : "Створити команду"}
        </h3>
        <label>
          {en ? "Team name" : "Назва команди"}
          <input
            required
            minLength={2}
            maxLength={60}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <RegistrationImage
          preset="logo"
          required
          label={en ? "Team logo" : "Лого команди"}
          value={logo}
          onChange={setLogo}
          en={en}
          onBusy={(delta) => setUploads((n) => n + delta)}
        />
        <div className="registration-roster">
          {players.map((player, index) => (
            <details
              className="registration-player-card"
              key={index}
              open={index === 0 ? true : undefined}
            >
              <summary>
                <span>
                  {index === 0
                    ? en
                      ? "Captain"
                      : "Капітан"
                    : index < 5
                      ? `${en ? "Player" : "Гравець"} ${index + 1}`
                      : `${en ? "Reserve" : "Запасний"} ${index - 4}`}
                </span>
                <small>{player.nickname || (en ? "Fill in details" : "Заповніть дані")}</small>
              </summary>
              <div className="registration-player-body">
                <RegistrationFields
                  player={player}
                  emailLocked={index === 0}
                  en={en}
                  required={index < 5 || registrationPlayerHasData(player)}
                  onBusy={(delta) => setUploads((n) => n + delta)}
                  onChange={(next) =>
                    setPlayers((current) =>
                      current.map((row, i) => (i === index ? { ...row, ...next } : row)),
                    )
                  }
                />
                {index >= 5 && (
                  <button
                    type="button"
                    className="text-btn"
                    disabled={uploads > 0}
                    onClick={() =>
                      setPlayers((current) =>
                        current.map((row, i) => (i === index ? emptyRegistrationPlayer() : row)),
                      )
                    }
                  >
                    {en ? "Clear details" : "Очистити дані"}
                  </button>
                )}
              </div>
            </details>
          ))}
        </div>
        {team && (
          <p className="registration-team-hint">
            {en
              ? "Changes to the roster or player details require fresh confirmations and cancel pending tournament invitations."
              : "Зміна складу або даних гравців потребує нових підтверджень і скасовує поточні запрошення на турніри."}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="team-card-actions">
          <button
            type="button"
            className="text-btn"
            disabled={busy || uploads > 0}
            onClick={onCancel}
          >
            {en ? "Cancel" : "Скасувати"}
          </button>
          <button type="submit" className="primary-btn" disabled={busy || uploads > 0}>
            {uploads
              ? en
                ? "Uploading…"
                : "Завантаження…"
              : busy
                ? en
                  ? "Saving…"
                  : "Збереження…"
                : en
                  ? "Save team"
                  : "Зберегти команду"}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
