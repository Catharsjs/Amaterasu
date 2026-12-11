import "server-only";
import { cookies } from "next/headers";
import { pageMetadata, publicPageSeo, type SeoLanguage } from "./seo";

export async function seoLanguage(): Promise<SeoLanguage> {
  return (await cookies()).get("amaterasu-language")?.value === "en" ? "en" : "uk";
}

export async function publicPageMetadata(path: string) {
  return pageMetadata(path, publicPageSeo[path], await seoLanguage());
}
