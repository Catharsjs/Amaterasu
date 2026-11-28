"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useAdminTranslation } from "./admin-i18n";
import type { ContentRecord } from "../lib/cms/config";
import { canonicalNewsUrl, type NewsImportData } from "../lib/cms/news-import-data";
import { newsVideoLink } from "../lib/cms/news-video-link";
import { NewsEmbeddedVideo } from "../news/news-embedded-video";
import { NewsVideo } from "../news/news-video";

export function NewsImport({
  recordId,
  records,
  disabled,
}: {
  recordId: number;
  records: ContentRecord[];
  disabled: boolean;
}) {
  const { t } = useAdminTranslation();
  const inputId = useId();
  const [url, setUrl] = useState("");
  const [metadata, setMetadata] = useState<NewsImportData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const duplicate =
    metadata &&
    records.find(
      (item) =>
        item.kind === "news" &&
        item.id !== recordId &&
        canonicalNewsUrl(String(item.data.sourceUrl || "")) === metadata.sourceUrl,
    );
  async function obtain() {
    if (request.current || disabled) return;
    const source = canonicalNewsUrl(url.trim());
    if (!source) {
      setError(t("Вкажіть HTTPS-посилання на новину."));
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError("");
    setMetadata(null);
    try {
      const response = await fetch("/api/admin/news/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: source }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(120000)]),
      });
      const result = await response.json().catch(() => ({ error: "Не вдалося отримати новину." }));
      if (!response.ok) throw new Error(result.error || "Не вдалося отримати новину.");
      if (controller.signal.aborted) return;
      const data = result.metadata as NewsImportData;
      if (
        !data ||
        typeof data.title !== "string" ||
        !Array.isArray(data.images) ||
        !Array.isArray(data.videos)
      )
        throw new Error("Не вдалося отримати новину.");
      setMetadata(data);
    } catch (reason) {
      if (!controller.signal.aborted)
        setError(
          t(
            reason instanceof Error &&
              !["TimeoutError", "AbortError", "TypeError"].includes(reason.name)
              ? reason.message
              : "Не вдалося отримати новину.",
          ),
        );
    } finally {
      if (!controller.signal.aborted) {
        request.current = null;
        setLoading(false);
      }
    }
  }
  function cancel() {
    request.current?.abort();
    request.current = null;
    setLoading(false);
  }
  return (
    <section className="cms-news-import" aria-label={t("Імпорт новини")}>
      <label className="cms-field" htmlFor={inputId}>
        <span>{t("Імпорт новини за посиланням")}</span>
      </label>
      <div className="cms-news-import-row">
        <input
          id={inputId}
          type="url"
          placeholder="https://…"
          maxLength={4096}
          value={url}
          disabled={disabled || loading}
          onChange={(event) => {
            setUrl(event.target.value);
            setError("");
            setMetadata(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              event.stopPropagation();
              void obtain();
            }
          }}
        />
        <button
          type="button"
          disabled={disabled || loading || !url.trim()}
          onClick={() => void obtain()}
        >
          {t(loading ? "Отримання…" : "Отримати дані")}
        </button>
        {loading && (
          <button type="button" onClick={cancel}>
            {t("Скасувати")}
          </button>
        )}
      </div>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      {metadata && (
        <div className="cms-news-import-preview">
          {metadata.translation === "automatic" && (
            <p className="cms-news-import-help" role="status">
              {t(
                "Новину автоматично перекладено українською. Перевірте переклад перед публікацією.",
              )}
            </p>
          )}
          {metadata.translation === "unavailable" && (
            <p className="cms-news-import-warning" role="status">
              {t(
                metadata.translationError === "not-configured"
                  ? "Автопереклад не налаштовано. Додайте DEEPL_API_KEY на сервері. Показано оригінал."
                  : "Не вдалося перекласти новину українською. Перевірте ключ і ліміт DeepL. Показано оригінал.",
              )}
            </p>
          )}
          {duplicate && (
            <p className="cms-news-import-warning" role="status">
              {t("Цю новину вже імпортовано.")}{" "}
              <Link href={"/admin/news/" + duplicate.id + "/edit"}>{t("Відкрити редактор")}</Link>
            </p>
          )}
          <p className="cms-news-import-help">
            {t("Скопіюйте потрібний вміст у редактор вручну.")}
          </p>
          {metadata.title && (
            <section className="cms-news-import-value">
              <h3>{t("Заголовок")}</h3>
              <p>{metadata.title}</p>
            </section>
          )}
          {metadata.description && (
            <section className="cms-news-import-value">
              <h3>{t("Короткий опис")}</h3>
              <p>{metadata.description}</p>
            </section>
          )}
          <section className="cms-news-import-value">
            <h3>{t("Текст новини")}</h3>
            {metadata.body ? (
              <pre>{metadata.body}</pre>
            ) : (
              <p className="cms-news-import-help">
                {t("Повний текст не знайдено у доступних даних сторінки.")}
              </p>
            )}
          </section>
          <section className="cms-news-import-value">
            <h3>{t("Джерело")}</h3>
            <p>{metadata.sourceName}</p>
            <a href={metadata.sourceUrl} target="_blank" rel="noreferrer">
              {metadata.sourceUrl}
            </a>
          </section>
          {(metadata.publishedAt || metadata.language) && (
            <div className="cms-news-import-origin">
              {metadata.publishedAt && (
                <span>
                  {t("Дата джерела:")}{" "}
                  {new Date(metadata.publishedAt).toLocaleDateString("uk-UA", {
                    timeZone: "Europe/Kyiv",
                  })}
                </span>
              )}
              {metadata.language && (
                <span>
                  {t("Мова джерела:")} {metadata.language}
                </span>
              )}
            </div>
          )}
          {!!metadata.images.length && (
            <section className="cms-news-import-value">
              <h3>{t("Зображення")}</h3>
              <div className="cms-news-import-images">
                {metadata.images.map((source, index) => (
                  <figure className="cms-news-import-media" key={source}>
                    <Image
                      src={source}
                      alt={t("Зображення") + " " + (index + 1)}
                      width={1200}
                      height={630}
                      unoptimized
                    />
                    <figcaption>
                      <a href={source} target="_blank" rel="noreferrer">
                        {source}
                      </a>
                    </figcaption>
                  </figure>
                ))}
              </div>
            </section>
          )}
          {!!metadata.videos.length && (
            <section className="cms-news-import-value">
              <h3>{t("Відео")}</h3>
              {metadata.videos.map((source) => (
                <figure className="cms-news-import-media" key={source}>
                  {newsVideoLink(source)?.embed ? (
                    <NewsEmbeddedVideo
                      src={source}
                      title={metadata.title || t("Відео")}
                      width={1280}
                      height={720}
                      allowSeeking
                    />
                  ) : (
                    <NewsVideo src={source} width={1280} height={720} allowSeeking />
                  )}
                  <figcaption>
                    <a href={source} target="_blank" rel="noreferrer">
                      {source}
                    </a>
                  </figcaption>
                </figure>
              ))}
            </section>
          )}
        </div>
      )}
    </section>
  );
}
