"use client";
import { useState } from "react";
type Session = { id: string; createdAt: string; lastSeenAt: string; current: boolean };
export function SessionManager({ enabled }: { enabled: boolean }) {
  const [rows, setRows] = useState<Session[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [target, setTarget] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [admin, setAdmin] = useState(false);
  async function load(before = "") {
    const response = await fetch(`/api/security/sessions?before=${encodeURIComponent(before)}`, {
      cache: "no-store",
    });
    if (!response.ok)
      throw new Error("Не вдалося завантажити сеанси. Завершіть вхід і спробуйте ще раз.");
    const result = await response.json();
    setRows(result.sessions);
    setNext(result.next);
    const identity = await fetch("/api/auth/session", { cache: "no-store" });
    if (identity.ok) setAdmin((await identity.json()).canAccessAdmin);
  }
  async function refresh(before = "") {
    setBusy(true);
    setNotice("");
    try {
      await load(before);
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function revoke(id: string, administrative = false) {
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch(
        administrative ? "/api/admin/sessions" : "/api/security/sessions",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, password, code, userId: target }),
        },
      );
      if (!response.ok)
        throw new Error(
          "Не вдалося завершити сеанс. Перевірте пароль, новий MFA-код і права доступу.",
        );
      const result = await response.json();
      setPassword("");
      setCode("");
      setNotice("Сеанси завершено.");
      if (result.current) {
        window.dispatchEvent(new Event("amaterasu-logout"));
        await (await import("../admin/draft-session")).clearDraftWorkspace().catch(() => {});
        window.location.assign(new URL("/login", window.location.origin));
      } else await load();
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section>
      <h2>Активні сеанси</h2>
      <button type="button" disabled={busy} onClick={() => void refresh()}>
        Показати / оновити сеанси
      </button>
      <p>
        Для завершення сеансу введіть поточний пароль
        {enabled ? " та новий код автентифікатора" : ""}.
      </p>
      <label>
        Поточний пароль{" "}
        <input
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      {enabled && (
        <label>
          Код MFA{" "}
          <input
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </label>
      )}
      <ul>
        {rows.map((row) => (
          <li key={row.id}>
            {row.current ? "Цей пристрій. " : "Інший пристрій. "}
            Початок: {new Date(row.createdAt).toLocaleString("uk-UA")}; активність:{" "}
            {new Date(row.lastSeenAt).toLocaleString("uk-UA")}
            <button
              type="button"
              disabled={busy || !password || (enabled && !code)}
              onClick={() => void revoke(row.id)}
            >
              Завершити
            </button>
          </li>
        ))}
      </ul>
      {next && (
        <button type="button" disabled={busy} onClick={() => void refresh(next)}>
          Наступні сеанси
        </button>
      )}
      <button
        type="button"
        disabled={busy || !password || (enabled && !code)}
        onClick={() => void revoke("others")}
      >
        Завершити всі інші сеанси
      </button>
      {admin && (
        <div>
          <h3>Відкликання сеансів учасника</h3>
          <label>
            Публічний ID учасника{" "}
            <input value={target} onChange={(e) => setTarget(e.target.value)} />
          </label>
          <button
            type="button"
            disabled={busy || !password || !code || !target}
            onClick={() => void revoke("", true)}
          >
            Завершити сеанси учасника
          </button>
        </div>
      )}
      <p role="status">{notice}</p>
    </section>
  );
}
