import test from "node:test";
import assert from "node:assert/strict";
import { voiceProvider } from "../lib/voice.mjs";
import { relayTwiml } from "../lib/twilio.mjs";
import { PracticeCalls } from "../lib/practice.mjs";
import { maProfile, tempStore, fakeClient, text } from "./helpers.mjs";

test("Twilio is told who makes the voice", () => {
  const b = maProfile();
  assert.match(relayTwiml({ wsUrl: "wss://x", actionUrl: "https://x", business: b }), /ttsProvider="ElevenLabs" voice="dI86NuM8tNJHpz7JnltZ-flash_v2_5-1.2_0.5_0.75"/);
  assert.match(relayTwiml({ wsUrl: "wss://x", actionUrl: "https://x", business: b }), /turnDetection="true" turnMinSilence="400" speechTimeout="1500"/);
  assert.equal(voiceProvider("en-US-Chirp3-HD-Charon"), "Google");
  assert.equal(voiceProvider("Matthew-Neural"), "Amazon");
});

test("practice replies arrive sentence by sentence", async () => {
  const { store } = tempStore();
  const pcs = new PracticeCalls({ store, client: fakeClient([[text("Sure thing. What's going on with it? I can help.")]]) });
  const { id } = pcs.start(store.getProfile("ma-advanced-repair"));
  const got = [];
  await pcs.say(id, "ma-advanced-repair", "my cooler is warm", (s) => got.push(s));
  assert.deepEqual(got, ["Sure thing.", "What's going on with it?", "I can help."]);
});
