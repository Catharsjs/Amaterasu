import { mediaUploadRequestTimeoutMs } from "../lib/upload-policy";

export class NewsUploadError extends Error {
  constructor(
    public code:
      | "cancelled"
      | "metadata"
      | "metadata-timeout"
      | "timeout"
      | "network"
      | "too-large"
      | "session"
      | "rate"
      | "response",
    message = code as string,
  ) {
    super(message);
    Object.setPrototypeOf(this, new.target.prototype);
  }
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
  onProgress: (percent: number) => void,
  timeoutMs = mediaUploadRequestTimeoutMs,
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
    const body = new FormData();
    body.set("file", file);
    body.set("purpose", "news-block");
    onProgress(0);
    const response = await fetch("/api/admin/media", {
      method: "POST",
      body,
      signal: controller.signal,
    });
    let result;
    try {
      result = await response.json();
    } catch {
      if (controller.signal.aborted) throw new NewsUploadError(timedOut ? "timeout" : "cancelled");
      if (response.ok) throw new NewsUploadError("response");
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
      throw new NewsUploadError(code, typeof result?.error === "string" ? result.error : undefined);
    }
    if (typeof result?.url !== "string" || !result.url.startsWith("/api/media/"))
      throw new NewsUploadError("response");
    onProgress(100);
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
