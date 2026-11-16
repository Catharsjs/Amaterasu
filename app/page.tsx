"use client";

import Link from "next/link";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSiteData } from "./site-data";
import { useLanguage } from "./use-language";
import { usePageCopy, useContent } from "./lib/cms/use-content";
import { SiteFooter } from "./site-chrome";
import { EventCard, PantheonCard, TeamCard } from "./lib/cms/content-views";
import type { Member } from "./lib/cms/content-model";
import Image from "next/image";
import { newsText } from "./lib/cms/news-localization";
import { newsExcerpt } from "./lib/cms/news-excerpt";
import { categoryName } from "./news/news-data";
import { latestTournamentWinners } from "./lib/cms/event-winners";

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
    joinBtn: "DISCORD спільнота",
    next: "Наступна подія",
    days: "днів",
    hours: "год",
    min: "хв",
    eventsKicker: "Календар сезону",
    eventsTitle: "Події",
    eventsSub: "Від першої реєстрації до великого фіналу — стежте за подіями Amaterasu Esports.",
    eventsEmpty: "Подій поки немає",
    eventsEmptySub: "Тут з'являтимуться майбутні події",
    filters: ["Усі", "Актуальні", "Завершені"],
    live: "Зараз",
    upcoming: "Майбутня",
    finished: "Завершена",
    details: "Детальніше",
    newsKicker: "Голос спільноти",
    newsTitle: "Новини",
    newsSub: "Офіційні анонси, турнірні історії та обговорення нашої спільноти.",
    forum: "Перейти до форуму",
    replies: "відповідей",
    newsEmpty: "Новин поки немає",
    newsEmptySub: "Перші офіційні матеріали Amaterasu з’являться тут після публікації.",
    pantheonKicker: "Зала слави",
    pantheonTitle: "Пантеон",
    pantheonSub: "Тут назавжди залишаться імена тих, хто підняв над головою чемпіонський кубок.",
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
    teamTitle: "Команда",
    teamSub: "Ті, хто об'єднує нашу спільноту",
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
    joinBtn: "DISCORD community",
    next: "Next event",
    days: "days",
    hours: "hrs",
    min: "min",
    eventsKicker: "Season calendar",
    eventsTitle: "Events",
    eventsSub: "From first registration to the grand final — follow Amaterasu Esports events.",
    eventsEmpty: "No events yet",
    eventsEmptySub: "Upcoming events will appear here.",
    filters: ["All", "Current", "Finished"],
    live: "Live",
    upcoming: "Upcoming",
    finished: "Finished",
    details: "View details",
    newsKicker: "Community voice",
    newsTitle: "News",
    newsSub: "Official announcements, tournament stories and conversations from our community.",
    forum: "Open forum",
    replies: "replies",
    newsEmpty: "No news yet",
    newsEmptySub: "The first official Amaterasu stories will appear here once published.",
    pantheonKicker: "Hall of fame",
    pantheonTitle: "Pantheon",
    pantheonSub:
      "The names of those who raised the championship trophy above their heads will live here forever.",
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
    teamTitle: "Team",
    teamSub: "The people who bring our community together",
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

function SectionDescription({ text }: { text: string }) {
  const words = text.trim().split(/\s+/);
  let split = 1;
  let difference = Infinity;
  for (let index = 1; index < words.length; index++) {
    const next = Math.abs(
      words.slice(0, index).join(" ").length - words.slice(index).join(" ").length,
    );
    if (next < difference) {
      split = index;
      difference = next;
    }
  }
  return (
    <p>
      <span>{words.slice(0, split).join(" ")}</span> <span>{words.slice(split).join(" ")}</span>
    </p>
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
  const latestWinners = latestTournamentWinners(content);
  const events = content.filter((r) => r.kind === "events");
  const team = content.filter((r) => r.kind === "team");
  const { news } = useSiteData();
  const posts: (PostItem & { slug: string })[] = news.slice(0, 3).map((post) => ({
    tag: post.category,
    titleUk: post.titleUk,
    titleEn: newsText(post, "en").title,
    excerptUk: post.excerptUk || newsExcerpt(post.bodyUk),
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
  const landscapeWords = t.landscapeTitle.trim().split(/\s+/);
  const pantheonIntro = [
    "Тут назавжди залишаться імена тих, хто підняв перші трофеї Amaterasu.",
    "The names of those who lift the first Amaterasu trophies will live here forever.",
  ].includes(t.pantheonSub)
    ? copy[lang].pantheonSub
    : t.pantheonSub;
  const teamIntro = [
    "Ті, хто будує турніри, трансляції та спільноту навколо гри.",
    "The people building tournaments, broadcasts and the community around the game.",
  ].includes(t.teamSub)
    ? copy[lang].teamSub
    : t.teamSub;
  const discordLabel = ["Приєднатися до Discord", "Join our Discord"].includes(t.joinBtn)
    ? copy[lang].joinBtn
    : t.joinBtn;
  const eventsIntro =
    t.eventsSub === "Від першої реєстрації до великого фіналу — стежте за кожним матчем Amaterasu."
      ? copy.uk.eventsSub
      : t.eventsSub === "From first registration to the grand final — follow every Amaterasu match."
        ? copy.en.eventsSub
        : t.eventsSub;

  useLayoutEffect(() => {
    const list = eventsListRef.current;
    if (filter === 2 || !list) return;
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
    [...events].sort((a, b) => Math.abs(b.id) - Math.abs(a.id)),
    events.filter((event) => event.data.status !== "finished"),
    events.filter((event) => event.data.status === "finished"),
  ];
  const visibleEvents = filter === 0 ? eventGroups[0].slice(0, 2) : eventGroups[filter];

  return (
    <>
      <main className="home-page">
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
                className="primary-btn primary-btn-light"
                href={String(
                  content.find((r) => r.kind === "settings" && r.data.name === "Discord")?.data
                    .url || "https://discord.gg/Xgzv2ChtQt",
                )}
                target="_blank"
                rel="noreferrer"
              >
                {discordLabel}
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
          <div className="section-head section-head-balanced">
            <div>
              <h2>{t.eventsTitle}</h2>
            </div>
            <SectionDescription text={eventsIntro} />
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
                  {filter === 2
                    ? lang === "uk"
                      ? "Завершених подій ще немає"
                      : "No completed events yet"
                    : filter === 0
                      ? lang === "uk"
                        ? "Подій поки немає"
                        : "No events yet"
                      : lang === "uk"
                        ? "Актуальних подій ще немає"
                        : "No current events yet"}
                </h3>
              </div>
            ) : (
              Array.from(
                { length: filter === 2 ? Math.max(2, visibleEvents.length) : 2 },
                (_, index) => {
                  const event = visibleEvents[index];
                  return event ? (
                    <EventCard key={event.id} id={event.id} data={event.data} lang={lang} compact />
                  ) : (
                    <div className="content-empty event-placeholder" key={`empty-event-${index}`}>
                      <AtomMark small />
                      <h3>
                        {lang === "uk"
                          ? "Працюємо над новими подіями"
                          : "We’re working on new events"}
                      </h3>
                    </div>
                  );
                },
              )
            )}
          </div>
        </section>

        <section className="landscape-section" aria-label={t.landscape}>
          <div className="landscape-copy">
            <h2>
              <span>{landscapeWords.slice(0, 2).join(" ")}</span>{" "}
              <strong>
                {lang === "en" ? (
                  landscapeWords.slice(2).join(" ")
                ) : (
                  <>
                    {landscapeWords.slice(2, 4).join(" ")}
                    <br />
                    {landscapeWords.slice(4).join(" ")}
                  </>
                )}
              </strong>
            </h2>
          </div>
          <div className="landscape-image" />
        </section>

        <section className="section news-section" id="news">
          <div className="section-head section-head-balanced">
            <div>
              <h2>{t.newsTitle}</h2>
            </div>
            <SectionDescription text={t.newsSub} />
          </div>
          <div className="news-grid home-news-list">
            {posts.length ? (
              posts.map((p, index) => (
                <Link
                  className={`news-card${index === 2 ? " news-card-teaser" : ""}`}
                  key={p.slug}
                  href={`/news/${p.slug}`}
                  scroll={false}
                  onNavigate={() => window.scrollTo({ top: 0, left: 0, behavior: "instant" })}
                  aria-hidden={index === 2 ? true : undefined}
                  inert={index === 2 ? true : undefined}
                >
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
                    {p.tag && p.tag !== "amaterasu" && (
                      <div>
                        <b>{categoryName(p.tag, lang)}</b>
                      </div>
                    )}
                    <h3>{lang === "uk" ? p.titleUk : p.titleEn}</h3>
                    <p className="news-card-excerpt">{lang === "uk" ? p.excerptUk : p.excerptEn}</p>
                    <span className="news-card-date">{p.date}</span>
                  </div>
                </Link>
              ))
            ) : (
              <div className="content-empty news-empty">
                <AtomMark small />
                <h3>{t.newsEmpty}</h3>
                <p>{t.newsEmptySub}</p>
              </div>
            )}
          </div>
          {posts.length > 0 && (
            <div className="news-section-actions">
              <Link
                className="primary-btn news-forum-action"
                href="/news"
                scroll={false}
                onNavigate={() => window.scrollTo({ top: 0, left: 0, behavior: "instant" })}
              >
                {t.forum}
                <span>↗</span>
              </Link>
            </div>
          )}
        </section>

        <section className="pantheon-section" id="pantheon">
          <div className="pantheon-rays" />
          <div className="section pantheon-inner">
            <div className="section-head section-head-balanced light">
              <div>
                <h2>{t.pantheonTitle}</h2>
              </div>
              <SectionDescription text={pantheonIntro} />
            </div>
            {latestWinners ? (
              <section className="section cms-public-list">
                <div className="content-pantheon-list">
                  <PantheonCard data={latestWinners.data} id={latestWinners.id} lang={lang} />
                </div>
              </section>
            ) : (
              <div className="empty-throne">
                <div className="laurel">
                  〈 <AtomMark /> 〉
                </div>
                <h3>{t.empty}</h3>
                <p>{t.emptySub}</p>
              </div>
            )}
          </div>
        </section>

        <section className="section" id="team">
          <div className="section-head">
            <div>
              <h2>{t.teamTitle}</h2>
            </div>
            <p>{teamIntro}</p>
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

        <SiteFooter />
      </main>
    </>
  );
}
