import { registrationOpen, replacementOpen } from "./registration-window.generated.mjs";
import { createHmac, randomBytes, scryptSync } from "node:crypto";
export async function backfillSecurity(tx, secret) {
  if (!secret || secret.length < 32 || /change[_ -]|local-development|example/i.test(secret))
    throw new Error("EVENT_COMMITMENT_KEY must be configured before migration");
  // Every pre-upgrade recovery digest is wrapped once; plaintext codes are never needed.
  const accounts =
    await tx`select id, mfa_recovery_hashes from users where mfa_recovery_hashes <> '[]'::jsonb for update`;
  for (const account of accounts) {
    const hashes = account.mfa_recovery_hashes.map((hash) => {
      if (!/^[a-f0-9]{64}$/.test(hash)) return hash;
      const salt = randomBytes(16);
      const key = scryptSync(hash, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
      return `legacy-scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
    });
    // Drizzle replaces this client's JSON/date serializers with identity functions.
    // Bind JSON as text so both native and Drizzle-configured clients store an array.
    await tx`update users set mfa_recovery_hashes=${JSON.stringify(hashes)}::text::jsonb where id=${account.id}`;
  }
  const rows =
    await tx`select c.event_key, c.team_key, u.email, s.data, s.visible from event_commitments c join users u on u.id=c.user_id left join site_content s on s.id=c.event_key`;
  for (const row of rows) {
    const subject = createHmac("sha256", secret)
      .update(row.email.trim().toLowerCase())
      .digest("hex");
    const dates = Object.entries(row.data || {})
      .filter(([key]) => /date|end|deadline/i.test(key))
      .map(([, value]) => Date.parse(String(value)))
      .filter(Number.isFinite);
    const expires =
      row.visible && (registrationOpen(row.data) || replacementOpen(row.data))
        ? new Date("9999-12-31T00:00:00Z")
        : new Date(Math.max(Date.now(), ...dates) + 30 * 86400000);
    await tx`insert into event_identity_commitments(event_key,subject,team_key,expires_at) values (${row.event_key},${subject},${row.team_key},${expires.toISOString()}) on conflict (event_key,subject) do nothing`;
  }
}
