import postgres from "postgres";
import nodemailer from "nodemailer";
const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
let lastAlert = 0;
async function check() {
  const [row] =
    await sql`select count(*)::int as failures from security_events where event in ('login_failed','mfa_failed') and created_at > now() - interval '15 minutes'`;
  if (row.failures >= 30 && Date.now() - lastAlert >= 15 * 60000) {
    console.error(
      JSON.stringify({ type: "security_alert", failures: row.failures, windowMinutes: 15 }),
    );
    const recipient = process.env.SECURITY_ALERT_EMAIL;
    if (recipient) {
      const port = Number(process.env.SMTP_PORT || 587);
      const transport = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port,
        secure: port === 465,
        requireTLS: port !== 465,
        connectionTimeout: 10000,
        socketTimeout: 20000,
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
      });
      await transport.sendMail({
        from: process.env.SMTP_FROM,
        to: recipient,
        subject: "Amaterasu: security alert",
        text: `${row.failures} failed authentication attempts in 15 minutes. Inspect security_events and proxy logs. No credentials are included in this message.`,
      });
    }
    lastAlert = Date.now();
  }
  await sql`delete from security_events where id in (select id from security_events where created_at < now() - interval '90 days' limit 1000)`;
}
async function run() {
  try {
    await check();
  } catch {
    console.error("Security monitor check failed.");
  }
}
await run();
setInterval(run, 60000);
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, async () => {
    await sql.end();
    process.exit(0);
  });
