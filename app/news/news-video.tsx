"use client";

import { useEffect, useRef, type ReactEventHandler } from "react";
import { observeVideoVisibility } from "./video-visibility";
import { newsVideoPlaybackUrl } from "../lib/cms/news-media";

export function NewsVideo({
  src,
  width,
  height,
  label,
  allowSeeking = false,
  onLoadedMetadata,
  onError,
}: {
  src: string;
  width: number;
  height: number;
  label?: string;
  allowSeeking?: boolean;
  onLoadedMetadata?: ReactEventHandler<HTMLVideoElement>;
  onError?: ReactEventHandler<HTMLVideoElement>;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video || allowSeeking) return;
    video.muted = true;
    const hideCaptions = () => {
      for (const track of Array.from(video.textTracks)) {
        if (["captions", "subtitles"].includes(track.kind) && track.mode !== "disabled")
          track.mode = "disabled";
      }
    };
    hideCaptions();
    video.textTracks.addEventListener("addtrack", hideCaptions);
    video.textTracks.addEventListener("change", hideCaptions);
    video.addEventListener("loadedmetadata", hideCaptions);
    const stop = observeVideoVisibility(video, (visible) => {
      hideCaptions();
      if (visible) void video.play().catch(() => {});
      else video.pause();
    });
    return () => {
      stop();
      video.textTracks.removeEventListener("addtrack", hideCaptions);
      video.textTracks.removeEventListener("change", hideCaptions);
      video.removeEventListener("loadedmetadata", hideCaptions);
    };
  }, [src, allowSeeking]);

  return (
    <video
      ref={ref}
      src={newsVideoPlaybackUrl(src)}
      width={width}
      height={height}
      className={allowSeeking ? undefined : "news-video-passive"}
      controls={allowSeeking}
      loop={!allowSeeking}
      muted={!allowSeeking}
      playsInline
      preload="metadata"
      disablePictureInPicture={!allowSeeking}
      disableRemotePlayback={!allowSeeking}
      tabIndex={allowSeeking ? undefined : -1}
      aria-label={label}
      onLoadedMetadata={onLoadedMetadata}
      onError={onError}
      onContextMenu={allowSeeking ? undefined : (event) => event.preventDefault()}
    />
  );
}
