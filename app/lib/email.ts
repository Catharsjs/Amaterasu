import nodemailer from "nodemailer";

export function emailDevMode() {
  return process.env.EMAIL_DEV_MODE === "true" && process.env.NODE_ENV !== "production";
}

function mailer() {
  const host = process.env.SMTP_HOST;
  const from = process.env.SMTP_FROM;
  if (!host || !from) throw new Error("SMTP is not configured.");
  const port = Number(process.env.SMTP_PORT || 587);
  const authEnabled = process.env.SMTP_AUTH !== "false";
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASSWORD;
  if (authEnabled && (!user || !pass)) throw new Error("SMTP authentication is not configured.");
  return {
    from,
    transporter: nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      requireTLS: process.env.NODE_ENV === "production" && port !== 465,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
      disableFileAccess: true,
      disableUrlAccess: true,
      ...(authEnabled ? { auth: { user: user!, pass: pass! } } : {}),
    }),
  };
}

export async function sendVerificationEmail(email: string, code: string) {
  if (emailDevMode()) {
    console.info(`[development] Verification code for ${email}: ${code}`);
    return;
  }
  const { transporter, from } = mailer();
  await transporter.sendMail({
    from,
    to: email,
    subject: "Amaterasu Esports — підтвердження email",
    text: `Код підтвердження Amaterasu Esports: ${code}. Код дійсний 15 хвилин.`,
    html: `<div style="font-family:Arial,sans-serif;background:#080505;color:#f6f6f6;padding:32px"><h1 style="color:#cc0000">AMATERASU ESPORTS</h1><p>Ваш код підтвердження:</p><p style="font-size:32px;letter-spacing:8px;font-weight:700">${code}</p><p style="color:#aaa">Код дійсний 15 хвилин.</p></div>`,
  });
}

export async function sendPasswordResetEmail(email: string, code: string) {
  if (emailDevMode()) {
    console.info(`[development] Password reset code for ${email}: ${code}`);
    return;
  }
  const { transporter, from } = mailer();
  await transporter.sendMail({
    from,
    to: email,
    subject: "Amaterasu Esports — відновлення пароля",
    text: `Код відновлення пароля: ${code}. Код дійсний 15 хвилин.`,
    html: `<div style="font-family:Arial,sans-serif;background:#080505;color:#f6f6f6;padding:32px"><h1 style="color:#cc0000">AMATERASU ESPORTS</h1><p>Код відновлення пароля:</p><p style="font-size:32px;letter-spacing:8px;font-weight:700">${code}</p><p style="color:#aaa">Код дійсний 15 хвилин. Якщо ви не робили запит, проігноруйте цей лист.</p></div>`,
  });
}

export async function sendAccountDeletionEmail(email: string, code: string) {
  if (emailDevMode()) return;
  const { transporter, from } = mailer();
  await transporter.sendMail({
    from,
    to: email,
    subject: "Amaterasu Esports — видалення акаунта",
    text: `Код для видалення акаунта Amaterasu Esports: ${code}. Код дійсний 15 хвилин. Видалення неможливо скасувати. Якщо ви не робили запит, не передавайте код нікому та проігноруйте цей лист.`,
    html: `<div style="font-family:Arial,sans-serif;background:#080505;color:#f6f6f6;padding:32px"><h1 style="color:#cc0000">AMATERASU ESPORTS</h1><p>Код для видалення акаунта:</p><p style="font-size:32px;letter-spacing:8px;font-weight:700">${code}</p><p>Код дійсний 15 хвилин. Видалення неможливо скасувати.</p><p style="color:#aaa">Якщо ви не робили запит, не передавайте код нікому та проігноруйте цей лист.</p></div>`,
  });
}
