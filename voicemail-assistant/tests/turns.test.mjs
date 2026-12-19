import test from "node:test";
import assert from "node:assert/strict";
import { turnShape, holdMs } from "../lib/turns.mjs";

test("knows a finished thought from a breath", () => {
  assert.equal(turnShape("Can someone come out today?"), "complete");
  assert.equal(turnShape("My walk-in cooler is warm."), "complete");
  assert.equal(turnShape("My walk-in cooler is warm and"), "incomplete");
  assert.equal(turnShape("So the oven, um"), "incomplete");
  assert.equal(turnShape("I was wondering if,"), "incomplete");
  assert.equal(turnShape("yeah"), "unclear");
  assert.ok(holdMs("and the", "call") > holdMs("Okay thanks.", "call"));
  assert.ok(holdMs("um", "practice") >= 2000);
});
