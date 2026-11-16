"use client";
import { collections, type ContentRecord } from "../lib/cms/config";
import { readEventWinners } from "../lib/cms/event-winners";
import { AchievementRosterEditor } from "./achievement-roster-editor";
import { PhotoPicker } from "./content-editors";
import { useAdminTranslation } from "./admin-i18n";

export function EventWinnersEditor({
  record,
  records,
  preview,
  disabled,
  onChange,
  onBusy,
  onNotice,
}: {
  record: ContentRecord;
  records: ContentRecord[];
  preview: boolean;
  disabled: boolean;
  onChange: (value: string) => void;
  onBusy: (busy: boolean) => void;
  onNotice: (notice: string) => void;
}) {
  const { t, interfaceLanguage } = useAdminTranslation();
  const uk = interfaceLanguage === "uk";
  const saved = readEventWinners(record.data.winnersJson);
  const doc = {
    ...saved,
    visible: saved?.visible ?? false,
    data: {
      ...Object.fromEntries(
        collections.pantheon.fields.map((field) => [
          field.key,
          field.key === "tournamentUk"
            ? String(record.data.name || "")
            : field.key === "tournamentEn"
              ? String(record.data.nameEn || "")
              : field.defaultValue || "",
        ]),
      ),
      ...saved?.data,
    },
  };
  const update = (key: string, value: string) =>
    onChange(JSON.stringify({ ...doc, data: { ...doc.data, [key]: value } }));
  const legacy = records.filter((row) => row.kind === "pantheon");
  return (
    <div className="cms-event-winners-editor">
      {doc.visible && legacy.length > 0 && (
        <label className="cms-field">
          <span>
            {uk ? "Перенести наявний запис пантеону" : "Import an existing Pantheon entry"}
          </span>
          <select
            value=""
            disabled={disabled}
            onChange={(event) => {
              const row = legacy.find((row) => row.id === Number(event.target.value));
              if (row)
                onChange(JSON.stringify({ visible: true, data: row.data, legacyId: row.id }));
            }}
          >
            <option value="">{uk ? "Вибрати" : "Select"}</option>
            {legacy.map((row) => (
              <option key={row.id} value={row.id}>
                {String(row.data.name || "")} — {String(row.data.tournamentUk || "")}
              </option>
            ))}
          </select>
        </label>
      )}
      {doc.visible && (
        <div className="cms-achievement-editor-card cms-field-wide">
          <div className="cms-achievement-section cms-achievement-team">
            {collections.pantheon.fields
              .filter(
                (field) =>
                  field.type !== "image" &&
                  field.type !== "roster" &&
                  !field.key.endsWith("En") &&
                  !field.key.startsWith("tournament"),
              )
              .map((field) => (
                <label className="cms-field" key={field.key}>
                  <span>
                    {t(field.label.replace(/ (UA|EN)$/, ""))}
                    {field.required && " *"}
                  </span>
                  <input
                    disabled={disabled}
                    required={field.required}
                    value={String(doc.data[field.key] || "")}
                    onChange={(event) => update(field.key, event.target.value)}
                  />
                </label>
              ))}
            {collections.pantheon.fields
              .filter((field) => field.key === "imageUrl")
              .map((field) => (
                <PhotoPicker
                  key={field.key}
                  label={t(field.label)}
                  value={String(doc.data[field.key] || "")}
                  onChange={(value) => update(field.key, value)}
                  preview={preview}
                  required={field.required}
                  preset={field.imagePreset}
                  onBusy={onBusy}
                  onNotice={onNotice}
                />
              ))}
          </div>
          <div className="cms-achievement-section">
            <AchievementRosterEditor
              value={String(doc.data.rosterJson || "[]")}
              onChange={(value) => update("rosterJson", value)}
              preview={preview}
              disabled={disabled}
              onBusy={onBusy}
              onNotice={onNotice}
            />
          </div>
          {collections.pantheon.fields
            .filter((field) => field.key === "groupPhotoUrl")
            .map((field) => (
              <div className="cms-achievement-section" key={field.key}>
                <PhotoPicker
                  label={t(field.label)}
                  value={String(doc.data[field.key] || "")}
                  onChange={(value) => update(field.key, value)}
                  preview={preview}
                  required={field.required}
                  preset={field.imagePreset}
                  onBusy={onBusy}
                  onNotice={onNotice}
                />
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
