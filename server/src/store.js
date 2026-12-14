"use strict";
/* The shop rules. The server works out every price, shipping charge, coupon and stock check itself and
   ignores any price the browser sends, so a customer cannot change what they pay. */
const crypto = require("crypto");
const U = require("./util"); const { HttpError } = U;
const DEFAULT_SETTINGS = { cats: [], brands: [], shipping: [], payments: ["UPI (details shared on WhatsApp)"], maxQty: 2 };
async function getSettings(repo) { return Object.assign({}, DEFAULT_SETTINGS, (await repo.getSettings()) || {}); }
const pubProduct = (p) => ({ id: p.id, name: p.name, price: p.price === undefined ? null : p.price, cat: p.cat, brand: p.brand, qty: p.qty === undefined ? null : p.qty, status: p.status, color: p.color, desc: p.desc, pics: p.pics || [] });
const pubReview = (r) => ({ product: r.product, name: r.name, rating: r.rating, date: r.date, text: r.text });
const pubOrder = (o) => ({ id: o.id, createdAt: o.createdAt, status: o.status, items: o.items, subtotal: o.subtotal, discount: o.discount, coupon: o.coupon, shipping: o.shipping, shipLabel: o.shipLabel, total: o.total, payment: o.payment, customer: o.customer });

/* What the website may see: same shape as assets/js/store-data.js, without hidden products or coupon codes. */
async function publicStore(repo) {
  const s = await getSettings(repo);
  return { cats: s.cats, brands: s.brands, shipping: s.shipping.map((x) => ({ id: x.id, label: x.label, price: x.price })), payments: s.payments, maxQty: s.maxQty,
    products: (await repo.listProducts()).filter((p) => p.status !== "hidden").map(pubProduct), reviews: (await repo.listReviews({ approved: true })).map(pubReview) };
}
function couponDiscount(c, sub, nowMs) {
  if (!c || c.active === false) return { err: "This code is not valid." };
  if (c.expires && nowMs > new Date(c.expires + "T23:59:59").getTime()) return { err: "This code has expired." };
  if (c.min && sub < c.min) return { err: "Add Rs. " + (c.min - sub) + " more to use this code." };
  let d = c.type === "flat" ? c.value : Math.round(sub * c.value / 100);
  if (c.max) d = Math.min(d, c.max);
  return { discount: Math.max(0, Math.min(d, sub)) };
}
async function quote(repo, input, nowMs) {
  input = input && typeof input === "object" ? input : {};
  const s = await getSettings(repo), raw = Array.isArray(input.items) ? input.items : [], problems = [];
  if (!raw.length) throw new HttpError(422, "Your cart is empty.");
  if (raw.length > 20) throw new HttpError(422, "Too many different items in one order.");
  const merged = new Map();
  for (const it of raw) { const id = String((it && it.id) || ""), q = Number(it && it.qty); if (!U.ID.test(id) || !Number.isInteger(q) || q < 1 || q > 1000) throw new HttpError(422, "Invalid item in the order."); merged.set(id, (merged.get(id) || 0) + q); }
  const lines = []; let subtotal = 0;
  for (const [id, q] of merged) {
    const p = await repo.getProduct(id);
    if (!p || p.status === "hidden") { problems.push({ id, problem: "This product is not available." }); continue; }
    if (p.status === "soon") { problems.push({ id, problem: p.name + " is coming soon and cannot be ordered yet." }); continue; }
    if (p.status !== "live" || p.price === null || p.price === undefined) { problems.push({ id, problem: p.name + " is out of stock." }); continue; }
    const limited = p.qty !== null && p.qty !== undefined;
    if (q > s.maxQty) problems.push({ id, problem: "You can order at most " + s.maxQty + " of " + p.name + "." });
    else if (limited && q > p.qty) problems.push({ id, problem: p.qty > 0 ? "Only " + p.qty + " of " + p.name + " left." : p.name + " is out of stock." });
    lines.push({ id, name: p.name, price: p.price, qty: q, line: p.price * q, limited }); subtotal += p.price * q;
  }
  const ship = input.shipId === undefined ? s.shipping[0] : s.shipping.find((x) => x.id === String(input.shipId));
  if (!ship) throw new HttpError(422, "Choose a valid shipping option.");
  let discount = 0, couponCode = "";
  if (input.coupon) {
    const code = String(input.coupon).trim().toUpperCase(), c = (await repo.listCoupons()).find((x) => String(x.code).toUpperCase() === code), r = couponDiscount(c, subtotal, nowMs);
    if (r.err) problems.push({ coupon: true, problem: r.err }); else { discount = r.discount; couponCode = c.code; }
  }
  return { ok: !problems.length, problems, lines, subtotal, discount, coupon: couponCode, shipping: { id: ship.id, label: ship.label, price: ship.price }, total: subtotal - discount + ship.price };
}
const newOrderId = (nowMs) => "KK" + nowMs.toString(36).toUpperCase() + crypto.randomBytes(2).toString("hex").toUpperCase();
async function placeOrder(repo, input, ctx) {
  const v = U.validateCustomer(input && input.customer);
  if (Object.keys(v.errors).length) throw new HttpError(422, "Please check your details.", v.errors);
  const s = await getSettings(repo), q = await quote(repo, input, ctx.now());
  if (!q.ok) throw new HttpError(409, q.problems[0].problem, undefined, q.problems);
  const reserved = [];
  try {
    for (const l of q.lines) {
      if (!l.limited) continue;
      if (!(await repo.reserveStock(l.id, l.qty))) throw new HttpError(409, "Sorry, " + l.name + " just sold out or has less stock than you asked for. Please check your cart.", undefined, [{ id: l.id, problem: l.name + " just sold out." }]);
      reserved.push(l);
    }
    const order = { id: newOrderId(ctx.now()), createdAt: new Date(ctx.now()).toISOString(), status: "Awaiting confirmation", items: q.lines.map((l) => ({ id: l.id, name: l.name, price: l.price, qty: l.qty })), subtotal: q.subtotal, discount: q.discount, coupon: q.coupon, shipping: q.shipping.price, shipLabel: q.shipping.label, total: q.total,
      payment: s.payments.includes(input.payment) ? input.payment : s.payments[0], customer: v.value, userPhone: ctx.user ? ctx.user.phone : null };
    await repo.createOrder(order); return order;
  } catch (e) { for (const l of reserved) await repo.releaseStock(l.id, l.qty); throw e; }
}
/* Cancelling an order puts its stock back, once. */
async function setOrderStatus(repo, id, status) {
  if (!U.ORDER_STATUS.includes(status)) throw new HttpError(422, "Choose a valid status.");
  const r = await repo.setOrderStatus(id, status); if (!r) throw new HttpError(404, "Order not found.");
  if (status === "Cancelled" && r.before !== "Cancelled") for (const it of r.order.items) await repo.releaseStock(it.id, it.qty);
  return r.order;
}
async function addReview(repo, input) {
  input = input && typeof input === "object" ? input : {}; const e = {}, product = String(input.product || ""), name = U.str(input.name, 60).trim(), text = U.str(input.text, 1000).trim(), rating = Number(input.rating);
  if (!(await repo.getProduct(product))) e.product = "Choose a product."; if (name.length < 2) e.name = "Enter your name."; if (text.length < 5) e.text = "Write a few words."; if (!Number.isInteger(rating) || rating < 1 || rating > 5) e.rating = "Choose 1 to 5.";
  if (Object.keys(e).length) throw new HttpError(422, "Please check your review.", e);
  await repo.addReview({ product, name, text, rating, date: new Date().toISOString().slice(0, 10), approved: false });   // shown only after the owner approves it
}
/* ---- owner (admin) rules ---- */
async function saveProduct(repo, id, body) {
  const s = await getSettings(repo), r = U.validateProduct(Object.assign({}, body, { id }), s.cats);
  if (Object.keys(r.errors).length) throw new HttpError(422, "Please check the product.", r.errors);
  await repo.upsertProduct(r.value); return r.value;
}
function validateSettings(b, cur) {
  const e = {}, out = {}; b = b && typeof b === "object" ? b : {};
  if (b.cats !== undefined) { const seen = {}; out.cats = []; (Array.isArray(b.cats) ? b.cats : []).forEach((c) => { const n = U.str(c && c.name, 40).trim(); if (n && !seen[n]) { seen[n] = 1; out.cats.push({ name: n, d: U.str(c.d, 160) }); } }); if (!out.cats.length) e.cats = "Keep at least one collection."; }
  if (b.brands !== undefined) out.brands = (Array.isArray(b.brands) ? b.brands : []).map((x) => U.str(x, 40).trim()).filter((x, i, a) => x && a.indexOf(x) === i);
  if (b.shipping !== undefined) { out.shipping = []; (Array.isArray(b.shipping) ? b.shipping : []).forEach((x, i) => { const p = U.int(x && x.price), l = U.str(x && x.label, 60).trim(); if (l && p !== null) out.shipping.push({ id: /^[a-z0-9-]{1,20}$/.test(String(x.id)) ? String(x.id) : "s" + (i + 1), label: l, price: p }); }); if (!out.shipping.length) e.shipping = "Keep at least one shipping option."; }
  if (b.payments !== undefined) { out.payments = (Array.isArray(b.payments) ? b.payments : []).map((x) => U.str(x, 80).trim()).filter(Boolean); if (!out.payments.length) e.payments = "Keep at least one payment option."; }
  if (b.maxQty !== undefined) { const q = Number(b.maxQty); if (!Number.isInteger(q) || q < 1 || q > 20) e.maxQty = "Use a whole number from 1 to 20."; else out.maxQty = q; }
  if (Object.keys(e).length) throw new HttpError(422, "Please check the settings.", e); return out;
}
function validateCoupons(list) {
  if (!Array.isArray(list)) throw new HttpError(422, "Send a list of coupons."); const out = [], seen = {};
  for (const c of list) {
    const code = String((c && c.code) || "").toUpperCase(), value = U.int(c && c.value);
    if (!/^[A-Z0-9_-]{3,20}$/.test(code) || seen[code]) throw new HttpError(422, "Each coupon needs a different code of 3 to 20 letters, numbers, - or _.");
    if (!c || (c.type !== "percent" && c.type !== "flat") || !(value > 0) || (c.type === "percent" && value > 100)) throw new HttpError(422, "Coupon " + code + " needs a type and a value above 0 (percent up to 100).");
    seen[code] = 1; out.push({ code, type: c.type, value, min: U.int(c.min), max: U.int(c.max), expires: U.DAY.test(String(c.expires)) ? String(c.expires) : "", desc: U.str(c.desc, 80), active: c.active !== false });
  }
  return out;
}
/* Loads store data (the same format as assets/js/store-data.js) into the database. */
async function importStoreData(repo, d, defaults) {
  d = d && typeof d === "object" ? d : {}; const cats = [], seen = {}; let skipped = 0;
  (Array.isArray(d.cats) ? d.cats : []).forEach((c) => { const n = U.str(c && c.name, 40).trim(); if (n && !cats.some((x) => x.name === n)) cats.push({ name: n, d: U.str(c.d, 160) }); });
  const products = [];
  for (const p of Array.isArray(d.products) ? d.products : []) {
    if (p && p.cat && !cats.some((c) => c.name === p.cat)) cats.push({ name: String(p.cat).slice(0, 40), d: "" });
    const r = U.validateProduct(p, cats); if (Object.keys(r.errors).length || seen[r.value.id]) { skipped++; continue; } seen[r.value.id] = 1; products.push(r.value);
  }
  for (const p of products) await repo.upsertProduct(p);
  const set = validateSettings({ cats, brands: d.brands || [], shipping: d.shipping || [], payments: (defaults && defaults.payments) || DEFAULT_SETTINGS.payments, maxQty: (defaults && defaults.maxQty) || DEFAULT_SETTINGS.maxQty }); await repo.setSettings(set);
  let coupons = []; try { coupons = validateCoupons(d.coupons || []); } catch (e) { skipped++; } await repo.setCoupons(coupons);
  let reviews = 0; for (const r of Array.isArray(d.reviews) ? d.reviews : []) { if (r && seen[r.product] && r.rating >= 1 && r.rating <= 5 && U.str(r.name, 60).trim() && U.str(r.text, 1000).trim()) { await repo.addReview({ product: String(r.product), name: U.str(r.name, 60).trim(), rating: Math.round(r.rating), date: U.DAY.test(String(r.date)) ? r.date : "2026-01-01", text: U.str(r.text, 1000).trim(), approved: true }); reviews++; } }
  return { products: products.length, cats: cats.length, shipping: set.shipping.length, coupons: coupons.length, reviews, skipped };
}
module.exports = { getSettings, publicStore, quote, placeOrder, setOrderStatus, addReview, saveProduct, validateSettings, validateCoupons, importStoreData, pubOrder, pubProduct, couponDiscount };
