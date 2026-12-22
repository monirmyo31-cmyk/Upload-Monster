import { test } from "node:test";
import assert from "node:assert/strict";
import { shouldCallOwner } from "../lib/alerts.mjs";
import { alertTwiml, spokenNumbers } from "../lib/twilio.mjs";

const b = { callAlerts: true, ownerCell: "+12162150863", aiNumber: "+12166077474", timezone: "America/New_York" };
const at = (iso) => new Date(iso);

test("urgent messages call any time", () => {
  assert.equal(shouldCallOwner(b, "URGENT Message from Isabelle: fryer down", at("2026-12-22T07:00:00Z")), true); // 2 AM Ohio
});
test("every message calls any hour by default", () => {
  assert.equal(shouldCallOwner(b, "Message from Bob: call me", at("2026-12-22T03:00:00Z")), true); // 10 PM
  assert.equal(shouldCallOwner(b, "New booking: Tue 9 AM", at("2026-12-22T08:00:00Z")), true); // 3 AM
});
test("with quiet hours, non-urgent ones call only 7 AM to 9 PM", () => {
  const q = { ...b, callAlertsQuiet: true };
  assert.equal(shouldCallOwner(q, "Message from Bob: call me", at("2026-12-22T15:00:00Z")), true); // 10 AM
  assert.equal(shouldCallOwner(q, "Message from Bob: call me", at("2026-12-22T03:00:00Z")), false); // 10 PM
  assert.equal(shouldCallOwner(q, "URGENT Message from Bob", at("2026-12-22T03:00:00Z")), true);
});
test("no call for hang-ups, when off, or without numbers", () => {
  const noon = at("2026-12-22T17:00:00Z");
  assert.equal(shouldCallOwner(b, "Missed call from +12165550000, no message left.", noon), false);
  assert.equal(shouldCallOwner({ ...b, callAlerts: false }, "URGENT x", noon), false);
  assert.equal(shouldCallOwner({ ...b, callAlerts: undefined }, "URGENT x", noon), false);
  assert.equal(shouldCallOwner({ ...b, ownerCell: "" }, "URGENT x", noon), false);
});
test("alert call reads numbers digit by digit and escapes text", () => {
  assert.equal(spokenNumbers("call +12164137049 now"), "call 2 1 6, 4 1 3, 7 0 4 9 now");
  const x = alertTwiml("Hi.", "Message from Al & Co (+12164137049)");
  assert.match(x, /Al &amp; Co \(2 1 6, 4 1 3, 7 0 4 9\)/);
  assert.match(x, /<Hangup\/><\/Response>$/);
});
