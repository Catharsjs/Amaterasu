import type { Metadata } from "next";
import { cookies } from "next/headers";
import { LanguageProvider } from "./use-language";
import { SiteDataProvider } from "./site-data";
import { SiteHeaderHost, SitePartnerBar } from "./site-chrome";
import { NavigationScrollReset } from "./navigation-scroll-reset";
import { CopyAttribution } from "./copy-attribution";
import { AnalyticsTracker } from "./analytics-tracker";
import { readPublicContent, readPublicNews } from "./lib/cms/public-data";
import { getCurrentUser } from "./lib/auth";
import { canAccessAdmin, canManageSection, canViewMembers, effectiveRole } from "./lib/access";
import { homeSeo, pageMetadata, siteDescription, siteName, siteUrl } from "./lib/seo";
import { seoLanguage } from "./lib/seo-metadata";
import { StructuredData } from "./structured-data";
import "./globals.css";
import "./responsive.css";
import "./form-controls.css";
import "./confirmation.css";
import "./brand-wordmark.css";

export async function generateMetadata(): Promise<Metadata> {
  return {
    ...pageMetadata("/", homeSeo, await seoLanguage()),
    metadataBase: new URL(siteUrl()),
    applicationName: "Amaterasu Esports",
    icons: {
      icon: [
        { url: "/favicon.ico", sizes: "16x16 32x32 48x48", type: "image/x-icon" },
        { url: "/favicon.svg", sizes: "any", type: "image/svg+xml" },
      ],
      apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
    },
    manifest: "/site.webmanifest",
  };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const lang = (await cookies()).get("amaterasu-language")?.value === "en" ? "en" : "uk";
  const [content, news, user] = await Promise.all([
    readPublicContent()
      .then((result) => ({ ...result, unavailable: false }))
      .catch(() => ({ records: [], preview: false, unavailable: true })),
    readPublicNews()
      .then((posts) => ({ posts, unavailable: false }))
      .catch(() => ({ posts: [], unavailable: true })),
    getCurrentUser().catch(() => null),
  ]);
  const initialData = {
    records: content.records,
    news: news.posts,
    contentUnavailable: content.unavailable,
    newsUnavailable: news.unavailable,
    session: {
      authenticated: Boolean(user),
      canAccessAdmin: Boolean(user && canAccessAdmin(effectiveRole(user.email, user.role))),
      canManageEvents:
        content.preview ||
        Boolean(user && canManageSection(effectiveRole(user.email, user.role), "events")),
      adminHref:
        user && canAccessAdmin(effectiveRole(user.email, user.role))
          ? canViewMembers(effectiveRole(user.email, user.role))
            ? "/admin/members"
            : "/admin/news"
          : undefined,
    },
  };
  return (
    <html lang={lang}>
      <head>
        <link
          rel="preload"
          href="/fonts/the-last-shuriken.ttf"
          as="font"
          type="font/ttf"
          crossOrigin="anonymous"
        />
      </head>
      <body>
        <StructuredData
          data={{
            "@context": "https://schema.org",
            "@graph": [
              {
                "@type": "Organization",
                "@id": siteUrl("/#organization"),
                name: siteName,
                url: siteUrl(),
                logo: siteUrl("/assets/amaterasu-logo.png"),
                description: siteDescription[lang],
                sameAs: content.records
                  .filter(
                    (record) =>
                      record.kind === "settings" &&
                      [
                        "Discord",
                        "Telegram",
                        "YouTube",
                        "TikTok",
                        "Twitch",
                        "Facebook",
                        "Instagram",
                        "X",
                        "LinkedIn",
                      ].includes(String(record.data.name)),
                  )
                  .map((record) => String(record.data.url || ""))
                  .filter((url) => /^https:\/\//.test(url)),
              },
              {
                "@type": "WebSite",
                "@id": siteUrl("/#website"),
                name: siteName,
                url: siteUrl(),
                publisher: { "@id": siteUrl("/#organization") },
                inLanguage: ["uk", "en"],
              },
            ],
          }}
        />
        <LanguageProvider initialLanguage={lang}>
          <SiteDataProvider initialData={initialData}>
            <NavigationScrollReset />
            <AnalyticsTracker />
            <CopyAttribution />
            <SitePartnerBar />
            <SiteHeaderHost>{children}</SiteHeaderHost>
          </SiteDataProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
