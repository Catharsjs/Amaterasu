"use client";

import { ContentList } from "../lib/cms/content-list";
import { usePageCopy } from "../lib/cms/use-content";
import { SiteFooter, SiteHeader } from "../site-chrome";
import { useLanguage } from "../use-language";

const copy = {
  uk: {
    eyebrow: "AMATERASU / ПОДІЇ",
    title: "ТУТ ПОЧИНАЄТЬСЯ ГРА",
    intro:
      "Турніри, трансляції та зустрічі спільноти Amaterasu Esports. Стежте за анонсами й готуйте свою команду до наступного виклику.",
    eventStatus: "Анонс незабаром",
    tournament: "Головний турнір",
    cup: "AMATERASU OPEN CUP 2026",
    cupText:
      "Перший відкритий турнір Amaterasu Esports. Дисципліна, формат, дати та умови реєстрації з’являться після офіційного анонсу.",
    discipline: "Дисципліна",
    format: "Формат",
    dates: "Дати",
    soon: "Буде оголошено",
    registration: "Реєстрація відкриється після анонсу",
    details: "Переглянути регламент",
    tournaments: "Турніри",
    tournamentsTitle: "ЗМАГАННЯ AMATERASU",
    tournamentsText:
      "Окремий простір для відкритих кубків, кваліфікацій і майбутніх ліг організації.",
    openCup: "Відкритий кубок",
    openCupText:
      "Турнір для команд, які хочуть заявити про себе, отримати змагальний досвід і стати частиною спільноти.",
    qualifiers: "Кваліфікації",
    qualifiersText:
      "Відбіркові етапи до основної сітки з прозорими умовами участі й однаковими можливостями для всіх.",
    broadcasts: "Трансляції",
    broadcastsText: "Матчі, результати та ключові моменти турніру на офіційних каналах Amaterasu.",
    regulations: "Регламент турніру",
    regulationsTitle: "ЯК ПРОХОДИТЬ ТУРНІР",
    regulationsIntro:
      "Базова структура майбутніх турнірів Amaterasu. Остаточний регламент конкретної події буде опубліковано до відкриття реєстрації.",
    regulationItems: [
      [
        "01",
        "Реєстрація",
        "Капітан подає заявку, додає склад команди та обов’язково підключає Steam-профілі всіх учасників.",
      ],
      [
        "02",
        "Перевірка складу",
        "Організатори перевіряють заявки, відповідність вимогам і підтверджують допуск команди.",
      ],
      [
        "03",
        "Посів і сітка",
        "Після завершення реєстрації публікуються формат, турнірна сітка, розклад і порядок вибору сторін або карт.",
      ],
      [
        "04",
        "Проведення матчів",
        "Команди з’являються у лобі завчасно, виконують інструкції адміністратора та фіксують результат.",
      ],
      [
        "05",
        "Підсумки",
        "Після перевірки результатів організатори оголошують переможців і публікують підсумковий матеріал.",
      ],
    ],
    rules: "Правила",
    rulesTitle: "ЧЕСНА ГРА — ЄДИНИЙ СТАНДАРТ",
    rulesIntro: "Участь у турнірі означає згоду гравця та команди з правилами події.",
    ruleItems: [
      [
        "Склад команди",
        "Гравець може представляти лише одну команду. Заміни дозволяються тільки в межах, визначених регламентом конкретного турніру.",
      ],
      [
        "Чесна гра",
        "Заборонені чити, скрипти, навмисне використання помилок гри, підставні акаунти та будь-яка зовнішня допомога.",
      ],
      [
        "Поведінка",
        "Образи, погрози, дискримінація, токсична поведінка та навмисне затягування матчів не допускаються.",
      ],
      [
        "Пунктуальність",
        "Команда повинна бути готова до матчу у визначений час. Запізнення може призвести до технічної поразки.",
      ],
      [
        "Зв’язок",
        "Капітан відповідає за комунікацію з адміністраторами та має бути доступним в офіційному Discord-сервері.",
      ],
      [
        "Рішення адміністрації",
        "Спірні ситуації розглядає турнірна адміністрація на основі доказів. Її фінальне рішення є обов’язковим для учасників.",
      ],
    ],
    notice:
      "Повна версія правил із дисципліною, форматом матчів, картами, технічними паузами та санкціями буде додана разом з офіційним анонсом турніру.",
  },
  en: {
    eyebrow: "AMATERASU / EVENTS",
    title: "THIS IS WHERE THE GAME BEGINS",
    intro:
      "Tournaments, broadcasts and Amaterasu Esports community gatherings. Follow the announcements and prepare your team for the next challenge.",
    eventStatus: "Announcement coming soon",
    tournament: "Featured tournament",
    cup: "AMATERASU OPEN CUP 2026",
    cupText:
      "The first open Amaterasu Esports tournament. The game, format, dates and registration terms will appear with the official announcement.",
    discipline: "Game",
    format: "Format",
    dates: "Dates",
    soon: "To be announced",
    registration: "Registration opens after the announcement",
    details: "View regulations",
    tournaments: "Tournaments",
    tournamentsTitle: "AMATERASU COMPETITIONS",
    tournamentsText: "A dedicated space for open cups, qualifiers and future Amaterasu leagues.",
    openCup: "Open cup",
    openCupText:
      "A tournament for teams ready to make their name, gain competitive experience and join the community.",
    qualifiers: "Qualifiers",
    qualifiersText:
      "Qualifying stages for the main bracket with transparent eligibility and equal opportunities for every team.",
    broadcasts: "Broadcasts",
    broadcastsText:
      "Matches, results and tournament highlights across official Amaterasu channels.",
    regulations: "Tournament regulations",
    regulationsTitle: "HOW THE TOURNAMENT WORKS",
    regulationsIntro:
      "The baseline structure for future Amaterasu tournaments. Final event-specific regulations will be published before registration opens.",
    regulationItems: [
      [
        "01",
        "Registration",
        "The captain submits the roster and connects the Steam profiles of every participant.",
      ],
      [
        "02",
        "Roster review",
        "Organisers review applications, verify eligibility and confirm each team’s admission.",
      ],
      [
        "03",
        "Seeding and bracket",
        "Once registration closes, the format, bracket, schedule and side or map selection order are published.",
      ],
      [
        "04",
        "Matches",
        "Teams join the lobby in advance, follow administrator instructions and record the result.",
      ],
      [
        "05",
        "Results",
        "After verification, the organisers announce the winners and publish the final tournament recap.",
      ],
    ],
    rules: "Rules",
    rulesTitle: "FAIR PLAY IS THE ONLY STANDARD",
    rulesIntro: "Entering a tournament means every player and team agrees to the event rules.",
    ruleItems: [
      [
        "Team roster",
        "A player may represent only one team. Substitutions are limited by the regulations of the specific tournament.",
      ],
      [
        "Fair play",
        "Cheats, scripts, deliberate bug abuse, account sharing and any form of outside assistance are prohibited.",
      ],
      [
        "Conduct",
        "Insults, threats, discrimination, toxic behaviour and deliberate match delays are not tolerated.",
      ],
      [
        "Punctuality",
        "Teams must be ready at the scheduled time. Late arrival may result in a default loss.",
      ],
      [
        "Communication",
        "The captain handles administrator communication and must remain available in the official Discord server.",
      ],
      [
        "Admin rulings",
        "Disputes are reviewed by tournament administration based on evidence. Its final ruling is binding.",
      ],
    ],
    notice:
      "The complete rules covering the game, match format, maps, technical pauses and penalties will be added with the official tournament announcement.",
  },
};

export default function EventsPage() {
  const { lang } = useLanguage();
  const t = usePageCopy("events", copy[lang], lang);

  return (
    <>
      <SiteHeader />
      <main className="events-page">
        <section className="events-hero">
          <div className="events-hero-copy">
            <p className="kicker">{t.eyebrow}</p>
            <h1>{t.title}</h1>
            <p>{t.intro}</p>
          </div>
          <div className="events-hero-mark" aria-hidden="true">
            <span>20</span>
            <img src="/assets/amaterasu-logo-vector.svg" alt="" />
            <span>26</span>
          </div>
        </section>

        <section className="featured-tournament">
          <div className="featured-tournament-head">
            <p className="kicker">01 / {t.tournament}</p>
            <span className="event-announcement">
              <i />
              {t.eventStatus}
            </span>
          </div>
          <div className="featured-tournament-grid">
            <div>
              <h2>{t.cup}</h2>
              <p>{t.cupText}</p>
              <a className="primary-btn" href="#regulations">
                {t.details}
                <span>↓</span>
              </a>
            </div>
            <dl>
              <div>
                <dt>{t.discipline}</dt>
                <dd>{t.soon}</dd>
              </div>
              <div>
                <dt>{t.format}</dt>
                <dd>{t.soon}</dd>
              </div>
              <div>
                <dt>{t.dates}</dt>
                <dd>{t.soon}</dd>
              </div>
              <div className="registration-note">
                <dt>2026</dt>
                <dd>{t.registration}</dd>
              </div>
            </dl>
          </div>
        </section>

        <section className="events-tournaments">
          <header>
            <div>
              <p className="kicker">02 / {t.tournaments}</p>
              <h2>{t.tournamentsTitle}</h2>
            </div>
            <p>{t.tournamentsText}</p>
          </header>
          <div className="tournament-types">
            {[
              ["01", t.openCup, t.openCupText],
              ["02", t.qualifiers, t.qualifiersText],
              ["03", t.broadcasts, t.broadcastsText],
            ].map(([number, title, text]) => (
              <article key={number}>
                <b>{number}</b>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="tournament-regulations" id="regulations">
          <header>
            <p className="kicker">03 / {t.regulations}</p>
            <h2>{t.regulationsTitle}</h2>
            <p>{t.regulationsIntro}</p>
          </header>
          <ol>
            {t.regulationItems.map(([number, title, text]) => (
              <li key={number}>
                <b>{number}</b>
                <div>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="tournament-rules" id="rules">
          <header>
            <p className="kicker">04 / {t.rules}</p>
            <h2>{t.rulesTitle}</h2>
            <p>{t.rulesIntro}</p>
          </header>
          <div className="rules-grid">
            {t.ruleItems.map(([title, text], index) => (
              <article key={title}>
                <span>{String(index + 1).padStart(2, "0")}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
          <aside>
            <img src="/assets/amaterasu-logo-vector.svg" alt="" />
            <p>{t.notice}</p>
          </aside>
        </section>
        <ContentList kind="events" />
      </main>
      <SiteFooter />
    </>
  );
}
