"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { SessionManager } from "./session-manager";
export default function SecurityClient({ enabled: initialEnabled }: { enabled: boolean }) {
  const [enabled, setEnabled] = useState(initialEnabled);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [secret, setSecret] = useState("");
  const [codes, setCodes] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [verified, setVerified] = useState(false);
  async function submit(event: FormEvent, action?: string) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch("/api/security", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password,
          code,
          action: action || (secret ? "enroll" : enabled ? "verify" : "setup"),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (data.secret) {
        setSecret(data.secret);
        setVerified(false);
      } else {
        setEnabled(true);
        setVerified(true);
        setSecret("");
        setCode("");
        setPassword("");
        setCodes(data.recoveryCodes || []);
        setNotice("Перевірку пройдено. Доступ до адміністрації відкрито.");
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Помилка запиту.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="security-page" style={{ maxWidth: 620, margin: "80px auto", padding: 24 }}>
      <h1>Безпека акаунта</h1>
      <p>Для адміністративних дій потрібні пароль і код із застосунку-автентифікатора.</p>
      <form onSubmit={submit}>
        <label style={{ display: "grid", gap: 8, margin: "20px 0" }}>
          Поточний пароль
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {secret && (
          <div>
            <p>
              Додайте обліковий запис у Google Authenticator, Microsoft Authenticator або інший
              TOTP-застосунок. Введіть ключ вручну: 6 цифр, зміна кожні 30 секунд.
            </p>
            <code style={{ overflowWrap: "anywhere", userSelect: "all" }}>{secret}</code>
            <p>Цей ключ показується лише під час налаштування. Не передавайте його іншим.</p>
          </div>
        )}
        {(enabled || secret) && (
          <label style={{ display: "grid", gap: 8, margin: "20px 0" }}>
            Код із застосунку або резервний код
            <input
              autoComplete="one-time-code"
              required
              value={code}
              maxLength={32}
              onChange={(e) => setCode(e.target.value)}
            />
          </label>
        )}
        <button type="submit" disabled={busy}>
          {busy
            ? "Перевірка…"
            : secret
              ? "Увімкнути MFA"
              : enabled
                ? "Підтвердити доступ"
                : "Налаштувати MFA"}
        </button>
        {enabled && !secret && (
          <>
            <button
              type="button"
              disabled={busy || !password || !code}
              onClick={(e) => void submit(e, "revoke")}
            >
              Завершити інші сесії
            </button>
            <button
              type="button"
              disabled={busy || !verified || !password}
              onClick={(e) => void submit(e, "setup")}
            >
              Замінити автентифікатор
            </button>
          </>
        )}
      </form>
      <p role="status">{notice}</p>
      <SessionManager enabled={enabled} />
      {codes.length > 0 && (
        <section>
          <h2>Резервні коди</h2>
          <p>
            Збережіть у менеджері паролів. Кожен код одноразовий; повторно цей список не
            показується.
          </p>
          <pre style={{ userSelect: "all" }}>{codes.join("\n")}</pre>
        </section>
      )}
      {verified && (
        <p>
          <Link href="/admin">Перейти до адміністрації</Link>
        </p>
      )}
      <p>
        <Link href="/profile">Повернутися до профілю</Link>
      </p>
    </main>
  );
}
