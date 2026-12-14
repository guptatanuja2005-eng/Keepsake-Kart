"use strict";
const test = require("node:test"), assert = require("node:assert/strict"); const { boot, customer } = require("./helpers");
const owner = (t) => t.login("9000000001", "Owner Person", "o@example.com");
test("the owner can add, change, hide and delete products", async () => {
  const t = await boot(); try {
    const a = await owner(t), put = (id, b) => t.call("PUT", "/api/admin/products/" + id, b, a), pr = { name: "Future Car", cat: "Hot Wheels", brand: "Hot Wheels", status: "soon", price: null, qty: null, color: "#112233", desc: "Coming", pics: ["assets/img/products/future.jpg"] };
    let r = await put("future-car", pr); assert.equal(r.status, 200); let s = (await t.call("GET", "/api/store")).body.products.find((p) => p.id === "future-car"); assert.equal(s.status, "soon"); assert.equal(s.price, null);
    assert.equal((await t.call("POST", "/api/orders", { items: [{ id: "future-car", qty: 1 }], customer })).status, 409, "a coming soon product cannot be ordered");
    r = await put("future-car", Object.assign({}, pr, { status: "live", price: 250, qty: 3 })); assert.equal(r.status, 200); assert.equal((await t.call("POST", "/api/orders", { items: [{ id: "future-car", qty: 1 }], customer })).status, 201); assert.equal((await t.repo.getProduct("future-car")).qty, 2);
    await put("future-car", Object.assign({}, pr, { status: "out", price: 250 })); assert.equal((await t.call("POST", "/api/quote", { items: [{ id: "future-car", qty: 1 }] })).body.ok, false);
    await put("future-car", Object.assign({}, pr, { status: "hidden", price: 250 })); assert.ok(!(await t.call("GET", "/api/store")).body.products.some((p) => p.id === "future-car"));
    assert.equal((await t.call("DELETE", "/api/admin/products/future-car", undefined, a)).status, 200); assert.equal((await t.call("DELETE", "/api/admin/products/future-car", undefined, a)).status, 404); assert.equal((await t.call("DELETE", "/api/admin/products/BAD..ID", undefined, a)).status, 404);
  } finally { await t.close(); }
});
test("product checks protect the store", async () => {
  const t = await boot(); try {
    const a = await owner(t), good = { name: "Car", cat: "Hot Wheels", status: "live", price: 10, color: "#abcdef", pics: [] };
    for (const [bad, field] of [[{ price: -5 }, "price"], [{ price: 1.5 }, "price"], [{ price: null }, "price"], [{ color: 'red" onload="x' }, "color"], [{ cat: "Nowhere" }, "cat"], [{ status: "bogus" }, "status"], [{ qty: -1 }, "qty"], [{ name: "x" }, "name"], [{ pics: ["https://evil.example/a.jpg"] }, "pics"], [{ pics: ["assets/img/../../secret.jpg"] }, "pics"], [{ desc: "d".repeat(601) }, "desc"]]) {
      const r = await t.call("PUT", "/api/admin/products/car-1", Object.assign({}, good, bad), a); assert.equal(r.status, 422, field); assert.ok(r.body.fields[field], field);
    }
    assert.equal((await t.call("PUT", "/api/admin/products/Car 1", good, a)).status, 404); assert.equal((await t.call("PUT", "/api/admin/products/car-1", good)).status, 401);
  } finally { await t.close(); }
});
test("shipping, limits, payments and coupons are managed by the owner", async () => {
  const t = await boot(); try {
    const a = await owner(t); let r = await t.call("PUT", "/api/admin/settings", { shipping: [{ id: "std", label: "Shipping", price: 200 }], maxQty: 3 }, a); assert.equal(r.status, 200);
    assert.equal((await t.call("POST", "/api/quote", { items: [{ id: "corv11", qty: 3 }] })).body.shipping.price, 200); assert.equal((await t.call("POST", "/api/quote", { items: [{ id: "corv11", qty: 3 }] })).body.ok, true, "new limit applies");
    for (const bad of [{ shipping: [] }, { shipping: [{ label: "", price: 5 }] }, { maxQty: 0 }, { maxQty: 99 }, { payments: [] }, { cats: [] }]) assert.equal((await t.call("PUT", "/api/admin/settings", bad, a)).status, 422, JSON.stringify(bad));
    r = await t.call("PUT", "/api/admin/coupons", { coupons: [{ code: "save10", type: "percent", value: 10 }] }, a); assert.equal(r.status, 200); assert.equal(r.body.coupons[0].code, "SAVE10");
    for (const bad of [[{ code: "a", type: "flat", value: 5 }], [{ code: "ABC", type: "percent", value: 150 }], [{ code: "ABC", type: "flat", value: 5 }, { code: "abc", type: "flat", value: 6 }], [{ code: "ABC", type: "weird", value: 5 }]]) assert.equal((await t.call("PUT", "/api/admin/coupons", { coupons: bad }, a)).status, 422);
    assert.ok(JSON.stringify((await t.call("GET", "/api/admin/store", undefined, a)).body.coupons).includes("SAVE10"));
  } finally { await t.close(); }
});
test("reviews wait for the owner to approve them", async () => {
  const t = await boot(); try {
    const a = await owner(t); let r = await t.call("POST", "/api/reviews", { product: "corv11", name: "Asha", rating: 5, text: "Lovely car" }); assert.equal(r.status, 201);
    assert.equal((await t.call("GET", "/api/store")).body.reviews.length, 0, "not shown yet"); const pend = (await t.call("GET", "/api/admin/store", undefined, a)).body.reviews; assert.equal(pend.length, 1); assert.equal(pend[0].approved, false);
    assert.equal((await t.call("PATCH", "/api/admin/reviews/" + pend[0].id, { approved: true }, a)).status, 200); assert.equal((await t.call("GET", "/api/store")).body.reviews.length, 1);
    assert.equal((await t.call("DELETE", "/api/admin/reviews/" + pend[0].id, undefined, a)).status, 200); assert.equal((await t.call("GET", "/api/store")).body.reviews.length, 0); assert.equal((await t.call("DELETE", "/api/admin/reviews/999", undefined, a)).status, 404);
    for (const bad of [{ product: "nope", name: "Asha", rating: 5, text: "Lovely car" }, { product: "corv11", name: "A", rating: 5, text: "Lovely car" }, { product: "corv11", name: "Asha", rating: 9, text: "Lovely car" }, { product: "corv11", name: "Asha", rating: 5, text: "hi" }]) assert.equal((await t.call("POST", "/api/reviews", bad)).status, 422);
  } finally { await t.close(); }
});
test("the owner sees every order", async () => {
  const t = await boot(); try {
    const a = await owner(t); await t.call("POST", "/api/orders", { items: [{ id: "corv11", qty: 1 }], customer }); await t.call("POST", "/api/orders", { items: [{ id: "batboat", qty: 1 }], customer });
    const r = await t.call("GET", "/api/admin/orders", undefined, a); assert.equal(r.body.orders.length, 2); assert.ok(r.body.orders[0].customer.phone);
    assert.equal((await t.call("PATCH", "/api/admin/orders/" + r.body.orders[0].id, { status: "Paid" }, a)).body.order.status, "Paid");
  } finally { await t.close(); }
});
