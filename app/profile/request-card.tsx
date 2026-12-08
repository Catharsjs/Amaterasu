"use client";
import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { lockDialogScroll } from "../admin/dialog-scroll-lock";
import type { ProfileTeamData } from "./team-panels";
import { TournamentConsent } from "./tournament-consent";
import "./request-card.css";

type Request = ProfileTeamData["requests"][number];
export function RequestCard({
  request,
  data,
  en,
  busy,
  status,
  onAction,
  error = "",
}: {
  request: Request;
  data: ProfileTeamData;
  en: boolean;
  busy: boolean;
  status: string;
  onAction: (body: Record<string, unknown>) => Promise<boolean>;
  error?: string;
}) {
  const [confirming, setConfirming] = useState(false);
  const pending = request.open && request.status === "pending";
  const reason = request.blockedTeam
    ? `${en ? "You already confirmed participation with another team" : "Ви вже підтвердили участь у складі іншої команди"}: ${request.blockedTeam}.`
    : request.kind === "team" && data.membershipCount >= 4
      ? en
        ? "You have reached the team membership limit."
        : "Ви досягли ліміту участі в командах"
      : request.kind === "event" && !data.viewer.emailVerified
        ? en
          ? "Verify your email address to participate in events."
          : "Для участі в подіях необхідно підтвердити електронну пошту."
        : !request.canAccept
          ? en
            ? "Requirements changed. Ask the captain for a new invitation."
            : "Умови змінилися. Попросіть капітана надіслати нове запрошення."
          : "";
  const decline = () =>
    onAction({ id: request.id, action: request.kind === "team" ? "team-decline" : "decline" });
  return (
    <>
      <article className="profile-request-card">
        <div className="profile-request-logo">
          {request.logoUrl ? (
            <Image src={request.logoUrl} alt="" fill unoptimized sizes="140px" />
          ) : (
            <span aria-hidden="true">◇</span>
          )}
        </div>
        <div className="profile-request-copy">
          <h3>{request.teamName}</h3>
          <p>
            {request.kind === "team"
              ? en
                ? "Team invitation"
                : "Запрошення в команду"
              : en
                ? "Event participation invitation"
                : "Запрошення до участі в події"}
          </p>
          {request.eventName && <p>{request.eventName}</p>}
          <p>
            {en ? "From the captain" : "Від капітана"}: {request.senderName || request.teamName}
          </p>
          <small>{status}</small>
          {pending && reason && <p role="note">{reason}</p>}
        </div>
        {pending && (
          <div className="profile-request-actions">
            <button
              type="button"
              className="primary-btn"
              disabled={busy || !request.canAccept}
              onClick={() => setConfirming(true)}
            >
              {en ? "Accept" : "Прийняти"}
            </button>
            <button
              type="button"
              className="text-btn"
              disabled={busy}
              onClick={() => void decline()}
            >
              {en ? "Decline" : "Відхилити"}
            </button>
          </div>
        )}
      </article>
      {confirming && pending && (
        <RequestConsentDialog
          request={request}
          en={en}
          busy={busy}
          error={error}
          onClose={() => setConfirming(false)}
          onAccept={() =>
            onAction({
              id: request.id,
              action: request.kind === "team" ? "team-accept" : "accept",
              acceptedRules: true,
              lockedConsent: true,
              rulesHash: request.rules.rulesHash,
            })
          }
          onDecline={decline}
        />
      )}
    </>
  );
}

function RequestConsentDialog({
  request,
  en,
  busy,
  onClose,
  onAccept,
  onDecline,
  error,
}: {
  request: Request;
  en: boolean;
  busy: boolean;
  onClose: () => void;
  onAccept: () => Promise<boolean>;
  onDecline: () => Promise<boolean>;
  error: string;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    sending = useRef(false),
    titleId = useId();
  const [accepted, setAccepted] = useState(false),
    [locked, setLocked] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const previous = document.activeElement;
    const dialog = ref.current;
    dialog?.showModal();
    const unlock = lockDialogScroll();
    return () => {
      dialog?.close();
      unlock();
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus({ preventScroll: true });
    };
  }, []);
  async function submit(accept: boolean) {
    if (sending.current || busy || (accept && (!accepted || (request.kind === "event" && !locked))))
      return;
    sending.current = true;
    setFailed(false);
    try {
      if (await (accept ? onAccept() : onDecline())) onClose();
      else setFailed(true);
    } finally {
      sending.current = false;
    }
  }
  return createPortal(
    <dialog
      ref={ref}
      className="confirmation-dialog request-consent-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <button
        type="button"
        className="request-consent-close"
        aria-label={en ? "Close" : "Закрити"}
        disabled={busy}
        onClick={onClose}
      >
        ×
      </button>
      <h2 id={titleId}>{request.teamName}</h2>
      {request.kind === "event" ? (
        <TournamentConsent
          rules={request.rules}
          en={en}
          accepted={accepted}
          locked={locked}
          onAccepted={setAccepted}
          onLocked={setLocked}
          disabled={busy}
        />
      ) : (
        <label className="event-rules-consent">
          <input
            type="checkbox"
            checked={accepted}
            disabled={busy}
            onChange={(event) => setAccepted(event.target.checked)}
          />
          <span>
            {en
              ? "I confirm my profile details and agree to join."
              : "Підтверджую дані свого профілю та погоджуюся приєднатися."}
          </span>
        </label>
      )}
      {failed && (
        <p role="alert">
          {error ||
            (en
              ? "Could not complete the action. Please try again."
              : "Не вдалося виконати дію. Спробуйте ще раз.")}
        </p>
      )}
      <div className="confirmation-actions">
        <button type="button" disabled={busy} onClick={() => void submit(false)}>
          {en ? "Decline" : "Відхилити"}
        </button>
        <button
          type="button"
          className="confirmation-primary"
          disabled={busy || !accepted || (request.kind === "event" && !locked)}
          onClick={() => void submit(true)}
        >
          {en ? "Confirm and accept" : "Підтвердити і прийняти"}
        </button>
      </div>
    </dialog>,
    document.body,
  );
}
