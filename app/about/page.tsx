"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import defaults from "../lib/cms/page-defaults.json";
import { usePageCopy } from "../lib/cms/use-content";
import { SiteFooter } from "../site-chrome";
import { useLanguage } from "../use-language";
import { PageMasthead } from "../page-masthead";
import "./about.css";

const historyYears = [
  { year: "2023", id: "first-tournament", titleKey: "tournamentTitle" },
  { year: "2024", id: "rebranding-2024", titleKey: "rebrandTitle" },
  { year: "2025", id: "experience-2025", titleKey: "experienceTitle" },
  { year: "2026", id: "new-era-2026", titleKey: "newEraTitle" },
] as const;

export default function AboutPage() {
  const { lang } = useLanguage();
  const t = usePageCopy("about", defaults.about[lang], lang);
  const historyRef = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState(0);
  const [activeYear, setActiveYear] = useState("2023");

  function scrollRange() {
    const section = historyRef.current;
    if (!section) return { start: 0, distance: 0 };
    const headerBottom =
      document.querySelector(".site-header")?.getBoundingClientRect().bottom ?? 117;
    const start = section.getBoundingClientRect().top + window.scrollY - headerBottom - 24;
    const distance = Math.max(0, section.offsetHeight - window.innerHeight + headerBottom + 48);
    return { start, distance };
  }

  useEffect(() => {
    let frame = 0;
    const update = () => {
      const { start, distance } = scrollRange();
      setProgress(
        distance ? Math.max(0, Math.min(100, ((window.scrollY - start) / distance) * 100)) : 0,
      );
      const headerBottom =
        document.querySelector(".site-header")?.getBoundingClientRect().bottom ?? 117;
      const threshold = headerBottom + (window.innerHeight - headerBottom) * 0.45;
      let currentYear = "2023";
      for (const { year, id } of historyYears) {
        const entry = document.getElementById(id);
        if (entry && entry.getBoundingClientRect().top <= threshold) currentYear = year;
      }
      setActiveYear(currentYear);
    };
    const scheduleUpdate = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    update();
    const observer = new ResizeObserver(scheduleUpdate);
    if (historyRef.current) observer.observe(historyRef.current);
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
    };
  }, []);

  function seek(value: number, smooth = false) {
    const { start, distance } = scrollRange();
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({
      top: start + (distance * value) / 100,
      behavior: smooth && !reducedMotion ? "smooth" : "instant",
    });
  }

  return (
    <>
      <main className="club-story">
        <div className="story-masthead">
          <PageMasthead theme="about" eyebrow={t.eyebrow} title={t.title} intro={t.intro} />
        </div>
        <div className="story-layout">
          <aside
            className="history-ribbon"
            aria-label={lang === "uk" ? "Навігація історією" : "History navigation"}
          >
            <div className="history-ribbon-track">
              <input
                className="history-ribbon-range"
                type="range"
                min="0"
                max="100"
                step="0.1"
                value={progress}
                onChange={(event) => seek(Number(event.target.value))}
                aria-label={lang === "uk" ? "Прокрутити історію" : "Scroll through history"}
                aria-orientation="vertical"
                aria-controls="history-entries"
              />
            </div>
            <nav
              className="history-ribbon-years"
              aria-label={lang === "uk" ? "Роки історії" : "History years"}
            >
              {historyYears.map(({ year, id, titleKey }) => (
                <a
                  key={year}
                  className="history-ribbon-year"
                  href={`#${id}`}
                  aria-current={activeYear === year ? "location" : undefined}
                  aria-label={`${year} — ${t[titleKey]}`}
                >
                  {year}
                </a>
              ))}
            </nav>
          </aside>
          <div ref={historyRef} className="history-entries" id="history-entries">
            <section
              id="first-tournament"
              className="university-tournament club-history-entry"
              aria-labelledby="tournament-title"
            >
              <div className="tournament-introduction">
                <div>
                  <p className="tournament-year">2023</p>
                  <h2 id="tournament-title">{t.tournamentTitle}</h2>
                </div>
                <div className="tournament-copy">
                  <p>{`${t.tournamentIntro} ${t.tournamentText}`}</p>
                </div>
              </div>
              <figure className="tournament-cover">
                <Image
                  unoptimized
                  src="/assets/polymajor.png?v=b6bcf79f1cc7"
                  alt={t.coverAlt}
                  width={1673}
                  height={940}
                  fetchPriority="high"
                  decoding="async"
                />
              </figure>
            </section>
            <section
              id="rebranding-2024"
              className="university-tournament club-history-entry"
              aria-labelledby="rebrand-title"
            >
              <div className="tournament-introduction">
                <div>
                  <p className="tournament-year">2024</p>
                  <h2 id="rebrand-title">{t.rebrandTitle}</h2>
                </div>
                <div className="tournament-copy">
                  <p>{t.rebrandText}</p>
                </div>
              </div>
              <figure className="tournament-cover rebrand-cover">
                <Image
                  unoptimized
                  src="/assets/amaterasu-update-2024.png"
                  alt={
                    lang === "uk"
                      ? "Банер оновлення Amaterasu Esports: червоний напис UPDATE і білі ворота торії на тлі червоного сонця."
                      : "Amaterasu Esports update banner with red UPDATE lettering and white torii gates against a red sun."
                  }
                  width={1080}
                  height={320}
                  loading="lazy"
                  decoding="async"
                />
              </figure>
            </section>
            {[
              {
                year: "2025",
                id: "experience-2025",
                title: t.experienceTitle,
                text: t.experienceText,
              },
              {
                year: "2026",
                id: "new-era-2026",
                title: t.newEraTitle,
                text: t.newEraText.replaceAll("Amaterasu Esports 1.0", "Amaterasu Esports 1.1"),
              },
            ].map(({ year, id, title, text }) => (
              <section
                key={year}
                id={id}
                className="university-tournament club-history-entry"
                aria-labelledby={`${id}-title`}
              >
                <div className="tournament-introduction">
                  <div>
                    <p className="tournament-year">{year}</p>
                    <h2 id={`${id}-title`}>{title}</h2>
                  </div>
                  <div className="tournament-copy">
                    <p>{text}</p>
                  </div>
                </div>
                {year === "2026" && (
                  <figure className="tournament-cover rebrand-cover">
                    <Image
                      unoptimized
                      src="/assets/amaterasu-update-2026-1-1.png"
                      alt={
                        lang === "uk"
                          ? "Банер оновлення Amaterasu Esports 1.1"
                          : "Amaterasu Esports 1.1 update banner"
                      }
                      width={1080}
                      height={320}
                      loading="lazy"
                      decoding="async"
                    />
                  </figure>
                )}
              </section>
            ))}
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
