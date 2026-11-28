import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";
import { fetchRemoteResource } from "./remote-image";
import { plainNewsText } from "./news-import";
import { newsVideoLink } from "./news-video-link";
import type { NewsImportData } from "./news-import-data";

function mediaUrl(value: string) {
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      url.href.length <= 4096
      ? url.href
      : "";
  } catch {
    return "";
  }
}

export function steamArticleContent(contents: string) {
  let source = contents
    .slice(0, 300000)
    .replace(/\{STEAM_CLAN(?:_LOC)?_IMAGE\}/g, "https://clan.fastly.steamstatic.com/images");
  const images: string[] = [],
    videos: string[] = [];
  const addVideo = (value: string) => {
    const video = newsVideoLink(value);
    if (video) videos.push(video.url);
  };
  source = source.replace(/\[img(?:=[^\]]*)?\]([\s\S]*?)\[\/img\]/gi, (_match, value: string) => {
    const url = mediaUrl(value);
    if (url) images.push(url);
    return "\n";
  });
  source = source.replace(
    /\[previewyoutube=([A-Za-z0-9_-]{11})(?:;[^\]]*)?\][\s\S]*?\[\/previewyoutube\]/gi,
    (_match, id: string) => {
      addVideo("https://youtu.be/" + id);
      return "\n";
    },
  );
  source = source.replace(/\[youtube\]([\s\S]*?)\[\/youtube\]/gi, (_match, value: string) => {
    addVideo(
      /^[A-Za-z0-9_-]{11}$/.test(value.trim()) ? "https://youtu.be/" + value.trim() : value.trim(),
    );
    return "\n";
  });
  source = source.replace(
    /\[video([^\]]*)\][\s\S]*?\[\/video\]/gi,
    (_match, attributes: string) => {
      for (const attribute of attributes.matchAll(
        /(?:^|\s)(mp4|webm|poster)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s]+))/gi,
      )) {
        const value = mediaUrl(attribute[2] || attribute[3] || attribute[4] || "");
        if (value) {
          if (attribute[1].toLowerCase() === "poster") images.push(value);
          else addVideo(value);
        }
      }
      return "\n";
    },
  );
  source = source
    .replace(
      /\[url=(?:"([^"]*)"|'([^']*)'|([^\]]*))\]([\s\S]*?)\[\/url\]/gi,
      (_match, a: string, b: string, c: string, label: string) => {
        const url = mediaUrl(a || b || c || "");
        if (url) addVideo(url);
        return url && label.trim() !== url ? label + " (" + url + ")" : label;
      },
    )
    .replace(/\[url\]([\s\S]*?)\[\/url\]/gi, (_match, value: string) => {
      const url = mediaUrl(value);
      if (url) addVideo(url);
      return value;
    });
  source = source
    .replace(/\[\*\]/g, "\n• ")
    .replace(/\[\/?(?:p|h[1-6]|list|olist|quote|table|tr)(?:=[^\]]*)?\]/gi, "\n")
    .replace(/\[\/?(?:b|i|u|strike|td|th|code|spoiler)(?:=[^\]]*)?\]/gi, "");
  return {
    body: plainNewsText(source, 120000),
    images: [...new Set(images)].slice(0, 50),
    videos: [...new Set(videos)].slice(0, 20),
  };
}

export async function officialSteamContent(
  metadata: NewsImportData,
  pageUrl: string,
  signal: AbortSignal,
): Promise<NewsImportData> {
  if (metadata.body) return metadata;
  const url = new URL(pageUrl);
  let appId = 0;
  if (
    ["www.dota2.com", "dota2.com"].includes(url.hostname) &&
    /^\/newsentry\/\d+\/?$/.test(url.pathname)
  )
    appId = 570;
  if (
    ["www.counter-strike.net", "counter-strike.net"].includes(url.hostname) &&
    /^\/newsentry\/\d+\/?$/.test(url.pathname)
  )
    appId = 730;
  if (url.hostname === "store.steampowered.com")
    appId = Number(/^\/news\/app\/(570|730)\/view\/\d+\/?$/.exec(url.pathname)?.[1] || 0);
  if (
    !appId ||
    (url.searchParams.get("l") && url.searchParams.get("l") !== "english") ||
    (metadata.language && !/^(?:en(?:[-_]|$)|english$)/i.test(metadata.language))
  )
    return metadata;
  try {
    const limit = 4 * 1024 * 1024;
    const result = await fetchRemoteResource(
      "https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=" +
        appId +
        "&count=100&maxlength=0&feeds=steam_community_announcements",
      signal,
      {
        maxBytes: limit,
        accept: "application/json",
        contentTypes: ["application/json", "text/json"],
      },
    );
    let bytes = result.bytes;
    if (result.encoding === "gzip") bytes = gunzipSync(bytes, { maxOutputLength: limit });
    else if (result.encoding === "br")
      bytes = brotliDecompressSync(bytes, { maxOutputLength: limit });
    else if (result.encoding === "deflate") bytes = inflateSync(bytes, { maxOutputLength: limit });
    else if (result.encoding && result.encoding !== "identity") return metadata;
    const feed = JSON.parse(bytes.toString("utf8"));
    if (Number(feed?.appnews?.appid) !== appId || !Array.isArray(feed.appnews.newsitems))
      return metadata;
    const normalize = (value: string) =>
      plainNewsText(value, 500).replace(/\s+/g, " ").toLowerCase();
    const matches = feed.appnews.newsitems.filter(
      (item: Record<string, unknown>) =>
        item &&
        item.feedname === "steam_community_announcements" &&
        typeof item.title === "string" &&
        typeof item.contents === "string" &&
        normalize(item.title) === normalize(metadata.title) &&
        (!metadata.publishedAt ||
          (typeof item.date === "number" &&
            Math.abs(Date.parse(metadata.publishedAt) - item.date * 1000) < 48 * 60 * 60 * 1000)),
    );
    if (matches.length !== 1) return metadata;
    const item = matches[0],
      content = steamArticleContent(item.contents);
    return {
      ...metadata,
      body: content.body,
      images: [...new Set([...metadata.images, ...content.images])],
      videos: [...new Set([...metadata.videos, ...content.videos])],
      publishedAt:
        metadata.publishedAt ||
        (typeof item.date === "number" && Number.isFinite(item.date)
          ? new Date(item.date * 1000).toISOString()
          : ""),
      language: metadata.language || "en",
    };
  } catch {
    return metadata;
  }
}

// Dota's news URL contains the partner event ID, not the announcement ID used
// by ISteamNews. The event response identifies the language actually returned.
export async function ukrainianSteamEvent(
  metadata: NewsImportData,
  pageUrl: string,
  signal: AbortSignal,
): Promise<NewsImportData | null> {
  const url = new URL(pageUrl);
  const eventId = ["www.dota2.com", "dota2.com"].includes(url.hostname)
    ? /^\/newsentry\/(\d+)\/?$/.exec(url.pathname)?.[1]
    : url.hostname === "store.steampowered.com"
      ? /^\/news\/app\/570\/view\/(\d+)\/?$/.exec(url.pathname)?.[1]
      : undefined;
  if (!eventId) return null;
  try {
    const limit = 4 * 1024 * 1024;
    const response = await fetchRemoteResource(
      `https://store.steampowered.com/events/ajaxgetpartnerevent?clan_accountid=3703047&event_gid=${eventId}&lang_list=26`,
      signal,
      {
        maxBytes: limit,
        accept: "application/json",
        contentTypes: ["application/json", "text/json"],
      },
    );
    let bytes = response.bytes;
    if (response.encoding === "gzip") bytes = gunzipSync(bytes, { maxOutputLength: limit });
    else if (response.encoding === "br")
      bytes = brotliDecompressSync(bytes, { maxOutputLength: limit });
    else if (response.encoding === "deflate")
      bytes = inflateSync(bytes, { maxOutputLength: limit });
    else if (response.encoding && response.encoding !== "identity") return null;
    const result = JSON.parse(bytes.toString("utf8"));
    const event = result.event,
      announcement = event?.announcement_body;
    if (
      result.success !== 1 ||
      event?.gid !== eventId ||
      event.clan_steamid !== "103582791433224455" ||
      announcement?.language !== 26 ||
      typeof announcement.body !== "string" ||
      typeof announcement.headline !== "string"
    )
      return null;
    const content = steamArticleContent(announcement.body);
    if (!content.body || !announcement.headline.trim()) return null;
    return {
      ...metadata,
      title: plainNewsText(announcement.headline, 500),
      // Use a Ukrainian excerpt even when the referring URL explicitly selected English.
      description: content.body.slice(0, 500),
      body: content.body,
      images: [...new Set([...metadata.images, ...content.images])],
      videos: [...new Set([...metadata.videos, ...content.videos])],
      publishedAt:
        metadata.publishedAt ||
        (Number.isFinite(announcement.posttime)
          ? new Date(announcement.posttime * 1000).toISOString()
          : ""),
      language: "uk",
      translation: "source",
    };
  } catch {
    return null;
  }
}
