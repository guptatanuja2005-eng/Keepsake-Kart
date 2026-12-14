"use strict";
const crypto = require("crypto");
const STATES = ["Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh", "Chhattisgarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jammu and Kashmir", "Jharkhand", "Karnataka", "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Puducherry", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal"];
const HEX = /^#[0-9a-f]{6}$/i, PIC = /^assets\/img\/[A-Za-z0-9_\/.-]+\.(jpe?g|png|webp)$/, DAY = /^\d{4}-\d{2}-\d{2}$/, ID = /^[a-z0-9-]{2,40}$/;
const STATUS = ["live", "out", "soon", "hidden"];
const ORDER_STATUS = ["Awaiting confirmation", "Confirmed", "Paid", "Shipped", "Delivered", "Cancelled"];

class HttpError extends Error {
  constructor(status, message, fields, problems) { super(message); this.status = status; this.fields = fields; this.problems = problems; }
}
const str = (v, n) => String(v === null || v === undefined ? "" : v).slice(0, n);
const int = (v) => { if (v === null || v === undefined || v === "") return null; v = Number(v); return Number.isFinite(v) && v >= 0 ? Math.round(v) : null; };
const phoneNorm = (s) => { const m = /^(?:\+?91|0)?([6-9]\d{9})$/.exec(String(s || "").replace(/[\s-]/g, "")); return m ? "+91" + m[1] : null; };

/* Delivery details: the same rules the website applies, enforced again here. */
function validateCustomer(c) {
  const e = {}, v = {}; c = c && typeof c === "object" ? c : {};
  const name = str(c.name, 60).trim(), email = str(c.email, 120).trim(), address = str(c.address, 200).trim(), city = str(c.city, 50).trim(), state = str(c.state, 60).trim(), pin = str(c.pin, 6).trim(), phone = phoneNorm(c.phone);
  if (!/^[\p{L}][\p{L} .'-]{1,59}$/u.test(name)) e.name = "Enter your full name (letters only).";
  if (!phone) e.phone = "Enter a valid 10-digit Indian mobile number.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) e.email = "Enter a valid email address.";
  if (address.length < 8) e.address = "Enter your full address (house, street, area).";
  if (!/^[\p{L}][\p{L} .'-]{1,49}$/u.test(city)) e.city = "Enter your city.";
  if (!STATES.includes(state)) e.state = "Select your state.";
  if (!/^[1-9]\d{5}$/.test(pin)) e.pin = "Enter a valid 6-digit PIN code.";
  Object.assign(v, { name, phone, email, address: address + ", " + city + ", " + state + " - " + pin });
  return { errors: e, value: v };
}
function validateProduct(p, cats) {
  const e = {}; p = p && typeof p === "object" ? p : {};
  const v = { id: str(p.id, 40), name: str(p.name, 120).trim(), price: p.price === null || p.price === "" || p.price === undefined ? null : Number(p.price), cat: str(p.cat, 40).trim(), brand: str(p.brand, 40).trim() || "Hot Wheels",
    qty: p.qty === null || p.qty === "" || p.qty === undefined ? null : Number(p.qty), status: p.status, color: str(p.color, 7), desc: str(p.desc, 2000), pics: Array.isArray(p.pics) ? p.pics.map(String) : [] };
  if (!ID.test(v.id)) e.id = "The code can only use a-z, 0-9 and dashes.";
  if (v.name.length < 2) e.name = "Enter a name.";
  if (!STATUS.includes(v.status)) e.status = "Choose a status.";
  if (v.price !== null && !(Number.isInteger(v.price) && v.price >= 0 && v.price <= 1000000)) e.price = "Price must be a whole number of rupees.";
  else if (v.price === null && v.status !== "soon") e.price = "Enter a price (only Coming soon items can have none).";
  if (v.qty !== null && !(Number.isInteger(v.qty) && v.qty >= 0 && v.qty <= 100000)) e.qty = "Stock must be a whole number, or empty for unlimited.";
  if (!cats.some((c) => c.name === v.cat)) e.cat = "Choose an existing collection.";
  if (!HEX.test(v.color)) e.color = "Choose a colour.";
  if (v.desc.length > 600) e.desc = "The description is too long (600 characters at most).";
  if (v.pics.length > 6 || v.pics.some((u) => !PIC.test(u) || u.includes(".."))) e.pics = "Each picture must be a path like assets/img/products/name.jpg (up to 6).";
  return { errors: e, value: v };
}
/* For the server log: never print web addresses, which can contain database passwords or tokens. */
const safeMsg = (e) => String((e && e.message) || e).replace(/[a-z][a-z0-9+.-]*:\/\/\S+/gi, "[address hidden]").slice(0, 200);
const b64u = (b) => Buffer.from(b).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const fromB64u = (s) => Buffer.from(String(s).replace(/-/g, "+").replace(/_/g, "/"), "base64");
function signJwt(payload, secret, nowMs, ttlSec) {
  const h = b64u(JSON.stringify({ alg: "HS256", typ: "JWT" })), b = b64u(JSON.stringify(Object.assign({}, payload, { iat: Math.floor(nowMs / 1000), exp: Math.floor(nowMs / 1000) + ttlSec })));
  return h + "." + b + "." + b64u(crypto.createHmac("sha256", secret).update(h + "." + b).digest());
}
function verifyJwt(token, secret, nowMs) {
  const p = String(token || "").split("."); if (p.length !== 3) return null;
  try {
    const head = JSON.parse(fromB64u(p[0]).toString()); if (head.alg !== "HS256") return null;
    const want = crypto.createHmac("sha256", secret).update(p[0] + "." + p[1]).digest(), got = fromB64u(p[2]);
    if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
    const body = JSON.parse(fromB64u(p[1]).toString()); return body.exp > Math.floor(nowMs / 1000) ? body : null;
  } catch (e) { return null; }
}
const hashOtp = (code, phone, pepper) => crypto.createHmac("sha256", pepper).update(phone + ":" + code).digest("hex");
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
module.exports = { safeMsg, STATES, HEX, PIC, DAY, ID, STATUS, ORDER_STATUS, HttpError, str, int, phoneNorm, validateCustomer, validateProduct, signJwt, verifyJwt, hashOtp, safeEq };
