import { requireUser } from "../lib/auth";
import ProfileClient from "./profile-client";
import { noIndex } from "../lib/seo";

export const metadata = { ...noIndex, title: "Особистий кабінет — Amaterasu Esports" };

export const dynamic = "force-dynamic";

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ preview?: string; tab?: string }>;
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
        initialTab={query.tab}
        identity={{
          id: 0,
          publicId: "",
          email: "player@example.com",
          displayName: "Тестовий учасник",
          firstName: "Олександр",
          lastName: "Коваленко",
          nickname: "Amaterasu",
          avatarKey: "",
          role: "user",
          emailVerified: true,
        }}
      />
    );
  }
  const user = await requireUser("/profile");
  const {
    id,
    publicId,
    email,
    displayName,
    firstName,
    lastName,
    nickname,
    avatarKey,
    role,
    photoUrl,
    telegram,
    discord,
    emailVerified,
  } = user;
  return (
    <ProfileClient
      initialTab={query.tab}
      identity={{
        id,
        publicId,
        email,
        displayName,
        firstName,
        lastName,
        nickname,
        avatarKey,
        role,
        photoUrl,
        telegram,
        discord,
        emailVerified,
      }}
    />
  );
}
