"use client";

import { useId } from "react";
import { validDate, validTime, type ContentData } from "../lib/cms/content-model";
import {
  currentEventStage,
  eventStageDate,
  eventStageTime,
  eventStagesFor,
} from "../lib/events/event-stages";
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
  const soon = data.dateMode === "soon";
  const eventStages = eventStagesFor(data);
  const activeIndex = eventStages.findIndex((stage) => stage.key === active);
  return (
    <div className="cms-event-stages" role="group" aria-labelledby={`${id}-title`}>
      <div className="cms-event-stages-heading">
        <h2 id={`${id}-title`}>{t("Поточний етап")}</h2>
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
          const minTime =
            eventStages
              .slice(0, index)
              .filter((previous) => eventStageDate(data, previous) === eventStageDate(data, stage))
              .map((previous) => eventStageTime(data, previous))
              .filter(validTime)
              .sort()
              .at(-1) || undefined;
          return (
            <div
              className="cms-event-stage"
              key={stage.key}
              data-active={active === stage.key}
              data-completed={index < activeIndex}
              style={{ animationDelay: `${index * 0.32}s` }}
            >
              <div className="cms-event-stage-details">
                <label className="cms-event-stage-choice">
                  <input
                    type="radio"
                    name={`${id}-active-stage`}
                    value={stage.key}
                    checked={active === stage.key}
                    disabled={disabled || (soon && stage.key !== "announcement")}
                    onChange={() => {
                      if (!soon || stage.key === "announcement")
                        onChange({ ...data, currentStage: stage.key });
                    }}
                  />
                  <span>{label}</span>
                </label>
              </div>
              {soon ? (
                <div className="cms-field cms-date-field">
                  <label htmlFor={`${id}-${stage.key}-date`}>{label}</label>
                  <input
                    id={`${id}-${stage.key}-date`}
                    type="text"
                    value={t("Незабаром")}
                    readOnly
                    disabled={disabled}
                  />
                </div>
              ) : (
                <div className="cms-event-stage-schedule">
                  <DateField
                    label={label}
                    required={data.dateMode === "scheduled"}
                    value={eventStageDate(data, stage)}
                    min={min}
                    disabled={disabled}
                    onChange={(value) => onChange({ ...data, [stage.dateKey]: value })}
                  />
                  <label className="cms-field cms-event-stage-time">
                    <span>{t("Час (необов’язково)")}</span>
                    <input
                      type="time"
                      min={minTime}
                      value={eventStageTime(data, stage)}
                      disabled={disabled}
                      aria-label={`${label} — ${t("Час (необов’язково)")}`}
                      onChange={(event) =>
                        onChange({ ...data, [stage.timeKey]: event.target.value })
                      }
                    />
                  </label>
                </div>
              )}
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
