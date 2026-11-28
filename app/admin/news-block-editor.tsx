"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  NewsUploadError,
  readUploadDimensions,
  readPreviewImage,
  uploadAndVerifyNewsMedia,
  type NewsUploadProgress,
} from "./news-upload";
import Image from "next/image";
import { NewsEmbeddedVideo } from "../news/news-embedded-video";
import { newsVideoLink, newsExternalMediaLink } from "../lib/cms/news-video-link";
import { useLanguage } from "../use-language";
import {
  newsMediaSource,
  newsImageTypes,
  newsVideoTypes,
  newsImageLimit,
  newsVideoLimit,
  newsVideoPlaybackUrl,
} from "../lib/cms/news-media";
import { NewsDescriptionEditor } from "./text-editor";
import { ImageCropper } from "./image-crop";
import { loadCropImage, releaseCropImage } from "./crop-source";
import { lockDialogScroll } from "./dialog-scroll-lock";
import {
  readNewsDocument,
  writeNewsDocument,
  validNewsImageSize,
  validNewsMediaSize,
  validNewsVideoSize,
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
  const [linkTarget, setLinkTarget] = useState<string | null>(null);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkError, setLinkError] = useState("");
  const linkDialog = useRef<HTMLDialogElement>(null);
  const linkTitleId = useId();
  useEffect(() => {
    if (!linkTarget) return;
    linkDialog.current?.showModal();
    linkDialog.current?.querySelector<HTMLInputElement>("input")?.focus();
    const unlock = lockDialogScroll();
    return () => {
      unlock();
    };
  }, [linkTarget]);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [localPreviews, setLocalPreviews] = useState<
    Record<string, { url: string; mediaType: "image" | "video" }>
  >({});
  const [uploadProgress, setUploadProgress] = useState<NewsUploadProgress | null>(null);
  const [crop, setCrop] = useState<{ id: string; image: HTMLImageElement } | null>(null);
  const [cropLoadingId, setCropLoadingId] = useState<string | null>(null);
  const cropRequest = useRef<AbortController | null>(null);
  useEffect(() => () => releaseCropImage(crop?.image || null), [crop]);
  useEffect(() => () => cropRequest.current?.abort(), []);
  const previewUrls = useRef(new Set<string>());
  const uploadController = useRef<AbortController | null>(null);
  const latestValue = useRef(value);
  const latestOnChange = useRef(onChange);
  useEffect(() => {
    latestValue.current = value;
    latestOnChange.current = onChange;
  }, [value, onChange]);
  useEffect(() => {
    const active = new Set(Object.values(localPreviews).map((item) => item.url));
    previewUrls.current.forEach((url) => {
      if (!active.has(url)) {
        URL.revokeObjectURL(url);
        previewUrls.current.delete(url);
      }
    });
  }, [localPreviews]);
  useEffect(
    () => () => {
      uploadController.current?.abort();
      previewUrls.current.forEach((url) => URL.revokeObjectURL(url));
      previewUrls.current.clear();
    },
    [],
  );
  useEffect(() => {
    if (!uploadingId) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") uploadController.current?.abort();
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [uploadingId]);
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
  const clearLocalPreview = (id: string) =>
    setLocalPreviews((previous) => {
      const next = { ...previous };
      delete next[id];
      return next;
    });
  async function openImageCrop(id: string, source: string) {
    if (cropRequest.current || uploadController.current) return;
    const controller = new AbortController();
    cropRequest.current = controller;
    setCropLoadingId(id);
    setError("");
    try {
      const image = await loadCropImage(source, controller.signal);
      if (controller.signal.aborted) releaseCropImage(image);
      else {
        setCrop({ id, image });
        return true;
      }
    } catch {
      if (!controller.signal.aborted)
        setError(
          uk
            ? "Не вдалося відкрити зображення для обрізання. Перевірте посилання та розмір файлу (до 10 МБ)."
            : "Could not open the image for cropping. Check the URL and file size (up to 10 MB).",
        );
      if (!controller.signal.aborted)
        setLinkError(
          uk
            ? "Не вдалося відкрити зображення для обрізання."
            : "Could not open the image for cropping.",
        );
    } finally {
      if (!controller.signal.aborted) {
        cropRequest.current = null;
        setCropLoadingId(null);
      }
    }
  }
  const closeMediaLink = () => {
    cropRequest.current?.abort();
    cropRequest.current = null;
    setCropLoadingId(null);
    setLinkTarget(null);
  };
  const addMediaLink = async () => {
    if (!linkTarget || disabled || cropRequest.current) return;
    const link = newsExternalMediaLink(linkUrl);
    if (!link) {
      setLinkError(
        uk
          ? "Вкажіть HTTPS-посилання на YouTube або безпосередньо на фото (JPG, PNG, WebP, GIF, AVIF) чи відео (MP4, WebM)."
          : "Enter an HTTPS YouTube URL or a direct photo (JPG, PNG, WebP, GIF, AVIF) or video (MP4, WebM) URL.",
      );
      return;
    }
    if (link.mediaType === "image") {
      if (await openImageCrop(linkTarget, link.url)) setLinkTarget(null);
      return;
    }
    change(linkTarget, {
      imageUrl: link.url,
      mediaType: link.mediaType,
      width: link.mediaType === "video" ? 1280 : 0,
      height: link.mediaType === "video" ? 720 : 0,
      allowSeeking: link.mediaType === "video",
    });
    clearLocalPreview(linkTarget);
    setError("");
    setLinkTarget(null);
  };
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
    if (uploadController.current) return;
    setError("");
    const video = newsVideoTypes.includes(file.type);
    const blockId = target.current;
    if (file.size > (video ? newsVideoLimit : newsImageLimit)) {
      setError(
        uk
          ? `Файл завеликий. Максимальний розмір — ${video ? 50 : 10} МБ.`
          : `File is too large. Maximum size: ${video ? 50 : 10} MB.`,
      );
      return;
    }
    if (
      (!newsImageTypes.includes(file.type) && !video) ||
      file.size < 1 ||
      file.size > (video ? newsVideoLimit : newsImageLimit)
    ) {
      setError(
        uk
          ? "Оберіть JPG, PNG або WebP до 10 МБ чи MP4 або WebM до 50 МБ."
          : "Choose JPG, PNG or WebP up to 10 MB, or MP4 or WebM up to 50 MB.",
      );
      return;
    }
    onBusy(true);
    setUploadingId(blockId);
    setUploadProgress({ phase: "preparing", percent: null });
    const controller = new AbortController();
    uploadController.current = controller;
    let url = "";
    try {
      url = URL.createObjectURL(file);
      previewUrls.current.add(url);
      setLocalPreviews((previous) => ({
        ...previous,
        [blockId]: { url, mediaType: video ? "video" : "image" },
      }));
      const size = await readUploadDimensions(url, video, controller.signal);
      if (!validNewsMediaSize(size.width, size.height, video))
        throw new Error(
          uk
            ? video
              ? "Відео: від 1280×720 до 3840×2160 px або вертикальний відповідник. Пропорції — від 1:3 до 3:1."
              : "Фото: від 320 до 3840 px по кожній стороні. Пропорції — від 1:3 до 3:1."
            : video
              ? "Video: 1280×720 to 3840×2160 px, or portrait equivalent. Aspect ratio: 1:3 to 3:1."
              : "Photo: 320–3840 px per side. Aspect ratio: 1:3 to 3:1.",
        );
      let imageUrl: string;
      if (preview) imageUrl = video ? url : await readPreviewImage(file, controller.signal);
      else
        imageUrl = await uploadAndVerifyNewsMedia(file, size, controller.signal, setUploadProgress);
      if (controller.signal.aborted) throw new NewsUploadError("cancelled");
      const current = readNewsDocument(latestValue.current);
      if (!current.blocks.some((block) => block.id === blockId)) return;
      latestOnChange.current(
        writeNewsDocument({
          ...current,
          blocks: current.blocks.map((block) =>
            block.id === blockId
              ? {
                  ...block,
                  imageUrl,
                  mediaType: video ? "video" : "image",
                  allowSeeking: video ? (block.allowSeeking ?? true) : undefined,
                  ...size,
                }
              : block,
          ),
        }),
      );
      // Keep large preview videos as object URLs instead of serializing 65+ MB into drafts.
      if (preview && video) previewUrls.current.delete(url);
      if (!preview) clearLocalPreview(blockId);
      return true;
    } catch (reason) {
      clearLocalPreview(blockId);
      if (reason instanceof NewsUploadError) {
        const messages = {
          playback: uk
            ? "Файл передано, але серверна копія не відтворюється. Спробуйте завантажити його повторно."
            : "The file was transferred, but the stored copy cannot be played. Try uploading it again.",
          cancelled: uk
            ? "Завантаження скасовано. Можна вибрати файл повторно."
            : "Upload cancelled. You can choose the file again.",
          metadata: uk
            ? "Браузер не зміг прочитати файл. Для MP4 використайте відео H.264."
            : "The browser cannot read this file. Use H.264 video for MP4.",
          "metadata-timeout": uk
            ? "Не вдалося прочитати параметри файлу за 20 секунд. Спробуйте інший файл або MP4 із H.264."
            : "Could not read the file metadata in 20 seconds. Try another file or an H.264 MP4.",
          timeout: uk
            ? "Час завантаження вичерпано. Перевірте з’єднання й спробуйте ще раз."
            : "Upload timed out. Check your connection and try again.",
          network: uk
            ? "З’єднання перервано. Спробуйте завантажити файл ще раз."
            : "Connection interrupted. Try uploading the file again.",
          "too-large": uk
            ? `Файл завеликий. Максимальний розмір — ${video ? 50 : 10} МБ.`
            : `File is too large. Maximum size: ${video ? 50 : 10} MB.`,
          session: uk
            ? "Підтвердьте доступ на /security та повторіть завантаження."
            : "Verify access at /security and retry the upload.",
          rate: uk
            ? "Забагато завантажень. Спробуйте пізніше."
            : "Too many uploads. Try again later.",
          response: uk
            ? "Сервер не підтвердив збереження файлу. Повторіть завантаження."
            : "The server did not confirm saving the file. Try again.",
        };
        const message =
          reason.code === "response" && reason.message !== reason.code
            ? reason.message
            : messages[reason.code];
        setError(reason.status ? `${message} (HTTP ${reason.status})` : message);
      } else
        setError(
          reason instanceof Error
            ? reason.message
            : uk
              ? "Помилка завантаження."
              : "Upload failed.",
        );
    } finally {
      uploadController.current = null;
      setUploadingId(null);
      setUploadProgress(null);
      onBusy(false);
    }
  };
  return (
    <div className="cms-news-block-builder">
      {linkTarget && (
        <dialog
          ref={linkDialog}
          className="cms-crop-dialog cms-media-link-dialog"
          aria-labelledby={linkTitleId}
          onCancel={(event) => {
            event.preventDefault();
            closeMediaLink();
          }}
        >
          <div className="cms-crop-heading">
            <h2 id={linkTitleId}>
              {uk ? "Додати фото/відео за посиланням" : "Add photo/video from URL"}
            </h2>
            <button type="button" onClick={closeMediaLink} aria-label={uk ? "Закрити" : "Close"}>
              ✕
            </button>
          </div>
          <div className="cms-media-link-body">
            <label className="cms-field">
              <span>{uk ? "Посилання на фото/відео" : "Photo/video URL"}</span>
              <input
                type="url"
                placeholder="https://…"
                maxLength={4096}
                autoFocus
                disabled={disabled || !!cropLoadingId}
                value={linkUrl}
                onChange={(event) => {
                  setLinkUrl(event.target.value);
                  setLinkError("");
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addMediaLink();
                  }
                }}
              />
            </label>
            {linkError && (
              <p className="field-error" role="alert">
                {linkError}
              </p>
            )}
          </div>
          <div className="cms-actions">
            <button
              type="button"
              className="cms-primary"
              disabled={disabled || !!cropLoadingId}
              onClick={addMediaLink}
            >
              {cropLoadingId ? (uk ? "Перевірка…" : "Checking…") : uk ? "Додати" : "Add"}
            </button>
            <button type="button" onClick={closeMediaLink}>
              {uk ? "Скасувати" : "Cancel"}
            </button>
          </div>
        </dialog>
      )}

      {crop && (
        <ImageCropper
          image={crop.image}
          preset="content"
          outputSize={(() => {
            const ratio = Math.min(
              3,
              Math.max(1 / 3, crop.image.naturalWidth / crop.image.naturalHeight),
            );
            const long = Math.min(
              3840,
              Math.max(960, crop.image.naturalWidth, crop.image.naturalHeight),
            );
            return ratio >= 1
              ? { width: long, height: Math.round(long / ratio) }
              : { width: Math.round(long * ratio), height: long };
          })()}
          onApply={async (file) => {
            target.current = crop.id;
            if (!(await upload(file)))
              throw new Error(
                uk
                  ? "Не вдалося зберегти обрізане зображення."
                  : "Could not save the cropped image.",
              );
          }}
          onClose={() => setCrop(null)}
        />
      )}
      <input
        ref={fileInput}
        type="file"
        hidden
        accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
        disabled={disabled || Boolean(uploadingId) || Boolean(cropLoadingId)}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void upload(file);
        }}
      />
      {document.blocks.map((storedBlock, index) => {
        const local = localPreviews[storedBlock.id];
        const block = local
          ? {
              ...storedBlock,
              imageUrl: local.url,
              mediaType: local.mediaType,
              allowSeeking: storedBlock.allowSeeking ?? true,
            }
          : storedBlock;
        return (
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
                  onClick={() => {
                    if (uploadingId === block.id) uploadController.current?.abort();
                    clearLocalPreview(block.id);
                    save(document.blocks.filter((item) => item.id !== block.id));
                  }}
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
                          onChange={(event) =>
                            change(block.id, { mediaCaption: event.target.value })
                          }
                        />
                      </label>
                    </div>
                    <div className="cms-image-frame-stage">
                      {uploadingId === block.id && uploadProgress && (
                        <progress
                          className="cms-news-upload-progress"
                          max={100}
                          value={uploadProgress.percent ?? undefined}
                          aria-label={
                            uploadProgress.phase === "verifying"
                              ? uk
                                ? "Перевірка файлу на сервері"
                                : "Verifying the stored file"
                              : uk
                                ? "Завантаження файлу"
                                : "Uploading file"
                          }
                          aria-valuetext={
                            uploadProgress.percent === null
                              ? undefined
                              : `${uploadProgress.percent}%`
                          }
                        />
                      )}
                      <div className="cms-selected-image cms-image-frame cms-news-block-image-frame">
                        {newsMediaSource(block.imageUrl, block.mediaType === "video", true) ? (
                          block.mediaType === "video" && newsVideoLink(block.imageUrl)?.embed ? (
                            <NewsEmbeddedVideo
                              src={block.imageUrl}
                              title={block.mediaTitle || block.alt || "YouTube"}
                              width={block.width || 1280}
                              height={block.height || 720}
                              allowSeeking={block.allowSeeking !== false}
                            />
                          ) : block.mediaType === "video" ? (
                            <video
                              src={newsVideoPlaybackUrl(block.imageUrl)}
                              width={block.width || 800}
                              height={block.height || 450}
                              controls
                              playsInline
                              preload="metadata"
                              onLoadedMetadata={(event) => {
                                if (local) return;
                                const video = event.currentTarget;
                                if (
                                  validNewsVideoSize(video.videoWidth, video.videoHeight) &&
                                  (block.width !== video.videoWidth ||
                                    block.height !== video.videoHeight)
                                )
                                  change(block.id, {
                                    width: video.videoWidth,
                                    height: video.videoHeight,
                                  });
                                if (!validNewsVideoSize(video.videoWidth, video.videoHeight)) {
                                  setError(
                                    uk
                                      ? "Відео: від 1280×720 до 3840×2160 px або вертикальний відповідник. Пропорції — від 1:3 до 3:1."
                                      : "Video: 1280×720 to 3840×2160 px, or portrait equivalent. Aspect ratio: 1:3 to 3:1.",
                                  );
                                  if (block.width || block.height)
                                    change(block.id, { width: 0, height: 0 });
                                }
                              }}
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
                                if (local) return;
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
                                      ? "Фото: від 320 до 3840 px по кожній стороні. Пропорції — від 1:3 до 3:1."
                                      : "Photo: 320–3840 px per side. Aspect ratio: 1:3 to 3:1.",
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
                            <small>Фото від 320px</small>
                            <small>Відео від 720p</small>
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="cms-news-block-image-source">
                      <button
                        type="button"
                        disabled={disabled || Boolean(uploadingId) || Boolean(cropLoadingId)}
                        aria-busy={uploadingId === block.id}
                        onClick={() => {
                          target.current = block.id;
                          fileInput.current?.click();
                        }}
                      >
                        {uploadingId === block.id
                          ? uk
                            ? "Завантаження та перевірка…"
                            : "Uploading and verifying…"
                          : uk
                            ? "Завантажити зображення / відео"
                            : "Upload image / video"}
                      </button>
                      <button
                        type="button"
                        disabled={disabled || Boolean(uploadingId) || Boolean(cropLoadingId)}
                        onClick={() => {
                          setLinkUrl(/^https:\/\//.test(block.imageUrl) ? block.imageUrl : "");
                          setLinkError("");
                          setLinkTarget(block.id);
                        }}
                      >
                        {uk ? "Додати фото/відео за посиланням" : "Use photo/video URL"}
                      </button>
                      {block.mediaType === "video" && (
                        <div className="cms-news-video-mode">
                          <button
                            type="button"
                            role="switch"
                            className="cms-video-switch"
                            aria-label={
                              uk ? "Автовідтворення без звуку в циклі" : "Muted autoplay loop"
                            }
                            disabled={disabled}
                            aria-checked={
                              block.allowSeeking === false ||
                              (block.allowSeeking !== true && !newsVideoLink(block.imageUrl)?.embed)
                            }
                            onClick={() =>
                              change(block.id, {
                                allowSeeking:
                                  block.allowSeeking === false ||
                                  (block.allowSeeking !== true &&
                                    !newsVideoLink(block.imageUrl)?.embed),
                              })
                            }
                          >
                            <span className="cms-video-switch-track" aria-hidden="true">
                              <span />
                            </span>
                            <span className="cms-video-switch-copy">
                              <span>{uk ? "Автовідтворення в циклі" : "Autoplay loop"}</span>
                              <small>
                                {block.allowSeeking === false ||
                                (block.allowSeeking !== true &&
                                  !newsVideoLink(block.imageUrl)?.embed)
                                  ? uk
                                    ? "Без звуку, при прокручуванні"
                                    : "Muted, on scroll"
                                  : uk
                                    ? "Керування та перемотування"
                                    : "Playback controls and seeking"}
                              </small>
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                    {preview &&
                      block.mediaType === "video" &&
                      block.imageUrl.startsWith("blob:") && (
                        <small className="cms-field-hint">
                          {uk
                            ? "У тестовому режимі після перезавантаження сторінки відео потрібно вибрати повторно."
                            : "In preview mode, select the video again after reloading the page."}
                        </small>
                      )}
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
        );
      })}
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
