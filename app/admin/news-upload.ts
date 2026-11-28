import { mediaUploadRequestTimeoutMs } from "../lib/upload-policy";
import { newsVideoPlaybackUrl } from "../lib/cms/news-media";

export type NewsUploadProgress = {
  phase: "preparing" | "uploading" | "verifying";
  percent: number | null;
};
type ProgressListener = (progress: NewsUploadProgress) => void;

export class NewsUploadError extends Error {
  constructor(
    public code:
      | "cancelled"
      | "metadata"
      | "metadata-timeout"
      | "playback"
      | "timeout"
      | "network"
      | "too-large"
      | "session"
      | "rate"
      | "response",
    message = code as string,
    public status?: number,
  ) {
    super(message);
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export async function uploadAndVerifyNewsMedia(
  file: File,
  expected: { width: number; height: number },
  signal: AbortSignal,
  onProgress?: ProgressListener,
) {
  const url = await uploadNewsMedia(file, signal, undefined, onProgress);
  onProgress?.({ phase: "verifying", percent: null });
  const video = ["video/mp4", "video/webm"].includes(file.type);
  try {
    const actual = await readUploadDimensions(
      video ? newsVideoPlaybackUrl(url) : url,
      video,
      signal,
    );
    if (actual.width !== expected.width || actual.height !== expected.height)
      throw new NewsUploadError("playback");
  } catch (error) {
    if (signal.aborted) throw new NewsUploadError("cancelled");
    throw new NewsUploadError("playback", error instanceof Error ? error.message : undefined);
  }
  return url;
}

// XHR exposes actual bytes sent; fetch does not expose upload progress.
function sendWithProgress(
  body: File | FormData,
  headers: Record<string, string>,
  signal: AbortSignal,
  onProgress: ProgressListener,
): Promise<Response> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const cleanup = () => {
      signal.removeEventListener("abort", abort);
      xhr.onload = xhr.onerror = xhr.onabort = null;
      xhr.upload.onprogress = null;
    };
    const fail = (code: "cancelled" | "network") => {
      cleanup();
      reject(new NewsUploadError(code));
    };
    const abort = () => {
      xhr.abort();
      fail("cancelled");
    };
    xhr.open("POST", "/api/admin/media");
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (event) =>
      onProgress({
        phase: "uploading",
        percent:
          event.lengthComputable && event.total > 0
            ? Math.min(99, Math.floor((event.loaded / event.total) * 100))
            : null,
      });
    xhr.onload = () => {
      const status = xhr.status;
      const text = xhr.responseText;
      cleanup();
      if (status === 0) reject(new NewsUploadError("network"));
      else resolve(new Response([204, 205, 304].includes(status) ? null : text, { status }));
    };
    xhr.onerror = () => fail("network");
    xhr.onabort = () => fail("cancelled");
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) return abort();
    try {
      xhr.send(body);
    } catch {
      fail("network");
    }
  });
}

export function readUploadDimensions(
  source: string,
  video: boolean,
  signal: AbortSignal,
  timeoutMs = 20000,
): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new NewsUploadError("cancelled"));
      return;
    }
    const element = video ? document.createElement("video") : new Image();
    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      element.onerror = null;
      if (element instanceof HTMLVideoElement) {
        element.onloadedmetadata = null;
        element.removeAttribute("src");
        element.load();
      } else {
        element.onload = null;
        element.src = "";
      }
    };
    const finish = (error?: NewsUploadError) => {
      if (settled) return;
      settled = true;
      const dimensions =
        element instanceof HTMLVideoElement
          ? { width: element.videoWidth, height: element.videoHeight }
          : { width: element.naturalWidth, height: element.naturalHeight };
      cleanup();
      if (error) reject(error);
      else resolve(dimensions);
    };
    const abort = () => finish(new NewsUploadError("cancelled"));
    const timer = setTimeout(() => finish(new NewsUploadError("metadata-timeout")), timeoutMs);
    signal.addEventListener("abort", abort, { once: true });
    element.onerror = () => finish(new NewsUploadError("metadata"));
    if (element instanceof HTMLVideoElement) {
      element.preload = "metadata";
      element.onloadedmetadata = () => finish();
    } else element.onload = () => finish();
    element.src = source;
  });
}

export function readPreviewImage(
  file: File,
  signal: AbortSignal,
  timeoutMs = 20000,
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new NewsUploadError("cancelled"));
      return;
    }
    const reader = new FileReader();
    const cleanup = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      reader.onload = null;
      reader.onerror = null;
      reader.onabort = null;
    };
    const fail = (code: "cancelled" | "timeout" | "metadata") => {
      cleanup();
      reader.abort();
      reject(new NewsUploadError(code));
    };
    const abort = () => fail("cancelled");
    const timer = setTimeout(() => fail("timeout"), timeoutMs);
    signal.addEventListener("abort", abort, { once: true });
    reader.onload = () => {
      const result = String(reader.result);
      cleanup();
      resolve(result);
    };
    reader.onerror = () => fail("metadata");
    reader.onabort = abort;
    reader.readAsDataURL(file);
  });
}

export async function uploadNewsMedia(
  file: File,
  signal: AbortSignal,
  timeoutMs = mediaUploadRequestTimeoutMs,
  onProgress?: ProgressListener,
): Promise<string> {
  if (signal.aborted) throw new NewsUploadError("cancelled");
  const controller = new AbortController();
  let timedOut = false;
  const abort = () => controller.abort();
  signal.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    const video = ["video/mp4", "video/webm"].includes(file.type);
    const form = new FormData();
    if (!video) {
      form.set("file", file);
      form.set("purpose", "news-block");
    }
    const headers = video
      ? { "Content-Type": file.type, "X-Upload-Purpose": "news-block" }
      : undefined;
    onProgress?.({ phase: "uploading", percent: 0 });
    const response =
      onProgress && typeof XMLHttpRequest !== "undefined"
        ? await sendWithProgress(video ? file : form, headers || {}, controller.signal, onProgress)
        : await fetch("/api/admin/media", {
            method: "POST",
            body: video ? file : form,
            headers,
            signal: controller.signal,
          });
    let result;
    try {
      result = await response.json();
    } catch {
      if (controller.signal.aborted) throw new NewsUploadError(timedOut ? "timeout" : "cancelled");
      if (response.ok) throw new NewsUploadError("response", undefined, response.status);
    }
    if (!response.ok) {
      const code =
        response.status === 413
          ? "too-large"
          : [401, 403, 428].includes(response.status)
            ? "session"
            : response.status === 429
              ? "rate"
              : [408, 504, 524].includes(response.status)
                ? "timeout"
                : "response";
      throw new NewsUploadError(
        code,
        typeof result?.error === "string" ? result.error : undefined,
        response.status,
      );
    }
    if (typeof result?.url !== "string" || !result.url.startsWith("/api/media/"))
      throw new NewsUploadError("response", undefined, response.status);
    return result.url;
  } catch (error) {
    if (controller.signal.aborted) throw new NewsUploadError(timedOut ? "timeout" : "cancelled");
    if (error instanceof NewsUploadError) throw error;
    throw new NewsUploadError("network");
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}
