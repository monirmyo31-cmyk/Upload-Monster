import test from "node:test";
import assert from "node:assert/strict";
import { PracticeCalls } from "../lib/practice.mjs";
import { tempStore, fakeClient, text, use } from "./helpers.mjs";

test("practice call books and messages without saving or texting", async () => {
  const { store } = tempStore();
  const business = store.getProfile("ma-advanced-repair");
  let offered;
  const client = fakeClient([
    [use("check_availability", { preferred_date: "" })],
    (p) => { offered = JSON.parse(p.messages.at(-1).content[0].content); return [use("book_appointment", { customer_name: "Test", callback_number: "1", company_name: "", service_address: "1 Test St", problem: "Cooler warm", window_start: offered[0].start, urgent: false })]; },
    [text("You're booked. Bye!"), use("end_call", {})],
    [text("")],
  ]);
  const pcs = new PracticeCalls({ store, client });
  const { id, greeting } = pcs.start(business);
  assert.match(greeting, /Magdy/);
  const r = await pcs.say(id, business.id, "Book me in please");
  assert.match(r.reply, /^You're booked\. Bye! This call was answered by an AI assistant/);
  assert.equal(r.ended, true);
  assert.match(r.wouldText[0], /^New booking/);
  const real = store.records(business.id);
  assert.equal(real.appointments.length, 0);
  assert.equal(real.calls.length, 0);
  assert.equal(await pcs.say(id, "someone-else", "hi"), null, "other businesses can't use it");
  assert.equal(pcs.end(id, business.id), true);
  assert.equal(await pcs.say(id, business.id, "hi"), null);
});
