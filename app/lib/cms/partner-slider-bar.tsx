"use client";
import Image from "next/image";
import { useEffect, useMemo, useState, useSyncExternalStore, type CSSProperties } from "react";
import type { ContentRecord } from "./config";
import { sliderGeometry } from "./partner-slider";
import {
  publishedSliderSlots,
  resolveSliderItems,
  sliderSequence,
  sliderLayoutKind,
  type SliderItem,
  type SliderEditPreview,
} from "./partner-slider-layout";
function subscribeViewport(update: () => void) {
  window.addEventListener("resize", update);
  return () => window.removeEventListener("resize", update);
}
function viewportRepetitions() {
  const height = (window.innerWidth <= 900 ? 68 : 78) / 2;
  const cycleWidth =
    (height * sliderGeometry.slotWidth * sliderGeometry.slots) / sliderGeometry.height;
  return Math.max(1, Math.ceil(window.innerWidth / cycleWidth));
}
export function PartnerSliderBar({ records, label }: { records: ContentRecord[]; label: string }) {
  const [edit, setEdit] = useState<SliderEditPreview | null>(null);
  const [editPlaying, setEditPlaying] = useState(false);
  const [playbackReset, setPlaybackReset] = useState(0);
  const repetitions = useSyncExternalStore(subscribeViewport, viewportRepetitions, () => 1);
  const togglePlayback = () => {
    if (editPlaying) setPlaybackReset((value) => value + 1);
    setEditPlaying((value) => !value);
  };
  useEffect(() => {
    const receive = (event: Event) => {
      setEdit((event as CustomEvent<SliderEditPreview | null>).detail);
      setEditPlaying(false);
    };
    window.addEventListener("amaterasu-slider-edit", receive);
    return () => window.removeEventListener("amaterasu-slider-edit", receive);
  }, []);
  const slots = publishedSliderSlots(records.find((row) => row.kind === sliderLayoutKind)?.data);
  const hidden = edit?.hidden ?? slots.every((slot) => slot.type === "empty");
  const sequence = useMemo(
    () =>
      edit
        ? resolveSliderItems(edit.slots, edit.records)
        : sliderSequence(
            publishedSliderSlots(records.find((row) => row.kind === sliderLayoutKind)?.data),
            records,
          ),
    [edit, records],
  );
  // Keep the previous images mounted while the entire bar fades and collapses.
  const [lastVisibleSequence, setLastVisibleSequence] = useState(sequence);
  if (!hidden && lastVisibleSequence !== sequence) setLastVisibleSequence(sequence);
  const displayedSequence = hidden ? lastVisibleSequence : sequence;
  const moving = edit ? editPlaying : sequence.some(Boolean);
  const items = Array.from(
    { length: sliderGeometry.slots * repetitions },
    (_, index) => displayedSequence[index % sliderGeometry.slots] || null,
  );
  const logo = (item: SliderItem | null, index: number, duplicate = false) => {
    const slotIndex = index % sliderGeometry.slots;
    const content = (
      <>
        {edit && <small className="partner-edit-slot-number">{slotIndex + 1}</small>}
        {item && (
          <Image
            src={item.imageUrl}
            fill
            sizes="(max-width: 900px) 187px, 214px"
            style={{ objectFit: "contain", objectPosition: "center" }}
            alt={item.name}
            unoptimized
          />
        )}
      </>
    );
    const className = `partner-static-slot${edit?.selected === slotIndex ? " is-selected" : ""}`;
    if (edit)
      return (
        <button
          type="button"
          className={className}
          key={index}
          tabIndex={duplicate ? -1 : undefined}
          aria-hidden={duplicate || undefined}
          data-slider-slot={slotIndex}
          aria-label={`Слот №${slotIndex + 1}${item ? `: ${item.name}` : ""}`}
          aria-pressed={edit.selected === slotIndex}
          onClick={() => {
            setEditPlaying(false);
            window.dispatchEvent(new CustomEvent("amaterasu-slider-select", { detail: slotIndex }));
          }}
        >
          {content}
        </button>
      );
    return item?.url && !edit ? (
      <a
        className={className}
        href={item.url}
        target="_blank"
        rel="noreferrer"
        tabIndex={duplicate ? -1 : undefined}
        aria-hidden={duplicate || undefined}
        aria-label={item.name}
        key={index}
      >
        {content}
      </a>
    ) : (
      <span
        className={className}
        data-slider-slot={slotIndex}
        aria-hidden={duplicate || undefined}
        key={index}
      >
        {content}
      </span>
    );
  };
  return (
    <div
      className={`partner-bar${hidden ? " is-hidden" : ""}`}
      inert={hidden}
      aria-hidden={hidden || undefined}
      id="partners"
      style={
        {
          "--selected-slider-slot": Math.max(0, edit?.selected ?? 0),
          "--partner-repeat-count": repetitions,
        } as CSSProperties
      }
    >
      {edit ? (
        <button
          type="button"
          className="partner-slider-play"
          aria-pressed={editPlaying}
          onClick={togglePlayback}
        >
          {label}
        </button>
      ) : (
        <span>{label}</span>
      )}
      <div
        className={`partner-slider-viewport${moving ? " is-moving" : ""}${edit ? " is-editing" : ""}`}
      >
        <div className="partner-slider-strip" key={playbackReset}>
          <div className="partner-slider-cycle">
            {items.map((item, index) => logo(item, index, index >= sliderGeometry.slots))}
          </div>
          <div className="partner-slider-cycle" aria-hidden="true">
            {items.map((item, index) => logo(item, index, true))}
          </div>
        </div>
      </div>
    </div>
  );
}
