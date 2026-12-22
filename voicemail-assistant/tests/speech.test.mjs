import test from "node:test";
import assert from "node:assert/strict";
import { SpeechClips, OwnVoice } from "../lib/speech.mjs";
import { relayTwiml } from "../lib/twilio.mjs";

const business = { id: "x", ownVoice: "monir1", voice: "abc-flash_v2_5-1.2_0.5_0.75", greeting: "Hi." };
function setup(reply = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) })) {
  const asked = [], out = [];
  const clips = new SpeechClips({ apiKey: "k", baseUrl: "https://s", fetch: async (url, o) => { const b = JSON.parse(o.body); asked.push(b); assert.match(url, /\/monir1\?/); return reply(b); } });
  return { clips, asked, out, v: new OwnVoice({ clips, business, send: (m) => out.push(m) }) };
}

test("speaks sentence by sentence, in order, then hangs up", async () => {
  // The first sentence takes longest to make, and still plays first.
  const { clips, asked, out, v } = setup(async (b) => { await new Promise((r) => setTimeout(r, b.text.startsWith("Got") ? 40 : 1)); return { ok: true, arrayBuffer: async () => new TextEncoder().encode(b.text).buffer }; });
  for (const token of ["Got", " it. What", " happened?", " Tell me"]) v.send({ type: "text", token, last: false });
  v.send({ type: "text", token: "", last: true });
  v.send({ type: "end" });
  await v.queue;
  assert.deepEqual(asked.map((a) => a.text), ["Got it.", "What happened?", "Tell me"]);
  assert.equal(asked[0].voice_settings.speed, 1.2);
  const said = out.slice(0, 3).map((m) => clips.get(m.source.match(/speech\/(.+)\.mp3/)[1]).toString());
  assert.deepEqual(said, ["Got it.", "What happened?", "Tell me"]);
  assert.equal(out[3].type, "end");
});

test("drops what's left when the caller talks", async () => {
  const { out, v } = setup();
  v.send({ type: "text", token: "One. Two. Thr", last: false });
  v.interrupt();
  v.send({ type: "text", token: "New.", last: true });
  await v.queue;
  assert.equal(out.length, 1);
});

test("falls back to Twilio's voice when ElevenLabs fails", async () => {
  const { out, v } = setup(async () => ({ ok: false, status: 401 }));
  const err = console.error; console.error = () => {};
  v.send({ type: "text", token: "Hello there.", last: true });
  await v.queue;
  console.error = err;
  assert.deepEqual(out, [{ type: "text", token: "Hello there.", last: true }]);
});

test("own voice needs both a key and a voice, and we play the greeting", () => {
  assert.equal(setup().clips.available({}), false);
  assert.equal(new SpeechClips({ baseUrl: "" }).available(business), false);
  assert.doesNotMatch(relayTwiml({ wsUrl: "wss://s", actionUrl: "a", business, greeting: null }), /welcomeGreeting/);
  assert.match(relayTwiml({ wsUrl: "wss://s", actionUrl: "a", business }), /welcomeGreeting="Hi\."/);
});
