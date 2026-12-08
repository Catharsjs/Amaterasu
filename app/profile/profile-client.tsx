"use client";
import Image from "next/image";
import { profileLimits, namePattern, nicknamePattern, normalizeName } from "../lib/auth-validation";

import { FormEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { AuthUser } from "../lib/auth";
import { useLanguage } from "../use-language";
import { SiteFooter, SiteHeaderPreview } from "../site-chrome";
import { useEditorToolbar } from "../admin/use-editor-toolbar";
import { DeleteAccount } from "./delete-account";
import { TeamPanels, type TeamPanelsHandle } from "./team-panels";
import { ProfileEmptyState } from "./profile-empty-state";
import { TeamCard } from "../lib/cms/content-views";
import { RegistrationImage } from "../events/registration-fields";
import "../events/event-detail.css";

type Profile = {
  firstName: string;
  lastName: string;
  displayName: string;
  nickname: string;
  avatarKey: string;
  role: string;
  photoUrl?: string;
  telegram?: string;
  discord?: string;
  emailVerified?: boolean;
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
  JSON.stringify([
    profile.firstName,
    profile.lastName,
    profile.nickname,
    profile.photoUrl || "",
    profile.telegram || "",
    profile.discord || "",
  ]);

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
  const contentRef = useRef<HTMLDivElement>(null);
  const profileFormRef = useRef<HTMLFormElement>(null);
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
  const [uploads, setUploads] = useState(0);
  const [toolbarTarget, setToolbarTarget] = useState<HTMLDivElement | null>(null);
  const [editing, setEditing] = useState(false);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const teamPanelsRef = useRef<TeamPanelsHandle>(null);
  const profileViewRef = useRef<HTMLDivElement>(null);
  const profileCardRef = useRef<HTMLDivElement>(null);
  const profileFloatRef = useRef<HTMLDivElement>(null);
  const profileFitRef = useRef<HTMLDivElement>(null);
  const wasEditing = useRef(false);
  useLayoutEffect(() => {
    if (editing) {
      profileFormRef.current
        ?.querySelector<HTMLInputElement>('input[autocomplete="given-name"]')
        ?.focus({ preventScroll: true });
    } else if (wasEditing.current) {
      editButtonRef.current?.focus({ preventScroll: true });
    }
    wasEditing.current = editing;
  }, [editing]);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const panelsRef = useRef<HTMLDivElement>(null);
  useEditorToolbar(toolbarRef, panelsRef, true, tab);
  const localImages = useRef(new Set<string>());
  useEffect(() => {
    const images = localImages.current;
    return () => {
      for (const url of images) URL.revokeObjectURL(url);
    };
  }, []);
  async function previewUpload(file: File) {
    const url = URL.createObjectURL(file);
    localImages.current.add(url);
    return url;
  }

  useLayoutEffect(() => {
    const card = profileCardRef.current;
    const content = contentRef.current;
    const floating = profileFloatRef.current;
    const fit = profileFitRef.current;
    if (!card || !content || !floating || !fit) return;
    const measure = () => {
      if (profileViewRef.current?.hidden) return;
      const styles = getComputedStyle(card);
      const horizontalPadding = parseFloat(styles.paddingLeft) + parseFloat(styles.paddingRight);
      const verticalPadding = parseFloat(styles.paddingTop) + parseFloat(styles.paddingBottom);
      const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
      // Use the document position so scrolling never changes the card's size.
      const top = Math.max(0, card.getBoundingClientRect().top + window.scrollY);
      const availableHeight = Math.max(1, viewportHeight - top - 16);
      const width = floating.offsetWidth;
      const height = floating.offsetHeight;
      if (!width || !height) return;
      const scale = Math.max(
        0,
        Math.min(
          1,
          (card.clientWidth - horizontalPadding) / (width + 24),
          (availableHeight - verticalPadding - 24) / height,
        ),
      );
      card.style.setProperty("--profile-card-scale", String(scale));
      card.style.setProperty("--profile-stage-available", `${availableHeight}px`);
      fit.style.width = `${width * scale}px`;
      fit.style.height = `${height * scale}px`;
      const stageHeight = card.getBoundingClientRect().height;
      if (stageHeight > 0) content.style.setProperty("--profile-view-height", `${stageHeight}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(card);
    observer.observe(floating);
    window.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("resize", measure);
    };
  }, [tab]);

  useLayoutEffect(() => {
    const form = profileViewRef.current;
    const content = contentRef.current;
    if (!form || !content) return;
    const measure = () => {
      const height = form.getBoundingClientRect().height;
      if (height > 0) content.style.setProperty("--profile-panel-height", `${height}px`);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(form);
    return () => observer.disconnect();
  }, []);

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
              telegram: String(stored.telegram || ""),
              discord: String(stored.discord || ""),
              photoUrl: "",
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
  function editField(
    key: "firstName" | "lastName" | "nickname" | "photoUrl" | "telegram" | "discord",
    value: string,
  ) {
    if (!editing || busy || loadFailed) return;
    setProfile((previous) => ({ ...previous, [key]: value }));
    setFieldErrors((previous) => ({ ...previous, [key]: "" }));
    setNotice("");
  }

  function resetProfileDraft() {
    const [firstName, lastName, nickname, photoUrl, telegram, discord] = JSON.parse(
      savedProfile,
    ) as string[];
    setProfile((previous) => ({
      ...previous,
      firstName,
      lastName,
      nickname,
      photoUrl,
      telegram,
      discord,
    }));
    setAttempted(false);
    setFieldErrors({});
    setNotice("");
    setEditing(false);
  }
  function cancelEditing() {
    if (busy || uploads > 0) return;
    resetProfileDraft();
  }

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    if (!editing || saving.current || busy || uploads > 0 || loadFailed || !changed) return;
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
          setEditing(false);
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
        setEditing(false);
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
        <div className="profile-content-centered" ref={contentRef}>
          <div className="profile-toolbar" ref={toolbarRef}>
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
                  onClick={() => {
                    // Clicking even the active tab always opens its overview.
                    wasEditing.current = false;
                    if (editing) resetProfileDraft();
                    teamPanelsRef.current?.closeEditor();
                    setTab(key);
                  }}
                >
                  {label}
                  {key === "requests" && pendingRequests > 0 ? ` (${pendingRequests})` : ""}
                </button>
              ))}
            </nav>
            <div className="profile-toolbar-actions" ref={setToolbarTarget}>
              <div
                className="profile-details-actions profile-account-actions"
                hidden={tab !== "profile"}
              >
                <DeleteAccount
                  email={identity.email}
                  en={en}
                  disabled={preview || busy || loadFailed}
                />
                {editing ? (
                  <>
                    <button type="button" disabled={busy || uploads > 0} onClick={cancelEditing}>
                      {en ? "Cancel" : "\u0421\u043a\u0430\u0441\u0443\u0432\u0430\u0442\u0438"}
                    </button>
                    <button
                      className="account-primary"
                      type="submit"
                      form="profile-details-form"
                      disabled={busy || uploads > 0 || loadFailed || !changed}
                    >
                      {busy
                        ? en
                          ? "Saving..."
                          : "\u0417\u0431\u0435\u0440\u0435\u0436\u0435\u043d\u043d\u044f..."
                        : en
                          ? "Save changes"
                          : "\u0417\u0431\u0435\u0440\u0435\u0433\u0442\u0438 \u0437\u043c\u0456\u043d\u0438"}
                    </button>
                  </>
                ) : (
                  <button
                    ref={editButtonRef}
                    className="account-primary"
                    type="button"
                    disabled={busy || loadFailed}
                    onClick={() => {
                      setNotice("");
                      setEditing(true);
                    }}
                  >
                    {en ? "Edit" : "\u0420\u0435\u0434\u0430\u0433\u0443\u0432\u0430\u0442\u0438"}
                  </button>
                )}
              </div>
            </div>
          </div>
          <div className="profile-tab-content" ref={panelsRef}>
            <div
              className="profile-reference"
              ref={profileViewRef}
              hidden={tab !== "profile"}
              inert={tab !== "profile"}
            >
              <div
                className="profile-player-stage"
                ref={profileCardRef}
                data-editing={editing}
                aria-hidden={editing}
                inert={editing}
              >
                <div className="profile-player-fit" ref={profileFitRef}>
                  <div className="profile-player-scale">
                    <div className="profile-player-float" ref={profileFloatRef}>
                      <TeamCard
                        staticCard
                        showRole={false}
                        portrait={
                          profile.photoUrl ? (
                            <Image
                              src={profile.photoUrl}
                              alt={fullName}
                              width={600}
                              height={750}
                              unoptimized
                            />
                          ) : undefined
                        }
                        lang={en ? "en" : "uk"}
                        member={{
                          firstName: profile.firstName,
                          lastName: profile.lastName,
                          nickname: profile.nickname,
                          imageUrl: profile.photoUrl || "",
                          name: profile.displayName || identity.email,
                        }}
                      />
                      <p className="profile-player-id">
                        ID: {preview ? "N/A" : `#${identity.publicId}`}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <form
                ref={profileFormRef}
                hidden={!editing}
                inert={!editing}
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
                  <section className="profile-hero profile-hero-centered profile-hero-photo">
                    <fieldset
                      className="profile-photo-field"
                      disabled={!editing || busy || loadFailed}
                    >
                      <RegistrationImage
                        preset="portrait"
                        compact
                        showRequirement={false}
                        label={en ? "Photo" : "Фото"}
                        value={profile.photoUrl || ""}
                        onChange={(value) => editField("photoUrl", value)}
                        en={en}
                        onBusy={(delta) => setUploads((n) => n + delta)}
                        previewUpload={preview ? previewUpload : undefined}
                      />
                    </fieldset>
                  </section>
                  <div className="profile-fields-four">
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
                        disabled={!editing || busy || loadFailed}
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
                        disabled={!editing || busy || loadFailed}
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
                        disabled={!editing || busy || loadFailed}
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
                    <label>
                      Telegram
                      <input
                        maxLength={100}
                        value={profile.telegram || ""}
                        disabled={!editing || busy || loadFailed}
                        onChange={(e) => editField("telegram", e.target.value)}
                      />
                    </label>
                    <label>
                      Discord
                      <input
                        maxLength={100}
                        value={profile.discord || ""}
                        disabled={!editing || busy || loadFailed}
                        onChange={(e) => editField("discord", e.target.value)}
                      />
                    </label>
                  </div>
                  {profile.emailVerified === false && (
                    <p role="note">
                      {en
                        ? "To participate in events, verify your email address."
                        : "Для того, щоб приймати участь в подіях, необхідно підтвердити електронну пошту"}
                    </p>
                  )}
                </div>
              </form>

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
                ref={teamPanelsRef}
                tab={tab === "requests" ? "requests" : "teams"}
                en={en}
                preview={preview}
                viewer={{
                  firstName: profile.firstName,
                  lastName: profile.lastName,
                  nickname: profile.nickname,
                  email: identity.email,
                  photoUrl: profile.photoUrl || "",
                  telegram: profile.telegram || "",
                  discord: profile.discord || "",
                  emailVerified: profile.emailVerified === true,
                }}
                toolbarTarget={tab === "teams" ? toolbarTarget : null}
                onPending={setPendingRequests}
              />
            </div>
            {(tab === "integrations" || tab === "matches") && (
              <ProfileEmptyState kind={tab} en={en} />
            )}
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
