import { randomUUID } from "node:crypto";
import { getDb } from "../../../db";
import { siteAnalytics } from "../../../db/schema";
import { visitorPattern } from "./model";

export async function recordRegistrationAnalytics(request: Request, eventId: number) {
  const visitorId = request.headers.get("x-analytics-visitor");
  if (!visitorId || !visitorPattern.test(visitorId) || request.headers.get("dnt") === "1") return;
  try {
    await getDb()
      .insert(siteAnalytics)
      .values({
        id: randomUUID(),
        visitorId,
        path: `/events/${eventId}`,
        kind: "registration_success",
      });
  } catch (error) {
    // Analytics must never turn a successfully saved registration into an error.
    console.error("Failed to record registration analytics", error);
  }
}
