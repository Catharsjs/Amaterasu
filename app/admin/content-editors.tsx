"use client";
import { confirmAction } from "../confirmation";
import { profileLimits } from "../lib/auth-validation";
import { newsImageLimit } from "../lib/cms/news-media";
import { useAdminTranslation } from "./admin-i18n";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { imageSource, readRoster, type Member } from "../lib/cms/content-model";
import { ImageCropper, imagePresets, type ImagePreset } from "./image-crop";
import { validateSocialSvg } from "../lib/cms/social-svg";
import { ImageLinkDialog } from "./image-link-dialog";
import { loadCropImage, releaseCropImage } from "./crop-source";

export function PhotoPicker({
  label,
  value,
  onChange,
  preview,
  preset = "portrait",
  showFrameInfo = true,
  uploadLabel = "Завантажити зображення",
  onBusy,
  onNotice,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  preview: boolean;
  required?: boolean;
  preset?: ImagePreset;
  showFrameInfo?: boolean;
  uploadLabel?: string;
  onBusy: (value: boolean) => void;
  onNotice: (value: string) => void;
  note?: string;
}) {
  const { t } = useAdminTranslation();
  const [cropImage, setCropImage] = useState<HTMLImageElement | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [fileError, setFileError] = useState("");
  const [cropLoading, setCropLoading] = useState(false);
  const cropRequest = useRef<AbortController | null>(null);
  useEffect(() => () => releaseCropImage(cropImage), [cropImage]);
  useEffect(() => () => cropRequest.current?.abort(), []);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dimensions = imagePresets[preset];
  async function openCrop(source: string, parentSignal?: AbortSignal) {
    if (cropRequest.current) return;
    const controller = new AbortController();
    const signal = parentSignal
      ? AbortSignal.any([controller.signal, parentSignal])
      : controller.signal;
    cropRequest.current = controller;
    setCropLoading(true);
    setFileError("");
    try {
      const image = await loadCropImage(source, signal);
      if (signal.aborted) releaseCropImage(image);
      else setCropImage(image);
    } catch {
      if (!signal.aborted) {
        const message = t(
          "Не вдалося відкрити зображення для обрізання. Перевірте посилання та розмір файлу (до 10 МБ).",
        );
        setFileError(message);
        onNotice(message);
        if (parentSignal && !parentSignal.aborted) throw new Error(message);
      }
    } finally {
      if (!controller.signal.aborted) {
        cropRequest.current = null;
        setCropLoading(false);
      }
    }
  }
  async function pick(file: File) {
    setFileError("");
    const limit = preset === "social" ? 5 * 1024 * 1024 : newsImageLimit;
    if (file.size > limit) {
      const message = t(
        preset === "social"
          ? "Файл завеликий. Максимальний розмір — 5 МБ."
          : "Файл завеликий. Максимальний розмір — 10 МБ.",
      );
      setFileError(message);
      onNotice(message);
      return;
    }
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
      file.size > newsImageLimit
    ) {
      onNotice(t("Оберіть JPG, PNG або WebP до 10 МБ."));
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
      <div className={`cms-image-upload-shell cms-image-upload-${preset}`}>
        <div className="cms-image-frame-stage">
          <div
            className={`cms-selected-image cms-image-frame cms-selected-image-${preset}`}
            style={
              imageSource(value)
                ? undefined
                : { aspectRatio: `${dimensions.width} / ${dimensions.height}` }
            }
          >
            {imageSource(value) ? (
              <Image
                src={imageSource(value)}
                alt={t(label)}
                width={dimensions.width}
                height={dimensions.height}
                unoptimized
              />
            ) : showFrameInfo ? (
              <span className="cms-image-frame-ratio" aria-hidden="true">
                <span className="cms-image-frame-label">{t(label)}</span>
                <small>
                  {dimensions.width} × {dimensions.height} px ({dimensions.ratio})
                </small>
              </span>
            ) : null}
          </div>
        </div>
        <div className="cms-image-source-row cms-image-source-row-file">
          <div className="cms-image-buttons">
            <button
              className="cms-pick-file"
              type="button"
              disabled={cropLoading}
              onClick={() => fileInputRef.current?.click()}
            >
              {t(uploadLabel)}
            </button>
            <button
              className="cms-pick-file cms-add-image-link"
              type="button"
              disabled={cropLoading}
              onClick={() => setLinkOpen(true)}
            >
              {t("Додати зображення за посиланням")}
            </button>
            {value && (
              <button
                className="cms-pick-file cms-remove-image"
                type="button"
                disabled={cropLoading}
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
            disabled={cropLoading}
            accept={preset === "social" ? ".svg,image/svg+xml" : "image/jpeg,image/png,image/webp"}
            aria-label={t(`Вибрати файл: ${t(label)}`)}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void pick(file);
              event.target.value = "";
            }}
          />
        </div>
      </div>
      {fileError && (
        <p className="field-error" role="alert">
          {fileError}
        </p>
      )}
      {linkOpen && (
        <ImageLinkDialog
          value={value}
          svgOnly={preset === "social"}
          onAdd={async (url, signal) => {
            if (preset === "social") onChange(url);
            else await openCrop(url, signal);
            setFileError("");
            onNotice("");
          }}
          onClose={() => setLinkOpen(false)}
        />
      )}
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
  const { t, interfaceLanguage } = useAdminTranslation();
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
            onClick={async () => {
              if (
                await confirmAction(t("Прибрати учасника зі складу?"), {
                  en: interfaceLanguage === "en",
                })
              )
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
