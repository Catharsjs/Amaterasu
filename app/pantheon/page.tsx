"use client";

import { ContentList } from "../lib/cms/content-list";
import { usePageCopy } from "../lib/cms/use-content";
import { SiteFooter, SiteHeader } from "../site-chrome";
import { useLanguage } from "../use-language";

const copy = {
  uk: {
    eyebrow: "AMATERASU / ПАНТЕОН",
    title: "ІСТОРІЯ, ЯКУ МИ ПИШЕМО РАЗОМ",
    intro: "Хронологія Amaterasu Esports — від першої ідеї до майбутніх турнірів, команд і легенд.",
    chapter: "Початок шляху",
    body: "Amaterasu Esports створює відкритий простір для гравців, команд і фанатів. Ми проводимо чесні турніри, розповідаємо сильні історії та будуємо спільноту, де кожен матч має значення.",
    beginning: "Все тільки починається",
    beginningText:
      "Наступні події, перемоги й імена з’являтимуться тут у міру того, як розвиватиметься історія Amaterasu.",
  },
  en: {
    eyebrow: "AMATERASU / PANTHEON",
    title: "A STORY WE WRITE TOGETHER",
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

  return (
    <>
      <SiteHeader />
      <main className="history-page">
        <section className="history-hero">
          <p className="kicker">{t.eyebrow}</p>
          <h1>{t.title}</h1>
          <p>{t.intro}</p>
        </section>

        <nav
          className="history-years"
          aria-label={lang === "uk" ? "Роки історії" : "History years"}
        >
          <a className="active" href="#year-2026">
            2026
          </a>
        </nav>

        <section className="history-timeline" id="year-2026">
          <div className="history-year">
            <span>20</span>
            <strong>26</strong>
          </div>
          <div className="history-line" aria-hidden="true">
            <i />
          </div>
          <article className="history-entry">
            <div className="history-entry-copy">
              <p className="kicker">01 / {t.chapter}</p>
              <h2>AMATERASU ESPORTS</h2>
              <p>{t.body}</p>
            </div>
            <figure>
              <img src="/assets/amaterasu-dota-cs2-heroes.png" alt="" />
              <figcaption>AMATERASU / 2026</figcaption>
            </figure>
          </article>
          <div className="history-future">
            <img src="/assets/amaterasu-logo-vector.svg" alt="" />
            <div>
              <h3>{t.beginning}</h3>
              <p>{t.beginningText}</p>
            </div>
          </div>
        </section>
        <ContentList kind="pantheon" />
      </main>
      <SiteFooter />
    </>
  );
}
