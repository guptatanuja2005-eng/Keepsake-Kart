"use strict";
/* How one-time codes are delivered. "dev" prints the code in the server log (never use it for real customers). */
function createProvider(cfg) {
  if (cfg.otpProvider === "twilio") {
    const t = cfg.twilio;
    return { last: {}, async send(phone, code) {
      const body = new URLSearchParams({ To: phone, Body: "Your Keepsake Kart login code is " + code + ". It expires in 5 minutes." });
      if (t.service) body.set("MessagingServiceSid", t.service); else body.set("From", t.from);
      const r = await fetch("https://api.twilio.com/2010-04-01/Accounts/" + encodeURIComponent(t.sid) + "/Messages.json", { method: "POST", headers: { Authorization: "Basic " + Buffer.from(t.sid + ":" + t.token).toString("base64"), "Content-Type": "application/x-www-form-urlencoded" }, body });
      if (!r.ok) throw new Error("SMS provider refused the message (" + r.status + ")");
    } };
  }
  const p = { last: {}, async send(phone, code) { p.last[phone] = code; if (!process.env.QUIET) console.log("[dev OTP] " + phone + " code " + code); } };
  return p;
}
module.exports = { createProvider };
