/* Store admin: edit products, collections, coupons, reviews and shipping, then download the new store-data.js to publish.
   Changes are kept in THIS browser as a draft until the file is downloaded and uploaded to the repository. */
(function () {
  "use strict";
  var HEX = /^#[0-9a-f]{6}$/i, PIC = /^assets\/img\/[A-Za-z0-9_\/.-]+\.(jpe?g|png|webp)$/, DAY = /^\d{4}-\d{2}-\d{2}$/;
  var STATUS = ["live", "out", "soon", "hidden"], LABEL = { live: "Live (on sale)", out: "Out of stock", soon: "Coming soon", hidden: "Hidden" };
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function str(v, n) { return String(v === null || v === undefined ? "" : v).slice(0, n); }
  function int(v) { if (v === null || v === undefined || v === "") return null; v = Number(v); return isFinite(v) && v >= 0 ? Math.round(v) : null; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function money(n) { return "Rs. " + Number(n).toLocaleString("en-IN"); }
  function slug(s) { return String(s).toLowerCase().replace(/[\u2018\u2019'"]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "product"; }
  function uniqueId(name, list) { var b = slug(name), id = b, n = 2; while (list.some(function (p) { return p.id === id; })) id = b.slice(0, 36) + "-" + n++; return id; }
  function asciiJson(o) { return JSON.stringify(o, null, 1).replace(/[\u0080-\uffff]/g, function (c) { return "\\u" + ("0000" + c.charCodeAt(0).toString(16)).slice(-4); }); }
  function exportJs(d) {
    var o = clone(d); o.rev = (int(d.rev) || 1) + 1; delete o._base;
    return "/* STORE DATA: products, collections, shipping, coupons and reviews.\n   Edit it with admin.html (then download the new file and replace this one), or by hand.\n   Every value is checked when the site loads, so a typo cannot break the page. */\nwindow.KK_DATA = " + asciiJson(o) + ";\n";
  }
  /* Turns any loaded or imported data into a safe, complete store model. Returns { data, warnings }. */
  function clean(d) {
    var w = [], seen = {}, out = { rev: 1, cats: [], brands: [], products: [], shipping: [], coupons: [], reviews: [] };
    d = d && typeof d === "object" ? d : {}; out.rev = int(d.rev) || 1;
    (Array.isArray(d.cats) ? d.cats : []).forEach(function (c) { var n = c ? str(c.name, 40).trim() : ""; if (n && !out.cats.some(function (x) { return x.name === n; })) out.cats.push({ name: n, d: str(c.d, 160) }); });
    (Array.isArray(d.products) ? d.products : []).forEach(function (p, i) {
      if (!p || !/^[a-z0-9-]{2,40}$/.test(String(p.id)) || seen[p.id]) { w.push("Skipped product " + (i + 1) + ": missing or repeated code."); return; }
      seen[p.id] = 1;
      out.products.push({ id: String(p.id), name: str(p.name, 120).trim(), price: int(p.price), cat: str(p.cat, 40).trim(), brand: str(p.brand, 40).trim() || "Hot Wheels", qty: int(p.qty),
        status: STATUS.indexOf(p.status) > -1 ? p.status : "live", color: HEX.test(String(p.color)) ? String(p.color) : "#C9A45C", desc: str(p.desc, 600),
        pics: (Array.isArray(p.pics) ? p.pics : []).filter(function (u) { return PIC.test(String(u)) && String(u).indexOf("..") < 0; }).slice(0, 6) });
    });
    out.products.forEach(function (p) { if (p.cat && !out.cats.some(function (c) { return c.name === p.cat; })) out.cats.push({ name: p.cat, d: "" }); });
    out.brands = (Array.isArray(d.brands) ? d.brands : []).map(function (b) { return str(b, 40).trim(); }).filter(function (b, i, a) { return b && a.indexOf(b) === i; });
    (Array.isArray(d.shipping) ? d.shipping : []).forEach(function (s, i) { if (s && str(s.label, 60).trim() && int(s.price) !== null) out.shipping.push({ id: /^[a-z0-9-]{1,20}$/.test(String(s.id)) ? String(s.id) : "s" + (i + 1), label: str(s.label, 60).trim(), price: int(s.price) }); });
    (Array.isArray(d.coupons) ? d.coupons : []).forEach(function (c) {
      if (c && /^[A-Za-z0-9_-]{3,20}$/.test(String(c.code)) && (c.type === "percent" || c.type === "flat") && int(c.value) > 0)
        out.coupons.push({ code: String(c.code).toUpperCase(), type: c.type, value: int(c.value), min: int(c.min), max: int(c.max), expires: DAY.test(String(c.expires)) ? String(c.expires) : "", desc: str(c.desc, 80), active: c.active !== false });
      else w.push("Skipped a coupon with a missing or invalid code, type or value.");
    });
    (Array.isArray(d.reviews) ? d.reviews : []).forEach(function (r) {
      if (r && seen[r.product] && r.rating >= 1 && r.rating <= 5 && str(r.name, 60).trim() && str(r.text, 1000).trim()) out.reviews.push({ product: String(r.product), name: str(r.name, 60).trim(), rating: Math.round(r.rating), date: DAY.test(String(r.date)) ? String(r.date) : "2026-01-01", text: str(r.text, 1000).trim() });
      else w.push("Skipped a review that is missing a product, rating, name or text.");
    });
    return { data: out, warnings: w };
  }
  function vProduct(p, list, cats) {
    var e = {};
    if (str(p.name, 120).trim().length < 2) e.name = "Enter a name (at least 2 characters).";
    if (!/^[a-z0-9-]{2,40}$/.test(String(p.id || ""))) e.id = "The code can only use a-z, 0-9 and dashes.";
    else if (list.some(function (x) { return x !== p && x.id === p.id; })) e.id = "Another product already uses this code.";
    if (!cats.some(function (c) { return c.name === p.cat; })) e.cat = "Choose a collection.";
    if (STATUS.indexOf(p.status) < 0) e.status = "Choose a status.";
    var hasPrice = p.price !== null && p.price !== undefined;
    if (hasPrice && !(Number.isInteger(p.price) && p.price >= 0 && p.price <= 1000000)) e.price = "Price must be a whole number of rupees.";
    else if (!hasPrice && p.status !== "soon") e.price = "Enter a price (only Coming soon items can have none).";
    if (p.qty !== null && p.qty !== undefined && !(Number.isInteger(p.qty) && p.qty >= 0 && p.qty <= 100000)) e.qty = "Stock must be a whole number, or empty for unlimited.";
    if (!HEX.test(String(p.color))) e.color = "Choose a colour.";
    if (String(p.desc || "").length > 600) e.desc = "The description is too long (600 characters at most).";
    if ((p.pics || []).length > 6 || (p.pics || []).some(function (u) { return !PIC.test(u) || u.indexOf("..") > -1; })) e.pics = "Each picture must be a path like assets/img/products/name.jpg (up to 6).";
    return e;
  }
  function vCoupon(c, list) {
    var e = {};
    if (!/^[A-Za-z0-9_-]{3,20}$/.test(String(c.code || ""))) e.code = "Code: 3 to 20 letters, numbers, - or _.";
    else if (list.some(function (x) { return x !== c && String(x.code).toUpperCase() === String(c.code).toUpperCase(); })) e.code = "This code already exists.";
    if (c.type !== "percent" && c.type !== "flat") e.type = "Choose percent or flat.";
    if (!(Number.isInteger(c.value) && c.value > 0)) e.value = "Enter a value above 0.";
    else if (c.type === "percent" && c.value > 100) e.value = "A percent coupon cannot be above 100.";
    if (c.expires && !DAY.test(c.expires)) e.expires = "Use a date.";
    return e;
  }
  function diff(a, b) {
    var r = { added: [], removed: [], changed: [], other: [] }, am = {}, bm = {};
    a.products.forEach(function (p) { am[p.id] = p; }); b.products.forEach(function (p) { bm[p.id] = p; });
    b.products.forEach(function (p) {
      if (!am[p.id]) r.added.push(p.name || p.id);
      else { var f = Object.keys(p).filter(function (k) { return JSON.stringify(p[k]) !== JSON.stringify(am[p.id][k]); }); if (f.length) r.changed.push({ name: p.name, fields: f }); }
    });
    a.products.forEach(function (p) { if (!bm[p.id]) r.removed.push(p.name); });
    ["cats", "brands", "shipping", "coupons", "reviews"].forEach(function (k) { if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) r.other.push(k); });
    r.count = r.added.length + r.removed.length + r.changed.length + r.other.length; return r;
  }
  /* Recalculates a WhatsApp order message with the CURRENT prices so the owner can spot altered totals. */
  function checkOrder(text, products, shipping, coupons, maxQty) {
    var res = { lines: [], notes: [], ok: true, items: 0, paid: null, expected: null }, sub = 0, paidSub = null, paidTot = null, paidShip = null, shipLabel = "", cpn = null, cpnPaid = 0;
    var num = function (s) { return Number(String(s).replace(/,/g, "")); };
    String(text || "").split(/\r?\n/).forEach(function (raw) {
      var l = raw.trim(), m;
      if ((m = /^-\s*(.+?)\s+x\s+(\d+)\s*=\s*Rs\.?\s*([\d,]+)\s*$/i.exec(l))) {
        var p = products.filter(function (x) { return x.name.toLowerCase() === m[1].trim().toLowerCase(); })[0], q = Number(m[2]), paid = num(m[3]), li = { name: m[1].trim(), qty: q, paid: paid, problems: [] };
        if (!p) li.problems.push("Not in the catalogue"); else {
          li.expected = p.price * q; sub += li.expected;
          if (li.expected !== paid) li.problems.push("Price differs: should be " + money(li.expected));
          if (p.status !== "live") li.problems.push("Product is " + LABEL[p.status].toLowerCase());
          if (p.qty !== null && p.qty !== undefined && q > p.qty) li.problems.push("Only " + p.qty + " in stock");
        }
        if (maxQty && q > maxQty) li.problems.push("More than the limit of " + maxQty);
        res.lines.push(li); res.items += q;
      } else if ((m = /^Subtotal:\s*Rs\.?\s*([\d,]+)/i.exec(l))) paidSub = num(m[1]);
      else if ((m = /^Coupon\s+(\S+):\s*-\s*Rs\.?\s*([\d,]+)/i.exec(l))) { cpn = m[1].toUpperCase(); cpnPaid = num(m[2]); }
      else if ((m = /^Total:\s*Rs\.?\s*([\d,]+)/i.exec(l))) paidTot = num(m[1]);
      else if ((m = /^(.+?):\s*Rs\.?\s*([\d,]+)\s*$/.exec(l))) { shipLabel = m[1].trim(); paidShip = num(m[2]); }
    });
    if (!res.lines.length) { res.ok = false; res.notes.push("No order lines found. Paste the whole WhatsApp order message."); return res; }
    if (paidSub !== null && paidSub !== sub) res.notes.push("Subtotal differs: the order says " + money(paidSub) + ", current prices give " + money(sub) + ".");
    var disc = 0;
    if (cpn) {
      var c = coupons.filter(function (x) { return String(x.code).toUpperCase() === cpn; })[0];
      if (!c || c.active === false) res.notes.push("Coupon " + cpn + " is not an active coupon.");
      else if (c.expires && new Date() > new Date(c.expires + "T23:59:59")) res.notes.push("Coupon " + cpn + " has expired.");
      else if (c.min && sub < c.min) res.notes.push("Coupon " + cpn + " needs a subtotal of at least " + money(c.min) + ".");
      else { disc = c.type === "flat" ? c.value : Math.round(sub * c.value / 100); if (c.max) disc = Math.min(disc, c.max); disc = Math.max(0, Math.min(disc, sub)); if (disc !== cpnPaid) res.notes.push("Coupon discount differs: should be " + money(disc) + " but the order says " + money(cpnPaid) + "."); }
    }
    var ship = shipLabel ? shipping.filter(function (s) { return s.label.toLowerCase() === shipLabel.toLowerCase(); })[0] : null, sp = 0;
    if (shipLabel && !ship) res.notes.push("Shipping option \"" + shipLabel + "\" does not exist."); else if (ship) { sp = ship.price; if (paidShip !== sp) res.notes.push("Shipping differs: should be " + money(sp) + " but the order says " + money(paidShip) + "."); }
    res.expected = sub - disc + sp; res.paid = paidTot;
    if (paidTot === null) res.notes.push("No total line found."); else if (paidTot !== res.expected) res.notes.push("Total differs: the order says " + money(paidTot) + ", correct total is " + money(res.expected) + ".");
    res.ok = !res.notes.length && !res.lines.some(function (x) { return x.problems.length; }); return res;
  }
  window.KKAdmin = { clean: clean, vProduct: vProduct, vCoupon: vCoupon, exportJs: exportJs, asciiJson: asciiJson, diff: diff, checkOrder: checkOrder, slug: slug, uniqueId: uniqueId, STATUS: STATUS };

  /* ---------------- the page ---------------- */
  function init() {
    var adm = document.getElementById("adm"); if (!adm) return;
    var C = window.KK_CONFIG || {}, KEY = "kk_admin_draft";
    var base = clean(window.KK_DATA).data, draft = null, stale = false, st = { tab: "products", edit: null, q: "", sf: "all", orderRes: null, warn: [] };
    try { var raw = JSON.parse(localStorage.getItem(KEY)); if (raw && raw.cats) { draft = clean(raw).data; draft._base = raw._base; stale = raw._base !== base.rev; } } catch (e) {}
    if (!draft) { draft = clone(base); draft._base = base.rev; }
    function save() { try { localStorage.setItem(KEY, JSON.stringify(draft)); } catch (e) { toast("Could not save in this browser. Download the file now to keep your work."); } }
    function toast(m) { var t = document.getElementById("toast"); if (!t) return; t.textContent = m; t.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove("on"); }, 3200); }
    function prod(id) { return draft.products.filter(function (p) { return p.id === id; })[0]; }
    function fld(label, name, val, attrs, err, tag, inner) {
      var a = ' id="a-' + name + '" name="' + name + '" ' + (attrs || ""), c = tag === "textarea" ? "<textarea" + a + ">" + esc(val) + "</textarea>" : tag === "select" ? "<select" + a + ">" + inner + "</select>" : "<input" + a + ' value="' + esc(val) + '">';
      return '<div class="fld"><label for="a-' + name + '">' + label + "</label>" + c + (err ? '<span class="err">' + esc(err) + "</span>" : "") + "</div>";
    }
    function opts(list, sel, lab) { return list.map(function (v) { return '<option value="' + esc(v) + '"' + (v === sel ? " selected" : "") + ">" + esc(lab ? lab[v] : v) + "</option>"; }).join(""); }
    var TABS = [["products", "Products"], ["collections", "Collections"], ["coupons", "Coupons"], ["reviews", "Reviews"], ["shipping", "Shipping"], ["order", "Order check"], ["publish", "Publish"]];
    function frame(body) {
      var d = diff(base, draft);
      return '<div class="pghead"><p class="eyebrow">Owner area</p><h1 class="d">Store admin</h1><p class="lead">Edit your store here. Changes are a draft in this browser until you publish them (see the Publish tab).</p></div><section class="wrap">' +
        (stale ? '<p class="box warnb" role="alert">The published store data changed since you started this draft. If you just published, open Publish and press Discard draft.</p>' : "") +
        '<nav class="chips" aria-label="Admin sections">' + TABS.map(function (t) { return '<a class="chip" href="#' + t[0] + '"' + (st.tab === t[0] ? ' aria-current="page"' : "") + ">" + t[1] + (t[0] === "publish" && d.count ? " (" + d.count + ")" : "") + "</a>"; }).join("") + '</nav><div id="panel">' + body + "</div></section>";
    }
    function badge(p) { var b = prod2(base, p.id); return !b ? ' <span class="stat">new</span>' : JSON.stringify(b) !== JSON.stringify(p) ? ' <span class="stat">edited</span>' : ""; }
    function prod2(d, id) { return d.products.filter(function (p) { return p.id === id; })[0]; }
    function rowsHtml() {
      var q = st.q.toLowerCase();
      var l = draft.products.filter(function (p) { return (st.sf === "all" || p.status === st.sf) && (!q || (p.name + " " + p.id + " " + p.cat).toLowerCase().indexOf(q) > -1); });
      return l.length ? l.map(function (p) {
        return '<tr data-id="' + esc(p.id) + '"><td><b>' + esc(p.name) + "</b>" + badge(p) + '<br><span class="fine">' + esc(p.id) + '</span></td><td>' + esc(p.cat) + '</td><td><input class="num" type="number" min="0" step="1" data-f="price" value="' + (p.price === null ? "" : p.price) + '" aria-label="Price of ' + esc(p.name) + '"></td><td><input class="num" type="number" min="0" step="1" data-f="qty" placeholder="any" value="' + (p.qty === null ? "" : p.qty) + '" aria-label="Stock of ' + esc(p.name) + '"></td><td><select data-f="status" aria-label="Status of ' + esc(p.name) + '">' + opts(STATUS, p.status, LABEL) + '</select></td><td class="acts"><button class="btn sm" type="button" data-a="edit">Edit</button><button class="btn sm" type="button" data-a="del">Delete</button></td></tr>';
      }).join("") : '<tr><td colspan="6" class="empty">No products match.</td></tr>';
    }
    function productForm() {
      var isNew = st.edit === "__new", p = isNew ? { id: "", name: "", price: null, cat: draft.cats[0] ? draft.cats[0].name : "", brand: "Hot Wheels", qty: null, status: "live", color: "#C9A45C", desc: "", pics: [] } : clone(prod(st.edit) || {}), e = st.err || {};
      var pics = (st.picsText !== undefined ? st.picsText : (p.pics || []).join("\n")), f = st.form || {};
      var v = function (k) { return f[k] !== undefined ? f[k] : (p[k] === null || p[k] === undefined ? "" : p[k]); };
      return '<form id="pf" class="form box" novalidate><h2 class="d">' + (isNew ? "Add a product" : "Edit product") + '</h2>' + fld("Name", "name", v("name"), 'maxlength="120"', e.name) +
        (isNew ? '<p class="fine">The product code is made from the name when you save.</p>' : '<p class="fine">Product code: <b>' + esc(p.id) + '</b> (cannot be changed)</p>') +
        fld("Collection", "cat", v("cat"), "", e.cat, "select", opts(draft.cats.map(function (c) { return c.name; }), v("cat"))) + fld("Brand", "brand", v("brand"), 'maxlength="40" list="brands"') + '<datalist id="brands">' + draft.brands.map(function (b) { return '<option value="' + esc(b) + '">'; }).join("") + "</datalist>" +
        fld("Status", "status", v("status"), "", e.status, "select", opts(STATUS, v("status"), LABEL)) + fld("Price (Rs.)", "price", v("price"), 'type="number" min="0" step="1"', e.price) + fld("Stock quantity (leave empty for unlimited)", "qty", v("qty"), 'type="number" min="0" step="1"', e.qty) +
        fld("Colour (used if the picture is missing)", "color", v("color"), 'type="color"', e.color) + fld("Description", "desc", v("desc"), 'rows="4" maxlength="600"', e.desc, "textarea") +
        fld("Pictures (one path per line, the first is the main picture)", "pics", pics, 'rows="4"', e.pics, "textarea") + '<p class="fine">Upload the picture files to <b>assets/img/products/</b> in the repository first, then list them here, for example assets/img/products/my-car.jpg. Add 2 or 3 pictures to get the sliding pictures on the cards.</p><p class="acts"><button class="btn solid" type="submit">Save product</button><button class="btn" type="button" data-a="cancel">Cancel</button></p></form>';
    }
    function tabProducts() {
      var n = {}; STATUS.forEach(function (s) { n[s] = draft.products.filter(function (p) { return p.status === s; }).length; });
      if (st.edit) return productForm();
      return '<div class="tools"><label class="sel"><span class="sr">Search products</span><input id="q" type="search" placeholder="Search products" value="' + esc(st.q) + '"></label><label class="sel"><span class="sr">Show</span><select id="sf"><option value="all">All statuses</option>' + opts(STATUS, st.sf, LABEL) + '</select></label><button class="btn solid" type="button" data-a="add">Add product</button></div><p class="fine">' + draft.products.length + " products: " + n.live + " live, " + n.out + " out of stock, " + n.soon + " coming soon, " + n.hidden + ' hidden. Change a price, stock number or status directly in the table; it is saved in your draft straight away.</p><div class="tw"><table class="at"><thead><tr><th>Product</th><th>Collection</th><th>Price (Rs.)</th><th>Stock</th><th>Status</th><th></th></tr></thead><tbody id="rows">' + rowsHtml() + "</tbody></table></div>";
    }
    function tabCollections() {
      var counts = {}; draft.products.forEach(function (p) { counts[p.cat] = (counts[p.cat] || 0) + 1; });
      return '<div class="tw"><table class="at"><thead><tr><th>Collection</th><th>Short description</th><th>Products</th><th>Banner picture files</th><th></th></tr></thead><tbody>' + draft.cats.map(function (c, i) {
        var sl = slug(c.name); return '<tr data-i="' + i + '"><td><input data-c="name" value="' + esc(c.name) + '" maxlength="40" aria-label="Collection name"></td><td><input data-c="d" value="' + esc(c.d) + '" maxlength="160" aria-label="Description of ' + esc(c.name) + '"></td><td>' + (counts[c.name] || 0) + '</td><td class="fine">assets/img/banners/' + esc(sl) + '.jpg<br>' + esc(sl) + '-tile.jpg</td><td><button class="btn sm" type="button" data-a="delcat"' + (counts[c.name] ? " disabled" : "") + ">Delete</button></td></tr>";
      }).join("") + '</tbody></table></div><p class="fine">A collection with no products shows as "Coming soon" on the site. A collection without banner pictures uses a default picture. You can only delete an empty collection.</p><form id="catf" class="form box" novalidate><h2 class="d">Add a collection</h2>' + fld("Name", "cname", "", 'maxlength="40"') + fld("Short description", "cdesc", "", 'maxlength="160"') + '<button class="btn solid" type="submit">Add collection</button></form><form id="brf" class="form box" novalidate><h2 class="d">Brands</h2>' + fld("Brands shown in the brand strip and search suggestions (separate with commas)", "brands", draft.brands.join(", "), 'maxlength="400"') + '<button class="btn solid" type="submit">Save brands</button></form>';
    }
    function tabCoupons() {
      var e = st.cerr || {};
      return '<p class="fine">Coupons are checked in the browser, so use them as public promo codes and re-check each order in Order check.</p>' + (draft.coupons.length ? '<div class="tw"><table class="at"><thead><tr><th>Code</th><th>Type</th><th>Value</th><th>Min subtotal</th><th>Max discount</th><th>Expires</th><th>Active</th><th></th></tr></thead><tbody>' + draft.coupons.map(function (c, i) {
        return '<tr data-i="' + i + '"><td><b>' + esc(c.code) + '</b></td><td><select data-k="type" aria-label="Type">' + opts(["percent", "flat"], c.type) + '</select></td><td><input class="num" type="number" min="1" data-k="value" value="' + c.value + '" aria-label="Value"></td><td><input class="num" type="number" min="0" data-k="min" value="' + (c.min === null ? "" : c.min) + '" aria-label="Minimum subtotal"></td><td><input class="num" type="number" min="0" data-k="max" value="' + (c.max === null ? "" : c.max) + '" aria-label="Maximum discount"></td><td><input type="date" data-k="expires" value="' + esc(c.expires) + '" aria-label="Expiry date"></td><td><input type="checkbox" data-k="active"' + (c.active ? " checked" : "") + ' aria-label="Active"></td><td><button class="btn sm" type="button" data-a="delcp">Delete</button></td></tr>';
      }).join("") + "</tbody></table></div>" : '<p class="empty">No coupons yet.</p>') + '<form id="cpf" class="form box" novalidate><h2 class="d">Add a coupon</h2>' + fld("Code", "code", "", 'maxlength="20"', e.code) + fld("Type", "type", "percent", "", e.type, "select", opts(["percent", "flat"], "percent")) + fld("Value (percent, or rupees for flat)", "value", "", 'type="number" min="1"', e.value) + fld("Minimum subtotal (Rs., optional)", "min", "", 'type="number" min="0"') + fld("Maximum discount (Rs., optional)", "max", "", 'type="number" min="0"') + fld("Expires on (optional)", "expires", "", 'type="date"', e.expires) + '<button class="btn solid" type="submit">Add coupon</button></form>';
    }
    function tabReviews() {
      var e = st.rerr || {};
      return '<p class="fine">Only add reviews written by real customers.</p>' + (draft.reviews.length ? draft.reviews.map(function (r, i) { var p = prod(r.product); return '<div class="box rev" data-i="' + i + '"><b>' + esc(r.name) + "</b> &middot; " + r.rating + "/5 &middot; " + esc(r.date) + " &middot; " + esc(p ? p.name : r.product) + "<p>" + esc(r.text) + '</p><button class="btn sm" type="button" data-a="delrv">Delete</button></div>'; }).join("") : '<p class="empty">No reviews yet.</p>') + '<form id="rvf" class="form box" novalidate><h2 class="d">Add a review</h2>' + fld("Product", "product", "", "", e.product, "select", draft.products.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.name) + "</option>"; }).join("")) + fld("Customer name", "name", "", 'maxlength="60"', e.name) + fld("Rating", "rating", "5", "", e.rating, "select", opts(["5", "4", "3", "2", "1"], "5")) + fld("Date", "date", new Date().toISOString().slice(0, 10), 'type="date"', e.date) + fld("Review", "text", "", 'rows="4" maxlength="1000"', e.text, "textarea") + '<button class="btn solid" type="submit">Add review</button></form>';
    }
    function tabShipping() {
      return '<div class="tw"><table class="at"><thead><tr><th>Shipping option</th><th>Price (Rs.)</th><th></th></tr></thead><tbody>' + draft.shipping.map(function (s, i) { return '<tr data-i="' + i + '"><td><input data-s="label" value="' + esc(s.label) + '" maxlength="60" aria-label="Shipping name"></td><td><input class="num" type="number" min="0" data-s="price" value="' + s.price + '" aria-label="Shipping price"></td><td><button class="btn sm" type="button" data-a="delsh"' + (draft.shipping.length < 2 ? " disabled" : "") + ">Delete</button></td></tr>"; }).join("") + '</tbody></table></div><form id="shf" class="form box" novalidate><h2 class="d">Add a shipping option</h2>' + fld("Name", "label", "", 'maxlength="60"') + fld("Price (Rs.)", "price", "", 'type="number" min="0"') + '<button class="btn solid" type="submit">Add option</button></form>';
    }
    function tabOrder() {
      var r = st.orderRes, out = "";
      if (r) out = '<div class="box ' + (r.ok ? "okb" : "warnb") + '" role="status"><h2 class="d">' + (r.ok ? "Everything matches" : "Check this order") + "</h2>" + (r.lines.length ? '<div class="tw"><table class="at"><thead><tr><th>Item</th><th>Qty</th><th>Order says</th><th>Current price</th><th>Result</th></tr></thead><tbody>' + r.lines.map(function (l) { return "<tr><td>" + esc(l.name) + "</td><td>" + l.qty + "</td><td>" + money(l.paid) + "</td><td>" + (l.expected === undefined ? "-" : money(l.expected)) + "</td><td>" + (l.problems.length ? esc(l.problems.join("; ")) : "OK") + "</td></tr>"; }).join("") + "</tbody></table></div>" : "") + (r.notes.length ? "<ul>" + r.notes.map(function (n) { return "<li>" + esc(n) + "</li>"; }).join("") + "</ul>" : "") + (r.expected !== null && r.paid !== null ? "<p>Correct total at current prices: <b>" + money(r.expected) + "</b></p>" : "") + "</div>";
      return '<p class="fine">Totals are worked out in the customer\'s browser, so a determined customer could change them. Paste the WhatsApp order here to recalculate it with your current prices, shipping and coupons before you accept it.</p><form id="of" class="form box" novalidate>' + fld("Paste the order message", "order", st.orderText || "", 'rows="10"', "", "textarea") + '<button class="btn solid" type="submit">Check order</button></form>' + out;
    }
    function tabPublish() {
      var d = diff(base, draft), list = [];
      d.added.forEach(function (n) { list.push("Added product: " + n); }); d.removed.forEach(function (n) { list.push("Removed product: " + n); });
      d.changed.forEach(function (c) { list.push("Changed " + c.name + " (" + c.fields.join(", ") + ")"); }); d.other.forEach(function (k) { list.push("Changed " + k); });
      return '<div class="box"><h2 class="d">Your draft</h2>' + (list.length ? "<ul>" + list.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>" : "<p>No changes: your draft matches the live store.</p>") + '</div><div class="box"><h2 class="d">How to publish</h2><ol><li>Press <b>Download store-data.js</b>.</li><li>In your GitHub repository, replace <b>assets/js/store-data.js</b> with that file (Add file, Upload files, or copy it over and run the commands below).</li><li>Commit and push. The live site updates within a minute or two.</li></ol><pre class="code">git add assets/js/store-data.js\ngit commit -m "Update store data"\ngit push origin main</pre><p class="fine">Only people who can push to your GitHub repository can change the live store, which is what keeps it safe. Pictures must be uploaded to the repository too.</p><p class="acts"><button class="btn solid" type="button" data-a="dl">Download store-data.js</button><button class="btn" type="button" data-a="bk">Download backup (JSON)</button></p></div><div class="box"><h2 class="d">Backup and restore</h2><div class="fld"><label for="imp">Import a backup or a store-data.js file</label><input id="imp" type="file" accept=".js,.json,text/plain"></div>' + (st.warn.length ? "<ul>" + st.warn.map(function (w) { return "<li>" + esc(w) + "</li>"; }).join("") + "</ul>" : "") + '<p class="acts"><button class="btn" type="button" data-a="reset">Discard draft and go back to the live data</button></p></div>';
    }
    function render() {
      var h = (window.location.hash || "").slice(1); st.tab = TABS.some(function (t) { return t[0] === h; }) ? h : st.tab;
      var body = { products: tabProducts, collections: tabCollections, coupons: tabCoupons, reviews: tabReviews, shipping: tabShipping, order: tabOrder, publish: tabPublish }[st.tab]();
      adm.innerHTML = frame(body);
    }
    function download(name, text, type) { var a = document.createElement("a"), u = URL.createObjectURL(new Blob([text], { type: type || "text/plain" })); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.parentNode.removeChild(a); setTimeout(function () { URL.revokeObjectURL(u); }, 1000); }
    function val(form, n) { var el = form.elements[n]; return el ? String(el.value).trim() : ""; }
    adm.addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("[data-a]") : null; if (!b) return; var a = b.getAttribute("data-a"), tr = b.closest ? b.closest("tr, .rev") : null, id = tr ? tr.getAttribute("data-id") : null, i = tr ? Number(tr.getAttribute("data-i")) : -1;
      if (a === "add") { st.edit = "__new"; st.err = {}; st.form = undefined; st.picsText = undefined; render(); }
      else if (a === "edit") { st.edit = id; st.err = {}; st.form = undefined; st.picsText = undefined; render(); }
      else if (a === "cancel") { st.edit = null; render(); }
      else if (a === "del") { var p = prod(id); if (p && window.confirm("Delete \"" + p.name + "\"? To just hide it, set its status to Hidden instead.")) { draft.products = draft.products.filter(function (x) { return x.id !== id; }); draft.reviews = draft.reviews.filter(function (r) { return r.product !== id; }); save(); render(); toast("Deleted (in your draft)"); } }
      else if (a === "delcat") { draft.cats.splice(i, 1); save(); render(); }
      else if (a === "delcp") { draft.coupons.splice(i, 1); save(); render(); }
      else if (a === "delrv") { draft.reviews.splice(i, 1); save(); render(); }
      else if (a === "delsh") { if (draft.shipping.length > 1) { draft.shipping.splice(i, 1); save(); render(); } }
      else if (a === "dl") { download("store-data.js", exportJs(draft), "text/javascript"); toast("Downloaded. Now replace assets/js/store-data.js in the repository."); }
      else if (a === "bk") { var o = clone(draft); delete o._base; download("keepsake-kart-backup.json", JSON.stringify(o, null, 1), "application/json"); }
      else if (a === "reset") { if (window.confirm("Discard all changes in your draft?")) { draft = clone(base); draft._base = base.rev; stale = false; try { localStorage.removeItem(KEY); } catch (x) {} render(); toast("Draft discarded"); } }
    });
    adm.addEventListener("input", function (e) { if (e.target.id === "q") { st.q = e.target.value; var r = document.getElementById("rows"); if (r) r.innerHTML = rowsHtml(); } });
    adm.addEventListener("change", function (e) {
      var t = e.target, tr = t.closest ? t.closest("tr") : null, i = tr ? Number(tr.getAttribute("data-i")) : -1;
      if (t.id === "sf") { st.sf = t.value; render(); return; }
      if (t.id === "imp") {
        var f = t.files && t.files[0]; if (!f) return; var rd = new FileReader();
        rd.onload = function () {
          try { var tx = String(rd.result), m = /window\.KK_DATA\s*=\s*/.exec(tx), js = m ? tx.slice(m.index + m[0].length).replace(/;\s*$/, "") : tx, r = clean(JSON.parse(js));
            if (!r.data.products.length && !r.data.cats.length) throw new Error("empty"); draft = r.data; draft._base = base.rev; st.warn = r.warnings; save(); render(); toast("Imported into your draft. Review it, then publish."); }
          catch (x) { toast("That file could not be read as store data."); } };
        rd.readAsText(f); return;
      }
      var fk = t.getAttribute("data-f"), ck = t.getAttribute("data-c"), kk = t.getAttribute("data-k"), sk = t.getAttribute("data-s");
      if (fk && tr) {
        var p = prod(tr.getAttribute("data-id")); if (!p) return; var old = p[fk], v = fk === "status" ? t.value : t.value === "" ? null : Number(t.value); p[fk] = v;
        var er = vProduct(p, draft.products, draft.cats); if (er[fk]) { p[fk] = old; toast(er[fk]); render(); return; }
        if (fk === "qty" && p.qty === 0 && p.status === "live") toast("Stock is 0, so customers will see Sold out."); save(); render(); toast("Saved in your draft"); return;
      }
      if (ck && i > -1) {
        var c = draft.cats[i]; if (ck === "name") { var nn = t.value.trim(); if (!nn || draft.cats.some(function (x, j) { return j !== i && x.name === nn; })) { toast("Enter a different, non-empty name."); render(); return; } draft.products.forEach(function (p) { if (p.cat === c.name) p.cat = nn; }); c.name = nn; } else c.d = t.value.slice(0, 160);
        save(); render(); toast("Saved in your draft"); return;
      }
      if (kk && i > -1) {
        var cp = draft.coupons[i], o = clone(cp); cp[kk] = kk === "active" ? t.checked : kk === "type" || kk === "expires" ? t.value : t.value === "" ? null : Number(t.value);
        var ce = vCoupon(cp, draft.coupons); if (ce.value || ce.type || ce.expires) { draft.coupons[i] = o; toast(ce.value || ce.type || ce.expires); render(); return; } save(); render(); toast("Saved in your draft"); return;
      }
      if (sk && i > -1) {
        var s = draft.shipping[i]; if (sk === "label") { if (!t.value.trim()) { toast("Enter a name."); render(); return; } s.label = t.value.trim().slice(0, 60); } else { var pr = int(t.value); if (pr === null) { toast("Enter a price of 0 or more."); render(); return; } s.price = pr; } save(); render(); toast("Saved in your draft");
      }
    });
    adm.addEventListener("submit", function (e) {
      e.preventDefault(); var f = e.target, id = f.id;
      if (id === "pf") {
        var isNew = st.edit === "__new", p = isNew ? { id: "" } : prod(st.edit); if (!p) return;
        var n = { name: val(f, "name"), cat: val(f, "cat"), brand: val(f, "brand") || "Hot Wheels", status: val(f, "status"), price: val(f, "price") === "" ? null : Number(val(f, "price")), qty: val(f, "qty") === "" ? null : Number(val(f, "qty")), color: val(f, "color"), desc: String(f.elements.desc.value).trim(), pics: String(f.elements.pics.value).split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean) };
        var cand = Object.assign({}, p, n); if (isNew) cand.id = uniqueId(n.name, draft.products);
        var er = vProduct(cand, draft.products.filter(function (x) { return x !== p; }), draft.cats);
        if (Object.keys(er).length) { st.err = er; st.form = n; st.picsText = String(f.elements.pics.value); render(); toast("Please fix the highlighted fields."); return; }
        if (isNew) draft.products.push(cand); else Object.assign(p, n);
        st.edit = null; save(); render(); toast(isNew ? "Product added to your draft" : "Saved in your draft");
      } else if (id === "catf") {
        var nm = val(f, "cname"); if (!nm) { toast("Enter a collection name."); return; } if (draft.cats.some(function (c) { return c.name === nm; })) { toast("That collection already exists."); return; }
        draft.cats.push({ name: nm.slice(0, 40), d: val(f, "cdesc").slice(0, 160) }); save(); render(); toast("Collection added to your draft");
      } else if (id === "brf") { draft.brands = val(f, "brands").split(",").map(function (b) { return b.trim().slice(0, 40); }).filter(function (b, i, a) { return b && a.indexOf(b) === i; }); save(); render(); toast("Brands saved in your draft"); }
      else if (id === "cpf") {
        var c = { code: val(f, "code").toUpperCase(), type: val(f, "type"), value: val(f, "value") === "" ? null : Number(val(f, "value")), min: val(f, "min") === "" ? null : Number(val(f, "min")), max: val(f, "max") === "" ? null : Number(val(f, "max")), expires: val(f, "expires"), desc: "", active: true };
        var er2 = vCoupon(c, draft.coupons); if (Object.keys(er2).length) { st.cerr = er2; render(); toast("Please fix the highlighted fields."); return; } st.cerr = {}; draft.coupons.push(c); save(); render(); toast("Coupon added to your draft");
      } else if (id === "rvf") {
        var r = { product: val(f, "product"), name: val(f, "name"), rating: Number(val(f, "rating")), date: val(f, "date"), text: val(f, "text") }, re = {};
        if (!prod(r.product)) re.product = "Choose a product."; if (r.name.length < 2) re.name = "Enter the customer's name."; if (r.text.length < 5) re.text = "Enter the review."; if (!DAY.test(r.date)) re.date = "Choose a date.";
        if (Object.keys(re).length) { st.rerr = re; render(); toast("Please fix the highlighted fields."); return; } st.rerr = {}; draft.reviews.push(r); save(); render(); toast("Review added to your draft");
      } else if (id === "shf") {
        var lb = val(f, "label"), pr = int(val(f, "price")); if (!lb || pr === null) { toast("Enter a name and a price."); return; }
        draft.shipping.push({ id: "s" + (draft.shipping.length + 1) + Date.now().toString(36).slice(-3), label: lb.slice(0, 60), price: pr }); save(); render(); toast("Shipping option added to your draft");
      } else if (id === "of") { st.orderText = String(f.elements.order.value); st.orderRes = checkOrder(st.orderText, draft.products, draft.shipping, draft.coupons, C.maxQty); render(); }
    });
    window.addEventListener("hashchange", render); render();
  }
  if (document.body && document.body.getAttribute && document.body.getAttribute("data-page") === "admin") init();
})();
