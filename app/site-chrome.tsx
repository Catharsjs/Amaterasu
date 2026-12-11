"use client";
import Image from "next/image";

import {
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import Link from "next/link";
import { useSiteData } from "./site-data";
import { useContent } from "./lib/cms/use-content";
import { useLanguage } from "./use-language";
import { SocialLogo } from "./lib/cms/social-logo";
import { PartnerSliderBar } from "./lib/cms/partner-slider-bar";
import { BrandWordmark } from "./brand-wordmark";

const chromeCopy = {
  uk: {
    nav: ["Події", "Новини", "Партнери", "Про нас"],
    login: "Увійти",
    profile: "Профіль",
    console: "Адмінпанель",
    partners: "Наші партнери",
    rights: "Всі права захищені",
    valveNotice:
      "Dota 2 і Counter-Strike 2 — торговельні марки Valve Corporation. Amaterasu Esports не пов’язаний із Valve та не схвалений нею.",
    mobile: "Меню",
  },
  en: {
    nav: ["Events", "News", "Partners", "About"],
    login: "Sign in",
    profile: "Profile",
    console: "Admin panel",
    partners: "Our partners",
    rights: "All rights reserved",
    valveNotice:
      "Dota 2 and Counter-Strike 2 are trademarks of Valve Corporation. Amaterasu Esports is not affiliated with or endorsed by Valve.",
    mobile: "Menu",
  },
};

type HeaderPreviewUser = { nickname: string; displayName: string };
const HeaderPreviewContext = createContext<Dispatch<
  SetStateAction<HeaderPreviewUser | undefined>
> | null>(null);

export function SiteHeaderHost({ children }: { children: ReactNode }) {
  const [previewUser, setPreviewUser] = useState<HeaderPreviewUser>();
  return (
    <HeaderPreviewContext.Provider value={setPreviewUser}>
      <SiteHeader previewUser={previewUser} />
      {children}
    </HeaderPreviewContext.Provider>
  );
}

export function SiteHeaderPreview({ user }: { user?: HeaderPreviewUser }) {
  const update = useContext(HeaderPreviewContext);
  const nickname = user?.nickname;
  const displayName = user?.displayName;
  useLayoutEffect(() => {
    if (!update || nickname === undefined || displayName === undefined) return;
    update({ nickname, displayName });
    return () => update(undefined);
  }, [update, nickname, displayName]);
  return null;
}

function Brand({ scrollBehavior = "instant" }: { scrollBehavior?: ScrollBehavior }) {
  return (
    <Link
      className="brand"
      href="/"
      scroll={false}
      onNavigate={(event) => {
        if (window.location.pathname === "/") {
          event.preventDefault();
          scrollToPageTop(scrollBehavior);
        }
      }}
      aria-label="Amaterasu Esports"
    >
      <span className="atom-mark atom-small" aria-hidden="true">
        <Image
          src="/assets/amaterasu-logo-lockup.svg"
          alt=""
          width={150}
          height={150}
          unoptimized
          loading="eager"
        />
      </span>
      <BrandWordmark />
    </Link>
  );
}

function SignInIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden="true">
      <path d="M14 4h6v16h-6M3 12h12m-5-5 5 5-5 5" />
    </svg>
  );
}

function AccountMenu({ preview, lang }: { preview: boolean; lang: string }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !ref.current?.contains(event.target))
        ref.current?.removeAttribute("open");
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && ref.current?.open) {
        ref.current.open = false;
        ref.current.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  async function signOut() {
    setBusy(true);
    setError(false);
    try {
      if (preview) sessionStorage.removeItem("amaterasu-profile-preview");
      else if (!(await fetch("/api/auth/logout", { method: "POST" })).ok)
        throw new Error("Logout failed");
      window.dispatchEvent(new Event("amaterasu-logout"));
      await (await import("./admin/draft-session")).clearDraftWorkspace().catch(() => {});
      // Reload the document so the signed-out page cannot reuse the previous session snapshot.
      window.location.assign(new URL("/", window.location.origin));
    } catch {
      setBusy(false);
      setError(true);
    }
  }
  return (
    <details className="header-account" ref={ref}>
      <summary>
        <svg
          viewBox="0 0 32 32"
          fill="none"
          stroke="currentColor"
          strokeWidth="1"
          aria-hidden="true"
        >
          <circle cx="16" cy="10" r="5" />
          <path d="M6 28v-3a10 10 0 0 1 20 0v3" />
        </svg>
        <span>{lang === "uk" ? "ПРОФІЛЬ" : "ACCOUNT"}</span>
      </summary>
      <div className="header-account-dropdown">
        <Link
          href={preview ? "/profile?preview=1" : "/profile"}
          scroll={false}
          onClick={() => ref.current?.removeAttribute("open")}
        >
          {lang === "uk" ? "Профіль" : "Profile"}
        </Link>
        <button type="button" disabled={busy} onClick={() => void signOut()}>
          {lang === "uk" ? "Вийти" : "Sign out"}
        </button>
        {error && (
          <p role="status">
            {lang === "uk"
              ? "Не вдалося вийти. Спробуйте ще раз."
              : "Could not sign out. Try again."}
          </p>
        )}
      </div>
    </details>
  );
}

const compactHeaderQuery = "(max-width: 1200px)";
function subscribeCompactHeader(update: () => void) {
  const query = window.matchMedia(compactHeaderQuery);
  query.addEventListener("change", update);
  return () => query.removeEventListener("change", update);
}
function isCompactHeader() {
  return window.matchMedia(compactHeaderQuery).matches;
}

function scrollToPageTop(behavior: ScrollBehavior = "instant") {
  window.scrollTo({ top: 0, left: 0, behavior });
}

// The root layout keeps this animation mounted across page navigation.
export function SitePartnerBar() {
  const { lang } = useLanguage();
  const content = useContent();
  return <PartnerSliderBar records={content} label={chromeCopy[lang].partners} />;
}

export function SiteHeader({
  previewUser,
}: { previewUser?: { nickname: string; displayName: string } } = {}) {
  const { lang, toggleLanguage } = useLanguage();
  const [menu, setMenu] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { session } = useSiteData();
  const authenticated = session.authenticated;
  const consoleAvailable = session.canAccessAdmin;
  const compact = useSyncExternalStore(subscribeCompactHeader, isCompactHeader, () => false);
  const headerRef = useRef<HTMLElement>(null),
    menuButton = useRef<HTMLButtonElement>(null);
  const navigationId = useId();
  const t = chromeCopy[lang];
  const navigate = () => {
    setMenu(false);
  };
  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (!(event.target instanceof Element)) return;
      if (!headerRef.current?.contains(event.target) || event.target.closest(".header-account"))
        setMenu(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && menu) {
        setMenu(false);
        menuButton.current?.focus();
      }
    };
    const resize = () => setMenu(false);
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    window.addEventListener("resize", resize);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("resize", resize);
    };
  }, [menu]);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 32);
    onScroll();
    window.addEventListener("scroll", onScroll);
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const accountHref = authenticated ? "/profile" : "/login";
  const accountLabel = authenticated ? t.profile : t.login;

  return (
    <>
      <header ref={headerRef} className={scrolled ? "site-header scrolled" : "site-header"}>
        <Brand />
        <nav
          id={navigationId}
          className={menu ? "open" : ""}
          inert={compact && !menu}
          aria-label={t.mobile}
          onClick={(event) => {
            const link = (event.target as Element).closest("a");
            if (
              link?.pathname === window.location.pathname &&
              event.button === 0 &&
              !event.metaKey &&
              !event.ctrlKey &&
              !event.shiftKey &&
              !event.altKey
            )
              scrollToPageTop();
          }}
        >
          <Link href="/" scroll={false} onNavigate={navigate}>
            {lang === "uk" ? "Головна" : "Home"}
          </Link>
          {t.nav.map((item, index) => (
            <Link
              key={item}
              href={
                index === 0
                  ? "/events"
                  : index === 1
                    ? "/news"
                    : index === 2
                      ? "/partners"
                      : "/about"
              }
              scroll={false}
              onNavigate={navigate}
            >
              {item}
            </Link>
          ))}
          {consoleAvailable && (
            <Link
              href={session.adminHref || "/admin"}
              prefetch
              scroll={false}
              onNavigate={navigate}
            >
              {t.console}
            </Link>
          )}
          <button className="mobile-lang-link" type="button" onClick={toggleLanguage}>
            {lang === "uk" ? "UA / EN" : "EN / UA"}
          </button>
          {!authenticated && !previewUser && (
            <Link
              className="mobile-account-link"
              href={accountHref}
              scroll={false}
              onNavigate={navigate}
            >
              <SignInIcon />
              <span>{accountLabel}</span>
            </Link>
          )}
        </nav>
        <div className="header-actions">
          <button className="lang" type="button" onClick={toggleLanguage}>
            {lang === "uk" ? "UA" : "EN"}
            <span>/ {lang === "uk" ? "EN" : "UA"}</span>
          </button>
          {authenticated || previewUser ? (
            <AccountMenu preview={Boolean(previewUser)} lang={lang} />
          ) : (
            <Link className="login" href={accountHref} scroll={false} onNavigate={navigate}>
              <SignInIcon />
              <span>{accountLabel}</span>
            </Link>
          )}
          <button
            ref={menuButton}
            className="menu-btn"
            type="button"
            aria-label={t.mobile}
            aria-expanded={menu}
            aria-controls={navigationId}
            onClick={() => setMenu(!menu)}
          >
            <i />
            <i />
          </button>
        </div>
      </header>
    </>
  );
}

export function SiteFooter() {
  const { lang } = useLanguage();
  const content = useContent();
  const t = chromeCopy[lang];
  return (
    <footer id="footer">
      <Brand scrollBehavior="smooth" />
      <div className="socials">
        {content
          .filter((r) => r.kind === "settings" && r.visible && r.data.name !== "Contact")
          .map((r) => ({
            name: String(r.data.name),
            href: String(r.data.url),
            imageUrl: String(r.data.imageUrl || ""),
          }))
          .map(({ name, href, imageUrl }) => (
            <a key={name} href={href} target="_blank" rel="noreferrer" aria-label={name}>
              <SocialLogo name={name} imageUrl={imageUrl} />
              <span>{name}</span>
            </a>
          ))}
      </div>
      <p className="footer-legal">
        <span className="footer-copyright">
          © 2026 AMATERASU ESPORTS — <span className="footer-rights-full">{t.rights}</span>
          <span className="footer-rights-mobile">All rights reserved.</span>
        </span>
        <span className="footer-valve-notice">{t.valveNotice}</span>
      </p>
    </footer>
  );
}
