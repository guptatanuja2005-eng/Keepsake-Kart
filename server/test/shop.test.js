"use strict";
const test = require("node:test"), assert = require("node:assert/strict"); const { boot, customer, DATA } = require("./helpers");
const order = (items, extra) => Object.assign({ items, shipId: "std", customer }, extra);
test("the public store hides hidden products and never shows coupons", async () => {
  const t = await boot(); try {
    const hid = await t.repo.getProduct("jag15"); await t.repo.upsertProduct(Object.assign(hid, { status: "hidden" }));
    const s = await t.repo.getProduct("camaro10"); await t.repo.upsertProduct(Object.assign(s, { status: "soon", price: null }));
    await t.repo.setCoupons([{ code: "SECRET", type: "flat", value: 10, active: true }]);
    const r = await t.call("GET", "/api/store");
    assert.equal(r.status, 200); assert.equal(r.body.products.length, 15); assert.ok(!r.body.products.some((p) => p.id === "jag15"));
    const soon = r.body.products.find((p) => p.id === "camaro10"); assert.equal(soon.status, "soon"); assert.equal(soon.price, null);
    assert.ok(!JSON.stringify(r.body).includes("SECRET")); assert.equal(r.body.shipping[0].price, 150); assert.equal(r.headers.get("cache-control"), "public, max-age=15");
  } finally { await t.close(); }
});
test("quote: the server works out every price and ignores what the browser sends", async () => {
  const t = await boot(); try {
    let r = await t.call("POST", "/api/quote", { items: [{ id: "corv11", qty: 2, price: 1 }], total: 1, shipping: 0, shipId: "std" });
    assert.equal(r.status, 200); assert.equal(r.body.ok, true); assert.equal(r.body.subtotal, 398); assert.equal(r.body.shipping.price, 150); assert.equal(r.body.total, 548);
    r = await t.call("POST", "/api/quote", { items: [{ id: "corv11", qty: 1 }, { id: "corv11", qty: 1 }] }); assert.equal(r.body.lines[0].qty, 2, "duplicates are merged");
    r = await t.call("POST", "/api/quote", { items: [{ id: "corv11", qty: 3 }] }); assert.equal(r.body.ok, false); assert.match(r.body.problems[0].problem, /at most 2/);
    for (const bad of [{ items: [] }, { items: [{ id: "BAD ID", qty: 1 }] }, { items: [{ id: "corv11", qty: 0 }] }, { items: [{ id: "corv11", qty: 1.5 }] }, { items: [{ id: "corv11", qty: 1 }], shipId: "nope" }, {}]) assert.equal((await t.call("POST", "/api/quote", bad)).status, 422, JSON.stringify(bad));
    assert.equal((await t.call("POST", "/api/quote", { items: Array.from({ length: 21 }, (_, i) => ({ id: "corv" + i + "x", qty: 1 })) })).status, 422);
  } finally { await t.close(); }
});
test("quote refuses unknown, hidden, coming soon and out of stock products", async () => {
  const t = await boot(); try {
    const set = async (id, patch) => t.repo.upsertProduct(Object.assign(await t.repo.getProduct(id), patch));
    await set("jag15", { status: "hidden" }); await set("camaro10", { status: "soon", price: null }); await set("mx5", { status: "out" }); await set("batboat", { qty: 0 });
    for (const [id, re] of [["jag15", /not available/], ["camaro10", /coming soon/], ["mx5", /out of stock/], ["batboat", /out of stock/], ["nothing-here", /not available/]]) {
      const r = await t.call("POST", "/api/quote", { items: [{ id, qty: 1 }] }); assert.equal(r.body.ok, false, id); assert.match(r.body.problems[0].problem, re, id);
    }
    await set("corv11", { qty: 1 }); const r = await t.call("POST", "/api/quote", { items: [{ id: "corv11", qty: 2 }] }); assert.match(r.body.problems[0].problem, /Only 1 of/);
  } finally { await t.close(); }
});
test("coupons: percent, flat, minimum, expiry, inactive and unknown", async () => {
  const t = await boot(); try {
    await t.repo.setCoupons([{ code: "FLAT50", type: "flat", value: 50, min: null, max: null, expires: "", active: true }, { code: "TEN", type: "percent", value: 10, min: 500, max: 40, expires: "", active: true },
      { code: "OLD", type: "flat", value: 10, expires: "2026-01-01", active: true }, { code: "OFF", type: "flat", value: 10, active: false }, { code: "BIG", type: "flat", value: 5000, active: true }]);
    const q = (coupon, id) => t.call("POST", "/api/quote", { items: [{ id: id || "corv11", qty: 2 }], coupon });
    assert.equal((await q("flat50")).body.discount, 50); assert.equal((await q("flat50")).body.total, 398 - 50 + 150);
    assert.match((await q("TEN")).body.problems[0].problem, /Add Rs\. 102 more/);
    const big = await t.call("POST", "/api/quote", { items: [{ id: "chall15", qty: 2 }], coupon: "ten" }); assert.equal(big.body.discount, 40, "capped by the maximum discount");
    for (const c of ["OLD", "OFF", "NOPE"]) assert.equal((await q(c)).body.ok, false, c);
    assert.equal((await q("BIG")).body.discount, 398, "never more than the subtotal");
  } finally { await t.close(); }
});
test("placing an order: server prices, saved details, stock goes down", async () => {
  const t = await boot(); try {
    await t.repo.upsertProduct(Object.assign(await t.repo.getProduct("corv11"), { qty: 5 }));
    const r = await t.call("POST", "/api/orders", order([{ id: "corv11", qty: 2, price: 1 }], { total: 1, payment: "UPI (details shared on WhatsApp)" }));
    assert.equal(r.status, 201); const o = r.body.order; assert.match(o.id, /^KK[A-Z0-9]+$/); assert.equal(o.total, 548); assert.equal(o.status, "Awaiting confirmation");
    assert.equal(o.customer.phone, "+919830012345"); assert.match(o.customer.address, /West Bengal - 700016$/); assert.equal(o.items[0].price, 199);
    assert.equal((await t.repo.getProduct("corv11")).qty, 3); assert.equal((await t.repo.getOrder(o.id)).total, 548);
    const u = await t.repo.getProduct("batboat"); assert.equal(u.qty, null); await t.call("POST", "/api/orders", order([{ id: "batboat", qty: 1 }])); assert.equal((await t.repo.getProduct("batboat")).qty, null, "unlimited stock stays unlimited");
  } finally { await t.close(); }
});
test("order details are checked", async () => {
  const t = await boot(); try {
    const r = await t.call("POST", "/api/orders", order([{ id: "corv11", qty: 1 }], { customer: { name: "1", phone: "123", email: "x", address: "a", city: "", state: "Atlantis", pin: "12" } }));
    assert.equal(r.status, 422); for (const k of ["name", "phone", "email", "address", "city", "state", "pin"]) assert.ok(r.body.fields[k], k);
    assert.equal((await t.call("POST", "/api/orders", { items: [{ id: "corv11", qty: 1 }] })).status, 422);
    assert.equal((await t.call("POST", "/api/orders", { __proto__: { admin: true }, items: [{ id: "corv11", qty: 1 }], customer })).status, 201, "extra fields are ignored");
  } finally { await t.close(); }
});
test("not enough stock: refused, and nothing is taken", async () => {
  const t = await boot(); try {
    await t.repo.upsertProduct(Object.assign(await t.repo.getProduct("corv11"), { qty: 1 })); await t.repo.upsertProduct(Object.assign(await t.repo.getProduct("batboat"), { qty: 5 }));
    const r = await t.call("POST", "/api/orders", order([{ id: "batboat", qty: 1 }, { id: "corv11", qty: 2 }])); assert.equal(r.status, 409);
    assert.equal((await t.repo.getProduct("corv11")).qty, 1); assert.equal((await t.repo.getProduct("batboat")).qty, 5); assert.equal((await t.repo.listOrders()).length, 0);
  } finally { await t.close(); }
});
test("if stock runs out half way through, what was taken is put back", async () => {
  const t = await boot(); try {
    await t.repo.upsertProduct(Object.assign(await t.repo.getProduct("corv11"), { qty: 5 })); await t.repo.upsertProduct(Object.assign(await t.repo.getProduct("batboat"), { qty: 5 }));
    const real = t.repo.reserveStock.bind(t.repo); let n = 0; t.repo.reserveStock = async (id, q) => (++n === 2 ? false : real(id, q));
    const r = await t.call("POST", "/api/orders", order([{ id: "batboat", qty: 1 }, { id: "corv11", qty: 1 }])); assert.equal(r.status, 409);
    assert.equal((await t.repo.getProduct("batboat")).qty, 5); assert.equal((await t.repo.getProduct("corv11")).qty, 5); assert.equal((await t.repo.listOrders()).length, 0);
    t.repo.reserveStock = real; const failing = t.repo.createOrder.bind(t.repo); t.repo.createOrder = async () => { throw new Error("db down"); };
    const r2 = await t.call("POST", "/api/orders", order([{ id: "batboat", qty: 2 }])); assert.equal(r2.status, 500); assert.equal((await t.repo.getProduct("batboat")).qty, 5, "stock restored when saving the order fails"); assert.ok(!JSON.stringify(r2.body).includes("db down"));
  } finally { await t.close(); }
});
test("five people order the last unit at once: exactly one gets it", async () => {
  const t = await boot(); try {
    await t.repo.upsertProduct(Object.assign(await t.repo.getProduct("corv11"), { qty: 1 }));
    const rs = await Promise.all(Array.from({ length: 5 }, () => t.call("POST", "/api/orders", order([{ id: "corv11", qty: 1 }]))));
    assert.equal(rs.filter((r) => r.status === 201).length, 1); assert.equal(rs.filter((r) => r.status === 409).length, 4); assert.equal((await t.repo.getProduct("corv11")).qty, 0); assert.equal((await t.repo.listOrders()).length, 1);
  } finally { await t.close(); }
});
test("order limits per visitor", async () => {
  const t = await boot(); try {
    let last; for (let i = 0; i < 11; i++) last = await t.call("POST", "/api/orders", { items: [], customer });
    assert.equal(last.status, 429); assert.ok(Number(last.headers.get("retry-after")) > 0);
  } finally { await t.close(); }
});
test("cancelling an order puts the stock back once", async () => {
  const t = await boot(); try {
    await t.repo.upsertProduct(Object.assign(await t.repo.getProduct("corv11"), { qty: 5 })); const admin = await t.login("9000000001", "Owner Person", "o@example.com");
    const o = (await t.call("POST", "/api/orders", order([{ id: "corv11", qty: 2 }]))).body.order; assert.equal((await t.repo.getProduct("corv11")).qty, 3);
    assert.equal((await t.call("PATCH", "/api/admin/orders/" + o.id, { status: "Cancelled" }, admin)).status, 200); assert.equal((await t.repo.getProduct("corv11")).qty, 5);
    await t.call("PATCH", "/api/admin/orders/" + o.id, { status: "Cancelled" }, admin); assert.equal((await t.repo.getProduct("corv11")).qty, 5, "not put back twice");
    assert.equal((await t.call("PATCH", "/api/admin/orders/" + o.id, { status: "Whatever" }, admin)).status, 422); assert.equal((await t.call("PATCH", "/api/admin/orders/KKNOPE", { status: "Paid" }, admin)).status, 404);
  } finally { await t.close(); }
});
test("a logged-in customer sees only their own orders", async () => {
  const t = await boot(); try {
    const a = await t.login("9830012345", "Tanuja Gupta", "t@example.com"), b = await t.login("9876543210", "Other Person", "o@example.com");
    await t.call("POST", "/api/orders", order([{ id: "corv11", qty: 1 }]), a); await t.call("POST", "/api/orders", order([{ id: "mx5", qty: 1 }], { customer: Object.assign({}, customer, { phone: "9999999999" }) }));
    assert.equal((await t.call("GET", "/api/me/orders", undefined, a)).body.orders.length, 1); assert.equal((await t.call("GET", "/api/me/orders", undefined, b)).body.orders.length, 0); assert.equal((await t.call("GET", "/api/me/orders")).status, 401);
    const w = await t.call("PUT", "/api/me/wishlist", { ids: ["corv11", "BAD ID", "corv11", "mx5"] }, a); assert.deepEqual(w.body.ids, ["corv11", "mx5"]); assert.deepEqual((await t.call("GET", "/api/me/wishlist", undefined, b)).body.ids, []);
  } finally { await t.close(); }
});
test("the data file imports completely and the website loader accepts what the server sends", async () => {
  const t = await boot(); try {
    const r = await t.call("GET", "/api/store"); assert.equal(r.body.products.length, DATA.products.length); assert.equal(r.body.cats.length, DATA.cats.length); assert.equal(r.body.shipping.length, 1);
    const fs = require("fs"), vm = require("vm"), path = require("path"), ctx = { console }; ctx.window = ctx; ctx.KK_CONFIG = { shipping: [] }; vm.createContext(ctx); ctx.KK_DATA = r.body;
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../../assets/js/products.js"), "utf8"), ctx); assert.equal(ctx.KK_PRODUCTS.length, DATA.products.length); assert.equal(ctx.KK_CONFIG.shipping[0].price, 150);
  } finally { await t.close(); }
});
