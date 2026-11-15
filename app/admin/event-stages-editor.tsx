"use client";

import { useId } from "react";
import { validDate, type ContentData } from "../lib/cms/content-model";
import { currentEventStage, eventStageDate, eventStages } from "../lib/events/event-stages";
import { useAdminTranslation } from "./admin-i18n";
import { DateField } from "./date-field";

export function EventStagesEditor({
  data,
  onChange,
  disabled,
  issues = [],
}: {
  data: ContentData;
  onChange: (data: ContentData) => void;
  disabled?: boolean;
  issues?: string[];
}) {
  const { t, interfaceLanguage } = useAdminTranslation();
  const id = useId();
  const active = currentEventStage(data);
  return (
    <div className="cms-event-stages" role="group" aria-labelledby={`${id}-title`}>
      <div className="cms-event-stages-heading">
        <h2 id={`${id}-title`}>{t("Поточний етап")}</h2>
        <p>{t("Дати необов’язкові. Обраний етап буде активним у шляху події.")}</p>
      </div>
      <div className="cms-event-stages-list" role="radiogroup" aria-labelledby={`${id}-title`}>
        {eventStages.map((stage, index) => {
          const label = stage[interfaceLanguage];
          const min =
            eventStages
              .slice(0, index)
              .map((previous) => eventStageDate(data, previous))
              .filter(validDate)
              .sort()
              .at(-1) || "";
          return (
            <div className="cms-event-stage" key={stage.key} data-active={active === stage.key}>
              <label className="cms-event-stage-choice">
                <input
                  type="radio"
                  name={`${id}-active-stage`}
                  value={stage.key}
                  checked={active === stage.key}
                  disabled={disabled}
                  onChange={() => onChange({ ...data, currentStage: stage.key })}
                />
                <span>{label}</span>
              </label>
              <DateField
                label={`${label} — ${t("Дата")}`}
                value={eventStageDate(data, stage)}
                min={min}
                disabled={disabled}
                onChange={(value) => onChange({ ...data, [stage.dateKey]: value })}
              />
            </div>
          );
        })}
      </div>
      {issues.length > 0 && (
        <p className="cms-field-error" role="alert">
          {issues.map(t).join(" ")}
        </p>
      )}
    </div>
  );
}
