# Keepsake Kart server (MongoDB)

The website is static, and MongoDB cannot be reached safely from a browser (MongoDB shut down its browser-friendly Atlas Data API on 30 September 2025). So the store needs this small server in between:

```
Customer's browser  ->  this server (Node.js)  ->  MongoDB Atlas
 (your GitHub site)      checks prices, stock,      stores products, orders,
                         login and owner rights     customers and stock
```

The server works out every price, shipping charge, coupon and stock check itself and ignores anything the browser says about money, so a customer cannot change what they pay. Stock is taken with a single atomic database update, so two people can never buy the last unit.

**Status:** the shop logic, login, owner area and security rules are covered by 31 automated tests (`npm test`) that run against an in-memory database. The MongoDB layer (`src/repo-mongo.js`) and the Twilio SMS sender could not be tested against real services from where this was written. Test them on a test cluster, with a test order, before real customers. **The website is not connected to this server yet** (see "What is next").

## What it does
| Area | Details |
|---|---|
| Store | `GET /api/store` gives products (hidden ones never), collections, shipping and approved reviews in the same shape as `assets/js/store-data.js`. Coupon codes are never sent. |
| Orders | `POST /api/quote` and `POST /api/orders` recalculate everything on the server, refuse coming-soon, hidden or out-of-stock items, enforce the per-product limit, take stock, and save the order. |
| Login | Mobile number plus one-time code by SMS. The code is stored only as a hash, expires after 5 minutes, allows 5 wrong tries, and is rate limited. First login creates the account, so the number is verified before it is used. |
| Customers | `GET /api/me`, `/api/me/orders`, and a wishlist saved on the server. |
| Reviews | `POST /api/reviews` saves a review as pending; it shows only after the owner approves it. |
| Owner | Numbers listed in `ADMIN_PHONES` get owner rights, checked on every request: products (Live, Out of stock, Coming soon, Hidden), settings (collections, brands, shipping, payments, limit), coupons, all orders and their status (cancelling puts stock back once), and review approval. |

## Set it up (steps for you)
1. **Create the database.** At mongodb.com/atlas create a free cluster (check the current free limits on MongoDB's site: at the time of writing 512 MB storage and about 100 operations per second, and idle free clusters can be paused). Pick a region near your customers.
2. **Create a database user** with a long random password and the **readWrite** role on the `keepsake` database only (not "Atlas admin"). Copy the connection string.
3. **Network access.** Atlas only accepts connections from addresses you allow. Use your host's fixed outbound address if it has one. If it does not, allowing all addresses (0.0.0.0/0) is the usual workaround; it is safe only with a strong password and the least-privilege user from step 2.
4. **Pick a host for this server** (any host that runs Node.js 22 or newer: for example Render, Railway or Fly.io; free plans change, so check whether the server sleeps when idle, which makes the first visit slow). Point it at the `server` folder, with start command `npm start` and install command `npm install`.
5. **Set the environment variables** in the host's settings (see `.env.example`): `NODE_ENV=production`, `MONGODB_URI`, `JWT_SECRET` (a random 32+ character string), `ALLOWED_ORIGINS` (your website address), `ADMIN_PHONES` (your mobile number), `TRUST_PROXY=1`, and the SMS settings. The server refuses to start in production if a required value is missing.
6. **Load your products once:** on your own computer, `cd server`, `npm install`, then `MONGODB_URI="..." node src/seed.js`. This copies `assets/js/store-data.js` into the database.
7. **Check it:** open `https://your-server-address/api/health` (it says `{"ok":true}`) and `/api/store`.

**Never send anyone your `MONGODB_URI`, `JWT_SECRET` or SMS keys, including me.** They give full access to your data. They belong only in the host's environment settings, never in this repository. (For the next step I need only the public address of the server.)

## SMS login codes
`OTP_PROVIDER=twilio` sends codes through Twilio's messaging API. In India, commercial SMS senders must follow TRAI's DLT registration rules, so use a provider that can register your sender name and message template (adding another provider is a small change in `src/providers.js`). `OTP_PROVIDER=dev` only prints codes in the server log and the server refuses it in production.

## Run it on your own computer
```
cd server && npm install && npm test          # tests
NODE_ENV=development node src/index.js        # temporary in-memory data on port 8787
```

## What is next
1. **Connect the website:** load the store and stock from the server, place orders through it (the server's order number and totals go into the WhatsApp message), log in with real SMS codes, show orders on any device, and let the admin panel save instantly for the owner. I need the server's public address (not any secret), and the website's content security policy will be updated to allow it.
2. Update the privacy policy, because orders and customer details will then be stored on your server.
3. Online payment (for example Razorpay) needs your payment-gateway account and a payment step on this server.
4. Order status emails or messages.
