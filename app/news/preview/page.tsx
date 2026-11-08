import NewsPreviewPageClient from "./preview-client";
export default async function NewsPreviewPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const query = await searchParams;
  return <NewsPreviewPageClient token={query.token || ""} />;
}
