"use client";

import Link from "next/link";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSiteData } from "./site-data";
import { useLanguage } from "./use-language";
import { ContentList } from "./lib/cms/content-list";
import { usePageCopy, useContent } from "./lib/cms/use-content";
import { SiteFooter, SiteHeader } from "./site-chrome";
import { EventCard, TeamCard } from "./lib/cms/content-views";
import type { Member } from "./lib/cms/content-model";
import Image from "next/image";
import { newsText } from "./lib/cms/news-localization";

type PostItem = {
  tag: string;
  titleUk: string;
  titleEn: string;
  excerptUk: string;
  excerptEn: string;
  imageUrl: string;
  date: string;
  accent: string;
};

const copy = {
  uk: {
    nav: ["Події", "Новини", "Пантеон", "Партнери", "Про нас"],
    login: "Увійти",
    profile: "Профіль",
    partners: "Наші партнери",
    eyebrow: "Нова ера українського кіберспорту",
    titleA: "МИ ГРАЄМО, ЩОБ",
    titleB: "ЗАЛИШИТИ СЛІД.",
    lead: "Турніри, спільнота та історії, які формують майбутнє Dota 2 і Counter-Strike 2 в Україні.",
    eventsBtn: "Дивитися події",
    joinBtn: "Приєднатися до Discord",
    next: "Наступна подія",
    days: "днів",
    hours: "год",
    min: "хв",
    eventsKicker: "Календар сезону",
    eventsTitle: "Події",
    eventsSub: "Від першої реєстрації до великого фіналу — стежте за кожним матчем Amaterasu.",
    eventsEmpty: "Подій поки немає",
    eventsEmptySub: "Тут з'являтимуться майбутні події",
    filters: ["Актуальні", "Завершені"],
    live: "Зараз",
    upcoming: "Майбутня",
    finished: "Завершена",
    details: "Детальніше",
    newsKicker: "Голос спільноти",
    newsTitle: "Останні новини",
    newsSub: "Офіційні анонси, турнірні історії та обговорення нашої спільноти.",
    forum: "Перейти до форуму",
    replies: "відповідей",
    newsEmpty: "Новин поки немає",
    newsEmptySub: "Перші офіційні матеріали Amaterasu з’являться тут після публікації.",
    pantheonKicker: "Зала слави",
    pantheonTitle: "Пантеон",
    pantheonLink: "Перейти до Пантеону",
    pantheonSub: "Тут назавжди залишаться імена тих, хто підняв перші трофеї Amaterasu.",
    empty: "Перша легенда ще не визначена",
    emptySub: "Можливо, саме твоє ім’я з’явиться тут після наступного фіналу.",
    path: "Шлях до Пантеону",
    aboutKicker: "Про організацію",
    aboutTitle: "Наша арена. Наші правила.",
    about:
      "Amaterasu Esports створює відкритий простір для гравців, команд і фанатів. Ми проводимо чесні турніри, розповідаємо сильні історії та будуємо спільноту, де кожен матч має значення.",
    values: ["Українська сцена", "Чесна конкуренція", "Сильна спільнота"],
    rights: "Всі права захищені",
    mobile: "Меню",
    teamKicker: "Люди Amaterasu",
    teamTitle: "Наша команда",
    teamSub: "Ті, хто будує турніри, трансляції та спільноту навколо гри.",
    landscape: "Шлях воїна",
    landscapeTitle: "Схід сонця над новою ареною",
  },
  en: {
    nav: ["Events", "News", "Pantheon", "Partners", "About"],
    login: "Sign in",
    profile: "Profile",
    partners: "Our partners",
    eyebrow: "A new era of Ukrainian esports",
    titleA: "WE PLAY TO",
    titleB: "LEAVE A MARK.",
    lead: "Tournaments, community and stories shaping the future of Dota 2 and Counter-Strike 2 in Ukraine.",
    eventsBtn: "Explore events",
    joinBtn: "Join our Discord",
    next: "Next event",
    days: "days",
    hours: "hrs",
    min: "min",
    eventsKicker: "Season calendar",
    eventsTitle: "Events",
    eventsSub: "From first registration to the grand final — follow every Amaterasu match.",
    eventsEmpty: "No events yet",
    eventsEmptySub: "Upcoming events will appear here.",
    filters: ["Current", "Finished"],
    live: "Live",
    upcoming: "Upcoming",
    finished: "Finished",
    details: "View details",
    newsKicker: "Community voice",
    newsTitle: "Latest news",
    newsSub: "Official announcements, tournament stories and conversations from our community.",
    forum: "Open forum",
    replies: "replies",
    newsEmpty: "No news yet",
    newsEmptySub: "The first official Amaterasu stories will appear here once published.",
    pantheonKicker: "Hall of fame",
    pantheonTitle: "Pantheon",
    pantheonLink: "Go to Pantheon",
    pantheonSub: "The names of those who lift the first Amaterasu trophies will live here forever.",
    empty: "The first legend is yet to be crowned",
    emptySub: "Your name could be here after the next grand final.",
    path: "Path to the Pantheon",
    aboutKicker: "About us",
    aboutTitle: "Our arena. Our rules.",
    about:
      "Amaterasu Esports creates an open space for players, teams and fans. We run fair tournaments, tell powerful stories and build a community where every match matters.",
    values: ["Ukrainian scene", "Fair competition", "Strong community"],
    rights: "All rights reserved",
    mobile: "Menu",
    teamKicker: "People of Amaterasu",
    teamTitle: "Our team",
    teamSub: "The people building tournaments, broadcasts and the community around the game.",
    landscape: "The warrior’s path",
    landscapeTitle: "Sunrise over a new arena",
  },
};

function HeroTitleText({ text }: { text: string }) {
  return text.split(/(Л)/).map((part, index) =>
    part === "Л" ? (
      <span className="hero-title-letter-l" key={index}>
        {part}
      </span>
    ) : (
      part
    ),
  );
}

function AtomMark({ small = false }: { small?: boolean }) {
  return (
    <span className={`atom-mark ${small ? "atom-small" : ""}`} aria-hidden="true">
      <img
        src={small ? "/assets/amaterasu-logo.png" : "/assets/amaterasu-logo-vector.svg"}
        alt=""
      />
    </span>
  );
}

export default function Home() {
  const heroRef = useRef<HTMLElement>(null);
  const eventsListRef = useRef<HTMLDivElement>(null);
  const { lang } = useLanguage();
  const [filter, setFilter] = useState(0);
  const [scrollY, setScrollY] = useState(0);
  const content = useContent();
  const events = content.filter((r) => r.kind === "events");
  const team = content.filter((r) => r.kind === "team");
  const { news } = useSiteData();
  const posts: (PostItem & { slug: string })[] = news.slice(0, 4).map((post) => ({
    tag: post.category,
    titleUk: post.titleUk,
    titleEn: newsText(post, "en").title,
    excerptUk: post.excerptUk,
    excerptEn: newsText(post, "en").excerpt,
    imageUrl: post.imageUrl,
    slug: post.slug,
    accent: "",
    date: post.publishedAt
      ? new Date(post.publishedAt).toLocaleDateString(lang === "uk" ? "uk-UA" : "en-GB", {
          timeZone: "Europe/Kyiv",
        })
      : "",
  }));
  const t = usePageCopy("home", copy[lang], lang);

  useLayoutEffect(() => {
    const list = eventsListRef.current;
    if (filter !== 0 || !list) return;
    const rememberHeight = () => {
      list.style.setProperty("--current-events-height", `${list.getBoundingClientRect().height}px`);
    };
    rememberHeight();
    const observer = new ResizeObserver(rememberHeight);
    observer.observe(list);
    return () => observer.disconnect();
  }, [filter, content]);

  useLayoutEffect(() => {
    const hero = heroRef.current;
    const title = hero?.querySelector<HTMLElement>(".hero-title");
    const lead = hero?.querySelector<HTMLElement>(".hero-lead");
    if (!hero || !title || !lead) return;

    const alignAxis = () => {
      const axis =
        (title.getBoundingClientRect().bottom + lead.getBoundingClientRect().top) / 2 -
        hero.getBoundingClientRect().top;
      hero.style.setProperty("--hero-axis-y", `${axis}px`);
    };
    alignAxis();
    const observer = new ResizeObserver(alignAxis);
    observer.observe(hero);
    observer.observe(title);
    observer.observe(lead);
    return () => observer.disconnect();
  }, [t.titleA, t.titleB, t.lead]);

  useEffect(() => {
    const onScroll = () => setScrollY(window.scrollY);
    onScroll();
    window.addEventListener("scroll", onScroll);
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const filterLabels = copy[lang].filters;
  const eventGroups = [
    events.filter((event) => event.data.status !== "finished"),
    events.filter((event) => event.data.status === "finished"),
  ];
  const visibleEvents = eventGroups[filter];

  return (
    <>
      <SiteHeader />
      <main>
        <section className="hero" id="top" ref={heroRef}>
          <div className="hero-noise" />
          <div
            className="hero-emblem"
            style={{ transform: `translateY(-50%) rotate(${scrollY * -0.035}deg)` }}
          >
            <div className="sun-orbit orbit-one" aria-hidden="true" />
            <div className="sun-orbit orbit-two" aria-hidden="true" />
            <div className="sun-orbit orbit-three" aria-hidden="true" />
            <div className="hero-axis-ring" aria-hidden="true" />
            <AtomMark />
          </div>
          <div className="hero-content">
            <p className="eyebrow">
              <span />
              {t.eyebrow}
            </p>
            <h1 className="hero-title">
              <span>
                <HeroTitleText text={t.titleA} />
              </span>
              <strong>
                <HeroTitleText text={t.titleB} />
              </strong>
            </h1>
            <p className="hero-lead">{t.lead}</p>
          </div>
          <div className="hero-bottom">
            <div className="hero-actions">
              <a className="primary-btn" href="#events">
                {t.eventsBtn}
                <span>↓</span>
              </a>
              <a
                className="text-btn"
                href={String(
                  content.find((r) => r.kind === "settings" && r.data.name === "Discord")?.data
                    .url || "https://discord.gg/Xgzv2ChtQt",
                )}
                target="_blank"
                rel="noreferrer"
              >
                {t.joinBtn}
                <span>↗</span>
              </a>
            </div>
          </div>
          <div className="scroll-cue">
            <span>SCROLL</span>
            <i />
          </div>
        </section>

        <section className="section events-section" id="events">
          <div className="section-head">
            <div>
              <p className="kicker">01 / {t.eventsKicker}</p>
              <h2>
                {t.eventsTitle}
                <sup>{String(events.length).padStart(2, "0")}</sup>
              </h2>
            </div>
            <p>{t.eventsSub}</p>
          </div>
          <div className="filters">
            {filterLabels.map((f, i) => (
              <button className={filter === i ? "active" : ""} onClick={() => setFilter(i)} key={f}>
                {f}
                <span>{eventGroups[i].length}</span>
              </button>
            ))}
          </div>
          <div className="event-list" ref={eventsListRef}>
            {visibleEvents.length === 0 ? (
              <div className="content-empty event-placeholder event-placeholder-wide">
                <AtomMark small />
                <h3>
                  {filter === 1
                    ? lang === "uk"
                      ? "Завершених подій ще немає"
                      : "No completed events yet"
                    : lang === "uk"
                      ? "Актуальних подій ще немає"
                      : "No current events yet"}
                </h3>
                <p>
                  {filter === 0
                    ? t.eventsEmptySub
                    : lang === "uk"
                      ? "Тут з’являтимуться завершені події."
                      : "Completed events will appear here."}
                </p>
              </div>
            ) : (
              Array.from({ length: filter === 1 ? visibleEvents.length : 2 }, (_, index) => {
                const event = visibleEvents[index];
                return event ? (
                  <EventCard key={event.id} data={event.data} lang={lang} compact />
                ) : (
                  <div className="content-empty event-placeholder" key={`empty-event-${index}`}>
                    <AtomMark small />
                    <h3>
                      {lang === "uk"
                        ? "Працюємо над новими турнірами"
                        : "We’re working on new tournaments"}
                    </h3>
                    <p>{t.eventsEmptySub}</p>
                  </div>
                );
              })
            )}
          </div>
        </section>

        <section className="landscape-section" aria-label={t.landscape}>
          <div className="landscape-copy">
            <p className="kicker">{t.landscape}</p>
            <h2>{t.landscapeTitle}</h2>
          </div>
          <div className="landscape-image" />
        </section>

        <section className="section team-section" id="team">
          <div className="section-head">
            <div>
              <p className="kicker">04 / {t.teamKicker}</p>
              <h2>{t.teamTitle}</h2>
            </div>
            <p>{t.teamSub}</p>
          </div>
          <div className="team-grid">
            {team.map((member) => (
              <TeamCard
                key={member.id}
                member={member.data as Partial<Member>}
                href={`/team/${member.id}`}
                lang={lang}
              />
            ))}
          </div>
        </section>

        <section className="section news-section" id="news">
          <div className="section-head">
            <div>
              <p className="kicker">02 / {t.newsKicker}</p>
              <h2>{t.newsTitle}</h2>
            </div>
            <div>
              <p>{t.newsSub}</p>
              <Link className="text-btn" href="/news">
                {t.forum}
                <span>↗</span>
              </Link>
            </div>
          </div>
          <div className="news-grid">
            {posts.length ? (
              posts.map((p) => (
                <article className="news-card" key={p.slug}>
                  <div className={`news-art ${p.accent}`}>
                    {p.imageUrl ? (
                      <Image
                        className="news-card-photo"
                        src={p.imageUrl}
                        alt=""
                        width={720}
                        height={400}
                        unoptimized
                      />
                    ) : (
                      <AtomMark small />
                    )}
                  </div>
                  <div className="news-copy">
                    <div>
                      {p.tag !== "amaterasu" && <b>{p.tag}</b>}
                      <span>{p.date}</span>
                    </div>
                    <h3>
                      <Link href={`/news/${p.slug}`}>{lang === "uk" ? p.titleUk : p.titleEn}</Link>
                    </h3>
                    <p className="news-card-excerpt">{lang === "uk" ? p.excerptUk : p.excerptEn}</p>
                  </div>
                </article>
              ))
            ) : (
              <div className="content-empty news-empty">
                <AtomMark small />
                <h3>{t.newsEmpty}</h3>
                <p>{t.newsEmptySub}</p>
              </div>
            )}
          </div>
        </section>

        <section className="pantheon-section" id="pantheon">
          <div className="pantheon-rays" />
          <div className="section pantheon-inner">
            <div className="section-head light">
              <div>
                <p className="kicker">03 / {t.pantheonKicker}</p>
                <h2>{t.pantheonTitle}</h2>
              </div>
              <div className="pantheon-heading-actions">
                <p>{t.pantheonSub}</p>
                <Link className="text-btn" href="/pantheon">
                  {t.pantheonLink}
                  <span>↗</span>
                </Link>
              </div>
            </div>
            {content.some((r) => r.kind === "pantheon") ? (
              <ContentList kind="pantheon" />
            ) : (
              <div className="empty-throne">
                <div className="laurel">
                  〈 <AtomMark /> 〉
                </div>
                <h3>{t.empty}</h3>
                <p>{t.emptySub}</p>
                <Link className="primary-btn inverse" href="/pantheon">
                  {t.path}
                  <span>↗</span>
                </Link>
              </div>
            )}
          </div>
        </section>

        <section className="section about-section" id="about">
          <div className="about-mark">
            <AtomMark />
          </div>
          <div>
            <p className="kicker">05 / {t.aboutKicker}</p>
            <h2>{t.aboutTitle}</h2>
            <p className="about-copy">{t.about}</p>
            <div className="values">
              {t.values.map((v, i) => (
                <span key={v}>
                  <b>0{i + 1}</b>
                  {v}
                </span>
              ))}
            </div>
          </div>
        </section>

        <SiteFooter />
      </main>
    </>
  );
}
