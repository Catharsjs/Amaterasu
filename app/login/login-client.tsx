"use client";
import {
  validPassword,
  passwordRequirements,
  passwordStrength,
  passwordLimits,
  profileLimits,
  namePattern,
  nicknamePattern,
  normalizeName,
  emailPattern,
} from "../lib/auth-validation";

import Link from "next/link";
import { authCopy } from "./auth-copy";
import { FormEvent, useRef, useState } from "react";
import { useLanguage, type Lang } from "../use-language";
import { SiteFooter } from "../site-chrome";

type Registration = {
  firstName: string;
  lastName: string;
  nickname: string;
  email: string;
  password: string;
  confirmPassword: string;
};

const initialForm: Registration = {
  firstName: "",
  lastName: "",
  nickname: "",
  email: "",
  password: "",
  confirmPassword: "",
};

// The route selects the form; verification and recovery stay in the same flow.
export default function LoginClient({
  returnTo = "/",
  authMode = "login",
  mfaChallenge = false,
}: {
  returnTo?: string;
  authMode?: "login" | "register";
  mfaChallenge?: boolean;
}) {
  const { lang } = useLanguage();
  const t = authCopy[lang];
  const [form, setForm] = useState(initialForm);
  const [login, setLogin] = useState({ email: "", password: "" });
  const [verificationCode, setVerificationCode] = useState("");
  const [verificationEmail, setVerificationEmail] = useState("");
  const [resetPassword, setResetPassword] = useState("");
  const [resetConfirm, setResetConfirm] = useState("");
  const [step, setStep] = useState<"auth" | "verify" | "mfa" | "reset-request" | "reset-confirm">(
    mfaChallenge ? "mfa" : "auth",
  );
  const [notice, setNotice] = useState("");
  const [devCode, setDevCode] = useState("");
  const [busy, setBusy] = useState(false);
  // A ref blocks duplicate submissions before React commits the busy state.
  const requesting = useRef(false);
  const [serverFields, setServerFields] = useState<Record<string, string>>({});
  const [registrationAttempted, setRegistrationAttempted] = useState(false);
  const alternatePath = authMode === "login" ? "/register" : "/login";
  const alternateHref =
    returnTo === "/" ? alternatePath : `${alternatePath}?returnTo=${encodeURIComponent(returnTo)}`;

  function backToForm() {
    if (requesting.current) return;
    setStep("auth");
    setNotice("");
    setServerFields({});
  }

  function updateRegistration(field: keyof Registration, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    setServerFields((current) => ({ ...current, [field]: "" }));
  }

  const requirements = passwordRequirements(form.password);
  const compositionError =
    !requirements.uppercase && !requirements.symbol
      ? t.passwordComposition
      : !requirements.uppercase
        ? t.passwordUppercase
        : !requirements.symbol
          ? t.passwordSymbol
          : "";
  const errors = {
    firstName: namePattern.test(normalizeName(form.firstName)) ? "" : t.errors.firstName,
    lastName: namePattern.test(normalizeName(form.lastName)) ? "" : t.errors.lastName,
    nickname: nicknamePattern.test(form.nickname.trim()) ? "" : t.errors.nickname,
    email: emailPattern.test(form.email.trim()) ? "" : t.errors.email,
    password:
      Array.from(form.password).length < passwordLimits.min
        ? t.passwordTooShort
        : Array.from(form.password).length > passwordLimits.max
          ? t.passwordLength
          : compositionError || (validPassword(form.password) ? "" : t.errors.password),
    confirmPassword:
      form.confirmPassword === form.password && form.confirmPassword ? "" : t.errors.confirm,
  };
  const registrationValid = Object.values(errors).every((error) => !error);

  async function request(path: string, body: unknown) {
    if (requesting.current) return null;
    requesting.current = true;
    setBusy(true);
    setNotice("");
    setServerFields({});
    try {
      const response = await fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) {
        setServerFields(data.fieldErrors || {});
        throw new Error(data.error || "Request failed");
      }
      return data;
    } catch (error) {
      setNotice(
        error instanceof TypeError
          ? lang === "uk"
            ? "Перевірте з’єднання та спробуйте ще раз."
            : "Check your connection and try again."
          : error instanceof Error
            ? error.message
            : "Request failed",
      );
      return null;
    } finally {
      requesting.current = false;
      setBusy(false);
    }
  }

  async function submitLogin(event: FormEvent) {
    event.preventDefault();
    const data = await request("/api/auth/login", login);
    if (data) window.location.href = data.mfaRequired ? "/security" : returnTo;
  }

  async function submitMfa(event: FormEvent) {
    event.preventDefault();
    const data = await request("/api/security", {
      action: "verify",
      code: verificationCode.trim(),
    });
    // Load a fresh document so prefetched admin redirects cannot reuse the MFA challenge.
    if (data) window.location.replace("/");
  }

  async function submitRegistration(event: FormEvent) {
    event.preventDefault();
    setRegistrationAttempted(true);
    if (!registrationValid) {
      setNotice(lang === "uk" ? "Перевірте всі поля форми." : "Check every form field.");
      return;
    }
    const data = await request("/api/auth/register", form);
    if (data) {
      setVerificationEmail(data.email);
      setDevCode(data.devCode || "");
      setStep("verify");
    }
  }

  async function submitVerification(event: FormEvent) {
    event.preventDefault();
    const data = await request("/api/auth/verify-email", {
      email: verificationEmail,
      code: verificationCode,
    });
    if (data) window.location.href = returnTo;
  }

  async function requestPasswordReset(event: FormEvent) {
    event.preventDefault();
    const data = await request("/api/auth/request-password-reset", { email: verificationEmail });
    if (data) {
      setDevCode(data.devCode || "");
      setStep("reset-confirm");
      setNotice(data.message || "");
    }
  }

  async function submitPasswordReset(event: FormEvent) {
    event.preventDefault();
    if (resetPassword !== resetConfirm) {
      setNotice(t.errors.confirm);
      return;
    }
    const data = await request("/api/auth/reset-password", {
      email: verificationEmail,
      code: verificationCode,
      password: resetPassword,
    });
    if (data) {
      setStep("auth");
      setLogin((current) => ({ ...current, email: verificationEmail, password: "" }));
      setNotice(t.resetDone);
      setVerificationCode("");
      setResetPassword("");
      setResetConfirm("");
    }
  }

  if (step === "mfa") {
    return (
      <>
        <main className="account-shell auth-shell auth-shell-wide">
          <section className="auth-card auth-card-wide auth-card-single auth-verification-card">
            <header className="auth-heading auth-heading-centered">
              <div>
                <h1>{lang === "uk" ? "Підтвердження входу" : "Verify sign-in"}</h1>
                <p>
                  {lang === "uk"
                    ? "Введіть код із застосунку-автентифікатора."
                    : "Enter the code from your authenticator app."}
                </p>
              </div>
            </header>
            <form className="verification-form" onSubmit={submitMfa} aria-busy={busy}>
              <label className="auth-field" htmlFor="mfa-code">
                <span>{lang === "uk" ? "Код підтвердження" : "Verification code"}</span>
                <input
                  id="mfa-code"
                  name="code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  required
                  maxLength={24}
                  value={verificationCode}
                  disabled={busy}
                  onChange={(event) => {
                    setVerificationCode(event.target.value);
                    setNotice("");
                  }}
                />
              </label>
              <button
                className="registration-submit"
                type="submit"
                disabled={busy || verificationCode.trim().length < 6}
              >
                {busy ? t.working : lang === "uk" ? "Підтвердити" : "Verify"}
              </button>
              {notice && (
                <p className="auth-notice" role="alert">
                  {notice}
                </p>
              )}
            </form>
          </section>
        </main>
        <SiteFooter />
      </>
    );
  }

  if (step === "reset-request" || step === "reset-confirm") {
    const resetValid = validPassword(resetPassword) && resetPassword === resetConfirm;
    return (
      <>
        <main className="account-shell auth-shell auth-shell-wide">
          <section className="auth-card auth-card-wide auth-card-single auth-verification-card">
            <header className="auth-heading auth-heading-centered">
              <div>
                <h1>{t.resetTitle}</h1>
                <p>
                  {step === "reset-request" ? (
                    t.resetIntro
                  ) : (
                    <>
                      <span>{t.verifyText}</span>
                      <b className="verification-email">{verificationEmail}</b>
                    </>
                  )}
                </p>
              </div>
            </header>
            {step === "reset-request" ? (
              <form className="verification-form" onSubmit={requestPasswordReset}>
                <AuthField
                  id="reset-email"
                  name="email"
                  label={t.email}
                  type="email"
                  value={verificationEmail}
                  autoComplete="email"
                  onChange={setVerificationEmail}
                />
                <button
                  className="registration-submit"
                  type="submit"
                  disabled={busy || !emailPattern.test(verificationEmail)}
                >
                  {busy ? t.working : t.sendReset}
                </button>
                <button
                  className="verification-back"
                  type="button"
                  disabled={busy}
                  onClick={backToForm}
                >
                  ← {t.loginLink}
                </button>
                {notice && (
                  <p className="auth-notice" role="status">
                    {notice}
                  </p>
                )}
              </form>
            ) : (
              <form className="verification-form" onSubmit={submitPasswordReset}>
                <label className="auth-field" htmlFor="verification-code">
                  <span>{t.code}</span>
                  <input
                    id="verification-code"
                    name="code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={verificationCode}
                    onChange={(event) => setVerificationCode(event.target.value.replace(/\D/g, ""))}
                  />
                </label>
                <AuthField
                  id="reset-password"
                  name="password"
                  label={t.newPassword}
                  type="password"
                  value={resetPassword}
                  autoComplete="new-password"
                  onChange={setResetPassword}
                />
                <AuthField
                  id="reset-confirm-password"
                  name="confirmPassword"
                  label={t.confirm}
                  type="password"
                  value={resetConfirm}
                  autoComplete="new-password"
                  onChange={setResetConfirm}
                />
                <PasswordFeedback value={resetPassword} lang={lang} />
                {devCode && (
                  <p className="auth-notice">
                    {t.devCode}: <b>{devCode}</b>
                  </p>
                )}
                <button
                  className="registration-submit"
                  type="submit"
                  disabled={busy || verificationCode.length !== 6 || !resetValid}
                >
                  {busy ? t.working : t.resetPassword}
                </button>
                <button
                  className="verification-back"
                  type="button"
                  disabled={busy}
                  onClick={backToForm}
                >
                  ← {t.loginLink}
                </button>
                {notice && (
                  <p className="auth-notice" role="alert">
                    {notice}
                  </p>
                )}
              </form>
            )}
          </section>
        </main>
        <SiteFooter />
      </>
    );
  }

  if (step === "verify") {
    return (
      <>
        <main className="account-shell auth-shell auth-shell-wide">
          <section className="auth-card auth-card-wide auth-card-single auth-verification-card">
            <header className="auth-heading auth-heading-centered">
              <div>
                <h1>{t.verifyTitle}</h1>
                <p>
                  <span>{t.verifyText}</span>
                  <b className="verification-email">{verificationEmail}</b>
                </p>
              </div>
            </header>
            <form className="verification-form" onSubmit={submitVerification}>
              <label className="auth-field" htmlFor="verification-code">
                <span>{t.code}</span>
                <input
                  id="verification-code"
                  name="code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={verificationCode}
                  onChange={(event) => setVerificationCode(event.target.value.replace(/\D/g, ""))}
                />
              </label>
              {devCode && (
                <p className="auth-notice">
                  {t.devCode}: <b>{devCode}</b>
                </p>
              )}
              <button
                className="registration-submit"
                type="submit"
                disabled={busy || verificationCode.length !== 6}
              >
                {busy ? t.working : t.verify}
              </button>
              <button
                className="verification-back"
                type="button"
                disabled={busy}
                onClick={backToForm}
              >
                ← {t.back}
              </button>
              {notice && (
                <p className="auth-notice" role="alert">
                  {notice}
                </p>
              )}
            </form>
          </section>
        </main>
        <SiteFooter />
      </>
    );
  }

  return (
    <>
      <main className="account-shell auth-shell auth-shell-wide">
        <section className="auth-card auth-card-wide auth-card-single">
          <header className="auth-heading auth-heading-centered">
            <div>
              <h1>{authMode === "login" ? t.login : t.register}</h1>
              {authMode === "login" && <p>{t.loginHint}</p>}
            </div>
          </header>
          <div className="auth-mode-layout">
            {authMode === "login" ? (
              <form
                className="provider-panel email-login-panel"
                onSubmit={submitLogin}
                aria-busy={busy}
              >
                <div className="login-fields">
                  <AuthField
                    id="login-email"
                    name="email"
                    label={t.email}
                    type="email"
                    value={login.email}
                    autoComplete="email"
                    onChange={(value) => setLogin((current) => ({ ...current, email: value }))}
                  />
                  <AuthField
                    id="login-password"
                    name="password"
                    label={t.password}
                    type="password"
                    value={login.password}
                    autoComplete="current-password"
                    recoveryLabel={t.forgot}
                    recoveryDisabled={busy}
                    onRecovery={() => {
                      setVerificationEmail(login.email);
                      setNotice("");
                      setStep("reset-request");
                    }}
                    onChange={(value) => setLogin((current) => ({ ...current, password: value }))}
                  />
                </div>
                <button
                  className="registration-submit"
                  type="submit"
                  disabled={busy || !emailPattern.test(login.email) || !login.password}
                >
                  {busy ? t.working : t.signIn}
                </button>
              </form>
            ) : (
              <form
                className="registration-panel"
                onSubmit={submitRegistration}
                noValidate
                aria-busy={busy}
              >
                <div className="registration-grid">
                  <AuthField
                    id="register-first-name"
                    name="firstName"
                    label={t.firstName}
                    value={form.firstName}
                    error={serverFields.firstName || (form.firstName ? errors.firstName : "")}
                    maxLength={profileLimits.firstName}
                    minLength={2}
                    autoComplete="given-name"
                    onChange={(value) => updateRegistration("firstName", value)}
                  />
                  <AuthField
                    id="register-last-name"
                    name="lastName"
                    label={t.lastName}
                    value={form.lastName}
                    error={serverFields.lastName || (form.lastName ? errors.lastName : "")}
                    maxLength={profileLimits.lastName}
                    minLength={2}
                    autoComplete="family-name"
                    onChange={(value) => updateRegistration("lastName", value)}
                  />
                  <AuthField
                    id="register-nickname"
                    name="nickname"
                    label={t.nickname}
                    value={form.nickname}
                    error={serverFields.nickname || (form.nickname ? errors.nickname : "")}
                    maxLength={profileLimits.nickname}
                    minLength={3}
                    autoComplete="nickname"
                    onChange={(value) => updateRegistration("nickname", value)}
                  />
                  <AuthField
                    id="register-email"
                    name="email"
                    label={t.email}
                    type="email"
                    value={form.email}
                    error={serverFields.email || (form.email ? errors.email : "")}
                    autoComplete="email"
                    onChange={(value) => updateRegistration("email", value)}
                  />
                  <AuthField
                    id="register-password"
                    name="password"
                    label={t.createPassword}
                    type="password"
                    minLength={passwordLimits.min}
                    value={form.password}
                    error={
                      serverFields.password ||
                      (registrationAttempted ||
                      (form.password &&
                        (Array.from(form.password).length < passwordLimits.min ||
                          Array.from(form.password).length > passwordLimits.max))
                        ? errors.password
                        : "")
                    }
                    autoComplete="new-password"
                    onChange={(value) => updateRegistration("password", value)}
                  />
                  <AuthField
                    id="register-confirm-password"
                    name="confirmPassword"
                    label={t.confirm}
                    type="password"
                    value={form.confirmPassword}
                    error={
                      serverFields.confirmPassword ||
                      (form.confirmPassword ? errors.confirmPassword : "")
                    }
                    autoComplete="new-password"
                    onChange={(value) => updateRegistration("confirmPassword", value)}
                  />
                </div>
                <PasswordFeedback value={form.password} lang={lang} />
                <button className="registration-submit" type="submit" disabled={busy}>
                  {busy ? t.working : t.create}
                </button>
              </form>
            )}
          </div>
          <p className="auth-mode-switch">
            {authMode === "login" ? t.noAccount : t.hasAccount}{" "}
            <Link href={alternateHref}>{authMode === "login" ? t.registerLink : t.loginLink}</Link>
          </p>
          {notice && (
            <p className="auth-notice" role="alert">
              {notice}
            </p>
          )}
        </section>
      </main>
      <SiteFooter />
    </>
  );
}

function PasswordFeedback({ value, lang }: { value: string; lang: Lang }) {
  const t = authCopy[lang],
    length = Array.from(value).length;
  const lengthValid = length >= passwordLimits.min && length <= passwordLimits.max;
  const level = passwordStrength(value);
  const message = !lengthValid ? t.passwordLength : t.passwordLevels[level];
  return (
    <div className="auth-password-feedback" data-level={level}>
      <div
        className="auth-password-meter"
        role="meter"
        aria-label={t.passwordStrengthLabel}
        aria-valuemin={0}
        aria-valuemax={4}
        aria-valuenow={level}
        aria-valuetext={message}
      >
        {[1, 2, 3, 4].map((segment) => (
          <i key={segment} data-filled={segment <= level} aria-hidden="true" />
        ))}
      </div>
      {value && (
        <p className="auth-password-status" role="status">
          {message}
        </p>
      )}
    </div>
  );
}

function AuthField({
  label,
  onChange,
  error,
  onRecovery,
  recoveryLabel,
  recoveryDisabled,
  ...props
}: {
  onRecovery?: () => void;
  recoveryLabel?: string;
  recoveryDisabled?: boolean;
  label: string;
  error?: string;
  onChange: (value: string) => void;
  value: string;
  id: string;
  name: string;
  type?: string;
  maxLength?: number;
  minLength?: number;
  autoComplete: string;
}) {
  const errorId = `${props.id}-error`;
  const [revealed, setRevealed] = useState(false);
  const { lang } = useLanguage();
  const password = props.type === "password";
  const inputId = props.id;
  const toggleLabel =
    lang === "uk"
      ? revealed
        ? "\u041f\u0440\u0438\u0445\u043e\u0432\u0430\u0442\u0438 \u043f\u0430\u0440\u043e\u043b\u044c"
        : "\u041f\u043e\u043a\u0430\u0437\u0430\u0442\u0438 \u043f\u0430\u0440\u043e\u043b\u044c"
      : revealed
        ? "Hide password"
        : "Show password";
  return (
    <div className="auth-field">
      <label htmlFor={inputId}>{label}</label>
      <div
        className={`auth-input-wrap${password ? " has-password-toggle" : ""}${onRecovery ? " has-password-recovery" : ""}`}
      >
        <input
          {...props}
          id={inputId}
          type={password && revealed ? "text" : (props.type ?? "text")}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
        {password && (
          <button
            className="auth-password-toggle"
            type="button"
            aria-label={toggleLabel}
            aria-pressed={revealed}
            aria-controls={inputId}
            onClick={() => setRevealed((current) => !current)}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              aria-hidden="true"
            >
              <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
              <circle cx="12" cy="12" r="3" />
              {!revealed && <path d="m3 3 18 18" />}
            </svg>
          </button>
        )}
        {onRecovery && (
          <button
            className="auth-password-recovery"
            type="button"
            title={recoveryLabel}
            aria-label={recoveryLabel}
            disabled={recoveryDisabled}
            onClick={onRecovery}
          >
            ?
          </button>
        )}
      </div>
      {error && (
        <small id={errorId} className="field-error">
          {error}
        </small>
      )}
    </div>
  );
}
