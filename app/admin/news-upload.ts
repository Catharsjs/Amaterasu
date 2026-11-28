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

export function uploadNewsMedia(
  file: File,
  signal: AbortSignal,
  onProgress: (percent: number) => void,
  timeoutMs = 75000,
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new NewsUploadError("cancelled"));
      return;
    }
    const xhr = new XMLHttpRequest();
    const cleanup = () => {
      signal.removeEventListener("abort", abort);
      xhr.onload = null;
      xhr.onerror = null;
      xhr.ontimeout = null;
      xhr.onabort = null;
      xhr.upload.onprogress = null;
    };
    const fail = (code: NewsUploadError["code"], message?: string) => {
      cleanup();
      reject(new NewsUploadError(code, message));
    };
    const abort = () => xhr.abort();
    xhr.open("POST", "/api/admin/media");
    xhr.responseType = "json";
    xhr.timeout = timeoutMs;
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable)
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
    };
    xhr.onload = () => {
      const result = xhr.response;
      if (xhr.status < 200 || xhr.status >= 300) {
        const code =
          xhr.status === 413
            ? "too-large"
            : [401, 403, 428].includes(xhr.status)
              ? "session"
              : xhr.status === 429
                ? "rate"
                : [408, 504].includes(xhr.status)
                  ? "timeout"
                  : "response";
        fail(code, typeof result?.error === "string" ? result.error : undefined);
      } else if (typeof result?.url !== "string" || !result.url.startsWith("/api/media/"))
        fail("response");
      else {
        const url = result.url;
        cleanup();
        onProgress(100);
        resolve(url);
      }
    };
    xhr.onerror = () => fail("network");
    xhr.ontimeout = () => fail("timeout");
    xhr.onabort = () => fail("cancelled");
    signal.addEventListener("abort", abort, { once: true });
    const body = new FormData();
    body.set("file", file);
    body.set("purpose", "news-block");
    try {
      xhr.send(body);
    } catch {
      fail("network");
    }
  });
}
