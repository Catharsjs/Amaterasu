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

const brandIcons = {
  steam:
    "M11.979 0C5.678 0 .511 4.86.022 11.037l6.432 2.658c.545-.371 1.203-.59 1.912-.59.063 0 .125.004.188.006l2.861-4.142V8.91c0-2.495 2.028-4.524 4.524-4.524 2.494 0 4.524 2.031 4.524 4.527s-2.03 4.525-4.524 4.525h-.105l-4.076 2.911c0 .052.004.105.004.159 0 1.875-1.515 3.396-3.39 3.396-1.635 0-3.016-1.173-3.331-2.727L.436 15.27C1.862 20.307 6.486 24 11.979 24c6.627 0 11.999-5.373 11.999-12S18.605 0 11.979 0zM7.54 18.21l-1.473-.61c.262.543.714.999 1.314 1.25 1.297.539 2.793-.076 3.332-1.375.263-.63.264-1.319.005-1.949s-.75-1.121-1.377-1.383c-.624-.26-1.29-.249-1.878-.03l1.523.63c.956.4 1.409 1.5 1.009 2.455-.397.957-1.497 1.41-2.454 1.012H7.54zm11.415-9.303c0-1.662-1.353-3.015-3.015-3.015-1.665 0-3.015 1.353-3.015 3.015 0 1.665 1.35 3.015 3.015 3.015 1.663 0 3.015-1.35 3.015-3.015zm-5.273-.005c0-1.252 1.013-2.266 2.265-2.266 1.249 0 2.266 1.014 2.266 2.266 0 1.251-1.017 2.265-2.266 2.265-1.253 0-2.265-1.014-2.265-2.265z",
  discord:
    "M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z",
  faceit:
    "M23.999 2.705a.167.167 0 00-.312-.1 1141.27 1141.27 0 00-6.053 9.375H.218c-.221 0-.301.282-.11.352 7.227 2.73 17.667 6.836 23.5 9.134.15.06.39-.08.39-.18z",
  twitch:
    "M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z",
};

const integrations = [
  { id: "steam", name: "Steam", iconPath: brandIcons.steam, required: true },
  { id: "discord", name: "Discord", iconPath: brandIcons.discord, required: false },
  { id: "faceit", name: "FACEIT", iconPath: brandIcons.faceit, required: false },
  { id: "twitch", name: "Twitch", iconPath: brandIcons.twitch, required: false },
];

function IntegrationIcon({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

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

  function integrationNotice(name: string) {
    setNotice(
      en
        ? `${name} connection will become available after OAuth is enabled.`
        : `Підключення ${name} стане доступним після активації OAuth.`,
    );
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
                  <div className="integration-list">
                    {integrations.map((item) => (
                      <article className={`integration-row integration-${item.id}`} key={item.id}>
                        <div className="integration-icon">
                          <IntegrationIcon path={item.iconPath} />
                        </div>
                        <div className="integration-copy">
                          <h3>{item.name}</h3>
                        </div>
                        <button type="button" onClick={() => integrationNotice(item.name)}>
                          {en ? "Connect" : "Підключити"}
                          <span>↗</span>
                        </button>
                      </article>
                    ))}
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
