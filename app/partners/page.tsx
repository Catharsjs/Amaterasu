"use client";

import { ContentList } from "../lib/cms/content-list";
import { usePageCopy, useContent } from "../lib/cms/use-content";
import { SiteFooter, SiteHeader } from "../site-chrome";
import { useLanguage } from "../use-language";
import { BrandWordmark } from "../brand-wordmark";

const copy = {
  uk: {
    eyebrow: "AMATERASU / ПАРТНЕРИ",
    title: "СТВОРЮЙМО МАЙБУТНЄ КІБЕРСПОРТУ РАЗОМ",
    intro:
      "Ми відкриті до співпраці з брендами, які поділяють нашу віру в український кіберспорт, чесну конкуренцію та силу спільноти.",
    slot: "Відкритий партнерський слот",
    yourLogo: "ТУТ МОЖЕ БУТИ ВАШ ЛОГОТИП",
    slotText:
      "Станьте одним із перших партнерів Amaterasu Esports і зростайте разом із новою українською кіберспортивною організацією.",
    label: "Наступна колаборація",
    heading: "ВАШ БРЕНД МОЖЕ СТАТИ ЧАСТИНОЮ AMATERASU",
    body: "Турніри, трансляції, контент і жива спільнота — створимо партнерство, яке буде помітним і цінним для обох сторін.",
    contact: "Написати нам",
    note: "Розкажіть коротко про свій бренд і бачення співпраці — ми зв’яжемося з вами.",
    logoAlt: "Логотип Amaterasu Esports",
  },
  en: {
    eyebrow: "AMATERASU / PARTNERS",
    title: "LET’S SHAPE THE FUTURE OF ESPORTS TOGETHER",
    intro:
      "We are open to working with brands that share our belief in Ukrainian esports, fair competition and the power of community.",
    slot: "Open partnership slot",
    yourLogo: "YOUR LOGO COULD BE HERE",
    slotText:
      "Become one of the first Amaterasu Esports partners and grow alongside a new Ukrainian esports organisation.",
    label: "The next collaboration",
    heading: "YOUR BRAND CAN BECOME PART OF AMATERASU",
    body: "Tournaments, broadcasts, content and a living community — let’s build a partnership that is visible and valuable for both sides.",
    contact: "Contact us",
    note: "Tell us briefly about your brand and partnership vision — we will get back to you.",
    logoAlt: "Amaterasu Esports logo",
  },
};

export default function PartnersPage() {
  const { lang } = useLanguage();
  const content = useContent();
  const t = usePageCopy("partners", copy[lang], lang);

  return (
    <>
      <SiteHeader />
      <main className="partners-page">
        <section className="partners-hero">
          <p className="kicker">{t.eyebrow}</p>
          <h1>{t.title}</h1>
          <p>{t.intro}</p>
        </section>

        <section className="partner-slot-section">
          <div className="partner-slot-copy">
            <p className="kicker">01 / {t.slot}</p>
            <h2>{t.yourLogo}</h2>
            <p>{t.slotText}</p>
          </div>
          <div className="partner-placeholder" aria-hidden="true">
            <span>?</span>
            <span>?</span>
            <span>?</span>
            <b>
              YOUR
              <br />
              LOGO
            </b>
          </div>
        </section>

        <section className="partner-collab">
          <div className="collab-orbit orbit-a" aria-hidden="true" />
          <div className="collab-orbit orbit-b" aria-hidden="true" />
          <p className="kicker">02 / {t.label}</p>
          <div className="collab-lockup" aria-label="Amaterasu and future partner">
            <div className="collab-brand">
              <img src="/assets/amaterasu-logo-vector.svg" alt={t.logoAlt} />
              <BrandWordmark />
            </div>
            <strong>×</strong>
            <div className="collab-unknown">???</div>
          </div>
          <h2>{t.heading}</h2>
          <p>{t.body}</p>
          <a
            className="primary-btn partner-contact"
            href={String(
              content.find((r) => r.kind === "settings" && r.data.name === "Contact")?.data.url ||
                "mailto:dmytro.tarnavskyi.pro@gmail.com?subject=Amaterasu%20Esports%20Partnership",
            )}
          >
            {t.contact}
            <span>↗</span>
          </a>
          <small>{t.note}</small>
        </section>
        <ContentList kind="sponsors" />
      </main>
      <SiteFooter />
    </>
  );
}
