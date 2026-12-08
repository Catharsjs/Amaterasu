"use client";
import type { EventConsent } from "../lib/events/event-consent";
import { ParticipationRequirements } from "../events/participation-requirements";
import { FormattedText } from "../lib/cms/content-views";
export function TournamentConsent({
  rules,
  en,
  accepted,
  locked,
  onAccepted,
  onLocked,
  disabled = false,
}: {
  rules: EventConsent;
  en: boolean;
  accepted: boolean;
  locked: boolean;
  onAccepted: (value: boolean) => void;
  onLocked: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="tournament-consent">
      <ParticipationRequirements
        text={en ? rules.conditionsEn || rules.conditionsUk : rules.conditionsUk}
        en={en}
      />
      <details>
        <summary>{en ? "Regulations" : "Регламент"}</summary>
        <FormattedText
          text={en ? rules.regulationsEn || rules.regulationsUk : rules.regulationsUk}
        />
      </details>
      <label className="event-rules-consent">
        <input
          type="checkbox"
          checked={accepted && locked}
          disabled={disabled}
          onChange={(e) => {
            onAccepted(e.target.checked);
            onLocked(e.target.checked);
          }}
        />
        <span>
          {en
            ? "I agree to the participation requirements and regulations."
            : "Погоджуюся з умовами участі та регламентом."}
        </span>
      </label>
    </div>
  );
}
