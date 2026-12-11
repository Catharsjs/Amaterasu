import { publicPageMetadata } from "../lib/seo-metadata";

export async function generateMetadata() {
  return publicPageMetadata("/events");
}

export default function EventsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
