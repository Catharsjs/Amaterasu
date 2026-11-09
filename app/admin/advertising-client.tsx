"use client";
import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SiteHeader, SiteFooter } from "../site-chrome";
import type { EffectiveRole } from "../lib/access";
import type { ContentRecord } from "../lib/cms/config";
import { socialDefaults } from "../lib/cms/social-defaults";
import { sliderLayoutKind, readSliderSlots } from "../lib/cms/partner-slider-layout";
import { AdminSidebar } from "./admin-sidebar";
import { useAdminTranslation } from "./admin-i18n";
import AdminClient from "./admin-client";
import { PartnerSliderEditor } from "./partner-slider-editor";
import { useDraftSession } from "./draft-session";
import type { EditorActions } from "./editor-actions";
import { adminPath, type AdminRoute } from "./routes";
import { DeleteContentButton } from "./delete-content-button";
import { AdminSearch } from "./admin-search";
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
  const [records, setRecords] = useState<ContentRecord[]>([]),
    [loaded, setLoaded] = useState(preview),
    [notice, setNotice] = useState("");
  const sliderActions = useRef<EditorActions>(null),
    socialActions = useRef<EditorActions>(null),
    saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  async function saveAll() {
    if (
      saving.current ||
      !sliderActions.current ||
      sliderActions.current.busy ||
      (route.mode === "new" && (!socialActions.current || socialActions.current.busy))
    )
      return;
    const sliderValid = sliderActions.current.validate(),
      socialValid = socialActions.current?.validate() ?? true;
    if (!sliderValid || !socialValid) return;
    saving.current = true;
    setBusy(true);
    try {
      const social = await socialActions.current?.save();
      if (social && !social.ok) return;
      const slider = await sliderActions.current.save(social?.workspace);
      if (slider.ok) router.push(adminPath("advertising"), { scroll: false });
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
  const changed =
    Boolean(
      sliderDraft &&
      (JSON.stringify(readSliderSlots(sliderDraft.data.slotsJson)) !==
        JSON.stringify(readSliderSlots(sliderSaved?.data.slotsJson)) ||
        Boolean(sliderDraft.data.publish) !== Boolean(sliderSaved?.data.publish)),
    ) ||
    Object.entries(workspace.drafts).some(
      ([key, row]) =>
        key.startsWith("settings:") &&
        String(row.data.url) !==
          String(
            [...available, ...socialDefaults].find(
              (item) => item.kind === "settings" && item.id === row.id,
            )?.data.url,
          ),
    );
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
  function handleDeleted(row: ContentRecord, next: DraftWorkspace | undefined) {
    if (next) setWorkspace(next);
    setRecords((previous) =>
      previous.filter((item) => item.id !== row.id || item.kind !== row.kind),
    );
    setNotice("Запис видалено.");
    router.push(adminPath("advertising"), { scroll: false });
  }
  function updatePublicity(value: boolean) {
    setWorkspace((previous) => {
      const key = "partner-slider:new",
        source = previous.drafts[key] || entries[0];
      return {
        ...previous,
        drafts: {
          ...previous.drafts,
          [key]: {
            id: source?.id || 0,
            kind: sliderLayoutKind,
            data: {
              ...source?.data,
              slotsJson: JSON.stringify(readSliderSlots(source?.data.slotsJson)),
              publish: value,
            },
            visible: true,
            sortOrder: 0,
            updatedAt: "",
          },
        },
      };
    });
  }
  return (
    <>
      <SiteHeader />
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
                <p role="status">{t("Завантаження…")}</p>
              ) : missing ? (
                <div className="cms-empty">
                  <h2>{t("Матеріал не знайдено")}</h2>
                  <Link href={adminPath("advertising")}>{t("До списку")}</Link>
                </div>
              ) : editing ? (
                <>
                  <div className="cms-advertising-editor-card">
                    <PartnerSliderEditor
                      records={available}
                      preview={preview}
                      startEditing
                      hideActions
                      hidePublication
                      actionsRef={sliderActions}
                      externalBusy={busy}
                      onSubmitAll={() => void saveAll()}
                      onSaved={() => {}}
                    />
                    {route.mode === "new" && (
                      <AdminClient
                        owner={role === "owner"}
                        role={role}
                        preview={preview}
                        embeddedSocials
                        hideActions
                        actionsRef={socialActions}
                        externalBusy={busy}
                        onSubmitAll={() => void saveAll()}
                        route={{ section: "settings", mode: "list" }}
                      />
                    )}
                    <div className="cms-slider-publicity">
                      <label className="cms-news-visibility">
                        <input
                          type="checkbox"
                          disabled={busy}
                          checked={
                            (workspace.drafts["partner-slider:new"] || sliderSaved)?.data
                              .publish === true
                          }
                          onChange={(event) => updatePublicity(event.target.checked)}
                        />
                        <span>{t("Загальнодоступно")}</span>
                      </label>
                    </div>
                  </div>
                  <div className="cms-actions cms-advertising-actions">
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
                    <button type="button" disabled={busy} onClick={cancelAll}>
                      {t("Скасувати")}
                    </button>
                    <button
                      type="button"
                      className="cms-primary"
                      disabled={busy || !changed}
                      onClick={() => void saveAll()}
                    >
                      {t(busy ? "Збереження…" : "Зберегти")}
                    </button>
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
      <SiteFooter />
    </>
  );
}
