// Prints each business's app sign-in key: node scripts/show-key.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const dir = process.env.DATA_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data");
for (const id of fs.readdirSync(dir)) {
  const f = path.join(dir, id, "key.txt");
  if (fs.existsSync(f)) console.log(`${id}: ${fs.readFileSync(f, "utf8").trim()}`);
}
