import NewsClient from "./news-client";
import { Suspense } from "react";
import { publicPageMetadata } from "../lib/seo-metadata";

export async function generateMetadata() {
  return publicPageMetadata("/news");
}

export default function NewsPage() {
  return (
    <Suspense>
      <NewsClient />
    </Suspense>
  );
}
