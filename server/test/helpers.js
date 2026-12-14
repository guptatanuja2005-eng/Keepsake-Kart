"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
process.env.QUIET = "1";
const { MemoryRepo } = require("../src/repo-memory"); const { createApp } = require("../src/app"); const { loadConfig } = require("../src/config"); const S = require("../src/store");
function loadData() { const ctx = {}; ctx.window = ctx; vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(__dirname, "../../assets/js/store-data.js"), "utf8"), ctx); return JSON.parse(JSON.stringify(ctx.KK_DATA)); }
const DATA = loadData();
async function boot(over) {
  const clock = { t: Date.UTC(2026, 10, 24, 10, 0, 0) }, repo = new MemoryRepo();
  const cfg = Object.assign(loadConfig({ NODE_ENV: "test", JWT_SECRET: "k".repeat(40), ALLOWED_ORIGINS: "https://shop.example", ADMIN_PHONES: "9000000001" }), over || {});
  const app = createApp({ repo, cfg, now: () => clock.t });
  await S.importStoreData(repo, JSON.parse(JSON.stringify(DATA)));
  const server = await app.listen(0), base = "http://127.0.0.1:" + server.address().port;
  const call = async (method, p, body, token, headers, raw) => {
    const r = await fetch(base + p, { method, headers: Object.assign({ "Content-Type": "application/json" }, token ? { Authorization: "Bearer " + token } : {}, headers || {}), body: raw !== undefined ? raw : body === undefined ? undefined : JSON.stringify(body) });
    let j = null; try { j = await r.json(); } catch (e) {} return { status: r.status, body: j, headers: r.headers };
  };
  /* Logs a person in through the real OTP routes and returns their token. */
  const login = async (phone, name, email) => {
    const norm = "+91" + String(phone).slice(-10); await call("POST", "/api/auth/otp/send", { phone });
    const r = await call("POST", "/api/auth/otp/verify", { phone, code: app.provider.last[norm], name, email }); clock.t += 31000; return r.body.token;
  };
  return { repo, app, cfg, clock, call, login, base, close: () => new Promise((ok) => { server.closeAllConnections(); server.close(ok); }) };
}
const customer = { name: "Tanuja Gupta", phone: "98300 12345", email: "t@example.com", address: "12 Park Street", city: "Kolkata", state: "West Bengal", pin: "700016" };
module.exports = { boot, DATA, customer, S };
