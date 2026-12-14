"use strict";
const test = require("node:test"), assert = require("node:assert/strict"); const { boot } = require("./helpers");
test("only your own website may call the API from a browser", async () => {
  const t = await boot(); try {
    let r = await t.call("GET", "/api/store", undefined, undefined, { Origin: "https://shop.example" }); assert.equal(r.headers.get("access-control-allow-origin"), "https://shop.example"); assert.equal(r.headers.get("vary"), "Origin");
    r = await t.call("GET", "/api/store", undefined, undefined, { Origin: "https://evil.example" }); assert.equal(r.headers.get("access-control-allow-origin"), null);
    const pre = await fetch(t.base + "/api/orders", { method: "OPTIONS", headers: { Origin: "https://shop.example", "Access-Control-Request-Method": "POST" } }); assert.equal(pre.status, 204); assert.match(pre.headers.get("access-control-allow-headers"), /Authorization/);
    assert.equal((await fetch(t.base + "/api/orders", { method: "OPTIONS", headers: { Origin: "https://evil.example" } })).status, 403);
  } finally { await t.close(); }
});
test("bad requests get clear, safe answers", async () => {
  const t = await boot(); try {
    assert.equal((await t.call("POST", "/api/quote", undefined, undefined, undefined, "{not json")).status, 400);
    assert.equal((await t.call("POST", "/api/quote", undefined, undefined, undefined, JSON.stringify({ x: "y".repeat(200 * 1024) }))).status, 413);
    assert.equal((await t.call("GET", "/api/nothing")).status, 404); assert.equal((await t.call("DELETE", "/api/store")).status, 405); assert.equal((await t.call("GET", "/")).status, 404);
    const h = await t.call("GET", "/api/health"); assert.equal(h.headers.get("x-content-type-options"), "nosniff"); assert.equal(h.headers.get("cache-control"), "no-store");
  } finally { await t.close(); }
});
test("an unexpected failure never shows internals", async () => {
  const t = await boot(); try {
    t.repo.listProducts = async () => { throw new Error("mongodb+srv://user:secret@host/db exploded at /srv/app.js:10"); };
    const logged = [], orig = console.error; console.error = (...a) => logged.push(a.join(" "));
    let r; try { r = await t.call("GET", "/api/store"); } finally { console.error = orig; }
    assert.ok(logged.length === 1 && !/secret|user:/.test(logged[0]), "the server log hides the database address"); assert.equal(r.status, 500); assert.equal(r.body.error, "Something went wrong. Please try again."); assert.ok(!JSON.stringify(r.body).match(/secret|mongodb|srv|\bat\b/));
  } finally { await t.close(); }
});
test("a visitor who sends too many requests is slowed down", async () => {
  const t = await boot(); try {
    let blocked = null; for (let i = 0; i < 250 && !blocked; i++) { const r = await t.call("GET", "/api/health"); if (r.status === 429) blocked = r; }
    assert.ok(blocked, "limit reached"); assert.ok(Number(blocked.headers.get("retry-after")) > 0); t.clock.t += 61e3; assert.equal((await t.call("GET", "/api/health")).status, 200, "works again after a minute");
  } finally { await t.close(); }
});
