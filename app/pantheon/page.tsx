"use client";

import { useContent, usePageCopy } from "../lib/cms/use-content";
import { ContentList } from "../lib/cms/content-list";
import { pantheonRecords } from "../lib/cms/event-winners";
import { SiteFooter } from "../site-chrome";
import { useLanguage } from "../use-language";
import { PageMasthead } from "../page-masthead";
import "./pantheon.css";

const copy = {
  uk: {
    eyebrow: "AMATERASU / ПАНТЕОН",
    title: "НАША ІСТОРІЯ",
    intro: "Хронологія Amaterasu Esports — від першої ідеї до майбутніх турнірів, команд і легенд.",
    chapter: "Початок шляху",
    body: "Amaterasu Esports створює відкритий простір для гравців, команд і фанатів. Ми проводимо чесні турніри, розповідаємо сильні історії та будуємо спільноту, де кожен матч має значення.",
    beginning: "Все тільки починається",
    beginningText:
      "Наступні події, перемоги й імена з’являтимуться тут у міру того, як розвиватиметься історія Amaterasu.",
  },
  en: {
    eyebrow: "AMATERASU / PANTHEON",
    title: "OUR HISTORY",
    intro:
      "The Amaterasu Esports timeline — from the first idea to future tournaments, teams and legends.",
    chapter: "The journey begins",
    body: "Amaterasu Esports creates an open space for players, teams and fans. We run fair tournaments, tell powerful stories and build a community where every match matters.",
    beginning: "This is only the beginning",
    beginningText:
      "Future events, victories and names will appear here as the Amaterasu story continues to unfold.",
  },
};

export default function PantheonPage() {
  const { lang } = useLanguage();
  const t = usePageCopy("pantheon", copy[lang], lang);
  const hasWinners = pantheonRecords(useContent()).length > 0;

  return (
    <>
      <main className="history-page">
        <PageMasthead theme="pantheon" eyebrow={t.eyebrow} title={t.title} intro={t.intro} />

        {hasWinners ? (
          <ContentList kind="pantheon" />
        ) : (
          <section className="history-timeline history-timeline-empty" id="year-2026">
            <div className="history-line" aria-hidden="true" />
            <div className="history-future">
              <div>
                <h3>{t.beginning}</h3>
                <p>{t.beginningText}</p>
              </div>
            </div>
          </section>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
