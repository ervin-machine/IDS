import nodemailer from "nodemailer";

// Notifications are entirely optional and config-driven. If nothing is
// configured the system just logs — it never crashes or blocks on a channel.
//
// Telegram:  TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID
// Email:     SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, ALERT_EMAIL_TO, ALERT_EMAIL_FROM
// NOTIFY_ON: "all" (default) or "critical" — which alert severities to send

const NOTIFY_ON = (process.env.NOTIFY_ON || "all").toLowerCase();
const PUBLIC_URL = process.env.PUBLIC_URL || "http://localhost:4000";

let mailer = null;
if (process.env.SMTP_HOST) {
  mailer = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined,
  });
}

const telegramConfigured = Boolean(
  process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID
);

export function notificationsSummary() {
  const channels = [];
  if (telegramConfigured) channels.push("telegram");
  if (mailer) channels.push("email");
  return channels.length ? channels.join(", ") : "none (log only)";
}

// Fire-and-forget: never await this on a hot path and never let it throw.
export function notifyAlert(alert) {
  try {
    if (NOTIFY_ON === "critical" && alert.severity !== "critical") return;
    const title = `${alert.severity.toUpperCase()} · ${alert.zoneName ?? ""}`.trim();
    const body = alert.message;
    const photoUrl = alert.snapshotUrl ? `${PUBLIC_URL}${alert.snapshotUrl}` : null;

    if (telegramConfigured) sendTelegram(title, body, photoUrl).catch(logFail("telegram"));
    if (mailer) sendEmail(title, body, photoUrl).catch(logFail("email"));
    if (!telegramConfigured && !mailer) {
      console.log(`[notify] (no channel configured) ${title}: ${body}`);
    }
  } catch (err) {
    console.error("[notify] failed:", err.message);
  }
}

function logFail(channel) {
  return (err) => console.error(`[notify] ${channel} failed:`, err.message);
}

async function sendTelegram(title, body, photoUrl) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  const text = `🚨 ${title}\n${body}`;
  const base = `https://api.telegram.org/bot${token}`;

  if (photoUrl) {
    await fetch(`${base}/sendPhoto`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, photo: photoUrl, caption: text }),
    });
  } else {
    await fetch(`${base}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text }),
    });
  }
}

async function sendEmail(title, body, photoUrl) {
  await mailer.sendMail({
    from: process.env.ALERT_EMAIL_FROM || process.env.SMTP_USER,
    to: process.env.ALERT_EMAIL_TO,
    subject: `[IDS] ${title}`,
    text: photoUrl ? `${body}\n\nSnapshot: ${photoUrl}` : body,
  });
}
