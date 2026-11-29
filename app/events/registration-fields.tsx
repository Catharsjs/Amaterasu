"use client";
import Image from "next/image";
import { useId, useState } from "react";
import type { RegistrationPlayer } from "../../db/schema";

export function RegistrationImage({
  value,
  onChange,
  label,
  en,
  onBusy,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  en: boolean;
  onBusy: (delta: number) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="registration-image-field">
      <span>
        {label} <small>{en ? "optional" : "необов’язково"}</small>
      </span>
      <div className="registration-image-row">
        {value && <Image src={value} alt={label} width={72} height={72} unoptimized />}
        <label className="registration-file-button">
          {busy ? (en ? "Uploading…" : "Завантаження…") : en ? "Choose image" : "Обрати зображення"}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={busy}
            onChange={async (event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file || busy) return;
              if (file.size > 10 * 1024 * 1024) {
                setError(en ? "Maximum file size: 10 MB." : "Максимальний розмір файлу — 10 МБ.");
                return;
              }
              setBusy(true);
              onBusy(1);
              setError("");
              try {
                const response = await fetch("/api/profile/team-media", {
                  method: "POST",
                  headers: { "Content-Type": file.type },
                  body: file,
                  signal: AbortSignal.timeout(60000),
                });
                const result = await response.json();
                if (!response.ok) throw new Error(result.error || "Upload failed");
                onChange(result.url);
              } catch (failure) {
                setError(
                  failure instanceof Error
                    ? failure.message
                    : en
                      ? "Upload failed."
                      : "Не вдалося завантажити.",
                );
              } finally {
                setBusy(false);
                onBusy(-1);
              }
            }}
          />
        </label>
        {value && (
          <button type="button" disabled={busy} onClick={() => onChange("")}>
            {en ? "Remove" : "Прибрати"}
          </button>
        )}
      </div>
      <small>PNG, JPG, WebP · {en ? "up to 10 MB" : "до 10 МБ"}</small>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
export function RegistrationFields({
  player,
  onChange,
  emailLocked = false,
  en,
  onBusy,
}: {
  player: RegistrationPlayer;
  onChange: (player: Partial<RegistrationPlayer>) => void;
  emailLocked?: boolean;
  en: boolean;
  onBusy: (delta: number) => void;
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
              {label} <span aria-hidden="true">*</span>
            </span>
            <input
              id={`${id}-${key}`}
              type={key === "email" ? "email" : "text"}
              required
              minLength={key === "email" ? undefined : key === "nickname" ? 3 : 2}
              maxLength={maxLength}
              autoComplete={autoComplete}
              readOnly={emailLocked && key === "email"}
              value={player[key]}
              onChange={(event) => onChange({ [key]: event.target.value })}
            />
            {key === "email" && (
              <small>
                {emailLocked
                  ? en
                    ? "Your verified account email."
                    : "Підтверджена пошта вашого акаунта."
                  : en
                    ? "The invitation will appear in the profile with this email."
                    : "Запит з’явиться в профілі з цією поштою."}
              </small>
            )}
          </label>
        ))}
      </div>
      <RegistrationImage
        label={en ? "Player photo" : "Фотографія гравця"}
        value={player.photoUrl}
        en={en}
        onBusy={onBusy}
        onChange={(photoUrl) => onChange({ photoUrl })}
      />
    </>
  );
}
