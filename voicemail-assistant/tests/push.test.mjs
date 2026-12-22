import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Store } from "../lib/store.mjs";
import { Push } from "../lib/push.mjs";

function setup(sendNotification) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "push-"));
  const store = new Store(dir);
  store.createBusiness({ id: "acme", businessName: "Acme" });
  const sent = [];
  const sender = {
    generateVAPIDKeys: () => ({ publicKey: "pub", privateKey: "priv" }),
    sendNotification: async (sub, payload, opts) => { sent.push({ sub, payload: JSON.parse(payload), opts }); return sendNotification?.(sub); },
  };
  return { dir, store, sent, push: new Push({ dir, subject: "https://x.test", store, sender }) };
}
const sub = (n) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${n}`, keys: { p256dh: "p", auth: "a" } });

test("keys are made once and kept", () => {
  const { dir, store, push } = setup();
  assert.equal(push.publicKey, "pub");
  const again = new Push({ dir, subject: "https://x.test", store, sender: { generateVAPIDKeys: () => { throw new Error("should not regenerate"); } } });
  assert.equal(again.publicKey, "pub");
});

test("sends to every subscribed phone, once per endpoint", async () => {
  const { push, sent } = setup();
  push.add("acme", sub(1));
  push.add("acme", sub(1));
  push.add("acme", sub(2));
  assert.equal(push.list("acme").length, 2);
  const n = await push.send("acme", { title: "URGENT: Acme", body: "Fryer down", urgent: true });
  assert.equal(n, 2);
  assert.equal(sent[0].payload.body, "Fryer down");
  assert.equal(sent[0].payload.urgent, true);
  assert.equal(sent[0].opts.urgency, "high");
});

test("drops phones that unsubscribed", async () => {
  const { push } = setup((s) => { if (s.endpoint.endsWith("/2")) throw Object.assign(new Error("gone"), { statusCode: 410 }); });
  push.add("acme", sub(1));
  push.add("acme", sub(2));
  assert.equal(await push.send("acme", { title: "t", body: "b" }), 1);
  assert.deepEqual(push.list("acme").map((s) => s.endpoint), [sub(1).endpoint]);
});

test("rejects junk subscriptions and does nothing with no phones", async () => {
  const { push, sent } = setup();
  assert.throws(() => push.add("acme", { endpoint: "http://evil" }));
  assert.equal(await push.send("acme", { title: "t", body: "b" }), 0);
  assert.equal(sent.length, 0);
});
