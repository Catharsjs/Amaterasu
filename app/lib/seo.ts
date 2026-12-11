import type { Metadata } from "next";

export const siteName = "Amaterasu Esports";
export const siteDescription = {
  uk: "Amaterasu Esports — українська кіберспортивна організація, турнірний організатор і спільнота Dota 2 та CS2. Турніри, новини й події для гравців і команд.",
  en: "Amaterasu Esports is a Ukrainian esports organisation, tournament organiser and Dota 2 and CS2 community. Explore tournaments, news and community events.",
};
export type SeoLanguage = "uk" | "en";
export type SeoCopy = Record<SeoLanguage, { title: string; description: string }>;

export function siteUrl(path = "/") {
  const origin = new URL(process.env.PUBLIC_SITE_URL || "https://amaterasu-esports.pp.ua").origin;
  return new URL(path, `${origin}/`).toString();
}

export function pageMetadata(path: string, copy: SeoCopy, lang: SeoLanguage): Metadata {
  const { title, description } = copy[lang];
  const url = new URL(siteUrl(path));
  url.search = "";
  url.hash = "";
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url.toString() },
    openGraph: {
      type: "website",
      siteName,
      title,
      description,
      url: url.toString(),
      locale: lang === "uk" ? "uk_UA" : "en_US",
      images: [{ url: siteUrl("/opengraph-image.png"), width: 1200, height: 630 }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [siteUrl("/opengraph-image.png")],
    },
  };
}

export const homeSeo: SeoCopy = {
  uk: {
    title: "Amaterasu Esports — українська кіберспортивна організація",
    description: siteDescription.uk,
  },
  en: {
    title: "Amaterasu Esports — Ukrainian esports organisation",
    description: siteDescription.en,
  },
};

export const publicPageSeo: Record<string, SeoCopy> = {
  "/events": {
    uk: {
      title: "Турніри Dota 2 та CS2 — Amaterasu Esports",
      description:
        "Календар турнірів Dota 2 та Counter-Strike 2 і подій спільноти Amaterasu Esports. Переглядайте анонси, умови участі, регламенти та результати.",
    },
    en: {
      title: "Dota 2 and CS2 tournaments — Amaterasu Esports",
      description:
        "Explore Dota 2 and Counter-Strike 2 tournaments and Amaterasu community events. Find announcements, participation requirements, rules and results.",
    },
  },
  "/news": {
    uk: {
      title: "Новини Dota 2, CS2 та спільноти — Amaterasu Esports",
      description:
        "Новини Dota 2 та Counter-Strike 2, анонси турнірів і життя української кіберспортивної спільноти Amaterasu Esports.",
    },
    en: {
      title: "Dota 2, CS2 and community news — Amaterasu Esports",
      description:
        "Read Dota 2 and Counter-Strike 2 news, tournament announcements and stories from the Ukrainian esports community at Amaterasu Esports.",
    },
  },
  "/about": {
    uk: {
      title: "Про організацію та спільноту — Amaterasu Esports",
      description:
        "Історія Amaterasu Esports — української кіберспортивної організації, турнірного організатора та спільноти гравців Dota 2 і Counter-Strike 2.",
    },
    en: {
      title: "About our organisation and community — Amaterasu Esports",
      description:
        "Discover Amaterasu Esports, a Ukrainian esports organisation, tournament organiser and community for Dota 2 and Counter-Strike 2 players.",
    },
  },
  "/partners": {
    uk: {
      title: "Партнери та співпраця — Amaterasu Esports",
      description:
        "Партнери Amaterasu Esports та співпраця з українською кіберспортивною організацією: турніри Dota 2 і CS2, трансляції та події спільноти.",
    },
    en: {
      title: "Partners and collaboration — Amaterasu Esports",
      description:
        "Meet the partners of Amaterasu Esports and explore collaboration with a Ukrainian esports organisation on Dota 2 and CS2 tournaments and community events.",
    },
  },
};

export const noIndex: Metadata = {
  robots: { index: false, follow: true },
  alternates: { canonical: null },
};

export function serializeJsonLd(value: unknown) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

export function publicImageUrl(value: string) {
  if (!value || !/^(https?:\/\/|\/(?!\/))/.test(value)) return undefined;
  try {
    return new URL(value, siteUrl()).toString();
  } catch {
    return undefined;
  }
}
