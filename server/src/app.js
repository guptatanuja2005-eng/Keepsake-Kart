"use strict";
const http = require("http");
const U = require("./util"); const { HttpError } = U;
const S = require("./store"); const A = require("./auth");
const { createLimiter } = require("./ratelimit"); const { createProvider } = require("./providers");
const MAX_BODY = 100 * 1024;

function createApp(opts) {
  const repo = opts.repo, cfg = opts.cfg, now = opts.now || Date.now, limiter = createLimiter(now), provider = opts.provider || createProvider(cfg), routes = [];
  const add = (method, path, auth, fn) => routes.push({ method, auth, fn, re: new RegExp("^" + path.replace(/:([a-z]+)/g, "(?<$1>[^/]+)") + "$") });
  const lim = (ctx, key, n, ms) => { const r = ctx.limiter.hit(key + ctx.ip, n, ms); if (!r.ok) { const e = new HttpError(429, "Too many requests. Please try again in a little while."); e.retryAfter = r.retryAfter; throw e; } };
  const idParam = (p) => { if (!U.ID.test(p.id)) throw new HttpError(404, "Not found."); return p.id; };

  add("GET", "/api/health", null, () => ({ ok: true }));
  add("GET", "/api/store", null, async (c) => { c.cache = "public, max-age=15"; return S.publicStore(repo); });
  add("POST", "/api/quote", null, async (c) => { lim(c, "quote:", 60, 60e3); const q = await S.quote(repo, c.body, now()); return { ok: q.ok, problems: q.problems, lines: q.lines.map((l) => ({ id: l.id, name: l.name, price: l.price, qty: l.qty, line: l.line })), subtotal: q.subtotal, discount: q.discount, coupon: q.coupon, shipping: q.shipping, total: q.total }; });
  add("POST", "/api/orders", "optional", async (c) => { lim(c, "order:", 10, 3600e3); c.status = 201; return { order: S.pubOrder(await S.placeOrder(repo, c.body, { now, user: c.user })) }; });
  add("POST", "/api/auth/otp/send", null, (c) => A.sendOtp(c, c.body));
  add("POST", "/api/auth/otp/verify", null, (c) => A.verifyOtp(c, c.body));
  add("GET", "/api/me", "user", (c) => ({ user: A.shape(c, c.user) }));
  add("GET", "/api/me/orders", "user", async (c) => ({ orders: (await repo.listOrders({ phone: c.user.phone, limit: 100 })).map(S.pubOrder) }));
  add("GET", "/api/me/wishlist", "user", async (c) => ({ ids: await repo.getWishlist(c.user.phone) }));
  add("PUT", "/api/me/wishlist", "user", async (c) => { const ids = Array.isArray(c.body && c.body.ids) ? c.body.ids.map(String).filter((x, i, a) => U.ID.test(x) && a.indexOf(x) === i).slice(0, 100) : null; if (!ids) throw new HttpError(422, "Send a list of product codes."); await repo.setWishlist(c.user.phone, ids); return { ids }; });
  add("POST", "/api/reviews", null, async (c) => { lim(c, "review:", 5, 3600e3); await S.addReview(repo, c.body); c.status = 201; return { ok: true, message: "Thank you. Your review will appear after the owner approves it." }; });
  // owner (admin) area
  add("GET", "/api/admin/store", "admin", async () => ({ settings: await S.getSettings(repo), products: await repo.listProducts(), coupons: await repo.listCoupons(), reviews: await repo.listReviews() }));
  add("PUT", "/api/admin/products/:id", "admin", async (c) => ({ product: await S.saveProduct(repo, idParam(c.params), c.body) }));
  add("DELETE", "/api/admin/products/:id", "admin", async (c) => { if (!(await repo.deleteProduct(idParam(c.params)))) throw new HttpError(404, "Product not found."); return { ok: true }; });
  add("PUT", "/api/admin/settings", "admin", async (c) => { const v = S.validateSettings(c.body); await repo.setSettings(v); return { settings: await S.getSettings(repo) }; });
  add("PUT", "/api/admin/coupons", "admin", async (c) => { const v = S.validateCoupons(c.body && c.body.coupons); await repo.setCoupons(v); return { coupons: v }; });
  add("GET", "/api/admin/orders", "admin", async (c) => ({ orders: await repo.listOrders({ limit: Math.min(500, Number(c.query.get("limit")) || 200) }) }));
  add("PATCH", "/api/admin/orders/:id", "admin", async (c) => ({ order: await S.setOrderStatus(repo, c.params.id, c.body && c.body.status) }));
  add("PATCH", "/api/admin/reviews/:id", "admin", async (c) => { if (!(await repo.setReviewApproved(c.params.id, !!(c.body && c.body.approved)))) throw new HttpError(404, "Review not found."); return { ok: true }; });
  add("DELETE", "/api/admin/reviews/:id", "admin", async (c) => { if (!(await repo.deleteReview(c.params.id))) throw new HttpError(404, "Review not found."); return { ok: true }; });

  function clientIp(req) { if (cfg.trustProxy) { const f = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim(); if (f) return f; } return req.socket.remoteAddress || "unknown"; }
  function readBody(req) {
    return new Promise((resolve, reject) => {
      const parts = []; let n = 0, over = false;
      req.on("data", (d) => {
        n += d.length;
        if (n > 1024 * 1024) { req.destroy(); reject(new HttpError(413, "That request is too large.")); }   // hard stop for abuse
        else if (n > MAX_BODY) over = true; else if (!over) parts.push(d);
      });
      req.on("end", () => { if (over) return reject(new HttpError(413, "That request is too large.")); if (!parts.length) return resolve({}); try { resolve(JSON.parse(Buffer.concat(parts).toString("utf8"))); } catch (e) { reject(new HttpError(400, "The request was not valid JSON.")); } });
      req.on("error", () => reject(new HttpError(400, "The request could not be read.")));
    });
  }
  function send(res, status, data, headers) {
    const body = JSON.stringify(data);
    res.writeHead(status, Object.assign({ "Content-Type": "application/json; charset=utf-8", "Content-Length": Buffer.byteLength(body), "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Cache-Control": "no-store", "Cross-Origin-Resource-Policy": "cross-origin" }, headers)); res.end(body);
  }
  async function handler(req, res) {
    const origin = String(req.headers.origin || ""), cors = {};
    if (origin && cfg.origins.includes(origin)) Object.assign(cors, { "Access-Control-Allow-Origin": origin, Vary: "Origin" });
    try {
      if (req.method === "OPTIONS") {
        if (!cors["Access-Control-Allow-Origin"]) return send(res, 403, { error: "This website is not allowed to use this server." });
        res.writeHead(204, Object.assign({ "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Authorization", "Access-Control-Max-Age": "600" }, cors)); return res.end();
      }
      const url = new URL(req.url, "http://x"), ctx = { req, res, repo, cfg, now, limiter, provider, ip: clientIp(req), query: url.searchParams, params: {}, user: null, status: 200, cache: null, body: {} };
      const lim0 = limiter.hit("all:" + ctx.ip, 240, 60e3); if (!lim0.ok) { const e = new HttpError(429, "Too many requests. Please slow down."); e.retryAfter = lim0.retryAfter; throw e; }
      let route = null, pathMatch = false;
      for (const r of routes) { const m = r.re.exec(url.pathname); if (m) { pathMatch = true; if (r.method === req.method) { route = r; ctx.params = Object.assign({}, m.groups); break; } } }
      if (!route) throw new HttpError(pathMatch ? 405 : 404, pathMatch ? "That method is not allowed." : "Not found.");
      if (route.auth) { ctx.user = await A.authenticate(ctx, req); if (route.auth !== "optional" && !ctx.user) throw new HttpError(401, "Please log in."); if (route.auth === "admin" && !ctx.user.admin) throw new HttpError(403, "This area is for the store owner."); }
      if (req.method !== "GET" && req.method !== "DELETE") ctx.body = await readBody(req);
      const out = await route.fn(ctx); send(res, ctx.status, out, Object.assign({}, cors, ctx.cache ? { "Cache-Control": ctx.cache } : {}));
    } catch (e) {
      if (e instanceof HttpError) { const h = Object.assign({}, cors); if (e.retryAfter) h["Retry-After"] = String(e.retryAfter); return send(res, e.status, { error: e.message, fields: e.fields, problems: e.problems }, h); }
      console.error("Unexpected error:", U.safeMsg(e)); send(res, 500, { error: "Something went wrong. Please try again." }, cors);
    }
  }
  return { handler, provider, limiter, listen: (port) => new Promise((ok) => { const s = http.createServer(handler); s.headersTimeout = 15000; s.requestTimeout = 20000; s.listen(port, () => ok(s)); }) };
}
module.exports = { createApp };
