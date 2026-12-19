import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { validSignature, relayTwiml } from "../lib/twilio.mjs";
import { forwardingSteps, telLink } from "../lib/forwarding.mjs";
import { maProfile } from "./helpers.mjs";

test("Twilio signature check", () => {
  const url = "https://x.example.com/voice/incoming";
  const params = { To: "+13305550100", From: "+12165550123", CallSid: "CA1" };
  const data = url + "CallSidCA1From+12165550123To+13305550100";
  const sig = crypto.createHmac("sha1", "tok").update(data).digest("base64");
  assert.equal(validSignature("tok", sig, url, params), true);
  assert.equal(validSignature("tok", sig, url, { ...params, From: "+1" }), false);
  assert.equal(validSignature("tok", undefined, url, params), false);
});

test("TwiML escapes the greeting and passes the business", () => {
  const xml = relayTwiml({ wsUrl: "wss://x/relay", actionUrl: "https://x/voice/after", business: maProfile() });
  assert.match(xml, /welcomeGreeting="Hi, thanks for calling M&amp;A Advanced Repair and Service, this is Tom/);
  assert.match(xml, /<Parameter name="businessId" value="ma-advanced-repair"\/>/);
});

test("forwarding codes", () => {
  const [vz, tmo] = forwardingSteps("+13305550100");
  assert.equal(vz.on, "*713305550100");
  assert.equal(tmo.on, "**61*13305550100**20#");
  assert.equal(telLink(tmo.off), "tel:%23%2361%23");
});
