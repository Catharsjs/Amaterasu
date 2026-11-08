"use client";

import Link from "next/link";

import { usePageCopy, useContent } from "../lib/cms/use-content";
import { SiteFooter, SiteHeader } from "../site-chrome";
import { useLanguage } from "../use-language";

const copy = {
  uk: {
    eyebrow: "AMATERASU / ПРО НАС",
    title: "МИ БУДУЄМО АРЕНУ, ДЕ КОЖЕН МАТЧ МАЄ ЗНАЧЕННЯ",
    intro:
      "Amaterasu Esports — українська кіберспортивна організація, що об’єднує гравців, команди та фанатів навколо чесної конкуренції, сильних історій і живої спільноти.",
    missionLabel: "Наша місія",
    missionTitle: "ДАТИ НОВИМ ІМЕНАМ МІСЦЕ ДЛЯ ВЕЛИКОЇ ГРИ",
    missionText:
      "Ми створюємо відкритий шлях від першої реєстрації до великого фіналу. Проводимо турніри, розвиваємо медіа навколо української сцени та зберігаємо найважливіші перемоги в історії Amaterasu.",
    valuesLabel: "Наші принципи",
    valuesTitle: "ТРИ РЕЧІ, ЯКІ ВИЗНАЧАЮТЬ AMATERASU",
    values: [
      {
        number: "01",
        title: "Українська сцена",
        text: "Розвиваємо простір, у якому українські гравці, команди й автори можуть заявити про себе.",
      },
      {
        number: "02",
        title: "Чесна конкуренція",
        text: "Будуємо турніри з прозорими правилами, повагою до суперника та однаковими можливостями для учасників.",
      },
      {
        number: "03",
        title: "Сильна спільнота",
        text: "Об’єднуємо людей не лише навколо результату матчу, а навколо спільного шляху, історій і емоцій.",
      },
    ],
    gamesLabel: "Наші дисципліни",
    gamesTitle: "ДВІ ГРИ. ОДНА СПІЛЬНОТА.",
    gamesText:
      "Ми розпочинаємо свій шлях із Dota 2 та Counter‑Strike 2 — дисциплін, у яких стратегія, командна робота й характер вирішують усе.",
    founded: "Засновано у 2026 році",
    foundedText:
      "Це лише початок. Події, команди, перемоги та імена, які сформують Amaterasu, ще попереду.",
    ctaLabel: "Станьте частиною Amaterasu",
    ctaTitle: "НАША ІСТОРІЯ ПИШЕТЬСЯ РАЗОМ",
    ctaText:
      "Приєднуйтеся до спільноти, стежте за турнірами та залиште свій слід на новій арені українського кіберспорту.",
    cta: "Приєднатися до Discord",
  },
  en: {
    eyebrow: "AMATERASU / ABOUT US",
    title: "WE ARE BUILDING AN ARENA WHERE EVERY MATCH MATTERS",
    intro:
      "Amaterasu Esports is a Ukrainian esports organisation bringing players, teams and fans together through fair competition, powerful stories and a living community.",
    missionLabel: "Our mission",
    missionTitle: "GIVE NEW NAMES A PLACE TO PLAY FOR SOMETHING BIGGER",
    missionText:
      "We create an open path from first registration to the grand final. We run tournaments, build media around the Ukrainian scene and preserve its defining victories in the history of Amaterasu.",
    valuesLabel: "Our principles",
    valuesTitle: "THREE THINGS THAT DEFINE AMATERASU",
    values: [
      {
        number: "01",
        title: "Ukrainian scene",
        text: "We grow a space where Ukrainian players, teams and creators can make their names known.",
      },
      {
        number: "02",
        title: "Fair competition",
        text: "We build tournaments with transparent rules, respect for every opponent and equal opportunity for participants.",
      },
      {
        number: "03",
        title: "Strong community",
        text: "We unite people not only around match results, but around a shared journey, stories and emotion.",
      },
    ],
    gamesLabel: "Our titles",
    gamesTitle: "TWO GAMES. ONE COMMUNITY.",
    gamesText:
      "Our journey begins with Dota 2 and Counter‑Strike 2 — titles where strategy, teamwork and character decide everything.",
    founded: "Founded in 2026",
    foundedText:
      "This is only the beginning. The events, teams, victories and names that will shape Amaterasu are still ahead.",
    ctaLabel: "Become part of Amaterasu",
    ctaTitle: "WE WRITE OUR STORY TOGETHER",
    ctaText:
      "Join the community, follow our tournaments and leave your mark on a new arena for Ukrainian esports.",
    cta: "Join our Discord",
  },
};

export default function AboutPage() {
  const { lang } = useLanguage();
  const content = useContent();
  const t = usePageCopy("about", copy[lang], lang);

  return (
    <>
      <SiteHeader />
      <main className="about-page">
        <section className="about-page-hero">
          <div className="about-hero-copy">
            <p className="kicker">{t.eyebrow}</p>
            <h1>{t.title}</h1>
            <p>{t.intro}</p>
          </div>
          <div className="about-hero-art" aria-hidden="true">
            <span className="about-orbit about-orbit-a" />
            <span className="about-orbit about-orbit-b" />
            <img src="/assets/amaterasu-logo-vector.svg" alt="" />
          </div>
        </section>

        <section className="about-mission">
          <figure>
            <img src="/assets/amaterasu-dota-cs2-heroes.png" alt="" />
            <figcaption>AMATERASU ESPORTS / 2026</figcaption>
          </figure>
          <div>
            <p className="kicker">01 / {t.missionLabel}</p>
            <h2>{t.missionTitle}</h2>
            <p>{t.missionText}</p>
          </div>
        </section>

        <section className="about-values-block">
          <div className="about-section-heading">
            <p className="kicker">02 / {t.valuesLabel}</p>
            <h2>{t.valuesTitle}</h2>
          </div>
          <div className="about-values-grid">
            {t.values.map((value) => (
              <article key={value.number}>
                <b>{value.number}</b>
                <h3>{value.title}</h3>
                <p>{value.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="about-games">
          <div className="about-games-copy">
            <p className="kicker">03 / {t.gamesLabel}</p>
            <h2>{t.gamesTitle}</h2>
            <p>{t.gamesText}</p>
          </div>
          <div className="about-game-cards">
            <article>
              <span>D2</span>
              <div>
                <b>DOTA 2</b>
                <small>MOBA / TEAM STRATEGY</small>
              </div>
            </article>
            <article>
              <span>CS</span>
              <div>
                <b>COUNTER-STRIKE 2</b>
                <small>FPS / TEAM TACTICS</small>
              </div>
            </article>
          </div>
        </section>

        <section className="about-founded">
          <img src="/assets/amaterasu-logo-hd.png" alt="" />
          <div>
            <p className="kicker">2026 / AMATERASU ESPORTS</p>
            <h2>{t.founded}</h2>
            <p>{t.foundedText}</p>
            <Link className="text-btn" href="/pantheon">
              {lang === "uk" ? "Перейти до Пантеону" : "Explore the Pantheon"}
              <span>↗</span>
            </Link>
          </div>
        </section>

        <section className="about-cta">
          <p className="kicker">04 / {t.ctaLabel}</p>
          <h2>{t.ctaTitle}</h2>
          <p>{t.ctaText}</p>
          <a
            className="primary-btn"
            href={String(
              content.find((r) => r.kind === "settings" && r.data.name === "Discord")?.data.url ||
                "https://discord.gg/Xgzv2ChtQt",
            )}
            target="_blank"
            rel="noreferrer"
          >
            {t.cta}
            <span>↗</span>
          </a>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
