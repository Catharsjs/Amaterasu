import type { Metadata } from "next";
import { cookies } from "next/headers";
import { LanguageProvider } from "./use-language";
import "./globals.css";
import "./responsive.css";

export const metadata: Metadata = {
  title: "Amaterasu Esports",
  description:
    "Ukrainian esports tournaments, news and hall of fame for Dota 2 and Counter-Strike 2.",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const lang = (await cookies()).get("amaterasu-language")?.value === "en" ? "en" : "uk";
  return (
    <html lang={lang}>
      <body>
        <LanguageProvider initialLanguage={lang}>{children}</LanguageProvider>
      </body>
    </html>
  );
}
