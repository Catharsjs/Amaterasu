"use client";
import { confirmAction } from "../confirmation";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import type { profileTeams } from "../lib/events/profile-teams";
import { TeamCaptainControls, TournamentRosterControls } from "./team-captain-controls";
import { profileActions } from "./profile-actions";
import { TeamSummaryCard } from "./team-summary-card";
import { TeamEditor } from "./team-editor";
import { ProfileEmptyState } from "./profile-empty-state";
import { teamDraftInput } from "../lib/events/team-registration-model";
import { playerFromProfile, pendingPlayer } from "../lib/events/player-profile";
import { TournamentConsent } from "./tournament-consent";
import { TeamPlayerCards } from "../events/team-selector";
import "../events/event-detail.css";
export type ProfileTeamData = Awaited<ReturnType<typeof profileTeams>>;
export type TeamPanelsHandle = { closeEditor: () => void };
const statuses: Record<string, [string, string]> = {
  pending: ["Очікує підтвердження", "Awaiting confirmation"],
  confirmed: ["Участь підтверджено", "Participation confirmed"],
  accepted: ["Підтверджено", "Accepted"],
  declined: ["Відхилено", "Declined"],
  cancelled: ["Скасовано", "Cancelled"],
};
export function TeamPanels({
  ref,
  tab,
  en,
  preview = false,
  viewer,
  onPending,
  toolbarTarget,
}: {
  ref?: Ref<TeamPanelsHandle>;
  tab: "teams" | "requests";
  en: boolean;
  preview?: boolean;
  viewer?: ProfileTeamData["viewer"];
  onPending: (count: number) => void;
  toolbarTarget?: HTMLElement | null;
}) {
  const emptyData: ProfileTeamData | null = viewer
    ? { viewer, teams: [], requests: [], events: [], commitments: [], membershipCount: 0 }
    : null;
  const [data, setData] = useState<ProfileTeamData | null>(preview ? emptyData : null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState<number | "new" | null>(null);
  useImperativeHandle(ref, () => ({ closeEditor: () => setEditor(null) }), []);
  const [consents, setConsents] = useState<Record<string, boolean>>({});
  const [refresh, setRefresh] = useState(0);
  const [lockedConsents, setLockedConsents] = useState<Record<string, boolean>>({});
  const lastResult = useRef<{ id?: number; retryAt?: number; code?: string; error?: string }>({});
  const operation = useRef(false);
  const localImages = useRef(new Set<string>());
  useEffect(() => {
    const images = localImages.current;
    return () => {
      for (const url of images) URL.revokeObjectURL(url);
      images.clear();
    };
  }, []);
  async function previewUpload(file: File) {
    const url = URL.createObjectURL(file);
    localImages.current.add(url);
    return url;
  }
  const reload = useCallback(() => setRefresh((n) => n + 1), []);
  useEffect(() => {
    if (preview || typeof window.addEventListener !== "function") return;
    const update = () => {
      if (document.visibilityState === "visible" && !operation.current) reload();
    };
    const timer = setInterval(update, 25000);
    window.addEventListener("focus", update);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, [preview, reload]);
  useEffect(() => {
    if (preview) return;
    const controller = new AbortController();
    fetch("/api/profile/teams", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const result: ProfileTeamData = await response.json();
        setData(result);
        setError("");
        onPending(
          result.requests.filter((request) => request.status === "pending" && request.open).length,
        );
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError(
            en ? "Could not load teams and requests." : "Не вдалося завантажити команди та запити.",
          );
      });
    return () => controller.abort();
  }, [preview, refresh, en, onPending]);
  async function act(body: Record<string, unknown>) {
    if (operation.current) return false;
    if (
      ["delete", "leave"].includes(String(body.action)) &&
      !(await confirmAction(
        body.action === "delete"
          ? en
            ? "Delete the team and its pending invitations?"
            : "Видалити команду та її поточні запрошення?"
          : en
            ? "Leave this team? The captain role will pass to the earliest joined member."
            : "Покинути команду? Якщо ви капітан, ним стане учасник, який долучився найраніше.",
        {
          en,
          title:
            body.action === "delete"
              ? en
                ? "Delete team permanently?"
                : "\u0412\u0438\u0434\u0430\u043b\u0438\u0442\u0438 \u043a\u043e\u043c\u0430\u043d\u0434\u0443 \u043d\u0430\u0437\u0430\u0432\u0436\u0434\u0438?"
              : en
                ? "Leave team?"
                : "\u041f\u043e\u043a\u0438\u043d\u0443\u0442\u0438 \u043a\u043e\u043c\u0430\u043d\u0434\u0443?",
          confirmLabel:
            body.action === "delete"
              ? en
                ? "Delete"
                : "\u0412\u0438\u0434\u0430\u043b\u0438\u0442\u0438"
              : en
                ? "Leave"
                : "\u041f\u043e\u043a\u0438\u043d\u0443\u0442\u0438",
        },
      ))
    )
      return false;
    operation.current = true;
    lastResult.current = {};
    setBusy(true);
    setError("");
    try {
      if (preview) {
        const current = data || emptyData;
        if (!current)
          throw new Error(en ? "Profile unavailable." : "Не вдалося завантажити профіль.");
        if (body.action === "save" || body.action === "invite-player") {
          const local = (value: unknown) =>
            typeof value === "string" && localImages.current.has(value);
          const parsed = teamDraftInput({
            ...body,
            logoUrl: local(body.logoUrl)
              ? "/api/media/11111111-1111-4111-8111-111111111111.png"
              : body.logoUrl,
          });
          const id =
            typeof body.id === "number"
              ? body.id
              : Math.max(0, ...current.teams.map((team) => team.id)) + 1;
          if (!body.id && current.membershipCount >= 4)
            throw new Error(en ? "You already belong to 4 teams." : "Team limit: 4.");
          const slots = [0, ...parsed.invitations.map((invite) => invite.slot)];
          const roster = [
            playerFromProfile(current.viewer),
            ...parsed.invitations.map((invite) => pendingPlayer(invite.email)),
          ];
          lastResult.current = { id };
          const team: ProfileTeamData["teams"][number] = {
            id,
            name: parsed.teamName,
            logoUrl: local(body.logoUrl) ? (body.logoUrl as string) : parsed.logoUrl,
            captain: true,
            captainSlot: 0,
            ready: false,
            roster,
            members: roster.map((player, index) => ({
              id: id * 10 + slots[index] + 1,
              slot: slots[index],
              captain: index === 0,
              firstName: player.firstName,
              lastName: player.lastName,
              nickname: player.nickname,
              photoUrl: player.photoUrl,
              status: index === 0 ? "accepted" : "pending",
              verified: index === 0 && current.viewer.emailVerified,
            })),
            entries: [],
          };
          setData({
            ...current,
            membershipCount: body.id ? current.membershipCount : current.membershipCount + 1,
            teams: [...current.teams.filter((row) => row.id !== id), team],
          });
        } else if (body.action === "delete" || body.action === "leave") {
          setData({
            ...current,
            membershipCount: Math.max(0, current.membershipCount - 1),
            teams: current.teams.filter((team) => team.id !== body.id),
          });
        } else
          throw new Error(
            en ? "Sign in to send invitations." : "Увійдіть, щоб надсилати запрошення.",
          );
        return true;
      }
      const response = await fetch("/api/profile/teams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      lastResult.current = result;
      if (!response.ok) throw new Error(result.error);
      reload();
      return true;
    } catch (failure) {
      lastResult.current = {
        ...lastResult.current,
        error: failure instanceof Error ? failure.message : "Не вдалося надіслати запрошення.",
      };
      setError(
        failure instanceof Error ? failure.message : en ? "Please try again." : "Спробуйте ще раз.",
      );
      return false;
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }
  const label = (status: string) => statuses[status]?.[en ? 1 : 0] || status;
  const emptyTeams =
    tab === "teams" && editor === null && (data ? data.teams.length === 0 : preview);
  const emptyRequests = tab === "requests" && (data ? data.requests.length === 0 : preview);
  const emptyPanel = emptyTeams || emptyRequests;
  const editorData = data ? { ...data, viewer: viewer || data.viewer } : emptyData;
  const editingTeam = editorData?.teams.find((team) => team.id === editor);
  function renderTeamDetails(team: ProfileTeamData["teams"][number]) {
    if (
      !data ||
      (!team.entries.length &&
        !(
          team.captain &&
          team.members.some((member) => member.slot >= 5 && member.status === "accepted")
        ))
    )
      return null;
    return (
      <div className="profile-team-event-details">
        {team.captain && <TeamCaptainControls team={team} en={en} busy={busy} act={act} />}
        {team.entries.map((entry) => (
          <section key={entry.id}>
            <Link href={`/events/${entry.eventKey}`}>{entry.eventName}</Link>
            <p className={`team-status team-status-${entry.status}`}>{label(entry.status)}</p>
            {entry.status === "confirmed" && team.captain && (
              <TournamentRosterControls entry={entry} en={en} busy={busy} act={act} />
            )}
            {entry.status === "pending" && (
              <>
                <p>
                  {
                    entry.members.filter(
                      (member) => member.slot < 5 && member.status === "accepted",
                    ).length
                  }
                  /5{" "}
                  {en
                    ? "tournament confirmations"
                    : "\u043f\u0456\u0434\u0442\u0432\u0435\u0440\u0434\u0436\u0435\u043d\u044c \u0443\u0447\u0430\u0441\u0442\u0456 \u0432 \u0442\u0443\u0440\u043d\u0456\u0440\u0456"}
                </p>
                <ul className="profile-team-roster">
                  {entry.members.map((member) => (
                    <li key={member.slot}>
                      <span>{member.nickname}</span>
                      <span>{label(member.status)}</span>
                    </li>
                  ))}
                </ul>
                {!entry.rulesCurrent && (
                  <p>
                    {en
                      ? "Rules changed. Send new invitations."
                      : "\u0423\u043c\u043e\u0432\u0438 \u0437\u043c\u0456\u043d\u0438\u043b\u0438\u0441\u044f. \u041d\u0430\u0434\u0456\u0448\u043b\u0456\u0442\u044c \u043d\u043e\u0432\u0456 \u0437\u0430\u043f\u0440\u043e\u0448\u0435\u043d\u043d\u044f."}
                  </p>
                )}
                {team.captain && (
                  <div className="team-card-actions">
                    <button
                      type="button"
                      className="text-btn"
                      disabled={busy}
                      onClick={() => void act({ action: "cancel", id: entry.id })}
                    >
                      {en
                        ? "Cancel invitations"
                        : "\u0421\u043a\u0430\u0441\u0443\u0432\u0430\u0442\u0438 \u0437\u0430\u043f\u0440\u043e\u0448\u0435\u043d\u043d\u044f"}
                    </button>
                    {entry.ready && (
                      <Link className="primary-btn" href={`/events/${entry.eventKey}/register`}>
                        {en
                          ? "Register team"
                          : "\u0417\u0430\u0440\u0435\u0454\u0441\u0442\u0440\u0443\u0432\u0430\u0442\u0438 \u043a\u043e\u043c\u0430\u043d\u0434\u0443"}
                      </Link>
                    )}
                  </div>
                )}
              </>
            )}
          </section>
        ))}
      </div>
    );
  }
  return (
    <>
      <section
        className={`profile-team-panel${emptyPanel ? " profile-team-panel-empty" : ""}${tab === "teams" && editor !== null ? " profile-team-panel-editing" : ""}${tab === "teams" && !emptyPanel && editor === null ? " profile-team-panel-summary" : ""}`}
      >
        {!emptyPanel && tab === "requests" && (
          <div className="team-panel-heading">
            <h2>{en ? "Requests" : "Запити"}</h2>
          </div>
        )}
        {error && editor === null && (
          <p role="alert">
            {error}{" "}
            <button type="button" className="text-btn" disabled={busy} onClick={reload}>
              {en ? "Retry" : "Повторити"}
            </button>
          </p>
        )}
        {!data && !error && !preview && (
          <p role="status">
            {preview ? (en ? "Preview" : "Попередній перегляд") : en ? "Loading…" : "Завантаження…"}
          </p>
        )}
        {emptyPanel && <ProfileEmptyState kind={tab} en={en} />}
        {editorData &&
          tab === "teams" &&
          editor !== null &&
          (editor === "new" || editingTeam?.captain) && (
            <TeamEditor
              key={editor}
              data={editorData}
              team={
                editor === "new" ? undefined : editorData.teams.find((team) => team.id === editor)
              }
              previewUpload={preview ? previewUpload : undefined}
              en={en}
              busy={busy}
              saveError={error}
              toolbarTarget={toolbarTarget}
              onSave={act}
              onLeave={(teamId) => act({ action: "leave", id: teamId })}
              onDelete={(teamId) => act({ action: "delete", id: teamId })}
              onTransfer={(memberId, teamId) =>
                act({ action: "transfer-captain", id: teamId ?? editor, memberId })
              }
              onInvite={async (body) => {
                const ok = await act({ ...body, action: "invite-player" });
                return { ...lastResult.current, ok };
              }}
              onCancel={() => setEditor(null)}
            >
              {editingTeam ? renderTeamDetails(editingTeam) : null}
            </TeamEditor>
          )}
        {tab === "teams" && editingTeam && !editingTeam.captain && (
          <>
            <section className="profile-team-readonly">
              <h2>{editingTeam.name}</h2>
              {error && <p role="alert">{error}</p>}
              <TeamPlayerCards team={editingTeam} en={en} />
              {renderTeamDetails(editingTeam)}
            </section>
            {profileActions(
              <div className="profile-details-actions profile-team-view-actions">
                <button
                  type="button"
                  className="text-btn team-editor-secondary"
                  disabled={busy}
                  onClick={async () => {
                    if (await act({ action: "leave", id: editingTeam.id })) setEditor(null);
                  }}
                >
                  {en ? "Leave" : "Покинути"}
                </button>
                <button
                  type="button"
                  className="text-btn team-editor-secondary"
                  onClick={() => setEditor(null)}
                >
                  {en ? "Back to teams" : "\u0414\u043e \u043a\u043e\u043c\u0430\u043d\u0434"}
                </button>
              </div>,
              toolbarTarget,
            )}
          </>
        )}
        {data && tab === "teams" && editor === null && (
          <div className="profile-team-summaries">
            {data.teams.map((team) => (
              <TeamSummaryCard
                key={team.id}
                team={team}
                en={en}
                busy={busy}
                onOpen={() => setEditor(team.id)}
                onDelete={() => void act({ action: "delete", id: team.id })}
              />
            ))}
          </div>
        )}
        {data &&
          tab === "requests" &&
          (data.requests.length
            ? data.requests.map((request) => {
                const key = `${request.kind}-${request.id}-${request.rules.rulesHash}`;
                return (
                  <article className="profile-team-card" key={key}>
                    <header>
                      {request.logoUrl && (
                        <Image src={request.logoUrl} alt="" width={56} height={56} unoptimized />
                      )}
                      <div>
                        <h3>{request.teamName}</h3>
                        <p>
                          {request.kind === "team"
                            ? en
                              ? "Team invitation"
                              : "Запрошення в команду"
                            : `${en ? "Tournament" : "Турнір"}: ${request.eventName}`}
                        </p>
                      </div>
                    </header>
                    <p>
                      {request.player.firstName} «{request.player.nickname}»{" "}
                      {request.player.lastName} ·{" "}
                      {request.reserve
                        ? en
                          ? "Reserve"
                          : "Запасний"
                        : en
                          ? "Starter"
                          : "Основний"}
                    </p>
                    <p>{label(request.status)}</p>
                    {request.open && request.status === "pending" && (
                      <>
                        {request.kind === "event" ? (
                          <TournamentConsent
                            rules={request.rules}
                            en={en}
                            accepted={!!consents[key]}
                            locked={!!lockedConsents[key]}
                            disabled={busy || !request.canAccept}
                            onAccepted={(value) =>
                              setConsents((rows) => ({ ...rows, [key]: value }))
                            }
                            onLocked={(value) =>
                              setLockedConsents((rows) => ({ ...rows, [key]: value }))
                            }
                          />
                        ) : (
                          <label className="event-rules-consent">
                            <input
                              type="checkbox"
                              checked={!!consents[key]}
                              onChange={(event) => {
                                const checked = event.currentTarget.checked;
                                setConsents((rows) => ({ ...rows, [key]: checked }));
                              }}
                            />
                            <span>
                              {en
                                ? "I confirm my profile details and agree to join."
                                : "Підтверджую дані свого профілю та погоджуюся приєднатися."}
                            </span>
                          </label>
                        )}
                        {request.kind === "team" && data.membershipCount >= 4 && (
                          <p role="note">
                            {en
                              ? "You already belong to 4 teams. Leave one before accepting an invitation."
                              : "Ви вже перебуваєте в 4 командах. Покиньте одну з них, щоб прийняти запрошення."}
                          </p>
                        )}
                        {request.blockedTeam && (
                          <p role="note">
                            {en
                              ? "You already confirmed participation with another team"
                              : "Не можна прийняти: ви вже підтвердили участь у складі іншої команди"}
                            : {request.blockedTeam}.
                          </p>
                        )}
                        {!data.viewer.emailVerified && (
                          <p role="note">
                            {en
                              ? "To participate in events, verify your email address."
                              : "Для того, щоб приймати участь в подіях, необхідно підтвердити електронну пошту"}
                          </p>
                        )}
                        {request.kind === "event" &&
                          !request.canAccept &&
                          !request.blockedTeam &&
                          data.viewer.emailVerified && (
                            <p role="note">
                              {en
                                ? "Requirements changed. Ask the captain to send a new invitation."
                                : "Умови змінилися. Попросіть капітана надіслати нове запрошення."}
                            </p>
                          )}
                        <div className="team-card-actions">
                          <button
                            type="button"
                            className="text-btn"
                            disabled={busy}
                            onClick={() =>
                              void act({
                                id: request.id,
                                action: request.kind === "team" ? "team-decline" : "decline",
                              })
                            }
                          >
                            {en ? "Decline" : "Відхилити"}
                          </button>
                          <button
                            type="button"
                            className="primary-btn"
                            disabled={
                              busy ||
                              !consents[key] ||
                              !request.canAccept ||
                              (request.kind === "event" && !lockedConsents[key])
                            }
                            onClick={() =>
                              void act({
                                id: request.id,
                                action: request.kind === "team" ? "team-accept" : "accept",
                                acceptedRules: consents[key],
                                lockedConsent: lockedConsents[key],
                                rulesHash: request.rules.rulesHash,
                              })
                            }
                          >
                            {en ? "Accept" : "Прийняти"}
                          </button>
                        </div>
                      </>
                    )}
                  </article>
                );
              })
            : null)}
      </section>
      {tab === "teams" && editor === null && (
        <div className="profile-details-actions profile-team-list-actions">
          {(data?.membershipCount ?? 0) >= 4 && (
            <p role="note">
              {en
                ? "You already belong to 4 teams. Leave one before creating another team."
                : "Ви досягли ліміту участі в командах"}
            </p>
          )}
          {profileActions(
            <div className="profile-details-actions">
              <button
                type="button"
                className="account-primary"
                disabled={busy || !editorData || (data?.membershipCount ?? 0) >= 4}
                onClick={() => setEditor("new")}
              >
                {en ? "Create team" : "Створити команду"}
                <span>↗</span>
              </button>
            </div>,
            toolbarTarget,
          )}
        </div>
      )}
    </>
  );
}
