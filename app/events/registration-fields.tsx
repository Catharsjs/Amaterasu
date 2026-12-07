"use client";
import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";
import type { RegistrationPlayer } from "../../db/schema";
import { ImageCropper, imagePresets } from "../admin/image-crop";
import { loadCropImage, releaseCropImage } from "../admin/crop-source";

export function RegistrationImage({
  value,
  onChange,
  label,
  en,
  onBusy,
  preset = "portrait",
  required = false,
  showRequirement = true,
  compact = false,
  previewUpload,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  en: boolean;
  onBusy: (delta: number) => void;
  preset?: "logo" | "portrait";
  required?: boolean;
  showRequirement?: boolean;
  compact?: boolean;
  previewUpload?: (file: File) => Promise<string>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [cropImage, setCropImage] = useState<HTMLImageElement | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const loading = useRef<AbortController | null>(null);
  const dimensions = imagePresets[preset];
  useEffect(() => () => releaseCropImage(cropImage), [cropImage]);
  useEffect(() => () => loading.current?.abort(), []);
  async function pick(file: File) {
    if (loading.current) return;
    if (file.size > 10 * 1024 * 1024) {
      setError(en ? "Maximum file size: 10 MB." : "Максимальний розмір файлу — 10 МБ.");
      return;
    }
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setError(en ? "Choose PNG, JPG or WebP." : "Оберіть PNG, JPG або WebP.");
      return;
    }
    const controller = new AbortController();
    loading.current = controller;
    const source = URL.createObjectURL(file);
    setBusy(true);
    onBusy(1);
    setError("");
    try {
      const image = await loadCropImage(source, controller.signal);
      if (controller.signal.aborted) releaseCropImage(image);
      else setCropImage(image);
    } catch {
      URL.revokeObjectURL(source);
      if (!controller.signal.aborted)
        setError(en ? "Could not open the image." : "Не вдалося відкрити зображення.");
    } finally {
      loading.current = null;
      setBusy(false);
      onBusy(-1);
    }
  }
  async function upload(file: File) {
    setBusy(true);
    onBusy(1);
    setError("");
    try {
      if (previewUpload) {
        onChange(await previewUpload(file));
        return;
      }
      const response = await fetch("/api/profile/team-media", {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
        signal: AbortSignal.timeout(60000),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || (en ? "Upload failed." : "Не вдалося завантажити."));
      onChange(result.url);
    } finally {
      setBusy(false);
      onBusy(-1);
    }
  }
  return (
    <div className="registration-image-field">
      {!compact && preset !== "logo" && (
        <span>
          {label}{" "}
          {showRequirement && (
            <small
              className={required ? "registration-required" : undefined}
              aria-label={required ? (en ? "required" : "обов’язково") : undefined}
            >
              {required ? "*" : en ? "optional" : "необов’язково"}
            </small>
          )}
        </span>
      )}
      <div className={`registration-image-picker registration-image-picker-${preset}`}>
        <div
          className="registration-image-frame"
          style={value ? undefined : { aspectRatio: `${dimensions.width}/${dimensions.height}` }}
        >
          {value ? (
            <Image
              src={value}
              alt={label}
              width={dimensions.width}
              height={dimensions.height}
              unoptimized
            />
          ) : (
            <span className="registration-image-placeholder">
              <span>
                {label}
                {preset === "logo" && required && (
                  <small
                    className="registration-required"
                    aria-label={en ? "required" : "обов’язково"}
                  >
                    {" "}
                    *
                  </small>
                )}
              </span>
              <small>
                {dimensions.width} × {dimensions.height} px ({dimensions.ratio})
              </small>
            </span>
          )}
        </div>
        <button
          type="button"
          className="registration-pick-image"
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          {busy
            ? en
              ? "Uploading…"
              : "Завантаження…"
            : preset === "logo"
              ? en
                ? "Upload"
                : "Завантажити"
              : compact
                ? value
                  ? en
                    ? "Change"
                    : "Змінити"
                  : en
                    ? "Add photo"
                    : "Додати фото"
                : en
                  ? "Upload image"
                  : "Завантажити зображення"}
        </button>
        <input
          ref={input}
          hidden
          type="file"
          accept="image/png,image/jpeg,image/webp"
          aria-label={label}
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file && !busy) void pick(file);
          }}
        />
        {value && (
          <button
            className="registration-pick-image"
            type="button"
            disabled={busy}
            onClick={() => onChange("")}
          >
            {compact || preset === "logo"
              ? en
                ? "Remove"
                : "Прибрати"
              : en
                ? "Remove image"
                : "Прибрати зображення"}
          </button>
        )}
      </div>
      {!compact && <small>PNG, JPG, WebP · {en ? "up to 10 MB" : "до 10 МБ"}</small>}
      {error && <p role="alert">{error}</p>}
      {cropImage && (
        <ImageCropper
          image={cropImage}
          preset={preset}
          onApply={upload}
          onClose={() => setCropImage(null)}
        />
      )}
    </div>
  );
}

export function RegistrationFields({
  player,
  onChange,
  emailLocked = false,
  en,
  onBusy,
  required = true,
  previewUpload,
}: {
  player: RegistrationPlayer;
  onChange: (player: Partial<RegistrationPlayer>) => void;
  emailLocked?: boolean;
  en: boolean;
  onBusy: (delta: number) => void;
  required?: boolean;
  previewUpload?: (file: File) => Promise<string>;
}) {
  const id = useId();
  const fields = [
    ["firstName", en ? "First name" : "Ім’я", 30, "given-name"],
    ["nickname", en ? "Nickname" : "Нікнейм", 24, "nickname"],
    ["lastName", en ? "Last name" : "Прізвище", 30, "family-name"],
    ["email", en ? "Email" : "Електронна пошта", 254, "email"],
    ["discord", "Discord", 100, "off"],
    ["telegram", "Telegram", 100, "off"],
  ] as const;
  return (
    <>
      <div className="registration-player-fields">
        {fields.map(([key, label, maxLength, autoComplete]) => (
          <label key={key} htmlFor={`${id}-${key}`}>
            <span>
              {label} {required && <span aria-hidden="true">*</span>}
            </span>
            <input
              id={`${id}-${key}`}
              type={key === "email" ? "email" : "text"}
              required={required}
              minLength={key === "email" ? undefined : key === "nickname" ? 3 : 2}
              maxLength={maxLength}
              autoComplete={autoComplete}
              readOnly={emailLocked && key === "email"}
              value={player[key]}
              onChange={(event) => onChange({ [key]: event.target.value })}
            />
            {key === "email" && !emailLocked && (
              <small>
                {en
                  ? "The invitation will appear in the profile with this email."
                  : "Запит з’явиться в профілі з цією поштою."}
              </small>
            )}
          </label>
        ))}
      </div>
      <RegistrationImage
        previewUpload={previewUpload}
        label={en ? "Player photo" : "Фотографія гравця"}
        value={player.photoUrl}
        en={en}
        onBusy={onBusy}
        onChange={(photoUrl) => onChange({ photoUrl })}
      />
    </>
  );
}
