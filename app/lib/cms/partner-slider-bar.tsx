"use client";
import Image from "next/image";
import { useEffect, useState, type CSSProperties } from "react";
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
export function PartnerSliderBar({ records, label }: { records: ContentRecord[]; label: string }) {
  const [edit, setEdit] = useState<SliderEditPreview | null>(null);
  const [editPlaying, setEditPlaying] = useState(false);
  const [playbackReset, setPlaybackReset] = useState(0);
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
  const slots = publishedSliderSlots(records.find((row) => row.kind === sliderLayoutKind)?.data),
    sequence = edit ? resolveSliderItems(edit.slots, edit.records) : sliderSequence(slots, records);
  const moving = edit ? editPlaying : sequence.some(Boolean);
  const items = Array.from({ length: sliderGeometry.slots }, (_, index) => sequence[index] || null);
  const logo = (item: SliderItem | null, index: number, duplicate = false) => {
    const slotIndex = index;
    const content = (
      <>
        {edit && <small className="partner-edit-slot-number">{slotIndex + 1}</small>}
        {item && (
          <Image
            src={item.imageUrl}
            fill
            sizes="(max-width: 600px) calc((100vw - 80px) / 2), (max-width: 900px) calc((100vw - 100px) / 3), 14.2857vw"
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
        aria-label={item.name}
        key={index}
      >
        {content}
      </a>
    ) : (
      <span className={className} data-slider-slot={slotIndex} key={index}>
        {content}
      </span>
    );
  };
  return (
    <div
      className="partner-bar"
      id="partners"
      style={{ "--selected-slider-slot": Math.max(0, edit?.selected ?? 0) } as CSSProperties}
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
            {items.map((item, index) => logo(item, index))}
          </div>
          <div className="partner-slider-cycle" aria-hidden="true">
            {items.map((item, index) => logo(item, index, true))}
          </div>
        </div>
      </div>
    </div>
  );
}
