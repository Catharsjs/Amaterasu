import NewsClient from "./news-client";
import { publicPageMetadata } from "../lib/seo-metadata";

export async function generateMetadata() {
  return publicPageMetadata("/news");
}

export default function NewsPage() {
  return <NewsClient />;
}
