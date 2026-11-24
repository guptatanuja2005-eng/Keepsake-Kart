# Editing the Keepsake Kart store

No build step: edit, save, refresh. Products, collections, shipping, coupons and reviews are managed in the **admin panel**; everything else is in a few small files.

| File | What it holds |
|---|---|
| `assets/js/store-data.js` | Products, collections, brands, shipping options, coupons, reviews. Edited with the admin panel (or by hand). |
| `assets/js/config.js` | Contact details (WhatsApp, phone, email, Instagram, address, hours), UPI label, limits (`maxQty`, `lowStock`), login mode (`otpDemo`), `photos` switch |
| `assets/js/blog.js` | Blog posts |

## Admin panel (`admin.html`)
Open `admin.html` on your site (it is not linked anywhere; bookmark it). You can:
- **Products:** change price, stock number and status straight in the table; add, edit and delete products. Statuses: *Live* (on sale), *Out of stock*, *Coming soon* (no price or cart, with a Notify me button) and *Hidden* (not shown at all).
- **Collections and brands:** add, rename and describe collections; edit the brand list.
- **Coupons, reviews and shipping:** add and edit them.
- **Order check:** paste a WhatsApp order to recalculate it with your current prices, shipping and coupons, and spot altered totals or items that are out of stock.
- **Publish:** shows what you changed and downloads the new `store-data.js`.

**Important: changes are a draft in your browser until you publish them.** Download `store-data.js`, replace `assets/js/store-data.js` in your GitHub repository, commit and push. The live site updates within a minute or two. Pictures must be uploaded to the repository too (`assets/img/products/`). Only people who can push to the repository can change the live store, which is what keeps it safe. An admin that saves changes instantly for customers needs the backend (see `backend/README.md`).

## Pictures
- Each product can have up to 6 pictures; the first is the main picture. Cards slide through the pictures (automatically on the home page New Arrivals row, with arrows elsewhere). Today every product has 3: the main picture plus a front and a rear close-up cropped from it.
- Real photos: put them in `assets/img/` named `<product code>.jpg` and set `photos: true` in `config.js`. They then replace the illustrations. Until then product pages say the image is illustrative.
- New collections without banner pictures use a default picture. Banners are `assets/img/banners/<collection>.jpg` (1200 x 375) and `<collection>-tile.jpg` (600 x 450), named from the collection in lower case with dashes.
- The hero photo crops are `assets/img/banners/hero-1.jpg` to `hero-3.jpg` (keep 3:2). Check you have the right to use that photo.

## Stock
A stock number shows "Only N left" at or below `lowStock`, and stops orders above N. 0 shows as sold out; empty means unlimited. Stock does not fall by itself when an order arrives; update it after you confirm each order (or connect the backend).

## Coming Soon
A collection with no products, and any product with the *Coming soon* status, appears under "Coming Soon" on the Collections and home pages with a **Notify me** button that opens the About page contact form with a message filled in.

## Accounts, login and wishlist
- A customer creates an account with name, email and mobile number, and logs in later with the mobile number and a one-time code (OTP).
- **The OTP is a demo.** No SMS service is connected, so with `otpDemo: true` the code is shown on screen and proves nothing about who is typing. Real SMS codes need a backend. Setting `otpDemo: false` turns login off, so customers who log out could not log in again; leave it on until SMS is connected.
- Accounts, order history and wishlists are saved in the visitor's own browser, one wishlist per account. Logged-out visitors who tap the heart get a login popup, and the Wishlist page shows cars only to a logged-in customer.

## Contact, checkout and search
- There is no Contact page: the About page holds the contact form and all contact details you fill in in `config.js` (anything empty is not shown).
- Required fields have a red star; Place order turns yellow when both boxes are ticked. After ordering, the order and delivery details open in WhatsApp to the store, and the customer can send a copy to their own WhatsApp.
- Search matches names, brands and collections, ignoring capitals, spaces and punctuation.

## Legal pages and sharing
`privacy.html` and `terms.html` are plain-language templates describing how this site works, not legal advice. Please read them, change anything that does not match your store, and consider a legal review. `assets/img/share.png` is the preview shown when links are shared; its address in each page assumes the GitHub Pages address.

## Security
See `SECURITY.md`. If you add an outside service (analytics, chat, fonts), tell me first so the content security policy can be updated, otherwise the browser will block it.
