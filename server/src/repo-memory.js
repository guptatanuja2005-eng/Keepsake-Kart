"use strict";
/* In-memory data store. Used for tests and for trying the server on your own computer; real data goes in MongoDB. */
const c = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
class MemoryRepo {
  constructor() { this.products = new Map(); this.settings = null; this.coupons = []; this.reviews = []; this.seq = 1; this.orders = []; this.users = new Map(); this.otps = new Map(); this.wish = new Map(); }
  async ensureIndexes() {} async close() {}
  async listProducts() { return [...this.products.values()].map(c); }
  async getProduct(id) { return c(this.products.get(id)) || null; }
  async upsertProduct(p) { const old = this.products.get(p.id); this.products.set(p.id, Object.assign({}, c(p), { createdAt: old ? old.createdAt : new Date().toISOString(), updatedAt: new Date().toISOString() })); }
  async deleteProduct(id) { return this.products.delete(id); }
  /* Takes stock only if enough is left. No await between the check and the change, so two orders can never both get the last item. */
  async reserveStock(id, q) { const p = this.products.get(id); if (!p) return false; if (p.qty === null || p.qty === undefined) return true; if (p.qty < q) return false; p.qty -= q; return true; }
  async releaseStock(id, q) { const p = this.products.get(id); if (p && p.qty !== null && p.qty !== undefined) p.qty += q; }
  async getSettings() { return c(this.settings); }
  async setSettings(s) { this.settings = Object.assign({}, this.settings || {}, c(s)); }
  async listCoupons() { return c(this.coupons); }
  async setCoupons(l) { this.coupons = c(l); }
  async listReviews(f) { return c(this.reviews.filter((r) => !f || f.approved === undefined || r.approved === f.approved)); }
  async addReview(r) { const id = String(this.seq++); this.reviews.push(Object.assign({}, c(r), { id })); return id; }
  async setReviewApproved(id, ok) { const r = this.reviews.find((x) => x.id === id); if (!r) return false; r.approved = ok; return true; }
  async deleteReview(id) { const n = this.reviews.length; this.reviews = this.reviews.filter((x) => x.id !== id); return this.reviews.length < n; }
  async createOrder(o) { this.orders.push(c(o)); }
  async listOrders(f) { f = f || {}; return c(this.orders.filter((o) => !f.phone || o.userPhone === f.phone || (o.customer && o.customer.phone === f.phone)).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).slice(0, f.limit || 200)); }
  async getOrder(id) { return c(this.orders.find((o) => o.id === id)) || null; }
  async setOrderStatus(id, status) { const o = this.orders.find((x) => x.id === id); if (!o) return null; const before = o.status; o.status = status; return { before, order: c(o) }; }
  async getUser(phone) { return c(this.users.get(phone)) || null; }
  async upsertUser(u) { this.users.set(u.phone, c(u)); }
  async getOtp(phone) { return c(this.otps.get(phone)) || null; }
  async saveOtp(phone, rec) { this.otps.set(phone, c(rec)); }
  async deleteOtp(phone) { this.otps.delete(phone); }
  async getWishlist(phone) { return c(this.wish.get(phone)) || []; }
  async setWishlist(phone, ids) { this.wish.set(phone, c(ids)); }
}
module.exports = { MemoryRepo };
