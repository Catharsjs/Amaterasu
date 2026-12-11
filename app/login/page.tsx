import LoginClient from "./login-client";
import { safeReturnPath } from "../lib/auth";
import { noIndex } from "../lib/seo";

export const metadata = { ...noIndex, title: "Вхід — Amaterasu Esports" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string }>;
}) {
  const raw = (await searchParams).returnTo;
  const returnTo = safeReturnPath(raw);
  return <LoginClient returnTo={returnTo} />;
}
