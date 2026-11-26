"use client";

import { useEffect, useRef } from "react";

export function NewsVideo({
  src,
  width,
  height,
  label,
  allowSeeking = false,
}: {
  src: string;
  width: number;
  height: number;
  label?: string;
  allowSeeking?: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    let visible = false;
    const update = () => {
      if (visible && !document.hidden) void video.play().catch(() => {});
      else video.pause();
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting && entry.intersectionRatio >= 0.15;
        update();
      },
      { threshold: [0, 0.15] },
    );
    observer.observe(video);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
      video.pause();
    };
  }, [src]);

  return (
    <video
      ref={ref}
      src={src}
      width={width}
      height={height}
      className={allowSeeking ? undefined : "news-video-passive"}
      controls={allowSeeking}
      loop={!allowSeeking}
      muted
      playsInline
      preload="metadata"
      disablePictureInPicture={!allowSeeking}
      disableRemotePlayback={!allowSeeking}
      tabIndex={allowSeeking ? undefined : -1}
      aria-label={label}
      onContextMenu={allowSeeking ? undefined : (event) => event.preventDefault()}
    />
  );
}
