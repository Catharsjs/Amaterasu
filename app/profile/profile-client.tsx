"use client";
import { profileLimits, namePattern, nicknamePattern, normalizeName } from "../lib/auth-validation";

import { FormEvent, useEffect, useRef, useState } from "react";
import type { AuthUser } from "../lib/auth";
import { useLanguage } from "../use-language";
import { SiteFooter, SiteHeaderPreview } from "../site-chrome";
import { DeleteAccount } from "./delete-account";
import { TeamPanels } from "./team-panels";

type Profile = {
  firstName: string;
  lastName: string;
  displayName: string;
  nickname: string;
  avatarKey: string;
  role: string;
};

const emptyProfile: Profile = {
  firstName: "",
  lastName: "",
  displayName: "",
  nickname: "",
  avatarKey: "",
  role: "user",
};
const profileFingerprint = (profile: Profile) =>
  JSON.stringify([profile.firstName, profile.lastName, profile.nickname]);

export default function ProfileClient({
  identity,
  preview = false,
  initialTab = "profile",
}: {
  identity: AuthUser;
  preview?: boolean;
  initialTab?: string;
}) {
  const { lang } = useLanguage();
  const en = lang === "en";
  const saving = useRef(false);
  const [profile, setProfile] = useState<Profile>({ ...emptyProfile, ...identity });
  const [savedProfile, setSavedProfile] = useState(profileFingerprint(identity));
  const [attempted, setAttempted] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [loadFailed, setLoadFailed] = useState(false);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(!preview);
  const [tab, setTab] = useState(
    ["profile", "integrations", "teams", "requests", "matches"].includes(initialTab)
      ? initialTab
      : "profile",
  );
  const [pendingRequests, setPendingRequests] = useState(0);

  useEffect(() => {
    if (preview) {
      const frame = requestAnimationFrame(() => {
        try {
          const stored = JSON.parse(sessionStorage.getItem("amaterasu-profile-preview") || "null");
          if (stored) {
            const restored = {
              ...identity,
              firstName: String(stored.firstName || ""),
              lastName: String(stored.lastName || ""),
              nickname: String(stored.nickname || ""),
              role: "user",
            };
            setProfile(restored);
            setSavedProfile(profileFingerprint(restored));
          }
        } catch {
          /* Use the sample profile when session storage is unavailable. */
        }
      });
      return () => cancelAnimationFrame(frame);
    }
    const controller = new AbortController();
    fetch("/api/profile", { signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok || !data.profile) throw new Error("Profile unavailable");
        return data.profile as Profile;
      })
      .then((data) => {
        if (!controller.signal.aborted) {
          setProfile(data);
          setSavedProfile(profileFingerprint(data));
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [preview, identity]);

  const validation: Record<string, string> = {
    firstName: namePattern.test(normalizeName(profile.firstName))
      ? ""
      : en
        ? "Enter a valid first name (2–30 characters)."
        : "Введіть коректне ім’я (2–30 символів).",
    lastName: namePattern.test(normalizeName(profile.lastName))
      ? ""
      : en
        ? "Enter a valid last name (2–30 characters)."
        : "Введіть коректне прізвище (2–30 символів).",
    nickname: nicknamePattern.test(profile.nickname.trim())
      ? ""
      : en
        ? "Use 3–24 letters, digits, dots, hyphens or underscores."
        : "Використайте 3–24 літери, цифри, крапки, дефіси або підкреслення.",
  };
  const changed = profileFingerprint(profile) !== savedProfile;
  function fieldError(key: string) {
    return fieldErrors[key] || (attempted ? validation[key] : "");
  }
  function editField(key: "firstName" | "lastName" | "nickname", value: string) {
    setProfile((previous) => ({ ...previous, [key]: value }));
    setFieldErrors((previous) => ({ ...previous, [key]: "" }));
    setNotice("");
  }

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    if (saving.current || busy || loadFailed || !changed) return;
    setAttempted(true);
    if (Object.values(validation).some(Boolean)) return;
    saving.current = true;
    setBusy(true);
    setNotice("");
    const next = {
      ...profile,
      firstName: normalizeName(profile.firstName),
      lastName: normalizeName(profile.lastName),
      nickname: profile.nickname.trim(),
    };
    try {
      if (preview) {
        try {
          sessionStorage.setItem("amaterasu-profile-preview", JSON.stringify(next));
          setProfile(next);
          setSavedProfile(profileFingerprint(next));
          setNotice(
            en ? "Test profile saved for this session." : "Тестовий профіль збережено на цю сесію.",
          );
        } catch {
          setNotice(en ? "Session storage is unavailable." : "Сховище сесії недоступне.");
        }
        return;
      }
      setNotice(en ? "Saving…" : "Зберігаємо…");
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(next),
      });
      const data = await response.json();
      if (response.ok) {
        setProfile({ ...next, displayName: [next.firstName, next.lastName].join(" ") });
        setSavedProfile(profileFingerprint(next));
        setFieldErrors({});
        setNotice(en ? "Profile saved." : "Профіль збережено.");
      } else {
        if (data.fieldErrors) setFieldErrors(data.fieldErrors);
        setNotice(
          data.error || (en ? "Could not save the profile." : "Не вдалося зберегти профіль."),
        );
      }
    } catch {
      setNotice(
        en
          ? "Could not save. Check your connection and try again; your changes are still here."
          : "Не вдалося зберегти. Перевірте з’єднання та спробуйте ще раз. Введені дані збережено у формі.",
      );
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  const fullName =
    [profile.firstName, profile.nickname ? `«${profile.nickname}»` : "", profile.lastName]
      .filter(Boolean)
      .join(" ") ||
    profile.displayName ||
    identity.email;

  return (
    <>
      <SiteHeaderPreview
        user={
          preview ? { nickname: profile.nickname, displayName: profile.displayName } : undefined
        }
      />
      <main className="account-shell profile-shell profile-shell-centered">
        <div className="profile-content-centered">
          <nav className="profile-tabs" aria-label={en ? "Profile sections" : "Розділи профілю"}>
            {[
              ["profile", en ? "Profile" : "Профіль"],
              ["integrations", en ? "Integrations" : "Інтеграції"],
              ["teams", en ? "Teams" : "Команди"],
              ["requests", en ? "Requests" : "Запити"],
              ["matches", en ? "Match history" : "Історія матчів"],
            ].map(([key, label]) => (
              <button
                type="button"
                key={key}
                aria-current={tab === key ? "page" : undefined}
                onClick={() => setTab(key)}
              >
                {label}
                {key === "requests" && pendingRequests > 0 ? ` (${pendingRequests})` : ""}
              </button>
            ))}
          </nav>
          <div hidden={tab !== "profile" && tab !== "integrations"}>
            <form
              id="profile-details-form"
              className="profile-details-form"
              onSubmit={saveProfile}
              noValidate
              aria-busy={busy}
            >
              <div className="profile-panel profile-details-panel">
                <div className="panel-heading">
                  <div>
                    <p className="profile-kicker">{en ? "PROFILE" : "ПРОФІЛЬ"}</p>
                  </div>
                </div>
                <section className="profile-hero profile-hero-centered">
                  <svg
                    className="profile-person-icon"
                    viewBox="0 0 32 32"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1"
                    aria-hidden="true"
                  >
                    <circle cx="16" cy="10" r="5" />
                    <path d="M6 28v-3a10 10 0 0 1 20 0v3" />
                  </svg>
                  <div className="profile-title">
                    <h1 title={fullName}>{fullName}</h1>
                    <p className="profile-user-id">
                      ID: {preview ? "N/A" : `#${identity.publicId}`}
                    </p>
                  </div>
                </section>
                <div className="profile-fields-four" hidden={tab !== "profile"}>
                  <label>
                    {en ? "First name" : "Ім’я"}
                    <input
                      maxLength={profileLimits.firstName}
                      minLength={2}
                      value={profile.firstName}
                      onChange={(e) => editField("firstName", e.target.value)}
                      aria-invalid={Boolean(fieldError("firstName"))}
                      aria-describedby={
                        fieldError("firstName") ? "profile-firstName-error" : undefined
                      }
                      disabled={busy || loadFailed}
                      autoComplete="given-name"
                    />
                    {fieldError("firstName") && (
                      <small className="field-error" id="profile-firstName-error">
                        {fieldError("firstName")}
                      </small>
                    )}
                  </label>
                  <label>
                    {en ? "Last name" : "Прізвище"}
                    <input
                      maxLength={profileLimits.lastName}
                      minLength={2}
                      value={profile.lastName}
                      onChange={(e) => editField("lastName", e.target.value)}
                      aria-invalid={Boolean(fieldError("lastName"))}
                      aria-describedby={
                        fieldError("lastName") ? "profile-lastName-error" : undefined
                      }
                      disabled={busy || loadFailed}
                      autoComplete="family-name"
                    />
                    {fieldError("lastName") && (
                      <small className="field-error" id="profile-lastName-error">
                        {fieldError("lastName")}
                      </small>
                    )}
                  </label>
                  <label>
                    {en ? "Nickname" : "Нікнейм"}
                    <input
                      maxLength={profileLimits.nickname}
                      minLength={3}
                      value={profile.nickname}
                      onChange={(e) => editField("nickname", e.target.value)}
                      aria-invalid={Boolean(fieldError("nickname"))}
                      aria-describedby={
                        fieldError("nickname") ? "profile-nickname-error" : undefined
                      }
                      disabled={busy || loadFailed}
                      placeholder="Catharsis"
                    />
                    {fieldError("nickname") && (
                      <small className="field-error" id="profile-nickname-error">
                        {fieldError("nickname")}
                      </small>
                    )}
                  </label>
                  <label>
                    {en ? "Email" : "Електронна пошта"}
                    <input value={identity.email} readOnly aria-readonly="true" />
                  </label>
                </div>
                <section
                  className="integrations-panel profile-integrations-section"
                  hidden={tab !== "integrations"}
                >
                  <div className="panel-heading">
                    <div>
                      <p className="profile-kicker">{en ? "ACCOUNTS" : "АКАУНТИ"}</p>
                      <h2>{en ? "Integrations" : "Інтеграції"}</h2>
                    </div>
                  </div>
                  <div className="profile-tab-empty">
                    <p>{en ? "In development" : "В розробці"}</p>
                  </div>
                </section>
              </div>
            </form>
            <div className="profile-details-actions" hidden={tab !== "profile"}>
              <DeleteAccount
                email={identity.email}
                en={en}
                disabled={preview || busy || loadFailed}
              />
              <button
                className="account-primary"
                type="submit"
                form="profile-details-form"
                disabled={busy || loadFailed || !changed}
              >
                {busy ? (en ? "Saving…" : "Збереження…") : en ? "Save changes" : "Зберегти зміни"}
                <span>↗</span>
              </button>
            </div>

            {loadFailed && (
              <p className="form-notice profile-notice" role="alert">
                {en
                  ? "Could not load the profile. Reload the page to try again."
                  : "Не вдалося завантажити профіль. Оновіть сторінку, щоб спробувати ще раз."}
              </p>
            )}
            {notice && (
              <p className="form-notice profile-notice" role="status">
                {notice}
              </p>
            )}
          </div>
          <div hidden={tab !== "teams" && tab !== "requests"}>
            <TeamPanels
              tab={tab === "requests" ? "requests" : "teams"}
              en={en}
              preview={preview}
              onPending={setPendingRequests}
            />
          </div>
          {tab === "matches" && (
            <section className="profile-team-panel">
              <h2>{en ? "Match history" : "Історія матчів"}</h2>
              <div className="profile-tab-empty">
                <p>{en ? "No matches yet." : "Матчів поки немає."}</p>
              </div>
            </section>
          )}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
