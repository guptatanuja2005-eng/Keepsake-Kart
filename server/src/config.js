"use strict";
const crypto = require("crypto");
/* All settings come from environment variables. Secrets are never stored in the repository. */
function loadConfig(env) {
  env = env || process.env;
  const prod = env.NODE_ENV === "production", problems = [];
  const origins = String(env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);
  let secret = String(env.JWT_SECRET || "");
  if (secret.length < 32) { if (prod) problems.push("JWT_SECRET must be set to a random string of at least 32 characters."); secret = crypto.randomBytes(32).toString("hex"); }
  if (prod && !env.MONGODB_URI) problems.push("MONGODB_URI is required in production.");
  if (prod && !origins.length) problems.push("ALLOWED_ORIGINS is required in production (the address of your website, for example https://yourname.github.io).");
  const provider = env.OTP_PROVIDER || "dev";
  if (prod && provider === "dev" && env.ALLOW_DEV_OTP !== "1") problems.push("OTP_PROVIDER must be a real SMS provider (twilio) in production.");
  if (provider === "twilio" && !(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && (env.TWILIO_FROM || env.TWILIO_MESSAGING_SERVICE_SID))) problems.push("Twilio needs TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM (or TWILIO_MESSAGING_SERVICE_SID).");
  return { prod, problems, port: Number(env.PORT) || 8787, mongoUri: env.MONGODB_URI || "", dbName: env.DB_NAME || "keepsake", secret, origins, trustProxy: env.TRUST_PROXY === "1",
    adminPhones: String(env.ADMIN_PHONES || "").split(",").map((s) => s.replace(/[\s-]/g, "")).filter(Boolean).map((s) => { const m = /^(?:\+?91|0)?([6-9]\d{9})$/.exec(s); return m ? "+91" + m[1] : null; }).filter(Boolean),
    otpProvider: provider, twilio: { sid: env.TWILIO_ACCOUNT_SID, token: env.TWILIO_AUTH_TOKEN, from: env.TWILIO_FROM, service: env.TWILIO_MESSAGING_SERVICE_SID } };
}
module.exports = { loadConfig };
