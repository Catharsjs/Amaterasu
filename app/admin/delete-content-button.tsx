"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { ContentRecord } from "../lib/cms/config";
import { useAdminTranslation } from "./admin-i18n";
import { deleteContentRecord } from "./delete-content";
import type { DraftWorkspace } from "./draft-session";

export function DeleteContentButton({
  record,
  name,
  preview,
  workspace,
  disabled = false,
  onDeleted,
  onBusyChange,
}: {
  record: ContentRecord;
  name: string;
  preview: boolean;
  workspace: DraftWorkspace;
  disabled?: boolean;
  onDeleted: (workspace: DraftWorkspace | undefined) => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const { t } = useAdminTranslation();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const operation = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const modal = dialog.current;
    if (!open || !modal) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // A native modal makes the whole background inert and traps keyboard focus.
    modal.showModal();
    cancel.current?.focus({ preventScroll: true });
    return () => {
      modal.close();
      document.body.style.overflow = overflow;
    };
  }, [open]);

  async function confirmDelete() {
    if (operation.current) return;
    operation.current = true;
    setBusy(true);
    onBusyChange?.(true);
    setError("");
    try {
      const next = await deleteContentRecord(record, preview, workspace);
      setOpen(false);
      onDeleted(next);
      window.dispatchEvent(new Event("amaterasu-preview-content"));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Не вдалося видалити запис.");
    } finally {
      operation.current = false;
      setBusy(false);
      onBusyChange?.(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="cms-delete cms-delete-trigger"
        disabled={disabled || busy}
        aria-label={`${t("Видалити")}: ${name}`}
        onClick={() => {
          setError("");
          setOpen(true);
        }}
      >
        {t("Видалити")}
      </button>
      <dialog
        ref={dialog}
        className="cms-delete-dialog"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        aria-modal="true"
        onCancel={(event) => {
          event.preventDefault();
          if (!operation.current) setOpen(false);
        }}
      >
        <h2 id={titleId}>{t("Видалити запис назавжди?")}</h2>
        <p className="cms-delete-name">{name}</p>
        <p id={descriptionId}>
          {t("Цю дію неможливо скасувати. Матеріал буде видалено із сайту.")}
        </p>
        {error && <p role="alert">{t(error)}</p>}
        <div className="cms-delete-dialog-actions">
          <button ref={cancel} type="button" disabled={busy} onClick={() => setOpen(false)}>
            {t("Скасувати")}
          </button>
          <button type="button" className="cms-primary" disabled={busy} onClick={confirmDelete}>
            {t(busy ? "Видалення…" : "Видалити")}
          </button>
        </div>
      </dialog>
    </>
  );
}
