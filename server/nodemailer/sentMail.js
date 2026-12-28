const path = require("path");
const crypto = require("crypto");
const nodeMailer = require("nodemailer");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

function buildEmailPayload(otp, purpose) {
  let actionLabel = "email verification";
  let heading = "Verify your Study Cafe email";
  let introText =
    "Enter this 6-digit code in Study Cafe to verify your email and finish creating your account:";

  if (purpose === "login") {
    actionLabel = "login";
    heading = "Your Study Cafe login code";
    introText =
      "Enter this 6-digit code in Study Cafe to verify your sign-in:";
  } else if (purpose === "restore") {
    actionLabel = "account restore";
    heading = "Restore your Study Cafe account";
    introText =
      "Enter this 6-digit code in Study Cafe to restore your account and cancel scheduled deletion:";
  } else if (purpose === "password-reset") {
    actionLabel = "password reset";
    heading = "Reset your Study Cafe password";
    introText =
      "Enter this 6-digit code in Study Cafe to reset your password:";
  }

  // Put the 6-digit OTP directly in the subject and first line so it is immediately
  // readable right inside the Gmail Inbox list and notification preview.
  const subject = `${otp} is your Study Cafe ${actionLabel} code`;

  const text = [
    `${otp} is your Study Cafe ${actionLabel} code.`,
    "",
    introText,
    "",
    `Code: ${otp}`,
    "",
    "This code expires in 10 minutes. Never share it with anyone.",
    "If you did not request this, you can safely ignore this email.",
  ].join("\n");

  // Clean, lightweight transactional HTML (avoids Promotions/Spam triggers)
  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /></head>
<body style="margin:0;padding:24px;background-color:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#222222;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${otp} is your Study Cafe ${actionLabel} code (expires in 10 minutes).</div>
  <div style="max-width:480px;margin:0 auto;padding:20px 24px;border:1px solid #e6dfd5;border-radius:12px;background-color:#ffffff;">
    <p style="margin:0 0 12px;font-size:13px;font-weight:600;color:#7a5c43;letter-spacing:0.02em;">STUDY CAFE</p>
    <h2 style="margin:0 0 10px;font-size:19px;font-weight:600;color:#2b2118;">${heading}</h2>
    <p style="margin:0 0 18px;font-size:14px;line-height:1.55;color:#4a3f35;">${introText}</p>
    <div style="display:inline-block;font-size:28px;font-weight:700;letter-spacing:6px;color:#2b2118;background:#f7f3ee;padding:12px 20px;border-radius:8px;border:1px solid #e0d4c5;margin:4px 0 18px;">
      ${otp}
    </div>
    <p style="margin:0;font-size:12px;line-height:1.5;color:#6e6258;">
      This code expires in 10 minutes. Never share it with anyone.<br />
      If you did not request this, you can safely ignore this email.
    </p>
  </div>
</body>
</html>`;

  return { subject, text, html };
}

function getMailConfig() {
  const brevoApiKey = (process.env.BREVO_API_KEY || "").trim();
  const senderEmail = (
    process.env.BREVO_SENDER_EMAIL ||
    process.env.EMAIL_USER ||
    ""
  ).trim();
  // Gmail App Passwords are 16 chars (often copied with spaces like "xxxx xxxx xxxx xxxx")
  const pass = (process.env.PASS || process.env.EMAIL_PASS || "").replace(/\s+/g, "");
  return { brevoApiKey, senderEmail, pass };
}

function isMailConfigured() {
  const { brevoApiKey, senderEmail, pass } = getMailConfig();
  return Boolean(senderEmail && (brevoApiKey || pass));
}

async function sendViaSmtp({ senderEmail, pass, toEmail, subject, text, html }) {
  const attempts = [
    { host: "smtp.gmail.com", port: 465, secure: true },
    { host: "smtp.gmail.com", port: 587, secure: false, requireTLS: true },
  ];

  const uniqueRef = crypto.randomUUID();
  let lastError = null;

  for (const transportCfg of attempts) {
    const transporter = nodeMailer.createTransport({
      ...transportCfg,
      connectionTimeout: 12000,
      greetingTimeout: 12000,
      socketTimeout: 15000,
      auth: {
        user: senderEmail,
        pass,
      },
    });

    try {
      const info = await transporter.sendMail({
        from: `"Study Cafe" <${senderEmail}>`,
        to: toEmail,
        replyTo: senderEmail,
        subject,
        text,
        html,
        headers: {
          "X-Entity-Ref-ID": uniqueRef,
        },
      });

      if (!info.accepted || info.accepted.length === 0) {
        throw new Error(
          `SMTP server did not accept recipient ${toEmail} (rejected: ${(info.rejected || []).join(", ")})`
        );
      }

      console.log(
        `[sendMail] Sent via Gmail SMTP (port ${transportCfg.port}) to ${toEmail} | response: ${info.response} | messageId: ${info.messageId}`
      );
      return info;
    } catch (err) {
      lastError = err;
      const isAuthError = err?.code === "EAUTH" || err?.responseCode === 535;
      if (isAuthError) {
        throw new Error(
          "Gmail SMTP authentication failed. Check EMAIL_USER and your 16-character Gmail App Password (PASS) in server/.env."
        );
      }
      console.warn(
        `[sendMail] SMTP port ${transportCfg.port} failed (${err.code || err.message}), trying fallback...`
      );
    } finally {
      transporter.close();
    }
  }

  throw lastError || new Error("Failed to deliver email via SMTP.");
}

const sendMail = async (toEmail, otp, purpose = "verification") => {
  const { brevoApiKey, senderEmail, pass } = getMailConfig();

  if (!senderEmail || (!brevoApiKey && !pass)) {
    throw new Error(
      "Email service is not configured. Set EMAIL_USER and PASS (Gmail App Password) in server/.env."
    );
  }

  const cleanRecipient = String(toEmail || "").trim();
  const { subject, text, html } = buildEmailPayload(otp, purpose);

  if (process.env.NODE_ENV !== "production") {
    console.log(`[Study Cafe Dev OTP] ${purpose} code for ${cleanRecipient}: ${otp}`);
  }

  if (brevoApiKey) {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": brevoApiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        sender: { name: "Study Cafe", email: senderEmail },
        to: [{ email: cleanRecipient }],
        subject,
        textContent: text,
        htmlContent: html,
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`Brevo email failed (${response.status}): ${detail}`);
    }
    const data = await response.json().catch(() => ({}));
    console.log(
      `[sendMail] Sent via Brevo to ${cleanRecipient} | messageId: ${data.messageId || "ok"}`
    );
    return data;
  }

  return sendViaSmtp({
    senderEmail,
    pass,
    toEmail: cleanRecipient,
    subject,
    text,
    html,
  });
};

module.exports = sendMail;
module.exports.isMailConfigured = isMailConfigured;
