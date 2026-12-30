import { config } from "./config.js";

export const mailReady = () => Boolean(config.mail.brevoKey && config.mail.from && config.appUrl);

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Sends one email through Brevo's web API. (Render's free plan blocks normal SMTP, so we use HTTPS.)
export async function sendMail({ to, subject, html, text, replyTo }) {
  const { brevoKey, from, fromName } = config.mail;
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": brevoKey, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ sender: { name: fromName, email: from }, to: [{ email: to }], subject, htmlContent: html, textContent: text, ...(replyTo ? { replyTo: { email: replyTo } } : {}) }),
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

const nl2br = (s) => esc(s).replace(/\r?\n/g, "<br>");

// What a seller receives when an admin verifies their shop.
export function verifiedEmail({ name, shop, tier, link }) {
  const first = name.trim().split(/\s+/)[0];
  return {
    subject: `Your shop is now Tier ${tier} verified`,
    text: `Hi ${first},\n\nGood news: ${shop} has been verified on Yen Con. Your current level is Tier ${tier}.\n\nCustomers can now see the verified badge on your shop:\n${link}\n\nYen Con`,
    html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;color:#1b1b2f;line-height:1.5">
<h2 style="margin:0 0 12px">Your shop is verified</h2>
<p>Hi ${esc(first)},</p>
<p>Good news: <strong>${esc(shop)}</strong> has been verified on Yen Con. Your current level is <strong>Tier ${tier}</strong>.</p>
<p>Customers can now see the verified badge on your shop.</p>
<p><a href="${esc(link)}" style="display:inline-block;background:#3f3cbb;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px">Open your dashboard</a></p>
</div>`,
  };
}

// What the user receives when support answers their ticket.
export function supportReplyEmail({ name, subject, reply, original }) {
  const first = name.trim().split(/\s+/)[0];
  return {
    subject: `Re: ${subject}`,
    text: `Hi ${first},\n\n${reply}\n\nYen Con Support\n\n---\nYour message (${subject}):\n${original}`,
    html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;color:#1b1b2f;line-height:1.55">
<p>Hi ${esc(first)},</p>
<p>${nl2br(reply)}</p>
<p>Yen Con Support</p>
<div style="margin-top:22px;padding:12px 14px;background:#f4f5fa;border-radius:10px;font-size:13px;color:#555">
<strong>Your message: ${esc(subject)}</strong><br>${nl2br(original)}</div>
</div>`,
  };
}

// What you receive when someone sends a support message.
export function supportAlertEmail({ name, email, category, subject, message }) {
  return {
    subject: `[Yen Con support] ${subject}`,
    text: `New support message\n\nFrom: ${name} <${email}>\nTopic: ${category}\nSubject: ${subject}\n\n${message}\n\nReply from the admin panel (Support page), or reply to this email.`,
    html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;color:#1b1b2f;line-height:1.5">
<h3 style="margin:0 0 8px">New support message</h3>
<p style="margin:0 0 4px"><strong>From:</strong> ${esc(name)} &lt;${esc(email)}&gt;<br><strong>Topic:</strong> ${esc(category)}<br><strong>Subject:</strong> ${esc(subject)}</p>
<p style="padding:12px 14px;background:#f4f5fa;border-radius:10px">${nl2br(message)}</p>
<p style="font-size:13px;color:#666">Reply from the admin panel (Support page), or reply to this email.</p>
</div>`,
  };
}
