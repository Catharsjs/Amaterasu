"use client";
import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { EffectiveRole } from "../lib/access";
import type { ContentRecord } from "../lib/cms/config";
import { sliderLayoutKind } from "../lib/cms/partner-slider-layout";
import { socialDefaults } from "../lib/cms/social-defaults";
import { AdminSidebar } from "./admin-sidebar";
import { useAdminTranslation } from "./admin-i18n";
import AdminClient from "./admin-client";
import { PartnerSliderEditor } from "./partner-slider-editor";
import { useDraftSession } from "./draft-session";
import type { EditorActions } from "./editor-actions";
import { adminPath, type AdminRoute } from "./routes";
import { DeleteContentButton } from "./delete-content-button";
import { AdminSearch } from "./admin-search";
import { AdminLoadingContent } from "./loading-content";
import { useEditorToolbar } from "./use-editor-toolbar";
import type { DraftWorkspace } from "./draft-session";
export default function AdvertisingClient({
  role,
  preview = false,
  route,
}: {
  role: EffectiveRole;
  preview?: boolean;
  route: AdminRoute;
}) {
  const { t } = useAdminTranslation(),
    router = useRouter(),
    { workspace, setWorkspace, ready } = useDraftSession();
  const [records, setRecords] = useState<ContentRecord[]>(preview ? socialDefaults : []),
    [loaded, setLoaded] = useState(preview),
    [notice, setNotice] = useState("");
  const sliderActions = useRef<EditorActions>(null),
    socialActions = useRef<EditorActions>(null),
    saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [activeTab, setActiveTab] = useState("slider");
  const toolbar = useRef<HTMLDivElement>(null),
    editorContent = useRef<HTMLDivElement>(null);
  useEditorToolbar(
    toolbar,
    editorContent,
    ready && loaded && route.mode !== "list",
    `${route.mode}:${route.id ?? "new"}:${activeTab}`,
  );
  async function saveAll(publication?: boolean) {
    if (activeTab === "socials" && publication !== undefined) {
      if (saving.current || !socialActions.current || socialActions.current.busy) return;
      saving.current = true;
      setBusy(true);
      try {
        await socialActions.current.save(undefined, publication);
      } finally {
        saving.current = false;
        setBusy(false);
      }
      return;
    }
    if (
      saving.current ||
      !sliderActions.current ||
      sliderActions.current.busy ||
      !socialActions.current ||
      socialActions.current.busy
    )
      return;
    const visibilityOnly = publication !== undefined && Boolean(sliderSaved);
    const sliderValid = visibilityOnly || sliderActions.current.validate(),
      socialValid = visibilityOnly || (socialActions.current?.validate() ?? true);
    if (!sliderValid || !socialValid) {
      setActiveTab(!sliderValid ? "slider" : "socials");
      return;
    }
    saving.current = true;
    setBusy(true);
    try {
      const social = visibilityOnly ? undefined : await socialActions.current?.save();
      if (social && !social.ok) return;
      const slider = await sliderActions.current.save(social?.workspace, publication);
      if (slider.ok && publication === undefined)
        router.push(adminPath("advertising"), { scroll: false });
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  function cancelAll() {
    if (saving.current) return;
    socialActions.current?.cancel();
    sliderActions.current?.cancel();
    router.push(adminPath("advertising"), { scroll: false });
  }
  useEffect(() => {
    if (preview) return;
    const controller = new AbortController();
    fetch("/api/admin/content", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        return data;
      })
      .then((data) => {
        setRecords(data.records);
        setLoaded(true);
      })
      .catch((error) => {
        if (error.name !== "AbortError") setNotice(error.message);
      });
    return () => controller.abort();
  }, [preview]);
  const saved = preview ? workspace.savedRecords || [] : [];
  const available = [
    ...records.filter((row) => !saved.some((item) => item.id === row.id && item.kind === row.kind)),
    ...saved,
  ];
  const sliderDraft = workspace.drafts["partner-slider:new"],
    sliderSaved = available.find((row) => row.kind === sliderLayoutKind);
  const entries = available.filter((row) => row.kind === sliderLayoutKind),
    editing = route.mode !== "list";
  const filteredEntries = entries.filter((row) =>
    `${t("Слайдер хедера")} ${row.id} ${Object.values(row.data).join(" ")}`
      .toLocaleLowerCase()
      .includes(query.trim().toLocaleLowerCase()),
  );
  const missing = route.mode === "edit" && loaded && !entries.some((row) => row.id === route.id);
  const editingEntry =
    route.mode === "edit" ? entries.find((row) => row.id === route.id) : undefined;
  const published =
    activeTab === "socials"
      ? available.some(
          (row) => row.kind === "settings" && row.data.name !== "Contact" && row.visible,
        )
      : (sliderDraft || editingEntry || sliderSaved)?.data.publish === true;
  function handleDeleted(row: ContentRecord, next: DraftWorkspace | undefined) {
    if (next) setWorkspace(next);
    setRecords((previous) =>
      previous.filter((item) => item.id !== row.id || item.kind !== row.kind),
    );
    setNotice("Запис видалено.");
    router.push(adminPath("advertising"), { scroll: false });
  }
  return (
    <>
      <main className="cms">
        <div className="cms-layout">
          <AdminSidebar section="advertising" role={role} />
          <section className="cms-workspace">
            <div className="cms-section-heading">
              <div>
                <div className="cms-section-title">
                  <span
                    className="cms-heading-mark"
                    aria-hidden="true"
                    style={{
                      maskImage: "url(/icons/geometric/feed.svg)",
                      WebkitMaskImage: "url(/icons/geometric/feed.svg)",
                    }}
                  />
                  <h1>{t("Реклама")}</h1>
                </div>
              </div>
            </div>
            {notice && (
              <p className="cms-notice" role="alert">
                {t(notice)}
              </p>
            )}
            <div className="cms-list-heading cms-section-controls">
              <p className="cms-section-note">
                {t("Керуйте зображеннями, посиланнями та слотами рекламного слайдера.")}
              </p>
              {!editing && (
                <button
                  type="button"
                  className="cms-primary"
                  disabled={!ready || !loaded}
                  onClick={() => router.push(adminPath("advertising", "new"), { scroll: false })}
                >
                  <span className="cms-add-plus" aria-hidden="true">
                    +
                  </span>
                  {t("Додати рекламу")}
                </button>
              )}
              {!editing && (
                <div className="cms-admin-search-row">
                  <AdminSearch value={query} onChange={setQuery} label={t("Пошук реклами")} />
                </div>
              )}
            </div>
            <div className="cms-content-start">
              {!ready || !loaded ? (
                <AdminLoadingContent />
              ) : missing ? (
                <div className="cms-empty">
                  <h2>{t("Матеріал не знайдено")}</h2>
                  <Link href={adminPath("advertising")}>{t("До списку")}</Link>
                </div>
              ) : editing ? (
                <>
                  <div ref={toolbar} className="cms-event-editor-toolbar">
                    <div
                      className="cms-event-editor-tabs"
                      role="tablist"
                      aria-label={t("Реклама")}
                      onKeyDown={(event) => {
                        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
                        event.preventDefault();
                        const next =
                          event.key === "Home"
                            ? "slider"
                            : event.key === "End"
                              ? "socials"
                              : activeTab === "slider"
                                ? "socials"
                                : "slider";
                        if (!busy) {
                          setActiveTab(next);
                          event.currentTarget
                            .querySelector<HTMLButtonElement>(`#advertising-tab-${next}`)
                            ?.focus();
                        }
                      }}
                    >
                      {[
                        ["slider", t("Слайдер")],
                        ["socials", t("Соцмережі")],
                      ].map(([key, label]) => (
                        <button
                          type="button"
                          role="tab"
                          key={key}
                          id={`advertising-tab-${key}`}
                          aria-controls={`advertising-panel-${key}`}
                          aria-selected={activeTab === key}
                          tabIndex={activeTab === key ? 0 : -1}
                          disabled={busy}
                          onClick={() => setActiveTab(key)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <div className="cms-actions cms-advertising-actions">
                      <button
                        type="button"
                        className="cms-primary"
                        disabled={busy}
                        onClick={() => void saveAll()}
                      >
                        {t(busy ? "Збереження…" : "Зберегти")}
                      </button>
                      {editingEntry && (
                        <DeleteContentButton
                          record={editingEntry}
                          name={t("Слайдер хедера")}
                          preview={preview}
                          workspace={workspace}
                          disabled={busy}
                          onBusyChange={setBusy}
                          onDeleted={(next) => handleDeleted(editingEntry, next)}
                        />
                      )}
                      <button
                        type="button"
                        className="cms-primary cms-publication-toggle"
                        data-published={published}
                        disabled={busy}
                        onClick={() => void saveAll(!published)}
                      >
                        {t(published ? "Приховати" : "Опублікувати")}
                      </button>
                      <button type="button" disabled={busy} onClick={cancelAll}>
                        {t("Скасувати")}
                      </button>
                    </div>
                  </div>
                  <div ref={editorContent} className="cms-form-grid">
                    <div className="cms-advertising-editor-card cms-field-wide">
                      <div
                        className="cms-editor-tab-panel"
                        role="tabpanel"
                        id="advertising-panel-slider"
                        aria-labelledby="advertising-tab-slider"
                        hidden={activeTab !== "slider"}
                      >
                        <PartnerSliderEditor
                          records={available}
                          preview={preview}
                          startEditing
                          hideActions
                          hidePublication
                          actionsRef={sliderActions}
                          externalBusy={busy}
                          onSubmitAll={() => void saveAll()}
                          onSaved={(record) =>
                            setRecords((previous) => [
                              ...previous.filter((row) => row.kind !== sliderLayoutKind),
                              record,
                            ])
                          }
                        />
                      </div>
                      <div
                        className="cms-editor-tab-panel"
                        role="tabpanel"
                        id="advertising-panel-socials"
                        aria-labelledby="advertising-tab-socials"
                        hidden={activeTab !== "socials"}
                      >
                        <AdminClient
                          owner={role === "owner"}
                          role={role}
                          preview={preview}
                          embeddedSocials
                          onSocialRecordsChange={(rows) =>
                            setRecords((previous) => [
                              ...previous.filter((row) => row.kind !== "settings"),
                              ...rows.filter((row) => row.kind === "settings"),
                            ])
                          }
                          hideActions
                          actionsRef={socialActions}
                          externalBusy={busy}
                          onSubmitAll={() => void saveAll()}
                          route={{ section: "settings", mode: "list" }}
                        />
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  {filteredEntries.length ? (
                    <div className="cms-list cms-advertising-list">
                      {filteredEntries.map((row) => (
                        <div className="cms-content-row" key={row.id}>
                          <button
                            type="button"
                            className="cms-content-edit"
                            disabled={busy}
                            onClick={() =>
                              router.push(adminPath("advertising", row.id), { scroll: false })
                            }
                          >
                            <div>
                              <small>
                                {t(row.data.publish === true ? "Загальнодоступно" : "Чернетка")}
                              </small>
                              <strong>{t("Слайдер хедера")}</strong>
                            </div>
                            <span>{t("Редагувати ↗")}</span>
                          </button>
                          <DeleteContentButton
                            record={row}
                            name={t("Слайдер хедера")}
                            preview={preview}
                            workspace={workspace}
                            disabled={busy}
                            onBusyChange={setBusy}
                            onDeleted={(next) => handleDeleted(row, next)}
                          />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="cms-empty">
                      <span aria-hidden="true">+</span>
                      <h2>
                        {t(
                          query.trim()
                            ? "За цим запитом нічого не знайдено"
                            : "Реклама ще не додана",
                        )}
                      </h2>
                      {!query.trim() && (
                        <p>{t("Додайте зображення та налаштуйте слоти слайдера.")}</p>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          </section>
        </div>
      </main>
    </>
  );
}
