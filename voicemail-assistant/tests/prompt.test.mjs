import test from "node:test";
import assert from "node:assert/strict";
import { businessPrompt } from "../lib/prompt.mjs";
import { maProfile } from "./helpers.mjs";

test("assistant is Tom and sells", () => {
  const b = maProfile();
  const p = businessPrompt(b);
  assert.match(b.greeting, /this is Tom/);
  assert.match(p, /^You are Tom, the phone assistant for M&A/);
  assert.match(p, /# Selling/);
  assert.match(p, /When they say: How much does it cost\?/);
  assert.match(p, /Never say the same sentence twice/);
  assert.match(p, /keep the momentum and close/);
  assert.match(p, /Price: Magdy doesn't quote prices/);
});

test("a business without a sales playbook still works", () => {
  const b = { ...maProfile(), assistantName: "", sales: undefined, pricing: "" };
  const p = businessPrompt(b);
  assert.match(p, /^You are the phone assistant for/);
  assert.doesNotMatch(p, /# Selling/);
});
