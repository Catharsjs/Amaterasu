"use client";

import Image from "next/image";
import { FormattedText } from "../lib/cms/content-views";
import { localized } from "../lib/cms/content-model";
import { partnerStatusLabel } from "../lib/cms/partner-status";
import { usePageCopy, useContent } from "../lib/cms/use-content";
import { SiteFooter, SiteHeader } from "../site-chrome";
import { useLanguage } from "../use-language";
import { BrandWordmark } from "../brand-wordmark";
import { PageMasthead } from "../page-masthead";
import { PartnerName } from "./partner-name";
import "./partners.css";

const copy = {
  uk: {
    eyebrow: "AMATERASU / ПАРТНЕРИ",
    title: "ПАРТНЕРСТВА",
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
    title: "PARTNERSHIPS",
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
  const partners = content
    .filter((row) => row.kind === "sponsors" && row.visible && row.data.partnerPage !== false)
    .sort((a, b) => a.sortOrder - b.sortOrder || Math.abs(a.id) - Math.abs(b.id));

  return (
    <>
      <SiteHeader />
      <main className="partners-page">
        <PageMasthead theme="partners" eyebrow={t.eyebrow} title={t.title} intro={t.intro} />

        {partners.length ? (
          partners.map((partner, index) => (
            <section
              className={`partner-slot-section partner-published-section${index % 2 === 1 ? " partner-published-section-reversed" : ""}`}
              key={partner.id}
            >
              <div className="partner-slot-copy">
                <p className="kicker">{partnerStatusLabel(partner.data.status, lang)}</p>
                <PartnerName name={String(partner.data.name || "")} />
                <FormattedText text={localized(partner.data, "description", lang)} />
              </div>
              <a
                className="partner-published-banner"
                href={String(partner.data.url || "/partners")}
                target="_blank"
                rel="noreferrer"
                aria-label={String(partner.data.name || "")}
              >
                <Image
                  src={String(partner.data.imageUrl || "/assets/amaterasu-logo-vector.svg")}
                  alt={String(partner.data.name || "")}
                  width={600}
                  height={300}
                  unoptimized
                />
              </a>
            </section>
          ))
        ) : (
          <section className="partner-slot-section">
            <div className="partner-slot-copy">
              <p className="kicker">{t.slot}</p>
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
        )}

        <section className="partner-collab">
          <div className="partner-collab-inner">
            <div className="collab-orbit orbit-a" aria-hidden="true" />
            <div className="collab-orbit orbit-b" aria-hidden="true" />
            <p className="kicker">{t.label}</p>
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
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
