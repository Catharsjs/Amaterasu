export function validateProduction(env) {
  if (env.NODE_ENV !== "production") return;
  for (const name of ["AUTH_SECRET", "APP_DB_PASSWORD", "EVENT_COMMITMENT_KEY"]) {
    const value = env[name];
    if (!value || value.length < 32 || /change[_ -]|local-development|example/i.test(value))
      throw new Error(`${name}: use a unique production secret (32+ characters).`);
  }
  if (!/^[a-f0-9]{64}$/i.test(env.MFA_ENCRYPTION_KEY || ""))
    throw new Error("MFA_ENCRYPTION_KEY: generate 32 random bytes as hex.");
  const origin = new URL(env.PUBLIC_SITE_URL || "");
  if (
    origin.protocol !== "https:" ||
    origin.pathname !== "/" ||
    origin.search ||
    origin.hash ||
    origin.username
  )
    throw new Error("PUBLIC_SITE_URL must be an HTTPS origin.");
  if (env.AUTH_TRUST_PROXY !== "true")
    throw new Error("Production requires a verified proxy IP header and AUTH_TRUST_PROXY=true.");
  if (!env.DATABASE_URL || !env.SMTP_HOST || !env.SMTP_FROM || !env.SMTP_USER || !env.SMTP_PASSWORD)
    throw new Error("Database and authenticated SMTP must be configured.");
  const database = new URL(env.DATABASE_URL);
  if (decodeURIComponent(database.username) !== (env.APP_DB_USER || "amaterasu_app"))
    throw new Error("DATABASE_URL must use the restricted APP_DB_USER.");
  if (env.SMTP_AUTH === "false" || env.EMAIL_DEV_MODE === "true" || env.ADMIN_PREVIEW === "true")
    throw new Error("Development features must be disabled in production.");
}
if (process.argv[1]?.endsWith("check-production-config.mjs")) {
  validateProduction(process.env);
  console.info("Production security configuration validated.");
}
