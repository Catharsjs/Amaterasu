import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { isIP } from "node:net";
import { newsImageLimit } from "./news-media";

export function publicImageAddress(address: string) {
  if (isIP(address) !== 4) return false;
  const [a, b, c] = address.split(".").map(Number);
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && [0, 168].includes(b)) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113)
  );
}

export function remoteImageUrl(value: string) {
  const url = new URL(value);
  if (
    value.length > 4096 ||
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    (isIP(url.hostname) && !publicImageAddress(url.hostname))
  )
    throw new Error("URL");
  return url;
}

export async function fetchRemoteResource(
  value: string,
  parentSignal: AbortSignal,
  options: {
    maxBytes: number;
    accept: string;
    contentTypes?: string[];
    acceptLanguage?: string;
  },
) {
  const signal = AbortSignal.any([parentSignal, AbortSignal.timeout(20000)]);
  let url = remoteImageUrl(value);
  for (let redirects = 0; redirects <= 3; redirects++) {
    // Pin the validated address to the TLS request, preventing DNS rebinding.
    const addresses = await new Promise<{ address: string; family: number }>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("DNS timeout")), 5000);
      lookup(url.hostname, { family: 4 })
        .then(resolve, reject)
        .finally(() => clearTimeout(timer));
    });
    if (!publicImageAddress(addresses.address) || signal.aborted) throw new Error("Address");
    const response = await new Promise<import("node:http").IncomingMessage>((resolve, reject) => {
      const req = request(
        url,
        {
          agent: false,
          family: 4,
          signal,
          lookup: (_host, _options, done) => done(null, addresses.address, 4),
          headers: {
            Accept: options.accept,
            "Accept-Encoding": "identity",
            ...(options.acceptLanguage ? { "Accept-Language": options.acceptLanguage } : {}),
          },
        },
        resolve,
      );
      req.on("error", reject);
      req.end();
    });
    if ([301, 302, 303, 307, 308].includes(response.statusCode || 0)) {
      const next = response.headers.location;
      response.destroy();
      if (!next || redirects === 3) throw new Error("Redirect");
      url = remoteImageUrl(new URL(next, url).href);
      continue;
    }
    if (
      response.statusCode !== 200 ||
      Number(response.headers["content-length"]) > options.maxBytes ||
      (options.contentTypes &&
        !options.contentTypes.includes(
          (response.headers["content-type"] || "").split(";")[0].trim().toLowerCase(),
        ))
    ) {
      response.destroy();
      throw new Error("Response");
    }
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of response) {
      const bytes = Buffer.from(chunk);
      size += bytes.length;
      if (size > options.maxBytes) {
        response.destroy();
        throw new Error("Size");
      }
      chunks.push(bytes);
    }
    const bytes = Buffer.concat(chunks);
    return {
      bytes,
      url: url.href,
      contentType: response.headers["content-type"] || "",
      encoding: response.headers["content-encoding"] || "",
    };
  }
  throw new Error("Redirect");
}

export async function fetchRemoteImage(value: string, parentSignal: AbortSignal) {
  const { bytes } = await fetchRemoteResource(value, parentSignal, {
    maxBytes: newsImageLimit,
    accept: "image/*",
  });
  // Never return HTML or active SVG content through the authenticated proxy.
  const type = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    ? "image/png"
    : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
      ? "image/jpeg"
      : bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP"
        ? "image/webp"
        : /^GIF8[79]a$/.test(bytes.toString("ascii", 0, 6))
          ? "image/gif"
          : bytes.toString("ascii", 4, 8) === "ftyp" &&
              ["avif", "avis"].includes(bytes.toString("ascii", 8, 12))
            ? "image/avif"
            : null;
  if (!type) throw new Error("Image");
  return { bytes, type };
}
