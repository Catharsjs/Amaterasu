import type { EffectiveRole } from "../../lib/access";
export type MemberRow = {
  id: number;
  publicId: string;
  email: string;
  displayName: string;
  firstName: string;
  lastName: string;
  nickname: string;
  photoUrl?: string;
  role: EffectiveRole;
  createdAt: string;
};
export const membersPerPage = 15;
export function memberPages(page: number, totalPages: number): (number | "…")[] {
  const visible = new Set([1, totalPages, page - 1, page, page + 1]);
  if (page <= 3) {
    visible.add(2);
    visible.add(3);
    visible.add(4);
  }
  if (page >= totalPages - 2) {
    visible.add(totalPages - 1);
    visible.add(totalPages - 2);
    visible.add(totalPages - 3);
  }
  const sorted = Array.from(visible)
      .filter((value) => value >= 1 && value <= totalPages)
      .sort((a, b) => a - b),
    result: (number | "…")[] = [];
  for (const value of sorted) {
    if (result.length && value - Number(result.at(-1)) > 1) result.push("…");
    result.push(value);
  }
  return result;
}
