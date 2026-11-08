import { requireUser } from "../lib/auth";
import { isOwner } from "../lib/access";
import ProfileClient from "./profile-client";

export const dynamic = "force-dynamic";

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ preview?: string }>;
}) {
  const query = await searchParams;
  if (
    process.env.NODE_ENV === "development" &&
    process.env.ADMIN_PREVIEW === "true" &&
    query.preview === "1"
  ) {
    return (
      <ProfileClient
        preview
        owner={false}
        identity={{
          id: 0,
          email: "player@example.com",
          displayName: "Тестовий учасник",
          firstName: "Олександр",
          lastName: "Коваленко",
          nickname: "Amaterasu",
          avatarKey: "",
          role: "user",
        }}
      />
    );
  }
  const user = await requireUser("/profile");
  return <ProfileClient identity={user} owner={isOwner(user.email)} />;
}
