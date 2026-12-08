"use client";
import { profileLimits } from "../lib/auth-validation";
import { formatAdminIssues, useAdminTranslation } from "./admin-i18n";

import { appendPreviewAudit, auditTargetName } from "../lib/cms/audit";
import { AdminSidebar } from "./admin-sidebar";
import { useEditorToolbar } from "./use-editor-toolbar";
import type { EffectiveRole } from "../lib/access";
import { useEffect, useState, useRef, useImperativeHandle, type Ref } from "react";
import type { EditorActions, EditorSaveResult } from "./editor-actions";
import type { DraftWorkspace } from "./draft-session";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { adminPath, type AdminRoute } from "./routes";
import { collections, pageDefaults } from "../lib/cms/pages";
import type { ContentRecord, Field } from "../lib/cms/config";
import { eventFieldAvailable } from "../lib/cms/config";
import { CurrencySelect } from "./currency-select";
import { NewsBlockEditor } from "./news-block-editor";
import { NewsImport } from "./news-import";
import { readNewsDocument, writeNewsDocument } from "../lib/cms/news-blocks";
import {
  memberName,
  readRoster,
  recordIssues,
  newsPublicationDay,
  newsPublicationTimestamp,
  type Member,
} from "../lib/cms/content-model";
import { PhotoPicker, RosterEditor } from "./content-editors";
import { AchievementRosterEditor } from "./achievement-roster-editor";
import { achievementPlayers, parseAchievementName } from "../lib/cms/achievement-roster";
import { SocialLogo } from "../lib/cms/social-logo";
import { socialDefaults } from "../lib/cms/social-defaults";
import { useDraftSession, persistDraftWorkspace, useAdminContentRecords } from "./draft-session";
import type { Dispatch, SetStateAction } from "react";
import { NewsTitleField, NewsDescriptionEditor } from "./text-editor";
import { newsId, newsMatchesQuery } from "../lib/cms/news-localization";
import { DateField } from "./date-field";
import { DeleteContentButton } from "./delete-content-button";
import { AdminSearch } from "./admin-search";
import { AdminLoadingContent } from "./loading-content";
import { memberPages } from "./members/member-list";
import { EventStagesEditor } from "./event-stages-editor";
import { EventWinnersEditor } from "./event-winners-editor";
import { readEventWinners, withEventStageStatus } from "../lib/cms/event-winners";
import {
  currentEventStage,
  eventStageDate,
  eventStageTime,
  eventStagesFor,
  withStageSchedule,
  mainEventStage,
} from "../lib/events/event-stages";

type Language = "uk" | "en";
const pageLabels: Record<string, string> = {
  home: "Головна",
  events: "Події",
  partners: "Партнери",
  about: "Про нас",
  pantheon: "Пантеон",
};

const sectionIcons: Record<string, string> = {
  news: "feed",
  sponsors: "handshake",
  team: "people",
  events: "calendar",
  pantheon: "trophy",
  settings: "link",
};
const sectionHints: Record<string, string> = {
  news: "Редагуйте банери, заголовки, описи та публічність новин.",
  sponsors: "Редагуйте назви, логотипи та посилання партнерів.",
  team: "Редагуйте учасників команди, їхні посади, фото та біографії.",
  events: "Редагуйте назви, дати, статуси та описи подій.",
  pantheon: "Редагуйте команди, турніри, титули та склад учасників.",
  settings: "Редагуйте посилання на сторінки спільноти в соцмережах.",
};

function emptyRecord(kind: string): ContentRecord {
  return {
    id: 0,
    kind,
    data: structuredClone(
      pageDefaults[kind] ??
        Object.fromEntries(
          collections[kind].fields.map((f) => [
            f.key,
            f.options && f.key !== "currentStage"
              ? kind === "events" && f.key === "status"
                ? "upcoming"
                : ""
              : (f.defaultValue ?? (f.type === "checkbox" ? false : f.type === "number" ? 0 : "")),
          ]),
        ),
    ),
    visible: false,
    sortOrder: 0,
    updatedAt: "",
  };
}
function normalizeRecord(source: ContentRecord): ContentRecord {
  const record = structuredClone(source);
  if (record.kind === "news" && record.data.publicationDate === undefined)
    record.data.publicationDate = newsPublicationDay(String(record.data.publishedAt || ""));
  if (record.kind === "pantheon")
    record.data.rosterJson = JSON.stringify(achievementPlayers(readRoster(record.data.rosterJson)));
  record.data = Object.fromEntries(
    Object.entries(record.data).filter(([, value]) =>
      ["string", "number", "boolean"].includes(typeof value),
    ),
  );
  if (record.kind === "team" && !record.data.firstName) {
    const parts = String(record.data.name || "").split(/\s+/);
    record.data.firstName = parts.shift() || "";
    record.data.lastName = parts.join(" ");
  }
  if (record.kind === "news" && !record.data.bodyUk)
    record.data.bodyUk = record.data.excerptUk || "";
  if (
    record.kind === "news" &&
    record.data.category !== "" &&
    !["amaterasu", "dota2", "cs2"].includes(String(record.data.category))
  )
    record.data.category = "amaterasu";
  if (record.kind === "events" && record.data.currency === undefined) record.data.currency = "USD";
  if (record.kind === "events" && record.data.eventType === "event")
    record.data.eventType = "pubstomp";
  if (record.kind === "events") {
    record.data.currentStage = currentEventStage(record.data);
    for (const stage of eventStagesFor(record.data)) {
      record.data[stage.timeKey] = eventStageTime(record.data, stage);
      record.data[stage.dateKey] = eventStageDate(record.data, stage);
    }
    record.data = withEventStageStatus(withStageSchedule(record.data));
    record.data.teamSize = 5;
    record.data.showTypeTag = true;
    if (record.data.participantCount === undefined) {
      const count =
        Number(record.data.maxParticipants || 80) /
        (record.data.registrationMode === "solo" ? 1 : 5);
      record.data.participantCount = String(
        [4, 8, 12, 16, 32, 64].find((value) => value >= count) || 64,
      );
    }
  }
  if (record.kind === "sponsors") {
    record.data.status = record.data.status ?? "official";
    record.data.header = record.visible && record.data.header === true;
    record.data.partnerPage = record.visible && record.data.partnerPage !== false;
  }
  return record;
}
function fieldLanguage(field: Field, section: string): Language | null {
  if (field.key.endsWith("Uk")) return "uk";
  if (field.key.endsWith("En")) return "en";
  if (field.key === "name" && ["events", "pantheon"].includes(section)) return "uk";
  return null;
}

export default function AdminClient({
  owner,
  preview = false,
  role = "admin",
  route,
  embeddedSocials = false,
  actionsRef,
  hideActions = false,
  externalBusy = false,
  onSubmitAll,
  onSocialRecordsChange,
  returnToEvent = false,
}: {
  owner: boolean;
  preview?: boolean;
  role?: EffectiveRole;
  route: AdminRoute;
  embeddedSocials?: boolean;
  actionsRef?: Ref<EditorActions>;
  hideActions?: boolean;
  externalBusy?: boolean;
  onSubmitAll?: () => void;
  onSocialRecordsChange?: (records: ContentRecord[]) => void;
  returnToEvent?: boolean;
}) {
  const { t, interfaceLanguage } = useAdminTranslation();
  const router = useRouter();
  const { workspace, setWorkspace, ready, storageError } = useDraftSession();
  const { drafts } = workspace;
  const section = route.section;
  const language: Language = "uk";
  const setDrafts: Dispatch<SetStateAction<Record<string, ContentRecord>>> = (next) =>
    setWorkspace((previous) => ({
      ...previous,
      drafts: typeof next === "function" ? next(previous.drafts) : next,
    }));
  const [records, setRecords, hasRecords] = useAdminContentRecords(preview, socialDefaults);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const operation = useRef(false);
  const eventToolbar = useRef<HTMLDivElement>(null);
  const eventEditorContent = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(preview || hasRecords);
  const [newsQuery, setNewsQuery] = useState("");
  const [newsPage, setNewsPage] = useState(1);
  const [saveAttempted, setSaveAttempted] = useState(false);
  const [eventTab, setEventTab] = useState("general");
  const [teamTab, setTeamTab] = useState("card");
  const [newsTab, setNewsTab] = useState("general");
  const [teamNameDraft, setTeamNameDraft] = useState<{
    key: string;
    text: string;
    signature: string;
  } | null>(null);
  const [mediaUploads, setMediaUploads] = useState<Record<string, boolean>>({});
  const isPage = section.startsWith("page-");
  const kind = isPage ? section + "-" + language : section;
  const draftKey = `${kind}:${route.mode === "edit" ? route.id : "new"}`;
  const mediaBusy = Object.entries(mediaUploads).some(
    ([key, active]) => active && key.startsWith(`${draftKey}:`),
  );
  const editing = route.mode !== "list";
  const label = isPage ? pageLabels[section.slice(5)] : collections[section].label;
  const sessionRecords = preview ? workspace.savedRecords || [] : [];
  const availableRecords = [
    ...records.filter(
      (item) => !sessionRecords.some((saved) => saved.kind === item.kind && saved.id === item.id),
    ),
    ...sessionRecords,
  ];
  const sourceRecord =
    route.mode === "new"
      ? emptyRecord(kind)
      : availableRecords.find((item) => item.kind === kind && item.id === route.id);
  const record = editing
    ? (drafts[draftKey] ?? (sourceRecord ? normalizeRecord(sourceRecord) : undefined))
    : undefined;
  const hasStickyEditor =
    ready &&
    (loaded || Boolean(notice)) &&
    ["events", "news", "sponsors", "team"].includes(kind) &&
    Boolean(record);
  const issues = record ? recordIssues(record, preview) : [];
  useEditorToolbar(eventToolbar, eventEditorContent, hasStickyEditor, draftKey);
  const isPubstomp = record?.data.eventType === "pubstomp" || record?.data.eventType === "event";
  const canEditWinners =
    !isPubstomp && Boolean(record) && currentEventStage(record!.data) === "grand-final";
  const activeEventTab =
    kind === "news"
      ? newsTab
      : kind === "team"
        ? teamTab
        : kind !== "events"
          ? "general"
          : !canEditWinners && eventTab === "winners"
            ? "stages"
            : eventTab;
  const editorTabPrefix = ["team", "news"].includes(kind) ? kind : "event";
  const eventEditorTabs =
    kind === "events"
      ? [
          ["general", t("Загальне")],
          ["stages", t("Етапи")],
          ...(!isPubstomp ? [["winners", t("Переможці")]] : []),
        ]
      : kind === "team"
        ? [
            ["card", t("Картка")],
            ["biography", t("Біографія")],
          ]
        : kind === "news"
          ? [
              ["general", t("Загальне")],
              ["blocks", t("Блоки")],
              ["import", t("Імпорт")],
            ]
          : [["general", t(label)]];
  const missingNewsFields =
    record && kind === "news"
      ? [
          !String(record.data.imageUrl || "").trim() ? "\u0431\u0430\u043d\u0435\u0440" : null,
          !String(record.data.titleUk || "").trim()
            ? "\u0437\u0430\u0433\u043e\u043b\u043e\u0432\u043e\u043a"
            : null,
          !String(record.data.bodyUk || "").trim() ? "\u043e\u043f\u0438\u0441" : null,
        ].filter((field): field is string => Boolean(field))
      : [];
  const items = availableRecords
    .filter(
      (item) =>
        item.kind === kind &&
        (kind === "news"
          ? newsMatchesQuery({ ...item.data, id: item.id }, newsQuery)
          : `${item.id} ${newsId(item.id)} ${Object.values(item.data).join(" ")}`
              .toLocaleLowerCase()
              .includes(newsQuery.trim().toLocaleLowerCase())),
    )
    .sort((a, b) =>
      kind === "news"
        ? String(b.data.publishedAt || b.data.createdAt || b.updatedAt).localeCompare(
            String(a.data.publishedAt || a.data.createdAt || a.updatedAt),
          ) || Math.abs(b.id) - Math.abs(a.id)
        : 0,
    );
  const newsPages = Math.max(1, Math.ceil(items.length / 10));
  const currentNewsPage = Math.min(newsPage, newsPages);
  const visibleItems =
    kind === "news" ? items.slice((currentNewsPage - 1) * 10, currentNewsPage * 10) : items;
  const fields = collections[kind].fields.filter(
    (f) =>
      isPage ||
      kind === "events" ||
      !fieldLanguage(f, section) ||
      fieldLanguage(f, section) === language,
  );
  const socialRows = items
    .filter((item) => item.data.name !== "Contact")
    .map((item) => drafts[`settings:${item.id}`] ?? item)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
  const changedSocialRows = socialRows.filter(
    (item) =>
      String(item.data.url) !== String(items.find((original) => original.id === item.id)?.data.url),
  );

  function validateSocialLinks(rows = changedSocialRows) {
    setSaveAttempted(true);
    const errors = rows.flatMap((item) =>
      recordIssues(item, preview).map((issue) => `${item.data.name}: ${issue}`),
    );
    if (errors.length) {
      setNotice(errors.join(" "));
      return false;
    }
    return true;
  }
  async function saveSocialLinks(
    sourceWorkspace = workspace,
    publication?: boolean,
  ): Promise<EditorSaveResult> {
    if (busy || operation.current) return { ok: false };
    const pending =
      publication === undefined
        ? changedSocialRows
        : (publication ? socialRows : items.filter((item) => item.data.name !== "Contact")).map(
            (row) => ({ ...row, visible: publication }),
          );
    if (!pending.length) return { ok: true, workspace: sourceWorkspace };
    if (publication !== false && !validateSocialLinks(pending)) return { ok: false };
    function clearSavedDrafts(previous: Record<string, ContentRecord>) {
      const next = { ...previous };
      for (const row of pending) {
        const key = `settings:${row.id}`;
        if (publication === false && next[key]) next[key] = { ...next[key], visible: false };
        else delete next[key];
      }
      return next;
    }
    let resultWorkspace: DraftWorkspace | undefined;
    operation.current = true;
    setBusy(true);
    setNotice("");
    try {
      if (preview) {
        const savedRecords = [...(sourceWorkspace.savedRecords || [])];
        for (const row of pending) {
          const saved = { ...structuredClone(row), updatedAt: new Date().toISOString() };
          const index = savedRecords.findIndex(
            (item) => item.kind === "settings" && item.id === row.id,
          );
          if (index < 0) savedRecords.push(saved);
          else savedRecords[index] = saved;
        }
        const nextDrafts = clearSavedDrafts(sourceWorkspace.drafts);
        const nextWorkspace = { ...sourceWorkspace, drafts: nextDrafts, savedRecords };
        await persistDraftWorkspace(nextWorkspace);
        setWorkspace(nextWorkspace);
        resultWorkspace = nextWorkspace;
        onSocialRecordsChange?.(savedRecords);
        for (const row of pending)
          appendPreviewAudit({
            action: "update",
            targetKind: "settings",
            targetId: row.id,
            targetName: auditTargetName("settings", row.data),
          });
      } else {
        for (const row of pending) {
          const response = await fetch("/api/admin/content", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(row),
          });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error);
        }
        const refreshed = await fetchRecords();
        setRecords(refreshed);
        onSocialRecordsChange?.(refreshed);
        setDrafts(clearSavedDrafts);
      }
      window.dispatchEvent(new Event("amaterasu-preview-content"));
      setNotice("Посилання збережено.");
      return { ok: true, workspace: resultWorkspace };
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Не вдалося зберегти посилання.");
    } finally {
      operation.current = false;
      setBusy(false);
    }
    return { ok: false };
  }

  async function fetchRecords(): Promise<ContentRecord[]> {
    const response = await fetch("/api/admin/content", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    return data.records;
  }
  useEffect(() => {
    if (preview) return;
    let active = true;
    fetchRecords()
      .then((data) => {
        if (active) {
          setRecords(data);
          setLoaded(true);
        }
      })
      .catch((error) => {
        if (active) setNotice(error.message);
      });
    return () => {
      active = false;
    };
  }, [preview, setRecords]);
  function changeSection(next: string) {
    if (busy) return;
    setNewsQuery("");
    setNewsPage(1);
    router.push(adminPath(next), { scroll: false });
  }
  function openRecord(item?: ContentRecord) {
    if (busy) return;
    router.push(adminPath(section, item?.id ?? "new"), { scroll: false });
  }
  function updateRecord(next: ContentRecord) {
    if (
      next.kind === "events" &&
      next.data.eventType === "pubstomp" &&
      record?.data.eventType !== "pubstomp" &&
      !next.data.stageMainDate
    ) {
      const legacy = { ...next.data };
      delete legacy.stageMainDate;
      delete legacy.stageMainTime;
      next = {
        ...next,
        data: {
          ...next.data,
          stageMainDate: eventStageDate(legacy, mainEventStage),
          stageMainTime: eventStageTime(legacy, mainEventStage),
        },
      };
    }
    if (next.kind === "events") {
      if (
        ["currentStage", "winnersJson", "dateMode", "eventType"].some(
          (key) => next.data[key] !== record?.data[key],
        )
      )
        next = { ...next, data: { ...next.data, statusManual: false } };
      next = { ...next, data: withEventStageStatus(withStageSchedule(next.data)) };
    }
    setDrafts((previous) => ({ ...previous, [draftKey]: next }));
  }
  function closeEditor(clear = true, destination = adminPath(section)) {
    setWorkspace((previous) => {
      const active = { ...previous.active };
      delete active[section];
      const nextDrafts = { ...previous.drafts };
      if (clear)
        for (const key of isPage ? [`${section}-uk`, `${section}-en`] : [draftKey])
          delete nextDrafts[key];
      return { ...previous, active, drafts: nextDrafts };
    });
    setSaveAttempted(false);
    setNotice("");
    router.push(destination, { scroll: false });
  }
  function handleDeleted(item: ContentRecord, next: DraftWorkspace | undefined) {
    if (next) setWorkspace(next);
    setRecords((previous) =>
      previous.filter((row) => row.kind !== item.kind || row.id !== item.id),
    );
    if (editing) closeEditor(true);
    setNotice("Запис видалено.");
  }
  function renderEditorActions() {
    if (!record) return null;
    return (
      <>
        <button
          className="cms-primary"
          type="submit"
          disabled={busy || mediaBusy}
          aria-disabled={busy || mediaBusy}
          aria-describedby={saveAttempted && issues.length ? "cms-validation" : undefined}
        >
          {busy ? t("Збереження…") : isPage ? t("Зберегти обидві мови") : t("Зберегти")}
        </button>
        {!isPage && kind !== "settings" && (
          <button
            type="button"
            className="cms-primary cms-publication-toggle"
            data-published={record.visible}
            disabled={busy || mediaBusy}
            onClick={() => void save(!record.visible)}
          >
            {t(record.visible ? "Приховати" : "Опублікувати")}
          </button>
        )}
        <button type="button" disabled={busy} onClick={() => closeEditor()}>
          {["news", "sponsors", "team", "events", "pantheon", "settings"].includes(kind)
            ? t("Скасувати")
            : t("До списку")}
        </button>
      </>
    );
  }
  async function save(visibility?: boolean) {
    const publicationAction = visibility !== undefined;
    const savedSource = availableRecords.find(
      (item) => item.kind === kind && item.id === record?.id && item.id !== 0,
    );
    const visibilityOnly = visibility === false && Boolean(savedSource);
    const baseRecord = visibilityOnly ? normalizeRecord(savedSource!) : record;
    const targetRecord = baseRecord
      ? {
          ...baseRecord,
          visible: visibility ?? baseRecord.visible,
          data:
            baseRecord.kind === "sponsors" && visibility !== undefined
              ? {
                  ...baseRecord.data,
                  partnerPage: visibility,
                  header: visibility ? baseRecord.data.header === true : false,
                }
              : baseRecord.data,
        }
      : undefined;
    if (!targetRecord || busy || mediaBusy || operation.current) return;
    setSaveAttempted(true);
    if (recordIssues(targetRecord, preview).length) return;
    const destination =
      returnToEvent &&
      targetRecord.kind === "events" &&
      route.mode === "edit" &&
      targetRecord.id === route.id
        ? `/events/${targetRecord.id}`
        : adminPath(section);
    if (preview) {
      operation.current = true;
      setBusy(true);
      setNotice("");
      try {
        const now = new Date().toISOString();
        const savedRecords = [...(workspace.savedRecords || [])];
        const auditEntries: Parameters<typeof appendPreviewAudit>[0][] = [];
        const nextDrafts = { ...workspace.drafts },
          active = { ...workspace.active };
        const pending = isPage
          ? [drafts[`${section}-uk`], drafts[`${section}-en`]]
          : [targetRecord];
        let savedTarget = targetRecord;
        let nextId =
          Math.max(
            0,
            ...availableRecords.map((row) => Math.abs(row.id)),
            ...savedRecords.map((row) => Math.abs(row.id)),
          ) + 1;
        for (const draft of pending) {
          const id = draft.id || -nextId++;
          const index = savedRecords.findIndex((row) => row.id === id && row.kind === draft.kind);
          const previous =
            index >= 0
              ? savedRecords[index]
              : availableRecords.find((row) => row.id === id && row.kind === draft.kind);
          const publishedAt =
            draft.kind === "news"
              ? newsPublicationTimestamp(
                  draft.data.publicationDate,
                  previous?.data.publishedAt ? new Date(String(previous.data.publishedAt)) : null,
                  draft.visible,
                  new Date(now),
                )?.toISOString() || ""
              : "";
          const saved = {
            ...structuredClone(draft),
            id,
            updatedAt: now,
            data: {
              ...draft.data,
              createdAt: previous?.data.createdAt || now,
              ...(draft.kind === "news"
                ? {
                    publishedAt,
                    publicationDate: newsPublicationDay(publishedAt),
                  }
                : {}),
            },
          };
          if (index >= 0) savedRecords[index] = saved;
          else savedRecords.push(saved);
          if (draft === targetRecord) savedTarget = saved;
          auditEntries.push({
            action: previous ? "update" : "create",
            targetKind: draft.kind,
            targetId: id,
            targetName: auditTargetName(draft.kind, draft.data),
          });
        }
        if (publicationAction && record) {
          nextDrafts[draftKey] = {
            ...(visibilityOnly ? record : savedTarget),
            id: savedTarget.id,
            visible: targetRecord.visible,
            data: {
              ...(visibilityOnly ? record.data : savedTarget.data),
              ...(kind === "sponsors"
                ? { partnerPage: targetRecord.visible, header: targetRecord.data.header }
                : {}),
            },
          };
        } else {
          for (const key of isPage ? [`${section}-uk`, `${section}-en`] : [draftKey])
            delete nextDrafts[key];
          delete active[section];
        }
        const nextWorkspace = { ...workspace, drafts: nextDrafts, active, savedRecords };
        await persistDraftWorkspace(nextWorkspace);
        setWorkspace(nextWorkspace);
        for (const entry of auditEntries) appendPreviewAudit(entry);
        window.dispatchEvent(new Event("amaterasu-preview-content"));
        if (!publicationAction) router.push(destination, { scroll: false });
        setNewsQuery("");
        setNewsPage(1);
        setNotice("Матеріал збережено для поточної сесії.");
        setSaveAttempted(false);
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "Не вдалося зберегти матеріал.");
      } finally {
        operation.current = false;
        setBusy(false);
      }
      return;
    }
    operation.current = true;
    setBusy(true);
    setNotice("");
    try {
      // Preserve the existing storage schema while editing page translations together.
      const pending = !isPage ? [targetRecord] : [drafts[`${section}-uk`], drafts[`${section}-en`]];
      let savedId = targetRecord.id;
      for (const draft of pending) {
        const response = await fetch("/api/admin/content", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...draft, id: draft.id || undefined }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        if (draft === targetRecord && typeof data.id === "number") savedId = data.id;
        if (isPage) {
          const refreshed = await fetchRecords();
          setRecords(refreshed);
          const saved = refreshed.find((row) => row.kind === draft.kind);
          if (saved) setDrafts((previous) => ({ ...previous, [draft.kind]: saved }));
        }
      }
      const refreshed = await fetchRecords();
      setRecords(refreshed);
      if (publicationAction && record) {
        const saved = refreshed.find((item) => item.kind === kind && item.id === savedId);
        const editorRecord = visibilityOnly ? record : (saved ?? targetRecord);
        updateRecord({
          ...editorRecord,
          id: savedId,
          visible: targetRecord.visible,
          data: {
            ...editorRecord.data,
            ...(kind === "sponsors"
              ? { partnerPage: targetRecord.visible, header: targetRecord.data.header }
              : {}),
          },
        });
        setSaveAttempted(false);
      } else closeEditor(true, destination);
      setNotice("Збережено. Оновіть сторінку сайту, щоб побачити зміни.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Помилка збереження.");
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }
  function renderTeamName() {
    if (!record) return null;
    const name = {
      firstName: String(record.data.firstName || ""),
      nickname: String(record.data.nickname || ""),
      lastName: String(record.data.lastName || ""),
    };
    const signature = JSON.stringify(name);
    const value =
      teamNameDraft?.key === draftKey && teamNameDraft.signature === signature
        ? teamNameDraft.text
        : memberName(name);
    const errors = saveAttempted
      ? ["firstName", "nickname", "lastName"].flatMap((key) => recordIssues(record, preview, key))
      : [];
    return (
      <div className="cms-field-validation" data-invalid={errors.length > 0}>
        <label className="cms-field">
          <span>
            {t('Ім’я "Нікнейм" Прізвище')} <b>*</b>
          </span>
          <input
            id="team-member-name"
            type="text"
            required
            maxLength={
              profileLimits.firstName + profileLimits.nickname + profileLimits.lastName + 4
            }
            placeholder={t('Ім’я "Нікнейм" Прізвище')}
            value={value}
            aria-invalid={errors.length > 0}
            aria-describedby={errors.length ? "cms-error-team-member-name" : undefined}
            onChange={(event) => {
              const text = event.target.value;
              const parsed = parseAchievementName(text);
              if (!parsed.nickname && !/["“”«»]/.test(text)) {
                const parts = text.trim().split(/\s+/);
                parsed.firstName = parts[0] || "";
                parsed.lastName = parts.slice(1).join(" ");
              }
              setTeamNameDraft({ key: draftKey, text, signature: JSON.stringify(parsed) });
              updateRecord({ ...record, data: { ...record.data, ...parsed } });
            }}
          />
        </label>
        {errors.length > 0 && (
          <p className="field-error" id="cms-error-team-member-name">
            {formatAdminIssues(errors, interfaceLanguage)}
          </p>
        )}
      </div>
    );
  }
  function renderField(field: Field) {
    if (!record) return null;
    const errors = saveAttempted
      ? [
          ...recordIssues(record, preview, field.key),
          ...(kind === "sponsors" && field.key === "name"
            ? recordIssues(record, preview, "status")
            : []),
        ]
      : [];
    const id = `cms-error-${field.key}`;
    const wide = ["textarea", "image", "roster"].includes(field.type || "");
    return (
      <div
        key={field.key}
        className={`cms-field-validation${wide ? " cms-field-wide" : ""}`}
        role="group"
        data-invalid={errors.length > 0}
        aria-describedby={errors.length ? id : undefined}
      >
        {renderFieldContent(field)}
        {errors.length > 0 && (
          <p className="field-error" id={id}>
            {formatAdminIssues(errors, interfaceLanguage)}
          </p>
        )}
      </div>
    );
  }
  function renderFieldContent(field: Field) {
    if (!record) return null;
    const invalid = saveAttempted && recordIssues(record, preview, field.key).length > 0;
    const feedback = {
      "aria-invalid": invalid,
      "aria-describedby": invalid ? `cms-error-${field.key}` : undefined,
    };
    const update = (value: string | number | boolean) =>
      updateRecord({
        ...record,
        data: {
          ...record.data,
          [field.key]: value,
          ...(kind === "events" && field.key === "status" ? { statusManual: true } : {}),
        },
      });
    if (field.type === "date")
      return (
        <DateField
          key={field.key}
          label={t(field.label)}
          value={String(record.data[field.key] || "")}
          onChange={update}
          min={field.key === "endDate" ? String(record.data.startDate || "") : undefined}
          required={field.required}
          disabled={busy}
          placeholder={
            kind === "news" && field.key === "publicationDate" ? "Поточна дата" : undefined
          }
        />
      );
    if (kind === "news" && field.key.startsWith("title"))
      return (
        <NewsTitleField
          key={field.key}
          label={t("Заголовок новини")}
          value={String(record.data[field.key] || "")}
          onChange={update}
          required
        />
      );
    if (kind === "news" && field.key === "excerptUk")
      return (
        <div className="cms-field" key={field.key}>
          <NewsDescriptionEditor
            label={t(field.label)}
            value={String(record.data.excerptUk || "")}
            onChange={update}
            disabled={busy}
            placeholder=""
          />
          <small className="cms-field-hint">
            {String(record.data.excerptUk || "").length} / {field.maxLength}
          </small>
        </div>
      );
    if (kind === "news" && field.key.startsWith("body"))
      return (
        <>
          <NewsDescriptionEditor
            key={field.key}
            label={t("Опис новини")}
            value={readNewsDocument(String(record.data[field.key] || "")).intro}
            onChange={(intro) =>
              update(
                writeNewsDocument({
                  ...readNewsDocument(String(record.data[field.key] || "")),
                  intro,
                }),
              )
            }
            required
            disabled={busy}
          />
        </>
      );
    if (kind === "sponsors" && field.key === "descriptionUk")
      return (
        <NewsDescriptionEditor
          key={field.key}
          label={t(field.label)}
          placeholder={t("Введіть опис партнера…")}
          value={String(record.data[field.key] || "")}
          onChange={update}
          required={field.required}
          disabled={busy}
        />
      );
    if (kind === "team" && field.key.startsWith("bio"))
      return (
        <NewsDescriptionEditor
          key={field.key}
          label={t(field.label)}
          placeholder={t("Введіть біографію…")}
          value={String(record.data[field.key] || "")}
          onChange={update}
          disabled={busy}
        />
      );
    if (kind === "sponsors" && field.key === "name") {
      const status = fields.find((item) => item.key === "status")!;
      return (
        <div className="cms-field" key="name">
          <label htmlFor="partner-name">
            {t(field.label)}
            {field.required && <b> *</b>}
          </label>
          <div className="cms-prize-input cms-partner-name-input">
            <input
              id="partner-name"
              {...feedback}
              type="text"
              required={field.required}
              maxLength={field.maxLength}
              value={String(record.data.name || "")}
              onChange={(event) => update(event.target.value)}
            />
            <CurrencySelect
              key="status"
              label={t(status.label)}
              options={status.options!}
              optionLabels={Object.fromEntries(
                Object.entries(status.optionLabels || {}).map(([value, label]) => [
                  value,
                  t(label),
                ]),
              )}
              value={String(record.data.status || "")}
              onChange={(value) =>
                updateRecord({ ...record, data: { ...record.data, status: value } })
              }
            />
          </div>
        </div>
      );
    }
    if (kind === "events" && field.key === "prize") {
      const currency = fields.find((item) => item.key === "currency");
      return (
        <div className="cms-field" key="prize">
          <label htmlFor="event-prize">
            {t(field.label)}
            {field.required && <b> *</b>}
          </label>
          <div className="cms-prize-input">
            <input
              id="event-prize"
              {...feedback}
              type="text"
              inputMode="decimal"
              required={field.required}
              value={String(record.data.prize || "")}
              onChange={(event) => update(event.target.value)}
            />
            <CurrencySelect
              key="currency"
              label={t("Валюта")}
              options={currency?.options || ["USD", "UAH", "EUR"]}
              value={String(record.data.currency || "")}
              onChange={(value) =>
                updateRecord({
                  ...record,
                  data: { ...record.data, currency: value },
                })
              }
            />
          </div>
        </div>
      );
    }
    if (field.type === "image")
      return (
        <PhotoPicker
          key={field.key}
          label={t(field.label)}
          value={String(record.data[field.key] || "")}
          onChange={update}
          preview={preview}
          required={field.required}
          preset={field.imagePreset}
          onBusy={setBusy}
          onNotice={setNotice}
        />
      );
    if (field.type === "roster" && kind === "pantheon")
      return (
        <AchievementRosterEditor
          key={field.key}
          value={String(record.data[field.key] || "[]")}
          onChange={update}
          preview={preview}
          disabled={busy}
          onBusy={setBusy}
          onNotice={setNotice}
        />
      );
    if (field.type === "roster")
      return (
        <RosterEditor
          key={field.key}
          value={String(record.data[field.key] || "[]")}
          onChange={update}
          language={language}
          preview={preview}
          onBusy={setBusy}
          onNotice={setNotice}
        />
      );
    return (
      <label
        key={field.key}
        className={
          field.type === "checkbox"
            ? "cms-check"
            : field.type === "textarea"
              ? "cms-field cms-field-wide"
              : "cms-field"
        }
      >
        <span>
          {t(field.label.replace(/ (UA|EN)$/, ""))}
          {field.required && <b> *</b>}
        </span>
        {field.options ? (
          <select
            {...feedback}
            required={field.required}
            value={String(record.data[field.key] ?? "")}
            onChange={(e) => update(e.target.value)}
          >
            <option value="">{t("Вибрати")}</option>
            {field.options.map((value) => (
              <option
                key={value}
                value={value}
                disabled={
                  kind === "events" &&
                  ((field.key === "status" &&
                    value === "finished" &&
                    record.data.dateMode === "soon") ||
                    (field.key === "dateMode" &&
                      value === "soon" &&
                      record.data.status === "finished"))
                }
              >
                {t(field.optionLabels?.[value] || value)}
              </option>
            ))}
          </select>
        ) : field.type === "checkbox" ? (
          <input
            type="checkbox"
            checked={Boolean(record.data[field.key])}
            onChange={(e) => update(e.target.checked)}
          />
        ) : field.type === "textarea" ? (
          <textarea
            {...feedback}
            rows={4}
            required={field.required}
            value={String(record.data[field.key] ?? "")}
            onChange={(e) => update(e.target.value)}
          />
        ) : (
          <input
            {...feedback}
            maxLength={profileLimits[field.key as keyof typeof profileLimits]}
            type={field.type === "number" ? "number" : field.type === "time" ? "time" : "text"}
            min={field.type === "number" ? 0 : undefined}
            required={field.required}
            value={String(record.data[field.key] ?? "")}
            onChange={(e) =>
              update(field.type === "number" ? Number(e.target.value) : e.target.value)
            }
          />
        )}
      </label>
    );
  }

  useImperativeHandle(actionsRef, () => ({
    validate: validateSocialLinks,
    save: saveSocialLinks,
    cancel: () =>
      setDrafts((previous) => {
        const next = { ...previous };
        for (const row of socialRows) delete next[`settings:${row.id}`];
        return next;
      }),
    busy: busy || mediaBusy || !loaded || !ready,
  }));

  function renderSocialLinks() {
    return (
      <form
        className="cms-social-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (onSubmitAll) onSubmitAll();
          else void saveSocialLinks();
        }}
      >
        <fieldset disabled={busy || !loaded || externalBusy}>
          <div className="cms-social-card">
            <div className="cms-social-rows">
              {socialRows.map((item) => {
                const name = String(item.data.name),
                  inputId = `cms-social-${item.id}`;

                return (
                  <div className="cms-social-row" key={item.id}>
                    <div className="cms-social-input">
                      <label
                        htmlFor={inputId}
                        className="cms-social-input-icon"
                        aria-label={name}
                        title={name}
                      >
                        <SocialLogo name={name} imageUrl={String(item.data.imageUrl || "")} />
                      </label>
                      <input
                        aria-label={name}
                        aria-invalid={
                          saveAttempted && recordIssues(item, preview, "url").length > 0
                        }
                        aria-describedby={
                          saveAttempted && recordIssues(item, preview, "url").length
                            ? `${inputId}-error`
                            : undefined
                        }
                        id={inputId}
                        type="text"
                        required
                        value={String(item.data.url || "")}
                        placeholder="https://"
                        onChange={(event) => {
                          const next = { ...item, data: { ...item.data, url: event.target.value } };
                          setDrafts((previous) => ({ ...previous, [`settings:${item.id}`]: next }));
                          setNotice("");
                        }}
                      />
                    </div>
                    {saveAttempted && recordIssues(item, preview, "url").length > 0 && (
                      <p id={`${inputId}-error`} className="field-error cms-social-field-error">
                        {formatAdminIssues(recordIssues(item, preview, "url"), interfaceLanguage)}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          {!hideActions && (
            <div className="cms-actions">
              <button type="submit" className="cms-primary" disabled={busy || !loaded}>
                {busy ? t("Збереження…") : t("Зберегти")}
              </button>
            </div>
          )}
        </fieldset>
      </form>
    );
  }

  if (embeddedSocials)
    return (
      <div className="cms-embedded-socials">
        {notice && (
          <p className="cms-notice" role="status">
            {t(notice)}
          </p>
        )}
        {storageError && (
          <p className="cms-notice" role="alert">
            {t(storageError)}
          </p>
        )}
        {ready ? renderSocialLinks() : <p role="status">{t("Відновлення чернеток…")}</p>}
      </div>
    );

  return (
    <>
      <main className="cms">
        <div className="cms-layout">
          <AdminSidebar
            section={section}
            role={owner ? "owner" : role}
            busy={busy || !ready}
            onNavigate={changeSection}
          />
          <section className="cms-workspace" aria-label={t(label)}>
            <div className="cms-section-heading">
              <div>
                <div className="cms-section-title">
                  <span
                    className="cms-heading-mark"
                    aria-hidden="true"
                    style={{
                      maskImage: `url(/icons/geometric/${sectionIcons[kind] || "feed"}.svg)`,
                      WebkitMaskImage: `url(/icons/geometric/${sectionIcons[kind] || "feed"}.svg)`,
                    }}
                  />
                  <h1>{t(label)}</h1>
                </div>
              </div>
            </div>
            {notice && (
              <p className="cms-notice" role="status" aria-live="polite">
                {t(notice)}
              </p>
            )}
            {storageError && (
              <p className="cms-notice" role="alert">
                {t(storageError)}
              </p>
            )}
            <div className="cms-list-heading cms-section-controls">
              <p className="cms-section-note">{t(sectionHints[kind] || "")}</p>
              {!editing && (
                <button
                  className="cms-primary"
                  type="button"
                  disabled={!ready || !loaded || busy}
                  onClick={() => openRecord()}
                >
                  <span className="cms-add-plus" aria-hidden="true">
                    +
                  </span>
                  {kind === "news"
                    ? t("\u0414\u043e\u0434\u0430\u0442\u0438 \u043d\u043e\u0432\u0438\u043d\u0443")
                    : kind === "sponsors"
                      ? t(
                          "\u0414\u043e\u0434\u0430\u0442\u0438 \u043f\u0430\u0440\u0442\u043d\u0435\u0440\u0430",
                        )
                      : kind === "settings"
                        ? t(
                            "\u0414\u043e\u0434\u0430\u0442\u0438 \u043f\u043e\u0441\u0438\u043b\u0430\u043d\u043d\u044f",
                          )
                        : kind === "team"
                          ? t(
                              "\u0414\u043e\u0434\u0430\u0442\u0438 \u0443\u0447\u0430\u0441\u043d\u0438\u043a\u0430",
                            )
                          : kind === "events"
                            ? t(
                                "\u0414\u043e\u0434\u0430\u0442\u0438 \u043f\u043e\u0434\u0456\u044e",
                              )
                            : kind === "pantheon"
                              ? t(
                                  "\u0414\u043e\u0434\u0430\u0442\u0438 \u0434\u043e\u0441\u044f\u0433\u043d\u0435\u043d\u043d\u044f",
                                )
                              : t(
                                  "\u0414\u043e\u0434\u0430\u0442\u0438 \u043c\u0430\u0442\u0435\u0440\u0456\u0430\u043b",
                                )}
                </button>
              )}
              {!editing && kind !== "settings" && (
                <div className="cms-admin-search-row">
                  <AdminSearch
                    value={newsQuery}
                    onChange={(value) => {
                      setNewsQuery(value);
                      setNewsPage(1);
                    }}
                    label={t(kind === "news" ? "Пошук новини" : "Пошук контенту")}
                    placeholder={t("Назва або ID, наприклад #000123")}
                  />
                </div>
              )}
            </div>
            <div className="cms-content-start">
              {!ready || (!loaded && !notice) ? (
                <AdminLoadingContent />
              ) : kind === "settings" && route.mode === "list" ? (
                renderSocialLinks()
              ) : editing && !record ? (
                <div className="cms-empty" role="status">
                  <h2>
                    {loaded
                      ? t(
                          "\u041c\u0430\u0442\u0435\u0440\u0456\u0430\u043b \u043d\u0435 \u0437\u043d\u0430\u0439\u0434\u0435\u043d\u043e",
                        )
                      : t(
                          "\u0417\u0430\u0432\u0430\u043d\u0442\u0430\u0436\u0435\u043d\u043d\u044f\u2026",
                        )}
                  </h2>
                  <Link href={adminPath(section)}>{t("До списку")}</Link>
                </div>
              ) : !record ? (
                <>
                  <div className="cms-list">
                    {visibleItems.map((item) => (
                      <div className="cms-content-row" key={item.id}>
                        <button
                          type="button"
                          className="cms-content-edit"
                          disabled={busy}
                          onClick={() => openRecord(item)}
                        >
                          <div>
                            {kind === "news" && (
                              <span className="cms-news-id">{newsId(item.id)}</span>
                            )}
                            {kind !== "sponsors" && (
                              <small>
                                {item.visible ? t("ВИДИМИЙ НА САЙТІ") : t("ПРИХОВАНИЙ")}
                              </small>
                            )}
                            <strong>
                              {item.kind === "team"
                                ? memberName(item.data as Partial<Member> & { name?: string })
                                : String(item.data.titleUk || item.data.name || label)}
                            </strong>
                            {kind === "sponsors" && (
                              <small className="cms-partner-status">
                                {t(item.visible ? "Загальнодоступно" : "Прихований")}
                              </small>
                            )}
                          </div>
                          <span>{t("Редагувати ↗")}</span>
                        </button>
                        <DeleteContentButton
                          record={item}
                          name={
                            item.kind === "team"
                              ? memberName(item.data as Partial<Member>)
                              : String(item.data.titleUk || item.data.name || label)
                          }
                          preview={preview}
                          workspace={workspace}
                          disabled={busy}
                          onBusyChange={setBusy}
                          onDeleted={(next) => handleDeleted(item, next)}
                        />
                      </div>
                    ))}
                  </div>
                  {kind === "news" && items.length > 0 && (
                    <div className="cms-members-footer">
                      <div>
                        <span>
                          {items.length}
                          {t(" матеріалів")}
                        </span>
                        <small>
                          {(currentNewsPage - 1) * 10 + 1}–
                          {Math.min(currentNewsPage * 10, items.length)} / {items.length}
                        </small>
                      </div>
                      {newsPages > 1 && (
                        <nav className="cms-member-pagination" aria-label={t("Сторінки новин")}>
                          <button
                            type="button"
                            disabled={busy || currentNewsPage === 1}
                            onClick={() => setNewsPage(currentNewsPage - 1)}
                            aria-label={t("Попередня сторінка")}
                          >
                            ‹
                          </button>
                          {memberPages(currentNewsPage, newsPages).map((value, index) =>
                            value === "…" ? (
                              <span key={`gap-${index}`}>…</span>
                            ) : (
                              <button
                                type="button"
                                key={value}
                                disabled={busy}
                                aria-current={currentNewsPage === value ? "page" : undefined}
                                className={currentNewsPage === value ? "active" : ""}
                                onClick={() => setNewsPage(value)}
                              >
                                {value}
                              </button>
                            ),
                          )}
                          <button
                            type="button"
                            disabled={busy || currentNewsPage === newsPages}
                            onClick={() => setNewsPage(currentNewsPage + 1)}
                            aria-label={t("Наступна сторінка")}
                          >
                            ›
                          </button>
                        </nav>
                      )}
                    </div>
                  )}
                  {loaded && !items.length && (
                    <div className="cms-empty">
                      <span aria-hidden="true">{isPage ? "Aa" : "+"}</span>
                      <h2>
                        {isPage
                          ? t("Слова, що формують Amaterasu")
                          : t("Тут починається нова історія")}
                      </h2>
                      <p>
                        {isPage
                          ? t(
                              "Відкрийте редактор, щоб переглянути тексти українською та англійською.",
                            )
                          : t(
                              "Додайте перший матеріал. Обидві мовні версії доступні в одному редакторі.",
                            )}
                      </p>
                    </div>
                  )}
                </>
              ) : (
                <form
                  noValidate
                  onSubmit={(e) => {
                    e.preventDefault();
                    void save();
                  }}
                >
                  <fieldset disabled={busy}>
                    {hasStickyEditor && (
                      <>
                        <div ref={eventToolbar} className="cms-event-editor-toolbar">
                          <div
                            className="cms-event-editor-tabs"
                            role="tablist"
                            aria-label={kind === "events" ? t("Налаштування події") : t(label)}
                            onKeyDown={(event) => {
                              const buttons = Array.from(
                                event.currentTarget.querySelectorAll<HTMLButtonElement>(
                                  '[role="tab"]:not(:disabled)',
                                ),
                              );
                              const current = buttons.indexOf(
                                document.activeElement as HTMLButtonElement,
                              );
                              const next =
                                event.key === "ArrowRight"
                                  ? (current + 1) % buttons.length
                                  : event.key === "ArrowLeft"
                                    ? (current + buttons.length - 1) % buttons.length
                                    : event.key === "Home"
                                      ? 0
                                      : event.key === "End"
                                        ? buttons.length - 1
                                        : -1;
                              if (next >= 0) {
                                event.preventDefault();
                                buttons[next].click();
                                buttons[next].focus();
                              }
                            }}
                          >
                            {eventEditorTabs.map(([key, label]) => (
                              <button
                                type="button"
                                role="tab"
                                key={key}
                                id={`${editorTabPrefix}-editor-tab-${key}`}
                                aria-controls={`${editorTabPrefix}-editor-panel-${key}`}
                                aria-selected={activeEventTab === key}
                                tabIndex={activeEventTab === key ? 0 : -1}
                                disabled={busy || (key === "winners" && !canEditWinners)}
                                onClick={() => {
                                  if (kind === "team") setTeamTab(key);
                                  if (kind === "news") setNewsTab(key);
                                  if (kind === "events" && (key !== "winners" || canEditWinners))
                                    setEventTab(key);
                                }}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                          <div className="cms-actions">{renderEditorActions()}</div>
                        </div>
                      </>
                    )}
                    <div
                      ref={hasStickyEditor ? eventEditorContent : undefined}
                      className="cms-form-grid"
                      role={
                        hasStickyEditor && !["events", "team", "news"].includes(kind)
                          ? "tabpanel"
                          : undefined
                      }
                      id={
                        hasStickyEditor && !["events", "team", "news"].includes(kind)
                          ? "event-editor-panel-general"
                          : undefined
                      }
                      aria-labelledby={
                        hasStickyEditor && !["events", "team", "news"].includes(kind)
                          ? "event-editor-tab-general"
                          : undefined
                      }
                    >
                      {kind === "news" ? (
                        <>
                          <div
                            className="cms-news-text-card cms-field-wide cms-editor-tab-panel"
                            role="tabpanel"
                            id="news-editor-panel-general"
                            aria-labelledby="news-editor-tab-general"
                            hidden={newsTab !== "general"}
                          >
                            {fields.filter((field) => field.type === "image").map(renderField)}
                            {fields.filter((field) => field.type !== "image").map(renderField)}
                            <div className="cms-news-writing-toolbar cms-news-publishing-footer">
                              <span className="cms-news-id">
                                ID: {record.id !== 0 ? newsId(record.id) : "N/A"}
                              </span>
                            </div>
                          </div>
                          <div
                            className="cms-news-text-card cms-field-wide cms-editor-tab-panel"
                            role="tabpanel"
                            id="news-editor-panel-blocks"
                            aria-labelledby="news-editor-tab-blocks"
                            hidden={newsTab !== "blocks"}
                          >
                            {fields
                              .filter((field) => field.key.startsWith("body"))
                              .map((field) => (
                                <NewsBlockEditor
                                  key={`${draftKey}:${field.key}`}
                                  value={String(record.data[field.key] || "")}
                                  onChange={(value) =>
                                    updateRecord({
                                      ...record,
                                      data: { ...record.data, [field.key]: value },
                                    })
                                  }
                                  preview={preview}
                                  disabled={busy}
                                  onBusy={(uploading) =>
                                    setMediaUploads((previous) => {
                                      const next = { ...previous };
                                      if (uploading) next[`${draftKey}:${field.key}`] = true;
                                      else delete next[`${draftKey}:${field.key}`];
                                      return next;
                                    })
                                  }
                                />
                              ))}
                          </div>
                          <div
                            className="cms-news-text-card cms-field-wide cms-editor-tab-panel"
                            role="tabpanel"
                            id="news-editor-panel-import"
                            aria-labelledby="news-editor-tab-import"
                            hidden={newsTab !== "import"}
                          >
                            <NewsImport
                              key={`${draftKey}:import`}
                              recordId={record.id}
                              records={[...availableRecords, ...Object.values(drafts)]}
                              disabled={busy}
                            />
                          </div>
                        </>
                      ) : kind === "sponsors" ? (
                        <div className="cms-partner-editor-card cms-field-wide">
                          <div className="cms-partner-basics">
                            {fields
                              .filter((field) => ["name", "url"].includes(field.key))
                              .map(renderField)}
                          </div>
                          <div className="cms-partner-images">
                            {fields.filter((field) => field.key === "imageUrl").map(renderField)}
                          </div>
                          {fields.filter((field) => field.key === "descriptionUk").map(renderField)}
                        </div>
                      ) : kind === "team" ? (
                        <div className="cms-team-editor-card cms-field-wide">
                          <div
                            className="cms-editor-tab-panel"
                            role="tabpanel"
                            id="team-editor-panel-card"
                            aria-labelledby="team-editor-tab-card"
                            hidden={teamTab !== "card"}
                          >
                            <div className="cms-team-field-section cms-team-name-row">
                              {renderTeamName()}
                              {fields.filter((field) => field.key === "roleUk").map(renderField)}
                            </div>
                            <div className="cms-team-field-section">
                              {fields.filter((field) => field.type === "image").map(renderField)}
                            </div>
                          </div>
                          <div
                            className="cms-editor-tab-panel"
                            role="tabpanel"
                            id="team-editor-panel-biography"
                            aria-labelledby="team-editor-tab-biography"
                            hidden={teamTab !== "biography"}
                          >
                            <div className="cms-team-field-section">
                              {fields
                                .filter((field) => field.key.startsWith("bio"))
                                .map(renderField)}
                            </div>
                          </div>
                        </div>
                      ) : kind === "events" ? (
                        <div className="cms-event-editor-card cms-field-wide">
                          <div
                            className="cms-event-editor-panel"
                            role="tabpanel"
                            id={`event-editor-panel-${activeEventTab}`}
                            aria-labelledby={`event-editor-tab-${activeEventTab}`}
                          >
                            {activeEventTab === "general" && (
                              <>
                                <div className="cms-event-field-section">
                                  <div className="cms-event-basics">
                                    {[
                                      "name",
                                      "eventType",
                                      "status",
                                      ...(record.data.eventType === "pubstomp"
                                        ? ["location", "tournamentName", "discipline"]
                                        : [
                                            "prize",
                                            "discipline",
                                            "tournamentFormat",
                                            "bracketFormat",
                                            "registrationMode",
                                            "participantCount",
                                          ]),
                                      "dateMode",
                                    ]
                                      .map((key) => fields.find((field) => field.key === key))
                                      .filter((field): field is Field => Boolean(field))
                                      .map(renderField)}
                                  </div>
                                </div>
                                <div className="cms-event-field-section">
                                  {fields
                                    .filter((field) => field.key.startsWith("description"))
                                    .map(renderField)}
                                </div>
                                {fields
                                  .filter(
                                    (field) =>
                                      field.type === "image" &&
                                      eventFieldAvailable(field.key, record.data),
                                  )
                                  .map((field) => (
                                    <div className="cms-event-field-section" key={field.key}>
                                      {renderField(field)}
                                    </div>
                                  ))}
                              </>
                            )}
                            {activeEventTab === "stages" && (
                              <>
                                <div className="cms-event-field-section">
                                  <EventStagesEditor
                                    data={record.data}
                                    disabled={busy}
                                    onChange={(data) => updateRecord({ ...record, data })}
                                    issues={
                                      saveAttempted
                                        ? [
                                            ...new Set(
                                              [
                                                "currentStage",
                                                ...eventStagesFor(record.data).map(
                                                  (stage) => stage.dateKey,
                                                ),
                                                ...eventStagesFor(record.data).map(
                                                  (stage) => stage.timeKey,
                                                ),
                                              ].flatMap((key) =>
                                                recordIssues(record, preview, key),
                                              ),
                                            ),
                                          ]
                                        : []
                                    }
                                  />
                                </div>
                              </>
                            )}
                            {activeEventTab === "winners" && (
                              <EventWinnersEditor
                                record={{
                                  ...record,
                                  data: {
                                    ...record.data,
                                    winnersJson: JSON.stringify({
                                      data: {},
                                      ...readEventWinners(record.data.winnersJson),
                                      visible: true,
                                    }),
                                  },
                                }}
                                preview={preview}
                                disabled={busy}
                                onChange={(value) =>
                                  updateRecord({
                                    ...record,
                                    data: { ...record.data, winnersJson: value },
                                  })
                                }
                                onBusy={setBusy}
                                onNotice={setNotice}
                              />
                            )}
                          </div>
                        </div>
                      ) : kind === "pantheon" ? (
                        <div className="cms-achievement-editor-card cms-field-wide">
                          <div className="cms-achievement-section cms-achievement-info">
                            {fields
                              .filter((field) => field.type !== "image" && field.type !== "roster")
                              .map(renderField)}
                          </div>
                          <div className="cms-achievement-section">
                            {fields.filter((field) => field.key === "imageUrl").map(renderField)}
                          </div>
                          <div className="cms-achievement-section">
                            {fields.filter((field) => field.type === "roster").map(renderField)}
                          </div>
                          <div className="cms-achievement-section">
                            {fields
                              .filter((field) => field.key === "groupPhotoUrl")
                              .map(renderField)}
                          </div>
                        </div>
                      ) : kind === "settings" ? (
                        <div className="cms-social-editor-card cms-field-wide">
                          {fields.map((field) => (
                            <div className="cms-social-field-section" key={field.key}>
                              {renderField(field)}
                            </div>
                          ))}
                        </div>
                      ) : (
                        fields.map(renderField)
                      )}
                    </div>
                    {saveAttempted && issues.length > 0 && (
                      <p id="cms-validation" className="cms-required-hint" role="alert">
                        {kind === "news"
                          ? missingNewsFields.length
                            ? t(`Заповніть обов’язкові поля: ${missingNewsFields.join(", ")}.`)
                            : t(issues.join(" "))
                          : formatAdminIssues(issues, interfaceLanguage)}
                      </p>
                    )}
                    {!hasStickyEditor && <div className="cms-actions">{renderEditorActions()}</div>}
                  </fieldset>
                </form>
              )}
            </div>
          </section>
        </div>
      </main>
    </>
  );
}
