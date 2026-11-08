"use client";
import { profileLimits } from "../lib/auth-validation";
import { useAdminTranslation } from "./admin-i18n";
import Image from "next/image";
import { useRef, useState } from "react";
import { imageSource, readRoster, type Member } from "../lib/cms/content-model";
import { ImageCropper, imagePresets, type ImagePreset } from "./image-crop";
import { validateSocialSvg } from "../lib/cms/social-svg";

export function PhotoPicker({
  label,
  value,
  onChange,
  preview,
  required,
  preset = "portrait",
  onBusy,
  onNotice,
  note,
  fileButtonLabel,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  preview: boolean;
  required?: boolean;
  preset?: ImagePreset;
  onBusy: (value: boolean) => void;
  onNotice: (value: string) => void;
  note?: string;
  fileButtonLabel?: string;
}) {
  const { t } = useAdminTranslation();
  const [cropImage, setCropImage] = useState<HTMLImageElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dimensions = imagePresets[preset];
  const socialNote =
    preset === "social"
      ? t(
          "Лише SVG до 5 МБ. Прозорий фон, пропорції 1:1. На сайті логотип відображатиметься білим. Обрізання не потрібне.",
        )
      : "";
  const hasUploadedFile = value.startsWith("data:image/") || value.startsWith("/api/media/");
  async function openCrop(source: string) {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new globalThis.Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () =>
        reject(
          new Error(
            "Не вдалося відкрити зображення. Для зовнішнього URL завантажте файл з комп’ютера.",
          ),
        );
      img.src = source;
    });
    setCropImage(image);
  }
  async function pick(file: File) {
    if (preset === "social") {
      if (!/\.svg$/i.test(file.name) || file.size > 5 * 1024 * 1024) {
        onNotice(t("Оберіть SVG до 5 МБ."));
        return;
      }
      onBusy(true);
      try {
        const svg = validateSocialSvg(await file.text());
        await apply(new File([svg], "social.svg", { type: "image/svg+xml" }));
      } catch (error) {
        onNotice(error instanceof Error ? error.message : t("Не вдалося відкрити файл."));
      } finally {
        onBusy(false);
      }
      return;
    }
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size > 5 * 1024 * 1024
    ) {
      onNotice("Оберіть JPG, PNG або WebP до 5 МБ.");
      return;
    }
    onBusy(true);
    try {
      const url = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("Не вдалося прочитати фото."));
        reader.readAsDataURL(file);
      });
      await openCrop(url);
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "Не вдалося відкрити файл.");
    } finally {
      onBusy(false);
    }
  }
  async function apply(file: File) {
    onBusy(true);
    try {
      if (preview) {
        const url = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error("Не вдалося прочитати фото."));
          reader.readAsDataURL(file);
        });
        onChange(url);
        onNotice("");
      } else {
        const form = new FormData();
        form.set("file", file);
        if (preset === "social") form.set("purpose", "social");
        const response = await fetch("/api/admin/media", { method: "POST", body: form });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        onChange(data.url);
        onNotice("Фото завантажено. Збережіть матеріал.");
      }
    } finally {
      onBusy(false);
    }
  }
  return (
    <div className="cms-photo-picker cms-field-wide" role="group" aria-label={t(label)}>
      <h3 className="cms-photo-title">
        {t(label)}
        {required && <span> *</span>}
      </h3>
      <p className="cms-image-recommendation">
        <span>
          <b>
            {dimensions.width} × {dimensions.height} px
          </b>{" "}
          · {dimensions.ratio}
        </span>
        <span className="cms-image-format-note">
          {preset === "social" ? null : t("JPG / PNG / WebP до 5 МБ.")}
          {preset === "social"
            ? null
            : dimensions.transparent
              ? t(" Для логотипа рекомендований прозорий PNG.")
              : t(" Після вибору файлу налаштуйте обрізання.")}
          {socialNote && <> {socialNote}</>}
          {note && <> {note}</>}
        </span>
      </p>
      <div className="cms-image-frame-stage">
        <div
          className={`cms-selected-image cms-image-frame cms-selected-image-${preset}`}
          style={{ aspectRatio: `${dimensions.width} / ${dimensions.height}` }}
        >
          {imageSource(value) ? (
            <Image
              src={imageSource(value)}
              alt={t(label)}
              width={dimensions.width}
              height={dimensions.height}
              unoptimized
            />
          ) : (
            <span className="cms-image-frame-ratio" aria-hidden="true">
              {dimensions.ratio}
            </span>
          )}
        </div>
      </div>
      <div className={`cms-image-source-row${hasUploadedFile ? " cms-image-source-row-file" : ""}`}>
        {!hasUploadedFile && (
          <label className="cms-field">
            <input
              aria-label={t("Посилання на зображення")}
              value={value.startsWith("data:") ? "" : value}
              required={required && !value}
              placeholder={t("Посилання на зображення")}
              onChange={(event) => onChange(event.target.value)}
            />
          </label>
        )}
        <div className="cms-image-buttons">
          <button
            className="cms-pick-file"
            type="button"
            onClick={() => fileInputRef.current?.click()}
          >
            {value || cropImage
              ? t("Вибрати інше зображення")
              : fileButtonLabel || t("Вибрати файл")}
          </button>
          {value && (
            <button
              className="cms-pick-file cms-remove-image"
              type="button"
              onClick={() => onChange("")}
            >
              {t("Прибрати зображення")}
            </button>
          )}
        </div>
        <input
          ref={fileInputRef}
          hidden
          type="file"
          accept={preset === "social" ? ".svg,image/svg+xml" : "image/jpeg,image/png,image/webp"}
          aria-label={t(`Вибрати файл: ${t(label)}`)}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void pick(file);
            event.target.value = "";
          }}
        />
      </div>
      {cropImage && (
        <ImageCropper
          image={cropImage}
          preset={preset}
          onApply={apply}
          onClose={() => setCropImage(null)}
        />
      )}
    </div>
  );
}

export function RosterEditor({
  value,
  onChange,
  language,
  preview,
  onBusy,
  onNotice,
}: {
  value: string;
  onChange: (value: string) => void;
  language: "uk" | "en";
  preview: boolean;
  onBusy: (value: boolean) => void;
  onNotice: (value: string) => void;
}) {
  const { t } = useAdminTranslation();
  const members = readRoster(value);
  function update(id: string, key: keyof Member, text: string) {
    onChange(
      JSON.stringify(
        members.map((member) => (member.id === id ? { ...member, [key]: text } : member)),
      ),
    );
  }
  function add() {
    onChange(
      JSON.stringify([
        ...members,
        {
          id: crypto.randomUUID(),
          firstName: "",
          nickname: "",
          lastName: "",
          roleUk: "",
          roleEn: "",
          imageUrl: "",
          bioUk: "",
          bioEn: "",
        },
      ]),
    );
  }
  return (
    <div className="cms-roster cms-field-wide">
      <div className="cms-roster-heading">
        <div>
          <h2>{t("Учасники команди")}</h2>
          <p>
            {t(
              "Окремий склад для цього турніру. Ім’я, посада, фото та біографія кожного учасника.",
            )}
          </p>
        </div>
        <button type="button" onClick={add} disabled={members.length >= 30}>
          {t("+ Додати учасника")}
        </button>
      </div>
      {!members.length && (
        <p>{t("Додайте учасників команди — кожного можна налаштувати окремо.")}</p>
      )}
      {members.map((member, index) => (
        <details key={member.id} open className="cms-roster-member">
          <summary>
            {String(index + 1).padStart(2, "0")} /{" "}
            {member.nickname ||
              [member.firstName, member.lastName].filter(Boolean).join(" ") ||
              t("Новий учасник")}
          </summary>
          <div className="cms-form-grid">
            {(
              [
                ["firstName", t("Ім’я")],
                ["nickname", t("Нікнейм")],
                ["lastName", t("Прізвище")],
                [language === "uk" ? "roleUk" : "roleEn", t("Посада")],
              ] as const
            ).map(([key, label]) => (
              <label className="cms-field" key={key}>
                <span>
                  {t(label)}
                  {key !== "nickname" && (language === "uk" || key !== "roleEn") ? " *" : ""}
                </span>
                <input
                  value={member[key] || ""}
                  required={key === "firstName" || key === "lastName" || key === "roleUk"}
                  maxLength={profileLimits[key as keyof typeof profileLimits] || 200}
                  onChange={(event) => update(member.id, key, event.target.value)}
                />
              </label>
            ))}
            <PhotoPicker
              label={t("Фотографія")}
              value={member.imageUrl || ""}
              onChange={(url) => update(member.id, "imageUrl", url)}
              preview={preview}
              onBusy={onBusy}
              onNotice={onNotice}
            />
            <label className="cms-field cms-field-wide">
              <span>
                {t("Біографія (")}
                {language === "uk" ? "UA" : "EN"})
              </span>
              <textarea
                rows={4}
                value={member[language === "uk" ? "bioUk" : "bioEn"] || ""}
                maxLength={10000}
                onChange={(event) =>
                  update(member.id, language === "uk" ? "bioUk" : "bioEn", event.target.value)
                }
                placeholder={t(
                  "Якщо залишити порожньою, на сторінці буде повідомлення, що про гравця поки нічого невідомо.",
                )}
              />
            </label>
          </div>
          <button
            className="cms-roster-remove"
            type="button"
            onClick={() => {
              if (window.confirm(t("Прибрати учасника зі складу?")))
                onChange(JSON.stringify(members.filter((row) => row.id !== member.id)));
            }}
          >
            {t("Прибрати учасника")}
          </button>
        </details>
      ))}
    </div>
  );
}
