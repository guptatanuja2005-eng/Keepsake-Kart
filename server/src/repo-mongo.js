"use strict";
/* MongoDB data store (official "mongodb" driver). NOTE: written without a live database to test against,
   so run the tests and a manual order on a TEST cluster first. Stock changes use single atomic updates,
   so two orders can never both take the last item. */
const strip = (d) => { if (!d) return null; const o = Object.assign({}, d); delete o._id; return o; };
class MongoRepo {
  constructor(client, dbName) {
    const { ObjectId } = require("mongodb"); this.ObjectId = ObjectId; this.client = client; this.db = client.db(dbName);
    ["products", "settings", "coupons", "reviews", "orders", "users", "otps", "wishlists"].forEach((n) => { this[n] = this.db.collection(n); });
  }
  static async connect(uri, dbName) { const { MongoClient } = require("mongodb"); const client = new MongoClient(uri, { maxPoolSize: 10, serverSelectionTimeoutMS: 8000 }); await client.connect(); return new MongoRepo(client, dbName); }
  async ensureIndexes() {
    await this.orders.createIndex({ userPhone: 1, createdAt: -1 }); await this.orders.createIndex({ "customer.phone": 1 }); await this.orders.createIndex({ createdAt: -1 });
    await this.reviews.createIndex({ product: 1, approved: 1 }); await this.products.createIndex({ status: 1 });
    await this.otps.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });   // codes delete themselves after they expire
  }
  async close() { await this.client.close(); }
  async listProducts() { return (await this.products.find({}).toArray()).map(strip); }
  async getProduct(id) { return strip(await this.products.findOne({ _id: id })); }
  async upsertProduct(p) { const now = new Date().toISOString(); await this.products.updateOne({ _id: p.id }, { $set: Object.assign({}, p, { updatedAt: now }), $setOnInsert: { createdAt: now } }, { upsert: true }); }
  async deleteProduct(id) { return (await this.products.deleteOne({ _id: id })).deletedCount === 1; }
  async reserveStock(id, q) {
    const p = await this.products.findOne({ _id: id }, { projection: { qty: 1 } }); if (!p) return false;
    if (p.qty === null || p.qty === undefined) return true;
    return (await this.products.updateOne({ _id: id, qty: { $gte: q } }, { $inc: { qty: -q } })).modifiedCount === 1;
  }
  async releaseStock(id, q) { await this.products.updateOne({ _id: id, qty: { $type: "number" } }, { $inc: { qty: q } }); }
  async getSettings() { return strip(await this.settings.findOne({ _id: "main" })); }
  async setSettings(s) { await this.settings.updateOne({ _id: "main" }, { $set: s }, { upsert: true }); }
  async listCoupons() { return (await this.coupons.find({}).toArray()).map(strip); }
  async setCoupons(l) { await this.coupons.deleteMany({}); if (l.length) await this.coupons.insertMany(l.map((x) => Object.assign({ _id: x.code }, x))); }
  async listReviews(f) { const q = f && f.approved !== undefined ? { approved: f.approved } : {}; return (await this.reviews.find(q).sort({ _id: -1 }).toArray()).map((d) => Object.assign(strip(d), { id: String(d._id) })); }
  async addReview(r) { return String((await this.reviews.insertOne(Object.assign({}, r))).insertedId); }
  _oid(id) { try { return new this.ObjectId(String(id)); } catch (e) { return null; } }
  async setReviewApproved(id, ok) { const o = this._oid(id); return !!o && (await this.reviews.updateOne({ _id: o }, { $set: { approved: ok } })).matchedCount === 1; }
  async deleteReview(id) { const o = this._oid(id); return !!o && (await this.reviews.deleteOne({ _id: o })).deletedCount === 1; }
  async createOrder(o) { await this.orders.insertOne(Object.assign({ _id: o.id }, o)); }
  async listOrders(f) { f = f || {}; const q = f.phone ? { $or: [{ userPhone: f.phone }, { "customer.phone": f.phone }] } : {}; return (await this.orders.find(q).sort({ createdAt: -1 }).limit(f.limit || 200).toArray()).map(strip); }
  async getOrder(id) { return strip(await this.orders.findOne({ _id: id })); }
  async setOrderStatus(id, status) { const before = await this.orders.findOneAndUpdate({ _id: id }, { $set: { status } }, { returnDocument: "before" }); return before ? { before: before.status, order: Object.assign(strip(before), { status }) } : null; }
  async getUser(phone) { return strip(await this.users.findOne({ _id: phone })); }
  async upsertUser(u) { await this.users.updateOne({ _id: u.phone }, { $set: u }, { upsert: true }); }
  async getOtp(phone) { return strip(await this.otps.findOne({ _id: phone })); }
  async saveOtp(phone, rec) { await this.otps.updateOne({ _id: phone }, { $set: rec }, { upsert: true }); }
  async deleteOtp(phone) { await this.otps.deleteOne({ _id: phone }); }
  async getWishlist(phone) { const d = await this.wishlists.findOne({ _id: phone }); return d ? d.ids : []; }
  async setWishlist(phone, ids) { await this.wishlists.updateOne({ _id: phone }, { $set: { ids } }, { upsert: true }); }
}
module.exports = { MongoRepo };
