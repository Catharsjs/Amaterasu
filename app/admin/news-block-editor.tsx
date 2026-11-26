"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { useLanguage } from "../use-language";
import {
  newsMediaSource,
  newsImageTypes,
  newsVideoTypes,
  newsImageLimit,
  newsVideoLimit,
} from "../lib/cms/news-media";
import { NewsDescriptionEditor } from "./text-editor";
import {
  readNewsDocument,
  writeNewsDocument,
  validNewsImageSize,
  newsBlockTypes,
  type NewsBlock,
  type NewsBlockType,
} from "../lib/cms/news-blocks";

export function NewsBlockEditor({
  value,
  onChange,
  preview,
  disabled,
  onBusy,
}: {
  value: string;
  onChange: (value: string) => void;
  preview: boolean;
  disabled: boolean;
  onBusy: (busy: boolean) => void;
}) {
  const { lang } = useLanguage();
  const uk = lang === "uk";
  const [selectedType, setSelectedType] = useState<NewsBlockType | "">("");
  const [error, setError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const target = useRef("");
  const document = readNewsDocument(value);
  const labels: Record<NewsBlockType, string> = {
    image: uk ? "Зображення / відео" : "Image / video",
    "image-text-right": uk
      ? "Зображення / відео + текст справа"
      : "Image / video + text on the right",
    "image-text-left": uk ? "Зображення / відео + текст зліва" : "Image / video + text on the left",
    text: uk ? "Текст" : "Text",
  };
  const save = (blocks: NewsBlock[]) => onChange(writeNewsDocument({ ...document, blocks }));
  const change = (id: string, patch: Partial<NewsBlock>) =>
    save(document.blocks.map((block) => (block.id === id ? { ...block, ...patch } : block)));
  const add = (type: NewsBlockType) => {
    save([
      ...document.blocks,
      { id: crypto.randomUUID(), type, text: "", imageUrl: "", alt: "", width: 0, height: 0 },
    ]);
    setSelectedType("");
  };
  const move = (index: number, direction: number) => {
    const blocks = [...document.blocks];
    [blocks[index], blocks[index + direction]] = [blocks[index + direction], blocks[index]];
    save(blocks);
  };
  const upload = async (file: File) => {
    setError("");
    const video = newsVideoTypes.includes(file.type);
    const blockId = target.current;
    if (
      (!newsImageTypes.includes(file.type) && !video) ||
      file.size > (video ? newsVideoLimit : newsImageLimit)
    ) {
      setError(
        uk
          ? "Оберіть JPG, PNG або WebP до 5 МБ чи MP4 або WebM до 50 МБ."
          : "Choose JPG, PNG or WebP up to 5 MB, or MP4 or WebM up to 50 MB.",
      );
      return;
    }
    onBusy(true);
    let url = "";
    try {
      url = URL.createObjectURL(file);
      const size = await new Promise<{ width: number; height: number }>((resolve, reject) => {
        if (video) {
          const player = window.document.createElement("video");
          const cleanup = () => {
            player.onloadedmetadata = null;
            player.onerror = null;
            player.removeAttribute("src");
            player.load();
          };
          player.preload = "metadata";
          player.onloadedmetadata = () => {
            const dimensions = { width: player.videoWidth, height: player.videoHeight };
            cleanup();
            resolve(dimensions);
          };
          player.onerror = () => {
            cleanup();
            reject(new Error(uk ? "Не вдалося прочитати відео." : "Cannot read this video."));
          };
          player.src = url;
          return;
        }
        const image = new window.Image();
        image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
        image.onerror = () =>
          reject(new Error(uk ? "Не вдалося прочитати зображення." : "Cannot read this image."));
        image.src = url;
      });
      if (!validNewsImageSize(size.width, size.height))
        throw new Error(
          uk
            ? "Допустимі пропорції — від 1:3 до 3:1, розмір — від 64 до 8192 px, до 32 Мп."
            : "Use a ratio between 1:3 and 3:1, dimensions from 64 to 8192 px, up to 32 MP.",
        );
      let imageUrl: string;
      if (preview)
        imageUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () =>
            reject(new Error(uk ? "Не вдалося прочитати файл." : "Cannot read this file."));
          reader.readAsDataURL(file);
        });
      else {
        const body = new FormData();
        body.set("file", file);
        body.set("purpose", "news-block");
        const response = await fetch("/api/admin/media", { method: "POST", body });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        imageUrl = result.url;
      }
      change(blockId, { imageUrl, mediaType: video ? "video" : "image", ...size });
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : uk ? "Помилка завантаження." : "Upload failed.",
      );
    } finally {
      if (url) URL.revokeObjectURL(url);
      onBusy(false);
    }
  };
  return (
    <div className="cms-news-block-builder">
      <input
        ref={fileInput}
        type="file"
        hidden
        accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
        disabled={disabled}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void upload(file);
        }}
      />
      {document.blocks.map((block, index) => (
        <section className="cms-news-block" key={block.id}>
          <header>
            <span>
              {index + 1}. {labels[block.type]}
            </span>
            <div>
              <button
                type="button"
                disabled={disabled || index === 0}
                aria-label={uk ? "Перемістити вище" : "Move up"}
                onClick={() => move(index, -1)}
              >
                ↑
              </button>
              <button
                type="button"
                disabled={disabled || index === document.blocks.length - 1}
                aria-label={uk ? "Перемістити нижче" : "Move down"}
                onClick={() => move(index, 1)}
              >
                ↓
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => save(document.blocks.filter((item) => item.id !== block.id))}
              >
                {uk ? "Прибрати блок" : "Remove block"}
              </button>
            </div>
          </header>
          <div className={`cms-news-block-content cms-news-block-${block.type}`}>
            {block.type !== "text" && (
              <div className="cms-news-block-image">
                <div className="cms-news-block-upload">
                  <div className="cms-news-media-fields">
                    <label className="cms-field">
                      <span>{uk ? "Заголовок зображення/відео" : "Image/video title"}</span>
                      <input
                        type="text"
                        value={block.mediaTitle || ""}
                        maxLength={200}
                        disabled={disabled}
                        onChange={(event) => change(block.id, { mediaTitle: event.target.value })}
                      />
                    </label>
                    <label className="cms-field">
                      <span>{uk ? "Підпис зображення/відео" : "Image/video caption"}</span>
                      <input
                        type="text"
                        value={block.mediaCaption || ""}
                        maxLength={500}
                        disabled={disabled}
                        onChange={(event) => change(block.id, { mediaCaption: event.target.value })}
                      />
                    </label>
                  </div>
                  <div className="cms-image-frame-stage">
                    <div className="cms-selected-image cms-image-frame cms-news-block-image-frame">
                      {newsMediaSource(block.imageUrl, block.mediaType === "video", true) ? (
                        block.mediaType === "video" ? (
                          <video
                            src={block.imageUrl}
                            width={block.width || 800}
                            height={block.height || 450}
                            controls
                            playsInline
                            preload="metadata"
                            onError={() =>
                              setError(
                                uk ? "Не вдалося завантажити відео." : "Cannot load this video.",
                              )
                            }
                          />
                        ) : (
                          <Image
                            src={block.imageUrl}
                            alt={block.alt}
                            width={block.width || 800}
                            height={block.height || 600}
                            unoptimized
                            onLoad={(event) => {
                              const image = event.currentTarget;
                              if (validNewsImageSize(image.naturalWidth, image.naturalHeight)) {
                                if (
                                  block.width !== image.naturalWidth ||
                                  block.height !== image.naturalHeight
                                )
                                  change(block.id, {
                                    width: image.naturalWidth,
                                    height: image.naturalHeight,
                                  });
                                setError("");
                              } else {
                                setError(
                                  uk
                                    ? "Допустимі пропорції зображення — від 1:3 до 3:1."
                                    : "Allowed image ratios range from 1:3 to 3:1.",
                                );
                                if (block.width || block.height)
                                  change(block.id, { width: 0, height: 0 });
                              }
                            }}
                            onError={() => {
                              setError(
                                uk
                                  ? "Не вдалося завантажити зображення за посиланням."
                                  : "Cannot load the image from this URL.",
                              );
                              if (block.width || block.height)
                                change(block.id, { width: 0, height: 0 });
                            }}
                          />
                        )
                      ) : (
                        <span className="cms-image-frame-ratio" aria-hidden="true">
                          <span className="cms-image-frame-label">
                            {uk ? "Зображення / відео" : "Image / video"}
                          </span>
                          <small>64–8192 px (1:3 — 3:1)</small>
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="cms-news-block-image-source">
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        target.current = block.id;
                        fileInput.current?.click();
                      }}
                    >
                      {uk ? "Завантажити зображення / відео" : "Upload image / video"}
                    </button>
                    {block.mediaType === "video" && (
                      <label className="cms-check cms-news-video-seeking">
                        <input
                          type="checkbox"
                          checked={block.allowSeeking === true}
                          disabled={disabled}
                          onChange={(event) =>
                            change(block.id, { allowSeeking: event.target.checked })
                          }
                        />
                        <span>{uk ? "Дозволити перемотування" : "Allow seeking"}</span>
                      </label>
                    )}
                  </div>
                </div>
              </div>
            )}
            {block.type !== "image" && (
              <div className="cms-news-block-text">
                <NewsDescriptionEditor
                  label={uk ? "Текст блоку" : "Block text"}
                  value={block.text}
                  required
                  disabled={disabled}
                  onChange={(text) => change(block.id, { text })}
                />
              </div>
            )}
          </div>
        </section>
      ))}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <div className="cms-news-block-add">
        <select
          aria-label={uk ? "Тип блоку" : "Block type"}
          disabled={disabled || document.blocks.length >= 20}
          value={selectedType}
          onChange={(event) => setSelectedType(event.target.value as NewsBlockType | "")}
        >
          <option value="">{uk ? "Вибрати" : "Select"}</option>
          {newsBlockTypes.map((type) => (
            <option key={type} value={type}>
              {labels[type]}
            </option>
          ))}
        </select>
        <button
          className="cms-add-news-block"
          type="button"
          disabled={disabled || document.blocks.length >= 20 || !selectedType}
          onClick={() => {
            if (selectedType) add(selectedType);
          }}
        >
          + {uk ? "Додати блок" : "Add block"}
        </button>
      </div>
    </div>
  );
}
