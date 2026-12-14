"use strict";
/* Counts requests per key in a time window (kept in memory, so it is per server instance). */
function createLimiter(now) {
  const m = new Map();
  return {
    hit(key, limit, windowMs) {
      const t = now(), e = m.get(key) || { a: [], w: windowMs };
      e.a = e.a.filter((x) => t - x < windowMs); e.w = windowMs;
      if (e.a.length >= limit) { m.set(key, e); return { ok: false, retryAfter: Math.max(1, Math.ceil((windowMs - (t - e.a[0])) / 1000)) }; }
      e.a.push(t); m.set(key, e);
      if (m.size > 5000) for (const [k, v] of m) if (!v.a.length || t - v.a[v.a.length - 1] > v.w) m.delete(k);
      return { ok: true };
    }
  };
}
module.exports = { createLimiter };
