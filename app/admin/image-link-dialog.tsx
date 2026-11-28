"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useAdminTranslation } from "./admin-i18n";
import { readUploadDimensions } from "./news-upload";
import { lockDialogScroll } from "./dialog-scroll-lock";

export function externalImageUrl(value: string, svgOnly = false) {
  if (value.length > 4096) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    if (svgOnly && !/\.svg$/i.test(url.pathname)) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function ImageLinkDialog({
  value,
  svgOnly,
  onAdd,
  onClose,
}: {
  value: string;
  svgOnly: boolean;
  onAdd: (url: string, signal: AbortSignal) => void | Promise<void>;
  onClose: () => void;
}) {
  const { t } = useAdminTranslation();
  const [url, setUrl] = useState(value.startsWith("https://") ? value : "");
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const controller = useRef<AbortController | null>(null);
  const titleId = useId();
  useEffect(() => {
    dialog.current?.showModal();
    dialog.current?.querySelector<HTMLInputElement>("input")?.focus();
    const unlock = lockDialogScroll();
    return () => {
      controller.current?.abort();
      unlock();
    };
  }, []);
  function close() {
    controller.current?.abort();
    onClose();
  }
  async function add() {
    if (controller.current) return;
    const source = externalImageUrl(url, svgOnly);
    if (!source) {
      setError(
        t(svgOnly ? "Вкажіть HTTPS-посилання на SVG." : "Вкажіть HTTPS-посилання на зображення."),
      );
      return;
    }
    const request = new AbortController();
    controller.current = request;
    setChecking(true);
    setError("");
    try {
      const size = await readUploadDimensions(source, false, request.signal);
      if (request.signal.aborted) return;
      if (!size.width || !size.height) throw new Error();
      await onAdd(source, request.signal);
      if (request.signal.aborted) return;
      onClose();
    } catch {
      if (!request.signal.aborted)
        setError(t("Не вдалося завантажити зображення за цим посиланням."));
    } finally {
      if (!request.signal.aborted) {
        controller.current = null;
        setChecking(false);
      }
    }
  }
  return (
    <dialog
      ref={dialog}
      className="cms-crop-dialog cms-media-link-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div className="cms-crop-heading">
        <h2 id={titleId}>{t("Додати зображення за посиланням")}</h2>
        <button type="button" onClick={close} aria-label={t("Закрити")}>
          ✕
        </button>
      </div>
      <div className="cms-media-link-body">
        <label className="cms-field">
          <span>{t("Посилання на зображення")}</span>
          <input
            type="url"
            placeholder="https://…"
            maxLength={4096}
            autoFocus
            value={url}
            disabled={checking}
            onChange={(event) => {
              setUrl(event.target.value);
              setError("");
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void add();
              }
            }}
          />
        </label>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="cms-actions">
        <button
          type="button"
          className="cms-primary"
          disabled={checking}
          onClick={() => void add()}
        >
          {t(checking ? "Перевірка…" : "Додати")}
        </button>
        <button type="button" onClick={close}>
          {t("Скасувати")}
        </button>
      </div>
    </dialog>
  );
}
