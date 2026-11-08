export type StoredRole = "user" | "editor" | "admin";
export type EffectiveRole = StoredRole | "owner";
export function canAccessAdmin(role: string) {
  return ["owner", "admin", "editor"].includes(role);
}
export function canManageSection(role: string, section: string) {
  return (
    role === "owner" ||
    role === "admin" ||
    (role === "editor" && ["news", "events", "pantheon"].includes(section))
  );
}
export function canViewMembers(role: string) {
  return role === "owner" || role === "admin";
}
export const canViewLogs = canViewMembers;

export function isOwner(email: string) {
  const ownerEmail = process.env.OWNER_EMAIL?.trim().toLowerCase();
  return Boolean(ownerEmail) && email.trim().toLowerCase() === ownerEmail;
}

export function effectiveRole(email: string, role: StoredRole): EffectiveRole {
  return isOwner(email) ? "owner" : role;
}
