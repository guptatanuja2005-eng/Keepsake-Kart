"use strict";
const { loadConfig } = require("./config"); const { createApp } = require("./app");
async function main() {
  const cfg = loadConfig();
  if (cfg.problems.length) { console.error("The server cannot start:\n - " + cfg.problems.join("\n - ")); process.exit(1); }
  let repo;
  if (cfg.mongoUri) { const { MongoRepo } = require("./repo-mongo"); repo = await MongoRepo.connect(cfg.mongoUri, cfg.dbName); await repo.ensureIndexes(); console.log("Connected to MongoDB database " + cfg.dbName); }
  else { const { MemoryRepo } = require("./repo-memory"); repo = new MemoryRepo(); console.warn("No MONGODB_URI: using temporary in-memory data (development only)."); }
  const app = createApp({ repo, cfg }), server = await app.listen(cfg.port);
  console.log("Keepsake Kart server listening on port " + cfg.port);
  const stop = async () => { server.close(); await repo.close(); process.exit(0); }; process.on("SIGTERM", stop); process.on("SIGINT", stop);
}
main().catch((e) => { console.error("Start-up failed:", e.message); process.exit(1); });
