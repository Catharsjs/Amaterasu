import LoginClient from "../login/login-client";
import { safeReturnPath } from "../lib/auth";

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string }>;
}) {
  const returnTo = safeReturnPath((await searchParams).returnTo);
  return <LoginClient authMode="register" returnTo={returnTo} />;
}
