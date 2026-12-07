"use client";
import { confirmAction } from "../confirmation";
import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { profileActions } from "./profile-actions";
import { RosterSection } from "./roster-section";
import { TeamRosterRow } from "./team-roster-row";
import { TeamInviteDialog, type InviteResult } from "./team-invite-dialog";
import { RegistrationImage } from "../events/registration-fields";
import type { ProfileTeamData } from "./team-panels";

export function TeamEditor({
  data,
  team,
  en,
  busy,
  onSave,
  onInvite,
  onTransfer,
  onCancel,
  onLeave,
  onDelete,
  previewUpload,
  saveError = "",
  children,
  toolbarTarget,
}: {
  data: ProfileTeamData;
  team?: ProfileTeamData["teams"][number];
  en: boolean;
  busy: boolean;
  onTransfer?: (memberId: number, teamId?: number) => Promise<boolean>;
  onInvite?: (body: Record<string, unknown>) => Promise<InviteResult>;
  onSave: (body: Record<string, unknown>) => Promise<boolean>;
  onCancel: () => void;
  onLeave?: (teamId: number) => Promise<boolean>;
  onDelete?: (teamId: number) => Promise<boolean>;
  previewUpload?: (file: File) => Promise<string>;
  saveError?: string;
  children?: ReactNode;
  toolbarTarget?: HTMLElement | null;
}) {
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [name, setName] = useState(team?.name || "");
  const [logo, setLogo] = useState(team?.logoUrl || "");
  const [uploads, setUploads] = useState(0);
  const slots = Array.from({ length: 7 }, (_, slot) => slot).filter(
    (slot) => slot !== (team?.captainSlot ?? 0),
  );
  const [emails, setEmails] = useState<string[]>(() =>
    slots.map((slot) => {
      const position = team?.members.findIndex((member) => member.slot === slot) ?? -1;
      return position >= 0 ? team!.roster[position].email : "";
    }),
  );
  const [error, setError] = useState("");
  const [attempted, setAttempted] = useState(false);
  const [draftId, setDraftId] = useState(team?.id);
  const rosterTeam = team || data.teams?.find((row) => row.id === draftId);
  const [inviteSlot, setInviteSlot] = useState<number | null>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || uploads > 0) return;
    setAttempted(true);
    const invalid = event.currentTarget.querySelector<HTMLInputElement>("input:invalid");
    if (invalid) {
      setError(en ? "Check the highlighted field." : "Перевірте виділене поле.");
      invalid.focus();
      invalid.reportValidity();
      return;
    }
    if (!logo) {
      setError(en ? "Add a team logo." : "Додайте лого команди.");
      return;
    }
    // Read current input values as well as state, including browser autofill.
    const fields = event.currentTarget.elements ? new FormData(event.currentTarget) : null;
    const enteredEmails = emails;
    const normalized = enteredEmails
      .filter((email) => email.trim())
      .map((email) => email.trim().toLowerCase());
    if (new Set([...normalized, data.viewer.email.toLowerCase()]).size !== normalized.length + 1) {
      setError(
        en
          ? "Two players in a team cannot share the same email."
          : "У команді не може бути двох гравців з однаковою поштою.",
      );
      return;
    }
    setError("");
    if (
      await onSave({
        action: "save",
        ...(draftId ? { id: draftId } : {}),
        teamName: fields ? String(fields.get("teamName") || "") : name,
        logoUrl: logo,
        invitations: enteredEmails.flatMap((email, index) =>
          email.trim() ? [{ email: email.trim(), slot: slots[index] }] : [],
        ),
      })
    )
      onCancel();
  }
  function renderMember(slot: number) {
    if (slot === (team?.captainSlot ?? 0))
      return (
        <TeamRosterRow
          key={slot}
          player={data.viewer}
          role="captain"
          status="accepted"
          verified={data.viewer.emailVerified}
          en={en}
        />
      );
    const index = slots.indexOf(slot);

    const member = rosterTeam?.members.find((member) => member.slot === slot);
    const joined =
      member?.status === "accepted" &&
      !!emails[index] &&
      rosterTeam?.roster[rosterTeam.members.indexOf(member)].email === emails[index];
    return (
      <TeamRosterRow
        key={slot}
        player={joined ? member : { email: emails[index] }}
        role={slot >= 5 ? "reserve" : "player"}
        status={
          joined
            ? "accepted"
            : !emails[index]
              ? "empty"
              : member?.status === "declined"
                ? "declined"
                : "pending"
        }
        verified={joined && member.verified}
        en={en}
        busy={busy || uploads > 0}
        onInvite={
          joined
            ? undefined
            : () => {
                setError("");
                setInviteSlot(slot);
              }
        }
        onTransfer={
          onTransfer
            ? async () => {
                if (!joined || !member.verified) return;
                if (await onTransfer(member.id, draftId)) onCancel();
              }
            : undefined
        }
        onRemove={
          emails[index]
            ? async () => {
                if (
                  await confirmAction(
                    joined
                      ? en
                        ? 'Kick this player from the team? Click "Save" to apply the change.'
                        : "\u0412\u0438\u0433\u043d\u0430\u0442\u0438 \u0433\u0440\u0430\u0432\u0446\u044f \u0437 \u043a\u043e\u043c\u0430\u043d\u0434\u0438? \u041d\u0430\u0442\u0438\u0441\u043d\u0456\u0442\u044c \u00ab\u0417\u0431\u0435\u0440\u0435\u0433\u0442\u0438\u00bb, \u0449\u043e\u0431 \u0437\u0430\u0441\u0442\u043e\u0441\u0443\u0432\u0430\u0442\u0438 \u0437\u043c\u0456\u043d\u0443."
                      : en
                        ? "Remove this invitation? Save the team to apply."
                        : "\u0421\u043a\u0430\u0441\u0443\u0432\u0430\u0442\u0438 \u0437\u0430\u043f\u0440\u043e\u0448\u0435\u043d\u043d\u044f? \u0417\u0431\u0435\u0440\u0435\u0436\u0456\u0442\u044c \u043a\u043e\u043c\u0430\u043d\u0434\u0443, \u0449\u043e\u0431 \u0437\u0430\u0441\u0442\u043e\u0441\u0443\u0432\u0430\u0442\u0438 \u0437\u043c\u0456\u043d\u0443.",
                    { en },
                  )
                )
                  setEmails((rows) => rows.map((value, i) => (i === index ? "" : value)));
              }
            : undefined
        }
      />
    );
  }
  return (
    <form
      ref={formRef}
      id={formId}
      className="event-registration-form profile-team-editor"
      noValidate
      data-attempted={attempted}
      onSubmit={submit}
    >
      <fieldset disabled={busy || uploads > 0}>
        <h2 className="team-editor-title">
          {team
            ? en
              ? "Edit team"
              : "Редагувати команду"
            : en
              ? "Create team"
              : "Створення команди"}
        </h2>
        <label>
          <span>
            {en ? "Team name" : "Назва команди"}{" "}
            <span className="team-required-marker" aria-hidden="true">
              *
            </span>
          </span>
          <input
            name="teamName"
            required
            minLength={2}
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <RegistrationImage
          previewUpload={previewUpload}
          preset="logo"
          required
          label={en ? "Team logo" : "Лого команди"}
          value={logo}
          onChange={setLogo}
          en={en}
          onBusy={(delta) => setUploads((n) => n + delta)}
        />
        {!data.viewer.emailVerified && (
          <p role="note">
            {en
              ? "To participate in events, verify your email address."
              : "Для того, щоб приймати участь в подіях, необхідно підтвердити електронну пошту."}
          </p>
        )}
        <div className="team-editor-roster-sections">
          <RosterSection
            title={
              en
                ? "Starting lineup"
                : "\u041e\u0441\u043d\u043e\u0432\u043d\u0438\u0439 \u0441\u043a\u043b\u0430\u0434"
            }
            defaultOpen
          >
            {[0, 1, 2, 3, 4].map(renderMember)}
          </RosterSection>
          <RosterSection
            title={
              en
                ? "Reserve lineup"
                : "\u0417\u0430\u043f\u0430\u0441\u043d\u0438\u0439 \u0441\u043a\u043b\u0430\u0434"
            }
          >
            {[5, 6].map(renderMember)}
          </RosterSection>
        </div>
        {children}
        {(error || saveError) && (
          <p className="event-form-notice" role="alert">
            {error || saveError}
          </p>
        )}
      </fieldset>
      {profileActions(
        <div className="profile-details-actions team-editor-actions">
          {draftId && onLeave && (
            <button
              type="button"
              className="text-btn team-editor-secondary"
              disabled={busy || uploads > 0}
              onClick={async () => {
                if (await onLeave(draftId)) onCancel();
              }}
            >
              {en ? "Leave" : "Покинути"}
            </button>
          )}
          {draftId && rosterTeam?.captain && onDelete && (
            <button
              type="button"
              className="text-btn team-editor-secondary team-editor-delete"
              disabled={busy || uploads > 0}
              onClick={async () => {
                if (await onDelete(draftId)) onCancel();
              }}
            >
              {en ? "Delete" : "Видалити"}
            </button>
          )}
          <button
            type="button"
            className="text-btn team-editor-secondary"
            disabled={busy || uploads > 0}
            onClick={onCancel}
          >
            {en ? "Cancel" : "Скасувати"}
          </button>
          <button
            type="submit"
            form={formId}
            className="primary-btn"
            disabled={busy || uploads > 0}
          >
            {busy ? (en ? "Saving…" : "Збереження…") : en ? "Save" : "Зберегти"}
          </button>
        </div>,
        toolbarTarget,
      )}
      {inviteSlot !== null && (
        <TeamInviteDialog
          key={inviteSlot}
          initialEmail={emails[slots.indexOf(inviteSlot)]}
          viewerEmail={data.viewer.email}
          en={en}
          busy={busy}
          onClose={() => setInviteSlot(null)}
          onInvite={async (email) => {
            const duplicate =
              email === data.viewer.email.toLowerCase() ||
              emails.some(
                (value, index) => slots[index] !== inviteSlot && value.toLowerCase() === email,
              );
            if (duplicate)
              return {
                ok: false,
                error: en
                  ? "Two players in a team cannot share the same email."
                  : "\u0423 \u043a\u043e\u043c\u0430\u043d\u0434\u0456 \u043d\u0435 \u043c\u043e\u0436\u0435 \u0431\u0443\u0442\u0438 \u0434\u0432\u043e\u0445 \u0433\u0440\u0430\u0432\u0446\u0456\u0432 \u0437 \u043e\u0434\u043d\u0430\u043a\u043e\u0432\u043e\u044e \u043f\u043e\u0448\u0442\u043e\u044e.",
              };
            const teamName = formRef.current
              ? String(new FormData(formRef.current).get("teamName") || "")
              : name;
            if (teamName.trim().length < 2 || !logo)
              return {
                ok: false,
                error: en
                  ? "Add the team name and logo first."
                  : "\u0421\u043f\u043e\u0447\u0430\u0442\u043a\u0443 \u0434\u043e\u0434\u0430\u0439\u0442\u0435 \u043d\u0430\u0437\u0432\u0443 \u0442\u0430 \u043b\u043e\u0433\u043e \u043a\u043e\u043c\u0430\u043d\u0434\u0438.",
              };
            const next = emails.map((value, index) =>
              slots[index] === inviteSlot ? email : value,
            );
            const body = {
              action: "invite-player",
              ...(draftId ? { id: draftId } : {}),
              teamName,
              logoUrl: logo,
              slot: inviteSlot,
              invitations: next.flatMap((value, index) =>
                value ? [{ slot: slots[index], email: value }] : [],
              ),
            };
            const result = onInvite
              ? await onInvite(body)
              : { ok: await onSave(body), id: draftId };
            if (result.ok) {
              setEmails(next);
              if (result.id) setDraftId(result.id);
            }
            return result;
          }}
        />
      )}
    </form>
  );
}
