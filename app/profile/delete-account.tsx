"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";

export function DeleteAccount({
  email,
  en,
  disabled = false,
}: {
  email: string;
  en: boolean;
  disabled?: boolean;
}) {
  const [step, setStep] = useState<"confirm" | "code" | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const operation = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const codeId = useId();
  const open = step !== null;

  useEffect(() => {
    const modal = dialog.current;
    if (!open || !modal) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    modal.showModal();
    cancel.current?.focus({ preventScroll: true });
    return () => {
      modal.close();
      document.body.style.overflow = overflow;
    };
  }, [open]);

  useEffect(() => {
    if (step === "code") input.current?.focus();
  }, [step]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (operation.current) return;
    const deleting = step === "code";
    if (deleting && !/^\d{6}$/.test(code)) {
      setError(
        en ? "Enter the six-digit code from the email." : "Введіть шестизначний код із листа.",
      );
      return;
    }
    operation.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/profile/delete", {
        method: deleting ? "DELETE" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmed: true, ...(deleting ? { code } : {}) }),
        signal: AbortSignal.timeout(45000),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || (en ? "Please try again." : "Спробуйте ще раз."));
      if (deleting) {
        // A full navigation discards authenticated page and header caches.
        window.location.replace("/");
        return;
      }
      setCode(result.devCode || "");
      setStep("code");
    } catch (failure) {
      setError(
        failure instanceof Error && failure.name !== "TimeoutError" && failure.name !== "TypeError"
          ? failure.message
          : en
            ? "Could not complete the request. Try again."
            : "Не вдалося виконати запит. Спробуйте ще раз.",
      );
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="profile-delete-actions">
      <button
        type="button"
        className="profile-delete-button"
        disabled={disabled}
        onClick={() => {
          setCode("");
          setError("");
          setStep("confirm");
        }}
      >
        {en ? "Delete account" : "Видалити акаунт"}
      </button>
      <dialog
        ref={dialog}
        className="profile-delete-dialog confirmation-dialog"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        onCancel={(event) => {
          event.preventDefault();
          if (!operation.current) setStep(null);
        }}
      >
        <form onSubmit={submit}>
          <h2 id={titleId}>{en ? "Delete account?" : "Видалити акаунт?"}</h2>
          <p id={descriptionId}>
            {step === "code"
              ? en
                ? `We sent a code to ${email}. It is valid for 15 minutes.`
                : `Код надіслано на ${email}. Він дійсний 15 хвилин.`
              : en
                ? "Are you sure you want to delete your account? This action cannot be undone."
                : "Ви дійсно хочете видалити акаунт? Цю дію неможливо скасувати."}
          </p>
          {step === "code" && (
            <label htmlFor={codeId}>
              {en ? "Email confirmation code" : "Код підтвердження з пошти"}
              <input
                ref={input}
                id={codeId}
                value={code}
                onChange={(event) => {
                  setCode(event.target.value.replace(/\D/g, "").slice(0, 6));
                  setError("");
                }}
                autoComplete="one-time-code"
                inputMode="numeric"
                maxLength={6}
                disabled={busy}
                aria-invalid={Boolean(error)}
              />
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="profile-delete-dialog-actions confirmation-actions">
            <button ref={cancel} type="button" disabled={busy} onClick={() => setStep(null)}>
              {en ? "Cancel" : "Скасувати"}
            </button>
            {step === "code" && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setStep("confirm");
                  setCode("");
                  setError("");
                }}
              >
                {en ? "New code" : "Новий код"}
              </button>
            )}
            <button type="submit" className="profile-delete-confirm" disabled={busy}>
              {busy
                ? en
                  ? "Please wait…"
                  : "Зачекайте…"
                : step === "code"
                  ? en
                    ? "Delete account"
                    : "Видалити акаунт"
                  : en
                    ? "Yes, send code"
                    : "Так, надіслати код"}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
