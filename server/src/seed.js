"use strict";
/* Loads the products, collections, shipping and coupons from assets/js/store-data.js into MongoDB.
   Usage:  MONGODB_URI="..." node src/seed.js [path/to/store-data.js] */
const fs = require("fs"), path = require("path"), vm = require("vm");
const { loadConfig } = require("./config"); const { importStoreData } = require("./store");
async function main() {
  const cfg = loadConfig(); if (!cfg.mongoUri) { console.error("Set MONGODB_URI first."); process.exit(1); }
  const file = path.resolve(process.argv[2] || path.join(__dirname, "../../assets/js/store-data.js")), ctx = { window: {} }; ctx.window = ctx; vm.createContext(ctx); vm.runInContext(fs.readFileSync(file, "utf8"), ctx);
  const { MongoRepo } = require("./repo-mongo"); const repo = await MongoRepo.connect(cfg.mongoUri, cfg.dbName); await repo.ensureIndexes();
  console.log("Imported:", JSON.stringify(await importStoreData(repo, ctx.KK_DATA))); await repo.close();
}
main().catch((e) => { console.error(e.message); process.exit(1); });
