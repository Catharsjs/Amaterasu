"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { useLanguage } from "../use-language";
import { imageSource } from "../lib/cms/content-model";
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
    image: uk ? "Зображення" : "Image",
    "image-text-right": uk ? "Зображення + текст справа" : "Image + text on the right",
    "image-text-left": uk ? "Зображення + текст зліва" : "Image + text on the left",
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
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size > 5 * 1024 * 1024
    ) {
      setError(uk ? "Оберіть JPG, PNG або WebP до 5 МБ." : "Choose a JPG, PNG or WebP up to 5 MB.");
      return;
    }
    onBusy(true);
    let url = "";
    try {
      url = URL.createObjectURL(file);
      const size = await new Promise<{ width: number; height: number }>((resolve, reject) => {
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
      change(target.current, { imageUrl, ...size });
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
        accept="image/jpeg,image/png,image/webp"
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
                <span className="cms-news-block-image-title">
                  {uk ? "Зображення" : "Image"} <b>*</b>
                </span>
                <p className="cms-news-block-image-note">
                  JPG / PNG / WebP · {uk ? "до 5 МБ" : "up to 5 MB"}
                </p>
                <div className="cms-image-frame-stage">
                  <div className="cms-selected-image cms-image-frame cms-news-block-image-frame">
                    {imageSource(block.imageUrl) ? (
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
                    ) : (
                      <svg
                        width="40"
                        height="40"
                        viewBox="0 0 32 32"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1"
                        aria-hidden="true"
                      >
                        <path d="M4 4h24v24H4zM4 23l8-8 6 6 4-4 6 6" />
                        <circle cx="21" cy="11" r="3" />
                      </svg>
                    )}
                  </div>
                </div>
                <div className="cms-news-block-image-source">
                  <input
                    type="url"
                    aria-label={uk ? "Посилання на зображення" : "Image URL"}
                    placeholder={
                      block.imageUrl.startsWith("data:")
                        ? uk
                          ? "Зображення завантажено"
                          : "Image uploaded"
                        : "https://"
                    }
                    value={block.imageUrl.startsWith("data:") ? "" : block.imageUrl}
                    disabled={disabled}
                    onChange={(event) => {
                      setError("");
                      change(block.id, {
                        imageUrl: event.target.value.trim(),
                        width: 0,
                        height: 0,
                      });
                    }}
                  />
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      target.current = block.id;
                      fileInput.current?.click();
                    }}
                  >
                    {uk ? "Завантажити" : "Upload"}
                  </button>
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
          <option value="" disabled>
            {uk ? "Оберіть тип блоку" : "Choose a block type"}
          </option>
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
