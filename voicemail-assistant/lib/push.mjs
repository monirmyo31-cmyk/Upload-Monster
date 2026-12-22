// Phone notifications for the owner app (Web Push). Free, no carrier approval:
// the owner taps "Turn on alerts" in the installed app once per phone.
//   <DATA_DIR>/vapid.json      this server's push keys, made on first run
//   <DATA_DIR>/<id>/push.json  the phones subscribed for each business
import fs from "node:fs";
import path from "node:path";
import webpush from "web-push";

export class Push {
  constructor({ dir, subject, store, sender = webpush }) {
    this.store = store;
    this.sender = sender;
    const file = path.join(dir, "vapid.json");
    if (!fs.existsSync(file)) {
      fs.writeFileSync(file, JSON.stringify(sender.generateVAPIDKeys()), { mode: 0o600 });
    }
    this.keys = JSON.parse(fs.readFileSync(file, "utf8"));
    this.subject = subject.startsWith("https://") ? subject : "mailto:alerts@example.com";
  }

  get publicKey() { return this.keys.publicKey; }

  file(id) { return path.join(this.store.bdir(id), "push.json"); }

  list(id) {
    try { return JSON.parse(fs.readFileSync(this.file(id), "utf8")); } catch { return []; }
  }

  save(id, subs) { fs.writeFileSync(this.file(id), JSON.stringify(subs, null, 2), { mode: 0o600 }); }

  add(id, sub, device = "") {
    if (!sub?.endpoint?.startsWith("https://") || !sub.keys?.p256dh || !sub.keys?.auth) throw new Error("Bad subscription");
    const subs = this.list(id).filter((s) => s.endpoint !== sub.endpoint);
    subs.push({ endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth }, device: String(device).slice(0, 80), addedAt: new Date().toISOString() });
    this.save(id, subs);
    return subs.length;
  }

  remove(id, endpoint) {
    const subs = this.list(id).filter((s) => s.endpoint !== endpoint);
    this.save(id, subs);
    return subs.length;
  }

  /** Sends to every phone of this business. Returns how many got it. Drops phones that unsubscribed. */
  async send(id, { title, body, urgent = false, tag }) {
    const subs = this.list(id);
    if (!subs.length) return 0;
    const payload = JSON.stringify({ title, body, urgent, tag: tag || `msg-${Date.now()}` });
    const opts = {
      TTL: 24 * 3600, urgency: "high",
      vapidDetails: { subject: this.subject, publicKey: this.keys.publicKey, privateKey: this.keys.privateKey },
    };
    let sent = 0;
    const gone = [];
    await Promise.all(subs.map(async (s) => {
      try { await this.sender.sendNotification(s, payload, opts); sent++; }
      catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) gone.push(s.endpoint);
        else console.error("[push]", e.statusCode || "", e.body || e.message);
      }
    }));
    if (gone.length) this.save(id, this.list(id).filter((s) => !gone.includes(s.endpoint)));
    return sent;
  }
}
