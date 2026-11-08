import type { Metadata } from "next";
import { cookies } from "next/headers";
import { LanguageProvider } from "./use-language";
import { SiteDataProvider } from "./site-data";
import { readPublicContent, readPublicNews } from "./lib/cms/public-data";
import { getCurrentUser } from "./lib/auth";
import { canAccessAdmin, effectiveRole } from "./lib/access";
import "./globals.css";
import "./responsive.css";
import "./brand-wordmark.css";

export const metadata: Metadata = {
  title: "Amaterasu Esports",
  description:
    "Ukrainian esports tournaments, news and hall of fame for Dota 2 and Counter-Strike 2.",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const lang = (await cookies()).get("amaterasu-language")?.value === "en" ? "en" : "uk";
  const [content, news, user] = await Promise.all([
    readPublicContent().catch(() => ({ records: [], preview: false })),
    readPublicNews().catch(() => []),
    getCurrentUser().catch(() => null),
  ]);
  const initialData = {
    records: content.records,
    news,
    session: {
      authenticated: Boolean(user),
      canAccessAdmin: Boolean(user && canAccessAdmin(effectiveRole(user.email, user.role))),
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
        <LanguageProvider initialLanguage={lang}>
          <SiteDataProvider initialData={initialData}>{children}</SiteDataProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
