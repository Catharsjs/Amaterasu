"use client";
import { useEffect, useState, useRef, useImperativeHandle, type Ref } from "react";
import type { EditorActions, EditorSaveResult } from "./editor-actions";
import type { DraftWorkspace } from "./draft-session";
import type { ContentRecord } from "../lib/cms/config";
import { appendPreviewAudit } from "../lib/cms/audit";
import {
  readSliderSlots,
  resolveSliderItems,
  sliderLayoutKind,
  validateSliderSlots,
  publishedSliderSlots,
  type SliderSlot,
} from "../lib/cms/partner-slider-layout";
import { useDraftSession, persistDraftWorkspace } from "./draft-session";
import { useAdminTranslation } from "./admin-i18n";
import { PhotoPicker } from "./content-editors";
const draftKey = "partner-slider:new";
function stopPreview() {
  window.dispatchEvent(new CustomEvent("amaterasu-slider-edit", { detail: null }));
}
export function PartnerSliderEditor({
  records,
  preview,
  onSaved,
  startEditing = false,
  onCancel,
  actionsRef,
  hideActions = false,
  externalBusy = false,
  onSubmitAll,
  hidePublication = false,
  onBusyChange,
}: {
  records: ContentRecord[];
  preview: boolean;
  onSaved: (record: ContentRecord) => void;
  startEditing?: boolean;
  onCancel?: () => void;
  actionsRef?: Ref<EditorActions>;
  hideActions?: boolean;
  externalBusy?: boolean;
  onSubmitAll?: () => void;
  hidePublication?: boolean;
  onBusyChange?: (busy: boolean) => void;
}) {
  const { t } = useAdminTranslation(),
    { workspace, setWorkspace } = useDraftSession();
  const [selected, setSelected] = useState(-1),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [editing, setEditing] = useState(startEditing);
  const saving = useRef(false);
  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);
  const saved = records.find((row) => row.kind === sliderLayoutKind),
    draft = workspace.drafts[draftKey];
  const slots = readSliderSlots((draft || saved)?.data.slotsJson),
    slot = slots[selected],
    publish = (draft || saved)?.data.publish === true;
  const item = resolveSliderItems(slots, records)[selected];
  const serialized = JSON.stringify(slots);
  const hidden =
    Boolean(saved) && publishedSliderSlots(saved?.data).every((slot) => slot.type === "empty");
  useEffect(() => {
    if (editing)
      window.dispatchEvent(
        new CustomEvent("amaterasu-slider-edit", {
          detail: { slots: JSON.parse(serialized), records, selected, hidden },
        }),
      );
    else stopPreview();
  }, [editing, serialized, records, selected, hidden]);
  useEffect(() => () => stopPreview(), []);
  useEffect(() => {
    const selectSlot = (event: Event) => {
      const index = (event as CustomEvent<unknown>).detail;
      if (
        !editing ||
        busy ||
        externalBusy ||
        typeof index !== "number" ||
        !Number.isInteger(index) ||
        index < 0 ||
        index >= slots.length
      )
        return;
      setSelected(index);
      setNotice("");
    };
    window.addEventListener("amaterasu-slider-select", selectSlot);
    return () => window.removeEventListener("amaterasu-slider-select", selectSlot);
  }, [editing, busy, externalBusy, slots.length]);
  useEffect(() => {
    if (!editing || busy || externalBusy) return;
    const clearSelection = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (!target?.closest || target.closest('.partner-bar,.cms-slider-editor,[role="dialog"]'))
        return;
      setSelected(-1);
      setNotice("");
    };
    window.addEventListener("pointerdown", clearSelection);
    return () => window.removeEventListener("pointerdown", clearSelection);
  }, [editing, busy, externalBusy]);
  function update(next: SliderSlot[], isPublic = publish) {
    setWorkspace((previous) => ({
      ...previous,
      drafts: {
        ...previous.drafts,
        [draftKey]: {
          id: saved?.id || 0,
          kind: sliderLayoutKind,
          data: { slotsJson: JSON.stringify(next), publish: isPublic },
          visible: true,
          sortOrder: 0,
          updatedAt: "",
        },
      },
    }));
    setNotice("");
  }
  function updateSlot(next: SliderSlot) {
    update(slots.map((row, index) => (index === selected ? next : row)));
  }
  function custom(changes: Partial<{ imageUrl: string; name: string; url: string }>) {
    if (selected < 0) return;
    const current = slot.type === "custom" ? slot : item;
    updateSlot({
      type: "custom",
      imageUrl: current?.imageUrl || "",
      name: current?.name || `${t("Зображення слота")} №${selected + 1}`,
      url: current?.url || "",
      ...changes,
    });
  }
  function cancel() {
    setWorkspace((previous) => {
      const drafts = { ...previous.drafts };
      delete drafts[draftKey];
      return { ...previous, drafts };
    });
    setEditing(false);
    setSelected(-1);
    stopPreview();
    setNotice("");
    onCancel?.();
  }
  function validate() {
    try {
      validateSliderSlots(slots, records, preview);
      return true;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : t("Перевірте слоти слайдера."));
      return false;
    }
  }
  async function save(
    sourceWorkspace = workspace,
    publication?: boolean,
  ): Promise<EditorSaveResult> {
    if (busy || saving.current || !editing) return { ok: false };
    const visibilityOnly = publication !== undefined && Boolean(saved);
    if (!visibilityOnly && !validate()) return { ok: false };
    const nextPublish = publication ?? saved?.data.publish === true;
    const validated = validateSliderSlots(
      visibilityOnly ? readSliderSlots(saved?.data.slotsJson) : slots,
      records,
      preview,
    );
    let resultWorkspace: DraftWorkspace | undefined;
    saving.current = true;
    setBusy(true);
    setNotice("");
    try {
      let record: ContentRecord;
      if (preview) {
        record = {
          id: saved?.id || -1,
          kind: sliderLayoutKind,
          data: {
            slotsJson: JSON.stringify(validated),
            publishedSlotsJson: JSON.stringify(
              publication === false
                ? slots.map(() => ({ type: "empty" as const }))
                : nextPublish
                  ? validated
                  : publishedSliderSlots(saved?.data),
            ),
            publish: nextPublish,
          },
          visible: true,
          sortOrder: 0,
          updatedAt: new Date().toISOString(),
        };
        const nextDrafts = { ...sourceWorkspace.drafts };
        if (visibilityOnly && draft)
          nextDrafts[draftKey] = { ...draft, data: { ...draft.data, publish: nextPublish } };
        else delete nextDrafts[draftKey];
        const next = {
          ...sourceWorkspace,
          drafts: nextDrafts,
          savedRecords: [
            ...(sourceWorkspace.savedRecords || []).filter((row) => row.kind !== sliderLayoutKind),
            record,
          ],
        };
        await persistDraftWorkspace(next);
        setWorkspace(next);
        resultWorkspace = next;
        appendPreviewAudit({
          action: saved ? "update" : "create",
          targetKind: "advertising",
          targetId: record.id,
          targetName: t("Розподіл слотів слайдера"),
          details: { publication: nextPublish ? "published" : "draft" },
        });
      } else {
        const response = await fetch("/api/admin/partner-slider", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              slots: validated,
              publish: nextPublish,
              hide: publication === false,
            }),
          }),
          data = await response.json();
        if (!response.ok) throw new Error(data.error);
        record = data.record;
        setWorkspace((previous) => {
          const drafts = { ...previous.drafts };
          if (visibilityOnly && drafts[draftKey])
            drafts[draftKey] = {
              ...drafts[draftKey],
              data: { ...drafts[draftKey].data, publish: nextPublish },
            };
          else delete drafts[draftKey];
          return { ...previous, drafts };
        });
      }
      onSaved(record);
      if (publication === undefined) {
        setEditing(false);
        stopPreview();
      }
      window.dispatchEvent(new Event("amaterasu-preview-content"));
      setNotice(t(nextPublish ? "Слайдер опубліковано." : "Чернетку слайдера збережено."));
      return { ok: true, workspace: resultWorkspace };
    } catch (error) {
      setNotice(error instanceof Error ? error.message : t("Не вдалося зберегти слайдер."));
    } finally {
      saving.current = false;
      setBusy(false);
    }
    return { ok: false };
  }
  useImperativeHandle(actionsRef, () => ({ validate, save, cancel, busy }));
  return (
    <form
      className="cms-slider-editor"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (onSubmitAll) onSubmitAll();
        else void save();
      }}
    >
      <fieldset disabled={busy || externalBusy}>
        <div className="cms-slider-card">
          <div className="cms-slider-title">
            <h2>{t("Редагування слайдера")}</h2>
            {!editing && (
              <button
                type="button"
                onClick={() => {
                  setEditing(true);
                  setNotice("");
                }}
              >
                {t("Редагувати слайдер")}
              </button>
            )}
          </div>
          {editing && (
            <>
              <div className="cms-slider-selection">
                <label className="cms-field">
                  <span>{t("Слот")}</span>
                  <select
                    value={selected}
                    onChange={(event) => setSelected(Number(event.target.value))}
                  >
                    <option value={-1}>{t("Вибрати")}</option>
                    {slots.map((_, index) => (
                      <option value={index} key={index}>
                        {t("Слот")} №{index + 1}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="cms-field">
                  <span>{t("Посилання")}</span>
                  <input
                    disabled={selected < 0}
                    value={slot?.type === "custom" ? slot.url : item?.url || ""}
                    maxLength={2000}
                    placeholder="https://"
                    onChange={(event) => custom({ url: event.target.value })}
                  />
                </label>
              </div>
              <fieldset className="cms-slider-custom" disabled={selected < 0}>
                <PhotoPicker
                  key={selected}
                  label={t("Банер слайдера")}
                  value={slot?.type === "custom" ? slot.imageUrl : item?.imageUrl || ""}
                  onChange={(imageUrl) => custom({ imageUrl })}
                  preview={preview}
                  preset="slider"
                  onBusy={setBusy}
                  onNotice={setNotice}
                />
              </fieldset>
            </>
          )}
        </div>
        {notice && (
          <p className="cms-required-hint" role="status">
            {t(notice)}
          </p>
        )}
        {editing && !hideActions && (
          <div className="cms-actions">
            <button className="cms-primary" type="submit" disabled={busy}>
              {busy ? t("Збереження…") : t("Зберегти")}
            </button>
            {!hidePublication && (
              <button
                type="button"
                className="cms-primary cms-publication-toggle"
                data-published={publish}
                disabled={busy}
                onClick={() => void save(workspace, !publish)}
              >
                {t(publish ? "Приховати" : "Опублікувати")}
              </button>
            )}
            <button type="button" onClick={cancel}>
              {t("Скасувати")}
            </button>
          </div>
        )}
      </fieldset>
    </form>
  );
}
