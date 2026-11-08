import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb } from "../../../db";
import { siteContent } from "../../../db/schema";
export async function publishedRecord(kind: string, id: string) {
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) return null;
  try {
    const [record] = await getDb()
      .select()
      .from(siteContent)
      .where(
        and(
          eq(siteContent.id, Number(id)),
          eq(siteContent.kind, kind),
          eq(siteContent.visible, true),
        ),
      )
      .limit(1);
    return record || null;
  } catch {
    return null;
  }
}
