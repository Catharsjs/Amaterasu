export function releaseCropImage(image: HTMLImageElement | null) {
  if (image?.src.startsWith("blob:")) URL.revokeObjectURL(image.src);
}

function loadImage(source: string, signal: AbortSignal) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    const finish = (error?: Error) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      image.onload = image.onerror = null;
      if (error) {
        image.src = "";
        reject(error);
      } else resolve(image);
    };
    const abort = () => finish(new Error("Cancelled"));
    const timer = setTimeout(() => finish(new Error("Image timeout")), 15000);
    signal.addEventListener("abort", abort, { once: true });
    image.crossOrigin = "anonymous";
    image.onload = () => finish();
    image.onerror = () => finish(new Error("Image unavailable"));
    if (signal.aborted) abort();
    else image.src = source;
  });
}

export async function loadCropImage(source: string, signal: AbortSignal) {
  try {
    return await loadImage(source, signal);
  } catch (error) {
    if (signal.aborted || !source.startsWith("https://")) throw error;
  }
  // Some hosts allow display but omit CORS headers required for canvas export.
  const response = await fetch("/api/admin/media/source", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: source }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(25000)]),
  });
  if (!response.ok)
    throw new Error(
      "Не вдалося відкрити зображення для обрізання. Перевірте посилання та розмір файлу (до 10 МБ).",
    );
  const url = URL.createObjectURL(await response.blob());
  try {
    return await loadImage(url, signal);
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}
