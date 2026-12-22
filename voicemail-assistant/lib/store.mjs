// File-based storage: one folder per business under DATA_DIR.
//   <id>/profile.json   what the assistant knows (editable in the app)
//   <id>/records.json   calls, messages and appointments
//   <id>/key.txt        the owner's sign-in key for the app
// Simple on purpose: one business owner's volume fits easily. Swap for a
// database when there are many businesses.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export class Store {
  constructor(dataDir, seedDir) {
    this.dir = dataDir;
    fs.mkdirSync(dataDir, { recursive: true });
    if (seedDir) this.seed(seedDir);
    this.queue = Promise.resolve();
  }

  /** Copy any business profile from seedDir that doesn't exist yet. */
  seed(seedDir) {
    if (!fs.existsSync(seedDir)) return;
    for (const f of fs.readdirSync(seedDir)) {
      if (!f.endsWith(".json")) continue;
      const profile = JSON.parse(fs.readFileSync(path.join(seedDir, f), "utf8"));
      if (!this.hasBusiness(profile.id)) this.createBusiness(profile);
    }
  }

  bdir(id) {
    if (!/^[a-z0-9-]+$/.test(id)) throw new Error("bad business id");
    return path.join(this.dir, id);
  }

  hasBusiness(id) {
    return fs.existsSync(path.join(this.bdir(id), "profile.json"));
  }

  /** Creates a business and returns its new app key. */
  createBusiness(profile) {
    const d = this.bdir(profile.id);
    fs.mkdirSync(d, { recursive: true });
    this.writeJson(path.join(d, "profile.json"), profile);
    this.writeJson(path.join(d, "records.json"), { calls: [], messages: [], appointments: [], contacts: [] });
    const key = crypto.randomBytes(9).toString("base64url");
    fs.writeFileSync(path.join(d, "key.txt"), key + "\n", { mode: 0o600 });
    console.log(`[store] created business "${profile.id}". App key: ${key}`);
    return key;
  }

  listBusinesses() {
    return fs.readdirSync(this.dir)
      .filter((id) => /^[a-z0-9-]+$/.test(id) && this.hasBusiness(id))
      .map((id) => this.getProfile(id));
  }

  getProfile(id) {
    return JSON.parse(fs.readFileSync(path.join(this.bdir(id), "profile.json"), "utf8"));
  }

  saveProfile(id, profile) {
    this.writeJson(path.join(this.bdir(id), "profile.json"), { ...profile, id });
  }

  /** Finds the business whose AI phone number received the call. */
  findByNumber(number) {
    const n = normalize(number);
    return this.listBusinesses().find((b) => normalize(b.aiNumber) === n) || null;
  }

  checkKey(id, key) {
    try {
      const real = fs.readFileSync(path.join(this.bdir(id), "key.txt"), "utf8").trim();
      const a = Buffer.from(real), b = Buffer.from(String(key || ""));
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    } catch {
      return false;
    }
  }

  records(id) {
    const rec = JSON.parse(fs.readFileSync(path.join(this.bdir(id), "records.json"), "utf8"));
    rec.contacts ||= [];
    rec.tickets ||= [];
    return rec;
  }

  /** Serialised read-modify-write of a business's records. */
  update(id, fn) {
    const run = this.queue.then(() => {
      const file = path.join(this.bdir(id), "records.json");
      const rec = JSON.parse(fs.readFileSync(file, "utf8"));
      rec.contacts ||= [];
      rec.tickets ||= [];
      const result = fn(rec);
      this.writeJson(file, rec);
      return result;
    });
    this.queue = run.catch(() => {});
    return run;
  }

  writeJson(file, data) {
    const tmp = file + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, file);
  }
}

export function normalize(num) {
  const d = String(num || "").replace(/\D/g, "");
  if (!d) return "";
  return d.length === 10 ? "+1" + d : "+" + d;
}

export function newId(prefix) {
  return `${prefix}_${Date.now().toString(36)}${crypto.randomBytes(3).toString("hex")}`;
}
