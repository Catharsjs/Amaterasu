"use client";
import {
  createContext,
  createElement,
  useContext,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { ContentRecord } from "../lib/cms/config";
import { collections } from "../lib/cms/pages";
import { sliderLayoutKind, publicSliderRecord } from "../lib/cms/partner-slider-layout";

export type DraftWorkspace = {
  section: string;
  language: "uk" | "en";
  drafts: Record<string, ContentRecord>;
  active: Record<string, string>;
  savedRecords?: ContentRecord[];
};
export const initialWorkspace: DraftWorkspace = {
  section: "news",
  language: "uk",
  drafts: {},
  active: {},
};
const sessionKey = "amaterasu-admin-session-v1";
const fallbackKey = "amaterasu-admin-drafts-v1";
let database: Promise<IDBDatabase> | undefined;
function openDatabase() {
  // Use IndexedDB for image-heavy drafts; session storage is the fallback.
  if (!database)
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open("amaterasu-admin-drafts", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("sessions");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  return database;
}
export function restoreWorkspace(value: unknown): DraftWorkspace {
  if (!value || typeof value !== "object") return structuredClone(initialWorkspace);
  const stored = value as Partial<DraftWorkspace>;
  const validKind = (kind: string) => Object.hasOwn(collections, kind) || kind === sliderLayoutKind;
  const validSection = (key: string) =>
    Object.hasOwn(collections, key) ||
    ["home", "events", "partners", "about", "pantheon"].some((page) => key === `page-${page}`);
  const drafts: Record<string, ContentRecord> = {};
  for (const [key, row] of Object.entries(stored.drafts || {})) {
    if (
      row &&
      validKind(row.kind) &&
      Number.isInteger(row.id) &&
      row.data &&
      typeof row.data === "object" &&
      !Array.isArray(row.data) &&
      Object.values(row.data).every((value) =>
        ["string", "number", "boolean"].includes(typeof value),
      )
    )
      drafts[key] = row;
  }
  const active: Record<string, string> = {};
  for (const [section, key] of Object.entries(stored.active || {}))
    if (
      validSection(section) &&
      typeof key === "string" &&
      (drafts[key] || drafts[`${section}-uk`])
    )
      active[section] = key;
  const savedRecords = Array.isArray(stored.savedRecords)
    ? stored.savedRecords.filter(
        (row) =>
          row &&
          validKind(row.kind) &&
          Number.isInteger(row.id) &&
          row.id !== 0 &&
          row.data &&
          typeof row.data === "object" &&
          !Array.isArray(row.data) &&
          Object.values(row.data).every((value) =>
            ["string", "number", "boolean"].includes(typeof value),
          ),
      )
    : [];
  return {
    section:
      stored.section &&
      Object.hasOwn(collections, stored.section) &&
      !stored.section.startsWith("page-")
        ? stored.section
        : "news",
    language: stored.language === "en" ? "en" : "uk",
    drafts,
    active,
    savedRecords,
  };
}
async function readWorkspace(key: string) {
  const db = await openDatabase();
  return new Promise<unknown>((resolve, reject) => {
    const request = db.transaction("sessions", "readonly").objectStore("sessions").get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function writeWorkspace(key: string, value: DraftWorkspace) {
  const db = await openDatabase();
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction("sessions", "readwrite");
    transaction.objectStore("sessions").put(value, key);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}
export async function persistDraftWorkspace(workspace: DraftWorkspace) {
  const key = sessionStorage.getItem(sessionKey);
  if (!key)
    throw new Error("Не вдалося зберегти чернетку для перегляду. Дозвольте сховище браузера.");
  try {
    await writeWorkspace(key, workspace);
    sessionStorage.removeItem(fallbackKey);
  } catch {
    sessionStorage.setItem(fallbackKey, JSON.stringify(workspace));
  }
}
function useDraftSessionState() {
  const [contentRecords, setContentRecords] = useState<ContentRecord[] | null>(null);
  const adminSnapshots = useRef(new Map<string, { current: unknown }>());
  const [workspace, setWorkspace] = useState<DraftWorkspace>(initialWorkspace);
  const [ready, setReady] = useState(false),
    [storageError, setStorageError] = useState("");
  const keyRef = useRef("");
  useEffect(() => {
    let active = true;
    async function restore() {
      try {
        keyRef.current = sessionStorage.getItem(sessionKey) || crypto.randomUUID();
        sessionStorage.setItem(sessionKey, keyRef.current);
        let stored: unknown;
        const fallback = sessionStorage.getItem(fallbackKey);
        if (fallback) stored = JSON.parse(fallback);
        else stored = await readWorkspace(keyRef.current);
        if (active) setWorkspace(restoreWorkspace(stored));
      } catch {
        if (active)
          setStorageError(
            "Браузер заблокував сховище. Чернетки залишаться лише до оновлення сторінки.",
          );
      } finally {
        if (active) setReady(true);
      }
    }
    void restore();
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!ready || !keyRef.current) return;
    let active = true;
    writeWorkspace(keyRef.current, workspace)
      .then(() => sessionStorage.removeItem(fallbackKey))
      .catch(() => {
        try {
          sessionStorage.setItem(fallbackKey, JSON.stringify(workspace));
        } catch {
          if (active)
            setStorageError(
              "Не вдалося зберегти чернетку в браузері. Не оновлюйте сторінку, доки не скопіюєте текст.",
            );
        }
      });
    return () => {
      active = false;
    };
  }, [workspace, ready]);
  return {
    workspace,
    setWorkspace,
    ready,
    storageError,
    contentRecords,
    setContentRecords,
    adminSnapshots,
  };
}

const DraftSessionContext = createContext<ReturnType<typeof useDraftSessionState> | null>(null);
export function DraftSessionProvider({ children }: { children: ReactNode }) {
  const session = useDraftSessionState();
  return createElement(DraftSessionContext.Provider, { value: session }, children);
}
export function useDraftSession() {
  const session = useContext(DraftSessionContext);
  if (!session) throw new Error("Admin draft provider is missing");
  return session;
}

export function useAdminContentRecords(preview: boolean, defaults: ContentRecord[]) {
  const { contentRecords, setContentRecords } = useDraftSession();
  const [previewRecords, setPreviewRecords] = useState(defaults);
  const setRecords: Dispatch<SetStateAction<ContentRecord[]>> = useCallback(
    (next) => {
      if (preview) setPreviewRecords(next);
      else
        setContentRecords((previous) => (typeof next === "function" ? next(previous ?? []) : next));
    },
    [preview, setContentRecords],
  );
  return [
    preview ? previewRecords : (contentRecords ?? []),
    setRecords,
    contentRecords !== null,
  ] as const;
}

export function useAdminSnapshot<T>(key: string) {
  const { adminSnapshots } = useDraftSession();
  let snapshot = adminSnapshots.current.get(key);
  if (!snapshot) {
    snapshot = { current: null };
    adminSnapshots.current.set(key, snapshot);
  }
  return snapshot as { current: T | null };
}

export async function readPreviewPublishedRecords() {
  const key = sessionStorage.getItem(sessionKey);
  if (!key) return [];
  let stored: unknown;
  try {
    stored = await readWorkspace(key);
  } catch {
    try {
      stored = JSON.parse(sessionStorage.getItem(fallbackKey) || "null");
    } catch {
      stored = null;
    }
  }
  return (restoreWorkspace(stored).savedRecords || [])
    .filter(
      (row) =>
        (row.visible || row.kind === "settings") &&
        ["news", "events", "sponsors", "settings", sliderLayoutKind].includes(row.kind),
    )
    .map(publicSliderRecord);
}
