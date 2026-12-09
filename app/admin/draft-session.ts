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
      const request = indexedDB.open("amaterasu-admin-drafts", 2);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains("sessions"))
          request.result.createObjectStore("sessions");
        else request.transaction!.objectStore("sessions").clear(); // Purge every legacy plaintext record, including orphan tabs.
      };
      request.onblocked = () =>
        reject(new Error("Close older admin tabs to upgrade draft storage"));
      request.onsuccess = () => {
        request.result.onversionchange = () => request.result.close();
        resolve(request.result);
      };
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
let persistenceGeneration = 0;
function previewStorage() {
  return (
    process.env.NODE_ENV === "development" &&
    sessionStorage.getItem("amaterasu-local-preview") === "true"
  );
}
async function draftKey() {
  const response = await fetch("/api/admin/draft-key", { cache: "no-store" });
  if (!response.ok) {
    await clearDraftWorkspace();
    throw new Error("Draft session expired");
  }
  const { key } = await response.json();
  return crypto.subtle.importKey(
    "raw",
    Uint8Array.from(key.match(/../g) as string[], (part) => parseInt(part, 16)),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
}
export async function clearDraftWorkspace() {
  persistenceGeneration++;
  sessionStorage.removeItem(sessionKey);
  sessionStorage.removeItem(fallbackKey);
  sessionStorage.removeItem("amaterasu-preview-audit-v1");
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("sessions", "readwrite");
    tx.objectStore("sessions").clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
async function encodeWorkspace(value: DraftWorkspace) {
  if (previewStorage()) return value;
  const key = await draftKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(JSON.stringify(value)),
  );
  return { version: 2, iv: Array.from(iv), data: Array.from(new Uint8Array(encrypted)) };
}
async function decodeWorkspace(value: unknown) {
  if (previewStorage()) return value;
  const key = await draftKey();
  const envelope = value as { version?: number; iv: number[]; data: number[] } | undefined;
  if (envelope?.version !== 2) return null; // Discard unbound legacy plaintext.
  try {
    const bytes = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: new Uint8Array(envelope.iv) },
      key,
      new Uint8Array(envelope.data),
    );
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}
async function readWorkspace(key: string) {
  const db = await openDatabase();
  const stored = await new Promise<unknown>((resolve, reject) => {
    const request = db.transaction("sessions", "readonly").objectStore("sessions").get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return decodeWorkspace(stored);
}
async function writeWorkspace(key: string, value: DraftWorkspace) {
  const generation = persistenceGeneration;
  const encoded = await encodeWorkspace(value);
  const db = await openDatabase();
  if (generation !== persistenceGeneration) return;
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction("sessions", "readwrite");
    transaction.objectStore("sessions").put(encoded, key);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}
export async function persistDraftWorkspace(workspace: DraftWorkspace) {
  const generation = persistenceGeneration;
  const key = sessionStorage.getItem(sessionKey);
  if (!key) throw new Error("Draft session unavailable");
  try {
    await writeWorkspace(key, workspace);
    if (generation === persistenceGeneration) sessionStorage.removeItem(fallbackKey);
  } catch {
    const encoded = await encodeWorkspace(workspace);
    if (generation === persistenceGeneration && sessionStorage.getItem(sessionKey) === key)
      sessionStorage.setItem(fallbackKey, JSON.stringify(encoded));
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
    const reset = () => {
      keyRef.current = "";
      setReady(false);
      setWorkspace(structuredClone(initialWorkspace));
      setContentRecords(null);
      adminSnapshots.current.clear();
    };
    const timer = setInterval(() => {
      if (!previewStorage())
        void draftKey().catch(() => {
          reset();
          window.location.assign(new URL("/login?returnTo=/admin", window.location.origin));
        });
    }, 60000);
    window.addEventListener("amaterasu-logout", reset);
    return () => {
      clearInterval(timer);
      window.removeEventListener("amaterasu-logout", reset);
    };
  }, []);
  useEffect(() => {
    let active = true;
    async function restore() {
      try {
        keyRef.current = sessionStorage.getItem(sessionKey) || crypto.randomUUID();
        sessionStorage.setItem(sessionKey, keyRef.current);
        let stored: unknown;
        const fallback = sessionStorage.getItem(fallbackKey);
        if (fallback) stored = await decodeWorkspace(JSON.parse(fallback));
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
    persistDraftWorkspace(workspace).catch(() => {
      if (active)
        setStorageError("Не вдалося зберегти чернетку. Скопіюйте текст перед оновленням сторінки.");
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
export function DraftSessionProvider({
  children,
  preview = false,
}: {
  children: ReactNode;
  preview?: boolean;
}) {
  useEffect(() => {
    if (process.env.NODE_ENV === "development" && preview)
      sessionStorage.setItem("amaterasu-local-preview", "true");
    else sessionStorage.removeItem("amaterasu-local-preview");
  }, [preview]);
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
      stored = await decodeWorkspace(JSON.parse(sessionStorage.getItem(fallbackKey) || "null"));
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
