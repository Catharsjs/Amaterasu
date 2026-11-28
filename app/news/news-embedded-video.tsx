"use client";

import { useEffect, useRef } from "react";
import { newsVideoLink } from "../lib/cms/news-video-link";
import { observeVideoVisibility } from "./video-visibility";
import { loadYouTubePlayer, type YouTubePlayer } from "./youtube-player";

export function NewsEmbeddedVideo({
  src,
  title,
  width,
  height,
  allowSeeking = true,
}: {
  src: string;
  title: string;
  width: number;
  height: number;
  allowSeeking?: boolean;
}) {
  const link = newsVideoLink(src);
  const frame = useRef<HTMLIFrameElement>(null);
  const embed = link?.embed;
  useEffect(() => {
    const element = frame.current;
    if (!element || !embed || allowSeeking) return;
    const playerUrl = new URL(element.src);
    playerUrl.searchParams.set("origin", window.location.origin);
    element.src = playerUrl.href;
    let disposed = false;
    let ready = false;
    let visible = false;
    let player: YouTubePlayer | undefined;
    const captionRetries = new Set<ReturnType<typeof setTimeout>>();
    const hideCaptions = () => {
      if (disposed || !ready || !player?.getOptions?.().includes("captions")) return;
      player.setOption?.("captions", "track", {});
      player.unloadModule?.("captions");
    };
    const refreshCaptions = () => {
      captionRetries.forEach((timer) => clearTimeout(timer));
      captionRetries.clear();
      hideCaptions();
      // YouTube updates its module cache after onApiChange/onStateChange callbacks.
      for (const delay of [0, 250, 1000]) {
        const timer = setTimeout(() => {
          captionRetries.delete(timer);
          hideCaptions();
        }, delay);
        captionRetries.add(timer);
      }
    };
    const update = () => {
      if (!ready || !player) return;
      hideCaptions();
      player.mute();
      if (visible) player.playVideo();
      else player.pauseVideo();
    };
    const stop = observeVideoVisibility(element, (next) => {
      visible = next;
      update();
    });
    void loadYouTubePlayer()
      .then((api) => {
        if (disposed) return;
        player = new api.Player(element, {
          events: {
            onReady() {
              ready = true;
              update();
              refreshCaptions();
            },
            onStateChange(event) {
              if (event.data === 1) refreshCaptions();
              if (event.data === 0 && visible) update();
              if (event.data === 1 && !visible) player?.pauseVideo();
            },
            onApiChange: refreshCaptions,
          },
        });
      })
      .catch(() => {
        /* Leave the preview visible if the external API is blocked. */
      });
    return () => {
      disposed = true;
      captionRetries.forEach((timer) => clearTimeout(timer));
      captionRetries.clear();
      stop();
      // The API removes its iframe on destroy; restore it for React's cleanup.
      const parent = element.parentNode;
      const next = element.nextSibling;
      player?.destroy();
      if (parent && !element.parentNode) parent.insertBefore(element, next);
    };
  }, [embed, allowSeeking]);
  if (!link?.embed) return null;
  const params = allowSeeking
    ? ""
    : `?enablejsapi=1&controls=0&mute=1&loop=1&playlist=${link.embed.split("/").at(-1)}&playsinline=1&disablekb=1&fs=0&cc_load_policy=0`;
  return (
    <iframe
      key={`${link.embed}-${allowSeeking}`}
      ref={frame}
      className={`news-embedded-video${allowSeeking ? "" : " news-video-passive"}`}
      src={link.embed + params}
      title={title}
      width={width}
      height={height}
      loading="lazy"
      allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
      allowFullScreen={allowSeeking}
      tabIndex={allowSeeking ? undefined : -1}
      referrerPolicy="strict-origin-when-cross-origin"
    />
  );
}
