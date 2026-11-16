"use client";
import { useId, useState } from "react";
import { profileLimits } from "../lib/auth-validation";
import {
  achievementSlots,
  achievementRosterValue,
  parseAchievementName,
} from "../lib/cms/achievement-roster";
import { memberName, type Member } from "../lib/cms/content-model";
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
  const id = useId();
  const [nameDrafts, setNameDrafts] = useState<Record<string, { text: string; signature: string }>>(
    {},
  );
  const slots = achievementSlots(value);
  function update(index: number, changes: Partial<Member>) {
    onChange(
      achievementRosterValue(
        slots.map((row, slot) => (slot === index ? { ...row, ...changes } : row)),
      ),
    );
  }
  return (
    <div className="cms-achievement-roster">
      <div className="cms-achievement-roster-heading">
        <h3>{t("Склад переможців")}</h3>
        <p id={`${id}-guidance`}>{t("Ім’я «Нікнейм» Прізвище · Фото 600 × 750 px (4:5)")}</p>
      </div>
      <div className="cms-achievement-players">
        {slots.map((member, index) => {
          const signature = JSON.stringify({
            firstName: member.firstName,
            nickname: member.nickname,
            lastName: member.lastName,
          });
          const nameValue =
            nameDrafts[member.id]?.signature === signature
              ? nameDrafts[member.id].text
              : memberName(member);
          return (
            <section
              className="cms-achievement-player"
              key={member.id}
              aria-labelledby={`${id}-player-${index}`}
            >
              <h3 id={`${id}-player-${index}`}>
                {t("Гравець")} {index + 1}
              </h3>
              <label className="cms-field">
                <input
                  aria-label={`${t("Гравець")} ${index + 1} — ${t("Ім’я, нікнейм та прізвище")}`}
                  aria-describedby={`${id}-guidance`}
                  disabled={disabled}
                  required
                  maxLength={
                    profileLimits.firstName + profileLimits.nickname + profileLimits.lastName + 4
                  }
                  placeholder={t('Ім’я "Нікнейм" Прізвище')}
                  value={nameValue}
                  onChange={(event) => {
                    const text = event.target.value;
                    const parsed = parseAchievementName(text);
                    setNameDrafts((previous) => ({
                      ...previous,
                      [member.id]: { text, signature: JSON.stringify(parsed) },
                    }));
                    update(index, parsed);
                  }}
                />
              </label>
              <PhotoPicker
                label={t("Фотографія")}
                required
                value={member.imageUrl || ""}
                preset="portrait"
                uploadLabel="Завантажити фото"
                preview={preview}
                onChange={(url) => update(index, { imageUrl: url })}
                onBusy={onBusy}
                onNotice={onNotice}
              />
            </section>
          );
        })}
      </div>
    </div>
  );
}
