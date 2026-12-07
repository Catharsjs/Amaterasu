import { createHash } from "node:crypto";
export function eventConsent(snapshot: Record<string, unknown>) {
  const values = ["conditionsUk", "conditionsEn", "regulationsUk", "regulationsEn"].map((key) =>
    String(snapshot[key] || ""),
  );
  return {
    conditionsUk: values[0],
    conditionsEn: values[1],
    regulationsUk: values[2],
    regulationsEn: values[3],
    rulesHash: createHash("sha256").update(JSON.stringify(values)).digest("hex"),
  };
}
export type EventConsent = ReturnType<typeof eventConsent>;
export type ConsentProof = { acceptedRules?: boolean; lockedConsent?: boolean; rulesHash?: string };
