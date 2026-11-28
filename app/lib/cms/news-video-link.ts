export function newsVideoLink(value: string): { url: string; embed: string | null } | null {
  if (value.length > 4096) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    const host = url.hostname.toLowerCase();
    const youtube = [
      "youtube.com",
      "www.youtube.com",
      "m.youtube.com",
      "youtu.be",
      "www.youtu.be",
      "www.youtube-nocookie.com",
      "youtube-nocookie.com",
    ].includes(host);
    if (youtube) {
      const parts = url.pathname.split("/").filter(Boolean);
      const id = host.endsWith("youtu.be")
        ? parts.length === 1
          ? parts[0]
          : ""
        : url.pathname === "/watch"
          ? url.searchParams.get("v")
          : parts.length === 2 && ["embed", "shorts", "live"].includes(parts[0])
            ? parts[1]
            : "";
      if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
      return {
        url: `https://www.youtube.com/watch?v=${id}`,
        embed: `https://www.youtube-nocookie.com/embed/${id}`,
      };
    }
    if (!/\.(mp4|webm)$/i.test(url.pathname)) return null;
    return { url: url.href, embed: null };
  } catch {
    return null;
  }
}

export function newsExternalMediaLink(value: string) {
  const video = newsVideoLink(value);
  if (video) return { url: video.url, mediaType: "video" as const };
  if (value.length > 4096) return null;
  try {
    const url = new URL(value.trim());
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      !/\.(jpe?g|png|webp|gif|avif)$/i.test(url.pathname)
    )
      return null;
    return { url: url.href, mediaType: "image" as const };
  } catch {
    return null;
  }
}
