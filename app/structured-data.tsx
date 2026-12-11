import { headers } from "next/headers";
import { serializeJsonLd } from "./lib/seo";

export async function StructuredData({ data }: { data: unknown }) {
  return (
    <script
      type="application/ld+json"
      nonce={(await headers()).get("x-nonce") || undefined}
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  );
}
