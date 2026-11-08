"use client";
import { profileLimits } from "../lib/auth-validation";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import {
  achievementSlots,
  achievementRosterValue,
  missingMemberFields,
} from "../lib/cms/achievement-roster";
import type { Member } from "../lib/cms/content-model";
import { useAdminTranslation } from "./admin-i18n";
import { PhotoPicker } from "./content-editors";

export function AchievementRosterEditor({
  value,
  onChange,
  preview,
  disabled,
  onBusy,
  onNotice,
}: {
  value: string;
  onChange: (value: string) => void;
  preview: boolean;
  disabled: boolean;
  onBusy: (value: boolean) => void;
  onNotice: (value: string) => void;
}) {
  const { t } = useAdminTranslation();
  const [active, setActive] = useState(0);
  const id = useId(),
    tabs = useRef<HTMLDivElement>(null);
  const slots = achievementSlots(value),
    member = slots[active];
  const required = true;
  function update(key: keyof Member, text: string) {
    onChange(
      achievementRosterValue(
        slots.map((row, index) => (index === active ? { ...row, [key]: text } : row)),
      ),
    );
  }
  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number | undefined;
    if (event.key === "ArrowRight") next = (index + 1) % slots.length;
    if (event.key === "ArrowLeft") next = (index + slots.length - 1) % slots.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = slots.length - 1;
    if (next !== undefined) {
      event.preventDefault();
      setActive(next);
      tabs.current?.querySelector<HTMLButtonElement>(`[data-slot="${next}"]`)?.focus();
    }
  }
  return (
    <div className="cms-achievement-roster">
      <div
        ref={tabs}
        className="cms-achievement-tabs"
        role="tablist"
        aria-label={t("Учасники команди")}
      >
        {slots.map((row, index) => {
          const complete = missingMemberFields(row, preview).length === 0;
          return (
            <button
              type="button"
              key={row.id}
              role="tab"
              id={`${id}-tab-${index}`}
              aria-controls={`${id}-member`}
              aria-selected={active === index}
              aria-label={`${t(`Гравець №${index + 1}`)}${complete ? ` — ${t("Заповнено")}` : ""}`}
              tabIndex={active === index ? 0 : -1}
              data-slot={index}
              disabled={disabled}
              className={`cms-achievement-tab${active === index ? " is-active" : ""}${complete ? " is-complete" : ""}`}
              onClick={() => setActive(index)}
              onKeyDown={(event) => navigate(event, index)}
            >
              <span>{t(`Гравець №${index + 1}`)}</span>
            </button>
          );
        })}
      </div>
      <div
        id={`${id}-member`}
        role="tabpanel"
        aria-labelledby={`${id}-tab-${active}`}
        className="cms-achievement-member-panel"
      >
        <div className="cms-achievement-member-fields">
          {(
            [
              ["firstName", "Ім’я"],
              ["nickname", "Нікнейм"],
              ["lastName", "Прізвище"],
            ] as const
          ).map(([key, label]) => (
            <label className="cms-field" key={key}>
              <span>
                {t(label)}
                {required && <b> *</b>}
              </span>
              <input
                disabled={disabled}
                required={required}
                maxLength={profileLimits[key]}
                value={member[key] || ""}
                onChange={(event) => update(key, event.target.value)}
              />
            </label>
          ))}
        </div>
        <div className="cms-achievement-member-photo">
          <PhotoPicker
            key={member.id}
            label={t("Фотографія")}
            required={required}
            value={member.imageUrl || ""}
            preset="portrait"
            preview={preview}
            onChange={(url) => update("imageUrl", url)}
            onBusy={onBusy}
            onNotice={onNotice}
          />
        </div>
      </div>
    </div>
  );
}
