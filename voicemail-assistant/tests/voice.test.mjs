import test from "node:test";
import assert from "node:assert/strict";
import { parseVoice } from "../lib/voice.mjs";
import { relayTwiml } from "../lib/twilio.mjs";
import { PracticeCalls } from "../lib/practice.mjs";
import { maProfile, tempStore, fakeClient, text } from "./helpers.mjs";

test("voice string is shared by Twilio and practice calls", () => {
  const b = maProfile();
  assert.match(relayTwiml({ wsUrl: "wss://x", actionUrl: "https://x", business: b }), /ttsProvider="ElevenLabs" voice="dI86NuM8tNJHpz7JnltZ-flash_v2_5-1.2_0.5_0.75"/);
  assert.match(relayTwiml({ wsUrl: "wss://x", actionUrl: "https://x", business: b }), /turnDetection="true" turnMinSilence="500" speechTimeout="2000"/);
  assert.deepEqual(parseVoice(b.voice), { voiceId: "dI86NuM8tNJHpz7JnltZ", modelId: "eleven_flash_v2_5", settings: { speed: 1.2, stability: 0.5, similarity_boost: 0.75 } });
  assert.equal(parseVoice("XrExE9yKIg1WjnnlVkGX-1.1_0.6_0.8").settings.speed, 1.1);
});

test("practice replies arrive sentence by sentence", async () => {
  const { store } = tempStore();
  const pcs = new PracticeCalls({ store, client: fakeClient([[text("Sure thing. What's going on with it? I can help.")]]) });
  const { id } = pcs.start(store.getProfile("ma-advanced-repair"));
  const got = [];
  await pcs.say(id, "ma-advanced-repair", "my cooler is warm", (s) => got.push(s));
  assert.deepEqual(got, ["Sure thing.", "What's going on with it?", "I can help."]);
});
