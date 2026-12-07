"use client";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { lockDialogScroll } from "../admin/dialog-scroll-lock";
import "../admin/image-crop.css";
export type InviteResult = {
  ok: boolean;
  id?: number;
  retryAt?: number;
  code?: string;
  error?: string;
};
export function TeamInviteDialog({
  initialEmail,
  viewerEmail,
  en,
  busy,
  onInvite,
  onClose,
}: {
  initialEmail: string;
  viewerEmail: string;
  en: boolean;
  busy: boolean;
  onInvite: (email: string) => Promise<InviteResult>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    sending = useRef(false),
    titleId = useId();
  const [email, setEmail] = useState(initialEmail),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [retryAt, setRetryAt] = useState(0),
    [now, setNow] = useState(Date.now());
  const key = (address: string) =>
    `team-invite:${viewerEmail.toLowerCase()}:${address.trim().toLowerCase()}`;
  function read(address: string): number[] {
    try {
      const value = JSON.parse(sessionStorage.getItem(key(address)) || "[]");
      return Array.isArray(value)
        ? value.filter(
            (time) => typeof time === "number" && time > Date.now() - 3600000 && time <= Date.now(),
          )
        : [];
    } catch {
      return [];
    }
  }
  useEffect(() => {
    dialog.current?.showModal();
    const unlock = lockDialogScroll();
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(timer);
      unlock();
    };
  }, []);
  const times = typeof window !== "undefined" ? read(email) : [];
  const seconds = Math.max(
    0,
    Math.ceil((Math.max(retryAt, (times.at(-1) || 0) + 60000) - now) / 1000),
  );
  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (busy || sending.current || seconds > 0) return;
    if (!event.currentTarget.reportValidity()) return;
    const address = email.trim().toLowerCase();
    if (read(address).length >= 3) {
      setError(
        en
          ? "The hourly invitation limit has been reached. Try later."
          : "Ліміт запрошень за годину вичерпано. Спробуйте пізніше.",
      );
      return;
    }
    sending.current = true;
    setError("");
    setNotice("");
    try {
      const result = await onInvite(address);
      if (!result.ok) {
        if (result.retryAt) {
          setRetryAt(result.retryAt);
          setNow(Date.now());
        }
        setError(
          result.code === "invitations"
            ? en
              ? "The hourly invitation limit has been reached. Try later."
              : "Ліміт запрошень за годину вичерпано. Спробуйте пізніше."
            : result.error ||
                (en ? "Could not send the invitation." : "Не вдалося надіслати запрошення."),
        );
        return;
      }
      const sent = Date.now();
      try {
        sessionStorage.setItem(key(address), JSON.stringify([...read(address), sent]));
      } catch {
        /* Server enforces the limits if storage is unavailable. */
      }
      setRetryAt(sent + 60000);
      setNow(sent);
      setNotice(en ? "Invitation sent." : "Запрошення надіслано.");
    } finally {
      sending.current = false;
    }
  }
  return createPortal(
    <dialog
      ref={dialog}
      className="cms-crop-dialog cms-media-link-dialog team-invite-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy && !sending.current) onClose();
      }}
    >
      <div className="cms-crop-heading">
        <h2 id={titleId}>{en ? "Invite player" : "Запросити гравця"}</h2>
        <button
          type="button"
          disabled={busy}
          onClick={onClose}
          aria-label={en ? "Close" : "Закрити"}
        >
          ✕
        </button>
      </div>
      <form onSubmit={invite}>
        <div className="cms-media-link-body">
          <label className="cms-field">
            <span>{en ? "Player email" : "Пошта гравця"}</span>
            <input
              type="email"
              required
              maxLength={254}
              autoFocus
              value={email}
              disabled={busy}
              placeholder="player@example.com"
              onChange={(event) => {
                setEmail(event.target.value);
                setError("");
                setNotice("");
                setRetryAt(0);
              }}
            />
          </label>
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
          {notice && <p role="status">{notice}</p>}
        </div>
        <div className="cms-actions">
          <button type="submit" className="cms-primary" disabled={busy || seconds > 0}>
            {busy
              ? en
                ? "Sending…"
                : "Надсилання…"
              : seconds > 0
                ? `${en ? "Invite" : "Запросити"} (${seconds} ${en ? "s" : "с"})`
                : en
                  ? "Invite"
                  : "Запросити"}
          </button>
          <button type="button" disabled={busy} onClick={onClose}>
            {en ? "Close" : "Закрити"}
          </button>
        </div>
      </form>
    </dialog>,
    document.body,
  );
}
