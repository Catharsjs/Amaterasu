"use client";
import "./image-crop.css";
import { useAdminTranslation } from "./admin-i18n";
import { useEffect, useRef, useState } from "react";
import { partnerSliderSize } from "../lib/cms/partner-slider";
import { newsImageLimit } from "../lib/cms/news-media";
import Image from "next/image";
import {
  initialCrop,
  moveCrop,
  resizeCrop,
  scaleCrop,
  cropNeedsUpscale,
  fitImagePlane,
  type CropRect,
  type Corner,
} from "./crop-geometry";
import type { PointerEvent, KeyboardEvent } from "react";
import { lockDialogScroll } from "./dialog-scroll-lock";

export const imagePresets = {
  news: {
    width: 1200,
    height: 630,
    ratio: "40:21",
    label: "Обкладинка новини",
    transparent: false,
  },
  portrait: { width: 600, height: 750, ratio: "4:5", label: "Фото учасника", transparent: false },
  logo: {
    width: 600,
    height: 600,
    ratio: "1:1",
    label: "Логотип команди / гри",
    transparent: true,
  },
  social: { width: 256, height: 256, ratio: "1:1", label: "Логотип соцмережі", transparent: true },
  partner: { width: 600, height: 300, ratio: "2:1", label: "Логотип партнера", transparent: true },
  slider: {
    width: partnerSliderSize.sourceWidth,
    height: partnerSliderSize.sourceHeight,
    ratio: partnerSliderSize.ratio,
    label: "Логотип слайдера",
    transparent: true,
  },
  banner: { width: 1920, height: 720, ratio: "8:3", label: "Банер події", transparent: false },
  group: {
    width: 1800,
    height: 900,
    ratio: "6:3",
    label: "Спільне фото переможців",
    transparent: false,
  },
  content: {
    width: 1920,
    height: 1080,
    ratio: "16:9",
    label: "Зображення новини",
    transparent: false,
  },
};
export type ImagePreset = keyof typeof imagePresets;
export function cropArea(
  sourceWidth: number,
  sourceHeight: number,
  width: number,
  height: number,
  zoom: number,
  x: number,
  y: number,
) {
  const scale = Math.max(width / sourceWidth, height / sourceHeight) * zoom;
  const sw = width / scale,
    sh = height / scale;
  return { sx: ((sourceWidth - sw) * x) / 100, sy: ((sourceHeight - sh) * y) / 100, sw, sh };
}

export function ImageCropper({
  image,
  preset,
  onApply,
  onClose,
  outputSize,
}: {
  image: HTMLImageElement;
  preset: ImagePreset;
  onApply: (file: File) => Promise<void>;
  onClose: () => void;
  outputSize?: { width: number; height: number };
}) {
  const { t } = useAdminTranslation();
  const config = {
      ...imagePresets[preset],
      ...outputSize,
      ...(outputSize ? { ratio: `${outputSize.width}:${outputSize.height}` } : {}),
    },
    width = image.naturalWidth,
    height = image.naturalHeight;
  const dialogRef = useRef<HTMLDialogElement>(null),
    surfaceRef = useRef<HTMLDivElement>(null);
  const gesture = useRef<{
    id: number;
    startX: number;
    startY: number;
    rect: CropRect;
    corner?: Corner;
    scaleX: number;
    scaleY: number;
  } | null>(null);
  const [rect, setRect] = useState(() => initialCrop(width, height, config.width / config.height));
  const [surface, setSurface] = useState({ width: 0, height: 0 });
  const [applying, setApplying] = useState(false),
    [error, setError] = useState("");
  const lowQuality = cropNeedsUpscale(rect, config.width, config.height);
  useEffect(() => {
    dialogRef.current?.showModal();
    const unlock = lockDialogScroll();
    const stage = surfaceRef.current;
    const observer = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect;
      if (box)
        setSurface((previous) =>
          Math.abs(previous.width - box.width) < 0.5 && Math.abs(previous.height - box.height) < 0.5
            ? previous
            : { width: box.width, height: box.height },
        );
    });
    if (stage) observer.observe(stage);
    return () => {
      observer.disconnect();
      unlock();
    };
  }, []);
  const plane = fitImagePlane(width, height, surface.width, surface.height);
  const frameStyle = {
    left: `${(rect.x / width) * 100}%`,
    top: `${(rect.y / height) * 100}%`,
    width: `${(rect.width / width) * 100}%`,
    height: `${(rect.height / height) * 100}%`,
  };
  function start(event: PointerEvent<HTMLDivElement>, corner?: Corner) {
    if (applying || event.button !== 0 || gesture.current) return;
    const box = event.currentTarget.closest(".cms-crop-image-plane")?.getBoundingClientRect();
    if (!box?.width || !box.height) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      rect,
      corner,
      scaleX: width / box.width,
      scaleY: height / box.height,
    };
  }
  function drag(event: PointerEvent<HTMLDivElement>) {
    const current = gesture.current;
    if (!current || current.id !== event.pointerId) return;
    const dx = (event.clientX - current.startX) * current.scaleX,
      dy = (event.clientY - current.startY) * current.scaleY;
    setRect(
      current.corner
        ? resizeCrop(current.rect, current.corner, dx, dy, width, height)
        : moveCrop(current.rect, dx, dy, width, height),
    );
  }
  function stop(event: PointerEvent<HTMLDivElement>) {
    if (gesture.current?.id !== event.pointerId) return;
    gesture.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  }
  function keyboard(event: KeyboardEvent<HTMLDivElement>, corner?: Corner) {
    if (applying) return;
    const step = Math.max(width, height) * (event.shiftKey ? 0.02 : 0.002);
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    if (delta[event.key]) {
      event.preventDefault();
      event.stopPropagation();
      const [dx, dy] = delta[event.key];
      setRect((previous) =>
        corner
          ? resizeCrop(previous, corner, dx, dy, width, height)
          : moveCrop(previous, dx, dy, width, height),
      );
    } else if (!corner && ["+", "=", "-"].includes(event.key)) {
      event.preventDefault();
      setRect((previous) => scaleCrop(previous, event.key === "-" ? 0.9 : 1.1, width, height));
    }
  }
  async function apply() {
    if (applying) return;
    setApplying(true);
    setError("");
    try {
      const canvas = document.createElement("canvas");
      canvas.width = config.width;
      canvas.height = config.height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Не вдалося обробити зображення.");
      if (!config.transparent) {
        context.fillStyle = "#080505";
        context.fillRect(0, 0, config.width, config.height);
      }
      context.drawImage(
        image,
        rect.x,
        rect.y,
        rect.width,
        rect.height,
        0,
        0,
        config.width,
        config.height,
      );
      const type = config.transparent ? "image/png" : "image/jpeg";
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (value) =>
            value ? resolve(value) : reject(new Error("Не вдалося обрізати зображення.")),
          type,
          0.9,
        ),
      );
      if (blob.size > newsImageLimit)
        throw new Error(t("Файл завеликий. Максимальний розмір — 10 МБ."));
      await onApply(new File([blob], `${preset}.${config.transparent ? "png" : "jpg"}`, { type }));
      onClose();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Не вдалося обробити зображення.");
    } finally {
      setApplying(false);
    }
  }
  return (
    <dialog
      ref={dialogRef}
      className="cms-crop-dialog"
      aria-labelledby="crop-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!applying) onClose();
      }}
    >
      <div className="cms-crop-heading">
        <div>
          <p>{t("ОБРІЗАННЯ ЗОБРАЖЕННЯ")}</p>
          <h2 id="crop-title">{t(config.label)}</h2>
        </div>
        <button
          type="button"
          disabled={applying}
          onClick={onClose}
          aria-label={t("Закрити обрізання")}
        >
          ✕
        </button>
      </div>
      <div className="cms-crop-body">
        <p className="cms-crop-intro">
          <b>
            {config.width} × {config.height} px
          </b>
          <span>{config.ratio}</span>
          {t("Перетягніть рамку. Тягніть за кут, щоб змінити її розмір.")}
        </p>
        <div className="cms-crop-stage cms-crop-interactive-stage" ref={surfaceRef}>
          {plane.width > 0 && (
            <div
              className="cms-crop-image-plane"
              style={{ width: plane.width, height: plane.height }}
            >
              <Image
                src={image.src}
                alt={t("Оригінал зображення для обрізання")}
                width={width}
                height={height}
                unoptimized
                draggable={false}
              />
              <div className="cms-crop-mask" aria-hidden="true">
                <div style={frameStyle} />
              </div>
              <div
                className="cms-crop-selection"
                role="group"
                aria-label={t(
                  "Рамка обрізання. Стрілки переміщують рамку, плюс і мінус змінюють розмір.",
                )}
                tabIndex={applying ? -1 : 0}
                style={frameStyle}
                onPointerDown={(event) => start(event)}
                onPointerMove={drag}
                onPointerUp={stop}
                onPointerCancel={stop}
                onLostPointerCapture={() => {
                  gesture.current = null;
                }}
                onKeyDown={(event) => keyboard(event)}
              >
                <div className="cms-crop-grid" aria-hidden="true">
                  <i />
                  <i />
                  <b />
                  <b />
                </div>
                {(["nw", "ne", "sw", "se"] as const).map((corner, index) => (
                  <div
                    key={corner}
                    className={`cms-crop-handle cms-crop-handle-${corner}`}
                    role="button"
                    aria-label={t(`Змінити розмір рамки: кут ${index + 1}`)}
                    tabIndex={applying ? -1 : 0}
                    onPointerDown={(event) => start(event, corner)}
                    onPointerMove={drag}
                    onPointerUp={stop}
                    onPointerCancel={stop}
                    onKeyDown={(event) => keyboard(event, corner)}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="cms-crop-frame-tools">
          <span>
            {t("Вибрана область: ")}
            {Math.round(rect.width)} × {Math.round(rect.height)} px
          </span>
          <div>
            <button
              type="button"
              disabled={applying}
              aria-label={t("Зменшити рамку")}
              onClick={() => setRect((previous) => scaleCrop(previous, 0.9, width, height))}
            >
              −
            </button>
            <button
              type="button"
              disabled={applying}
              aria-label={t("Збільшити рамку")}
              onClick={() => setRect((previous) => scaleCrop(previous, 1.1, width, height))}
            >
              +
            </button>
            <button
              type="button"
              disabled={applying}
              onClick={() => setRect(initialCrop(width, height, config.width / config.height))}
            >
              {t("Скинути")}
            </button>
          </div>
        </div>
        <div className="cms-crop-quality-slot">
          <p
            className="cms-crop-warning"
            role="status"
            aria-hidden={!lowQuality}
            style={{ visibility: lowQuality ? "visible" : "hidden" }}
          >
            {t("Вибрана область менша за ")}
            {config.width} × {config.height}
            {t(
              " px. Після збереження вона буде збільшена, тому зображення може втратити чіткість. Збільште рамку або оберіть якісніший оригінал.",
            )}
          </p>
        </div>
        {error && <p role="alert">{t(error)}</p>}
      </div>
      <div className="cms-actions">
        <button
          type="button"
          className="cms-primary"
          disabled={applying}
          onClick={() => void apply()}
        >
          {applying ? t("Обробка…") : t("Зберегти обрізання")}
        </button>
        <button type="button" disabled={applying} onClick={onClose}>
          {t("Скасувати")}
        </button>
      </div>
    </dialog>
  );
}
