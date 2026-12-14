"use strict";
const test = require("node:test"), assert = require("node:assert/strict"); const { boot } = require("./helpers"); const U = require("../src/util");
const P = "9830012345", N = "+919830012345";
test("one-time code: sent, never shown in the answer, and checked", async () => {
  const t = await boot(); try {
    const s = await t.call("POST", "/api/auth/otp/send", { phone: P }); assert.equal(s.status, 200); assert.deepEqual(Object.keys(s.body).sort(), ["expiresIn", "sent"]); const code = t.app.provider.last[N]; assert.match(code, /^\d{6}$/);
    assert.ok(!(await t.repo.getOtp(N)).hash.includes(code), "only a hash of the code is stored");
    const bad = code === "000000" ? "111111" : "000000"; let r = await t.call("POST", "/api/auth/otp/verify", { phone: P, code: bad }); assert.equal(r.status, 401);
    r = await t.call("POST", "/api/auth/otp/verify", { phone: P, code }); assert.equal(r.status, 422, "a new number must give a name and email"); assert.ok(r.body.fields.name && r.body.fields.email);
    r = await t.call("POST", "/api/auth/otp/verify", { phone: P, code, name: "Tanuja Gupta", email: "t@example.com" }); assert.equal(r.status, 200); assert.equal(r.body.user.phone, N); assert.equal(r.body.user.admin, false);
    assert.equal((await t.call("GET", "/api/me", undefined, r.body.token)).body.user.name, "Tanuja Gupta"); assert.equal(await t.repo.getOtp(N), null, "a code works once");
    assert.equal((await t.call("POST", "/api/auth/otp/verify", { phone: P, code })).status, 401);
  } finally { await t.close(); }
});
test("an existing customer logs in with just the code", async () => {
  const t = await boot(); try {
    await t.login(P, "Tanuja Gupta", "t@example.com"); await t.call("POST", "/api/auth/otp/send", { phone: "+91 98300-12345" });
    const r = await t.call("POST", "/api/auth/otp/verify", { phone: P, code: t.app.provider.last[N] }); assert.equal(r.status, 200); assert.equal(r.body.user.name, "Tanuja Gupta"); assert.equal(Object.keys(await t.repo.users).length === undefined, false);
  } finally { await t.close(); }
});
test("wrong guesses lock the code after five tries", async () => {
  const t = await boot(); try {
    await t.call("POST", "/api/auth/otp/send", { phone: P }); const code = t.app.provider.last[N], bad = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) assert.equal((await t.call("POST", "/api/auth/otp/verify", { phone: P, code: bad })).status, 401);
    const r = await t.call("POST", "/api/auth/otp/verify", { phone: P, code }); assert.equal(r.status, 401); assert.match(r.body.error, /Too many wrong attempts/);
  } finally { await t.close(); }
});
test("codes expire after five minutes", async () => {
  const t = await boot(); try {
    await t.call("POST", "/api/auth/otp/send", { phone: P }); const code = t.app.provider.last[N]; t.clock.t += 6 * 60e3;
    const r = await t.call("POST", "/api/auth/otp/verify", { phone: P, code, name: "Tanuja Gupta", email: "t@example.com" }); assert.equal(r.status, 401); assert.match(r.body.error, /expired/);
  } finally { await t.close(); }
});
test("asking for codes is limited", async () => {
  const t = await boot(); try {
    assert.equal((await t.call("POST", "/api/auth/otp/send", { phone: "123" })).status, 422);
    assert.equal((await t.call("POST", "/api/auth/otp/send", { phone: P })).status, 200); const quick = await t.call("POST", "/api/auth/otp/send", { phone: P }); assert.equal(quick.status, 429); assert.ok(Number(quick.headers.get("retry-after")) > 0);
    for (let i = 0; i < 2; i++) { t.clock.t += 31e3; assert.equal((await t.call("POST", "/api/auth/otp/send", { phone: P })).status, 200); }
    t.clock.t += 31e3; assert.equal((await t.call("POST", "/api/auth/otp/send", { phone: P })).status, 429, "only 3 codes per number per hour");
    t.clock.t += 3600e3; assert.equal((await t.call("POST", "/api/auth/otp/send", { phone: P })).status, 200, "allowed again later");
  } finally { await t.close(); }
});
test("if the SMS cannot be sent, no code is left behind and nothing leaks", async () => {
  const t = await boot(); try {
    t.app.provider.send = async () => { throw new Error("Twilio auth token abc123 rejected"); };
    const r = await t.call("POST", "/api/auth/otp/send", { phone: P }); assert.equal(r.status, 502); assert.ok(!JSON.stringify(r.body).includes("abc123")); assert.equal(await t.repo.getOtp(N), null);
  } finally { await t.close(); }
});
test("login tokens cannot be forged, altered or reused after they expire", async () => {
  const t = await boot(); try {
    const tok = await t.login(P, "Tanuja Gupta", "t@example.com"); assert.equal((await t.call("GET", "/api/me", undefined, tok)).status, 200);
    const [h, b, s] = tok.split("."); assert.equal((await t.call("GET", "/api/me", undefined, h + "." + b + "." + s.slice(0, -2) + "xx")).status, 401, "changed signature");
    const body = JSON.parse(Buffer.from(b, "base64url").toString()); body.sub = "+919000000001"; assert.equal((await t.call("GET", "/api/me", undefined, h + "." + Buffer.from(JSON.stringify(body)).toString("base64url") + "." + s)).status, 401, "changed person");
    const none = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url"); assert.equal((await t.call("GET", "/api/me", undefined, none + "." + b + ".")).status, 401, "alg none");
    assert.equal((await t.call("GET", "/api/me", undefined, "garbage")).status, 401); assert.equal(U.verifyJwt(U.signJwt({ sub: "x" }, "a".repeat(40), 0, 60), "b".repeat(40), 1000), null, "other secret");
    t.clock.t += 8 * 24 * 3600e3; assert.equal((await t.call("GET", "/api/me", undefined, tok)).status, 401, "expired");
  } finally { await t.close(); }
});
test("owner rights come from the ADMIN_PHONES setting and are checked on every request", async () => {
  const t = await boot(); try {
    const owner = await t.login("9000000001", "Owner Person", "o@example.com"), cust = await t.login(P, "Tanuja Gupta", "t@example.com");
    assert.equal((await t.call("GET", "/api/me", undefined, owner)).body.user.admin, true); assert.equal((await t.call("GET", "/api/me", undefined, cust)).body.user.admin, false);
    assert.equal((await t.call("GET", "/api/admin/store", undefined, owner)).status, 200); assert.equal((await t.call("GET", "/api/admin/store", undefined, cust)).status, 403); assert.equal((await t.call("GET", "/api/admin/store")).status, 401);
    t.cfg.adminPhones.length = 0; assert.equal((await t.call("GET", "/api/admin/store", undefined, owner)).status, 403, "rights end as soon as the number is removed");
  } finally { await t.close(); }
});
test("helpers", () => {
  assert.equal(U.phoneNorm("098300 12345"), "+919830012345"); assert.equal(U.phoneNorm("5830012345"), null); assert.equal(U.phoneNorm("+91-98300-12345"), "+919830012345");
  assert.notEqual(U.hashOtp("123456", N, "s".repeat(40)), U.hashOtp("123456", "+919000000001", "s".repeat(40))); assert.equal(U.safeEq("a", "ab"), false);
  const { loadConfig } = require("../src/config"); const p = loadConfig({ NODE_ENV: "production" }).problems.join(" "); for (const k of ["JWT_SECRET", "MONGODB_URI", "ALLOWED_ORIGINS", "OTP_PROVIDER"]) assert.ok(p.includes(k), k);
  assert.equal(loadConfig({ NODE_ENV: "production", JWT_SECRET: "z".repeat(40), MONGODB_URI: "mongodb://x", ALLOWED_ORIGINS: "https://a.b/", OTP_PROVIDER: "twilio", TWILIO_ACCOUNT_SID: "a", TWILIO_AUTH_TOKEN: "b", TWILIO_FROM: "+1" }).problems.length, 0);
});
