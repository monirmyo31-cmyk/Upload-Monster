import test from "node:test";
import assert from "node:assert/strict";
import { businessPrompt, callPrompt } from "../lib/prompt.mjs";
import { greetingFor } from "../lib/contacts.mjs";
import { tempStore } from "./helpers.mjs";

test("usapre: a business without hours is never described as closed", () => {
  const b = tempStore().store.getProfile("usapre");
  const p = businessPrompt(b);
  assert.match(p, /Not set\. Don't quote any hours/);
  assert.doesNotMatch(p, /: closed/);
  assert.match(p, /You do not book appointments/);
  assert.match(p, /\$79 a month plus \$399/);
  assert.doesNotMatch(callPrompt(b, { from: "+12165550123" }), /business hours/);
  assert.match(greetingFor(b, { name: "Sam Lee" }), /^Hi Sam, you've reached Monir's phone/);
});
