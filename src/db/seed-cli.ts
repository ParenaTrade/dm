import "dotenv/config";
import { pool } from "./index";
import { runSeed } from "./seed";

runSeed()
  .then(() => console.log("Seed tamam (SEED_DEMO=" + (process.env.SEED_DEMO ?? "0") + ")"))
  .catch((error) => {
    console.error("Seed hatası:", error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
