import { config } from "./config.js";

export const mailReady = () => Boolean(config.mail.brevoKey && config.mail.from && config.appUrl);

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Sends one email through Brevo's web API. (Render's free plan blocks normal SMTP, so we use HTTPS.)
export async function sendMail({ to, subject, html, text }) {
  const { brevoKey, from, fromName } = config.mail;
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": brevoKey, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ sender: { name: fromName, email: from }, to: [{ email: to }], subject, htmlContent: html, textContent: text }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Brevo answered ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`);
}

export function resetEmail({ name, link, minutes }) {
  const first = esc(name.trim().split(/\s+/)[0]);
  return {
    subject: "Reset your Yen Con password",
    text: `Hi ${name.trim().split(/\s+/)[0]},\n\nSomeone asked to reset the password for your Yen Con account. Open this link to choose a new one (it works for ${minutes} minutes):\n\n${link}\n\nIf you didn't ask for this, ignore this email. Your password stays the same.\n\nYen Con`,
    html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;color:#1b1b2f;line-height:1.5">
<h2 style="margin:0 0 12px">Reset your password</h2>
<p>Hi ${first},</p>
<p>Someone asked to reset the password for your Yen Con account. Tap the button to choose a new one. It works for ${minutes} minutes.</p>
<p><a href="${esc(link)}" style="display:inline-block;background:#3f3cbb;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px">Choose a new password</a></p>
<p style="font-size:13px;color:#666">If the button doesn't work, copy this link into your browser:<br>${esc(link)}</p>
<p style="font-size:13px;color:#666">If you didn't ask for this, ignore this email. Your password stays the same.</p>
</div>`,
  };
}
