"use client";
import Link from "next/link";
import { SiteHeader, SiteFooter } from "../site-chrome";
import { useLanguage } from "../use-language";
import { MemberProfile } from "../lib/cms/content-views";
import type { Member } from "../lib/cms/content-model";
export default function MemberPageClient({
  member,
  context,
  back = "/#team",
}: {
  member: Partial<Member> & { name?: string };
  context?: string;
  back?: string;
}) {
  const { lang } = useLanguage();
  return (
    <>
      <SiteHeader />
      <main className="member-profile-page">
        <Link className="member-profile-back" href={back}>
          ← {lang === "uk" ? "Повернутися до команди" : "Back to the team"}
        </Link>
        <MemberProfile member={member} lang={lang} context={context} />
      </main>
      <SiteFooter />
    </>
  );
}
