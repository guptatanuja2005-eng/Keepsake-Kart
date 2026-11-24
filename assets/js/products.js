/* Builds the store from assets/js/store-data.js (edit that file with admin.html).
   Every value is checked here, so a wrong or hostile value can never break or attack the page. */
(function () {
  var D = window.KK_DATA || {}, C = window.KK_CONFIG || {}, seen = {};
  var HEX = /^#[0-9a-f]{6}$/i, PIC = /^assets\/img\/[A-Za-z0-9_\/.-]+\.(jpe?g|png|webp)$/, DAY = /^\d{4}-\d{2}-\d{2}$/;
  function str(v, n) { return String(v === null || v === undefined ? "" : v).slice(0, n); }
  function int(v) { if (v === null || v === undefined || v === "") return null; v = Number(v); return isFinite(v) && v >= 0 ? Math.round(v) : null; }
  var cats = (Array.isArray(D.cats) ? D.cats : []).filter(function (c) { return c && c.name; }).map(function (c) { return { name: str(c.name, 40), d: str(c.d, 160) }; });
  var products = (Array.isArray(D.products) ? D.products : []).map(function (p) {
    if (!p || !/^[a-z0-9-]{2,40}$/.test(String(p.id)) || seen[p.id]) return null;
    var st = { live: 1, out: 1, soon: 1, hidden: 1 }[p.status] ? p.status : "live", price = int(p.price);
    if (st === "hidden" || !str(p.name, 120).trim() || (st !== "soon" && price === null)) return null;
    seen[p.id] = 1;
    var qty = int(p.qty), pics = (Array.isArray(p.pics) ? p.pics : []).filter(function (u) { return PIC.test(String(u)) && String(u).indexOf("..") < 0; }).slice(0, 6);
    var cat = str(p.cat, 40) || "Hot Wheels";
    if (!cats.some(function (c) { return c.name === cat; })) cats.push({ name: cat, d: "" });
    return { id: String(p.id), name: str(p.name, 120).trim(), price: price === null ? 0 : price, cat: cat, brand: str(p.brand, 40) || "Hot Wheels",
      qty: qty, status: st, soon: st === "soon", stock: st === "live" && (qty === null || qty > 0),
      color: HEX.test(String(p.color)) ? String(p.color) : "#C9A45C", desc: str(p.desc, 600), art: pics[0] || "", more: pics.slice(1) };
  }).filter(Boolean);
  var brands = (Array.isArray(D.brands) ? D.brands : []).map(function (b) { return str(b, 40); }).filter(Boolean);
  products.forEach(function (p) { if (brands.indexOf(p.brand) < 0) brands.push(p.brand); });
  window.KK_CATS = cats; window.KK_BRANDS = brands; window.KK_PRODUCTS = products;
  window.KK_REVIEWS = (Array.isArray(D.reviews) ? D.reviews : []).filter(function (r) { return r && seen[r.product] && r.rating >= 1 && r.rating <= 5 && str(r.name, 60) && str(r.text, 1000); })
    .map(function (r) { return { product: String(r.product), name: str(r.name, 60), rating: Math.round(r.rating), date: DAY.test(String(r.date)) ? String(r.date) : "2026-01-01", text: str(r.text, 1000) }; });
  var ship = (Array.isArray(D.shipping) ? D.shipping : []).filter(function (s) { return s && str(s.label, 60) && int(s.price) !== null; }).map(function (s, i) { return { id: /^[a-z0-9-]{1,20}$/.test(String(s.id)) ? String(s.id) : "s" + i, label: str(s.label, 60), price: int(s.price) }; });
  if (ship.length) C.shipping = ship;
  C.coupons = (Array.isArray(D.coupons) ? D.coupons : []).filter(function (c) { return c && /^[A-Za-z0-9_-]{3,20}$/.test(String(c.code)) && (c.type === "percent" || c.type === "flat") && int(c.value) > 0; })
    .map(function (c) { var o = { code: String(c.code).toUpperCase(), type: c.type, value: int(c.value), active: c.active !== false }; if (int(c.min)) o.min = int(c.min); if (int(c.max)) o.max = int(c.max); if (DAY.test(String(c.expires))) o.expires = String(c.expires); if (c.desc) o.desc = str(c.desc, 80); return o; });
})();
