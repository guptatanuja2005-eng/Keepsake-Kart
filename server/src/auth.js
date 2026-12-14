"use strict";
const crypto = require("crypto");
const U = require("./util"); const { HttpError } = U;
const OTP_TTL = 5 * 60 * 1000, COOLDOWN = 30 * 1000, MAX_TRIES = 5, TOKEN_TTL = 7 * 24 * 3600;
const tooMany = (s, m) => { const e = new HttpError(429, m || "Too many requests. Please try again later."); e.retryAfter = s; return e; };
const phoneErr = () => new HttpError(422, "Enter a valid 10-digit Indian mobile number.", { phone: "Enter a valid 10-digit Indian mobile number." });

async function sendOtp(ctx, input) {
  const phone = U.phoneNorm(input && input.phone); if (!phone) throw phoneErr();
  const t = ctx.now(), cur = await ctx.repo.getOtp(phone);
  if (cur && t - cur.sentAt < COOLDOWN) { const s = Math.ceil((COOLDOWN - (t - cur.sentAt)) / 1000); throw tooMany(s, "Please wait " + s + " seconds before asking for a new code."); }
  const a = ctx.limiter.hit("otp-ip:" + ctx.ip, 10, 3600e3); if (!a.ok) throw tooMany(a.retryAfter);
  const b = ctx.limiter.hit("otp-ph:" + phone, 3, 3600e3); if (!b.ok) throw tooMany(b.retryAfter, "Too many codes requested for this number. Please try again later.");
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
  await ctx.repo.saveOtp(phone, { hash: U.hashOtp(code, phone, ctx.cfg.secret), expiresAt: new Date(t + OTP_TTL), tries: 0, sentAt: t });
  try { await ctx.provider.send(phone, code); } catch (e) { await ctx.repo.deleteOtp(phone); console.error("OTP delivery failed:", U.safeMsg(e)); throw new HttpError(502, "We could not send the code. Please try again."); }
  return { sent: true, expiresIn: OTP_TTL / 1000 };     // the answer is the same whether or not the number already has an account
}
async function verifyOtp(ctx, input) {
  input = input && typeof input === "object" ? input : {}; const phone = U.phoneNorm(input.phone), code = String(input.code || "").trim();
  if (!phone) throw phoneErr(); if (!/^\d{6}$/.test(code)) throw new HttpError(422, "Enter the 6-digit code.", { code: "Enter the 6-digit code." });
  const v = ctx.limiter.hit("verify-ip:" + ctx.ip, 30, 3600e3); if (!v.ok) throw tooMany(v.retryAfter);
  const rec = await ctx.repo.getOtp(phone); if (!rec) throw new HttpError(401, "Please request a new code.");
  if (ctx.now() > new Date(rec.expiresAt).getTime()) { await ctx.repo.deleteOtp(phone); throw new HttpError(401, "That code has expired. Please request a new one."); }
  if (rec.tries >= MAX_TRIES) { await ctx.repo.deleteOtp(phone); throw new HttpError(401, "Too many wrong attempts. Please request a new code."); }
  if (!U.safeEq(U.hashOtp(code, phone, ctx.cfg.secret), rec.hash)) { rec.tries += 1; await ctx.repo.saveOtp(phone, rec); throw new HttpError(401, "That code is not right. Please try again."); }
  await ctx.repo.deleteOtp(phone);
  let user = await ctx.repo.getUser(phone);
  if (!user) {                                           // first login creates the account, so the number is verified before it is used
    const name = U.str(input.name, 60).trim(), email = U.str(input.email, 120).trim(), e = {};
    if (!/^[\p{L}][\p{L} .'-]{1,59}$/u.test(name)) e.name = "Enter your full name (letters only)."; if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) e.email = "Enter a valid email address.";
    if (Object.keys(e).length) { await ctx.repo.saveOtp(phone, Object.assign(rec, { tries: rec.tries })); throw new HttpError(422, "Tell us your name and email to create your account.", e); }
    user = { phone, name, email, createdAt: new Date(ctx.now()).toISOString() }; await ctx.repo.upsertUser(user);
  }
  return { token: U.signJwt({ sub: phone }, ctx.cfg.secret, ctx.now(), TOKEN_TTL), user: shape(ctx, user) };
}
const shape = (ctx, u) => ({ name: u.name, email: u.email, phone: u.phone, admin: ctx.cfg.adminPhones.includes(u.phone) });
async function authenticate(ctx, req) {
  const h = String(req.headers.authorization || ""), m = /^Bearer (\S+)$/.exec(h); if (!m) return null;
  const claims = U.verifyJwt(m[1], ctx.cfg.secret, ctx.now()); if (!claims) return null;
  const u = await ctx.repo.getUser(claims.sub); return u ? Object.assign({}, u, { admin: ctx.cfg.adminPhones.includes(u.phone) }) : null;   // admin rights are checked on every request
}
module.exports = { sendOtp, verifyOtp, authenticate, shape };
