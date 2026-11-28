export class RequestBodyError extends Error {
  constructor(
    public status: number,
    message = "Некоректний або завеликий запит.",
  ) {
    super(message);
    Object.setPrototypeOf(this, new.target.prototype);
  }
  response() {
    return Response.json({ error: this.message }, { status: this.status });
  }
}

export async function readRequestBytes(request: Request, maxBytes: number, timeoutMs = 15000) {
  if (Number(request.headers.get("content-length")) > maxBytes) throw new RequestBodyError(413);
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      void reader.cancel().catch(() => {});
      reject(new RequestBodyError(408));
    }, timeoutMs);
  });
  try {
    return await Promise.race([
      (async () => {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          total += value.byteLength;
          if (total > maxBytes) {
            void reader.cancel().catch(() => {});
            throw new RequestBodyError(413);
          }
          chunks.push(value);
        }
        const bytes = new Uint8Array(total);
        let offset = 0;
        for (const chunk of chunks) {
          bytes.set(chunk, offset);
          offset += chunk.length;
        }
        return bytes;
      })(),
      timeout,
    ]);
  } finally {
    clearTimeout(timer);
    try {
      reader.releaseLock();
    } catch {
      /* A pending cancelled read may still be settling. */
    }
  }
}

export async function readJsonBody(
  request: Request,
  maxBytes = 64 * 1024,
): Promise<Awaited<ReturnType<Request["json"]>>> {
  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json"
  )
    throw new RequestBodyError(415);
  const bytes = await readRequestBytes(request, maxBytes);
  try {
    const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    throw new RequestBodyError(400);
  }
}

export async function readMultipartBody(request: Request, maxBytes: number, timeoutMs = 60000) {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data;"))
    throw new RequestBodyError(415);
  const bytes = await readRequestBytes(request, maxBytes, timeoutMs);
  const boundary = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(
    request.headers.get("content-type") || "",
  );
  const separator = boundary?.[1] || boundary?.[2];
  if (!separator || separator.length > 70) throw new RequestBodyError(400);
  // Reject multipart field floods before the parser allocates a FormData entry per part.
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const marker = Buffer.from(`\r\n--${separator}`);
  let parts = 0,
    offset = 0;
  while ((offset = buffer.indexOf(marker, offset)) !== -1) {
    if (++parts > 16) throw new RequestBodyError(413);
    offset += marker.length;
  }
  try {
    return await new Response(bytes, {
      headers: { "Content-Type": request.headers.get("content-type")! },
    }).formData();
  } catch {
    throw new RequestBodyError(400);
  }
}
