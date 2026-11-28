"use client";
import { BackLink } from "../back-link";
import { SiteFooter } from "../site-chrome";
import { useLanguage } from "../use-language";
import { MemberProfile } from "../lib/cms/content-views";
import type { Member } from "../lib/cms/content-model";
export default function MemberPageClient({
  member,
  context,
  back = "/",
}: {
  member: Partial<Member> & { name?: string };
  context?: string;
  back?: string;
}) {
  const { lang } = useLanguage();
  return (
    <>
      <main className="member-profile-page">
        <BackLink className="member-profile-back" fallback={back} />
        <MemberProfile member={member} lang={lang} context={context} />
      </main>
      <SiteFooter />
    </>
  );
}
