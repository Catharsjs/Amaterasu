import type { ReactNode } from "react";
import { FormattedText } from "../lib/cms/content-views";

export function ParticipationRequirements({
  text,
  en,
  children,
}: {
  text: string;
  en: boolean;
  children?: ReactNode;
}) {
  if (!text) return null;
  return (
    <section className="event-participation-block" aria-labelledby="event-participation-title">
      <div className="event-detail-section-label">
        <h2 id="event-participation-title">{en ? "Participation requirements" : "Умови участі"}</h2>
      </div>
      <FormattedText text={text} />
      {children}
    </section>
  );
}
