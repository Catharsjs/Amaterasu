import { publicPageMetadata } from "../lib/seo-metadata";

export async function generateMetadata() {
  return publicPageMetadata("/partners");
}

export default function PartnersLayout({ children }: { children: React.ReactNode }) {
  return children;
}
