export type YouTubePlayer = {
  mute(): void;
  playVideo(): void;
  pauseVideo(): void;
  destroy(): void;
  getOptions?(): string[];
  setOption?(module: string, option: string, value: unknown): void;
  unloadModule?(module: string): void;
};
type YouTubeApi = {
  Player: new (
    element: HTMLIFrameElement,
    options: {
      events: {
        onReady(): void;
        onStateChange(event: { data: number }): void;
        onApiChange(): void;
      };
    },
  ) => YouTubePlayer;
};
declare global {
  interface Window {
    YT?: YouTubeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}
let loading: Promise<YouTubeApi> | undefined;
export function loadYouTubePlayer(): Promise<YouTubeApi> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (loading) return loading;
  loading = new Promise<YouTubeApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.nonce = document.querySelector<HTMLScriptElement>("script[nonce]")?.nonce || "";
    const previous = window.onYouTubeIframeAPIReady;
    const cleanup = () => {
      clearTimeout(timer);
      script.onerror = null;
      if (window.onYouTubeIframeAPIReady === ready) window.onYouTubeIframeAPIReady = previous;
    };
    const fail = () => {
      cleanup();
      script.remove();
      loading = undefined;
      reject(new Error("YouTube player unavailable"));
    };
    const ready = () => {
      if (!window.YT?.Player) return;
      cleanup();
      resolve(window.YT);
      previous?.();
    };
    const timer = setTimeout(fail, 15000);
    window.onYouTubeIframeAPIReady = ready;
    script.onerror = fail;
    document.head.append(script);
  });
  return loading;
}
