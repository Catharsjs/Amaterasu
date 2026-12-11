import { getCurrentUser } from "../lib/auth";
import { redirect } from "next/navigation";
import LoginClient from "../login/login-client";
import SecurityClient from "./security-client";
import "./security.css";
import { noIndex } from "../lib/seo";

export const metadata = { ...noIndex, title: "Безпека акаунта — Amaterasu Esports" };
export default async function SecurityPage({
  searchParams,
}: {
  searchParams: Promise<{ manage?: string }>;
}) {
  const user = await getCurrentUser({ allowPendingMfa: true });
  if (!user) redirect("/login?returnTo=%2Fsecurity");
  const manage = (await searchParams).manage === "1";
  if (user.mfaEnabled && !manage) return <LoginClient mfaChallenge />;
  if (user.mfaEnabled && !user.mfaVerifiedAt) redirect("/security");
  return <SecurityClient enabled={Boolean(user.mfaEnabled)} />;
}
