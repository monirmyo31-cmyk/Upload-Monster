import test from "node:test";
import assert from "node:assert/strict";
import { CallSession } from "../lib/agent.mjs";
import { tempStore, fakeClient, text, use } from "./helpers.mjs";

function session(script, now = new Date("2026-12-18T23:00:00Z")) {
  const { store } = tempStore();
  const business = store.getProfile("ma-advanced-repair");
  const sent = [], texts = [];
  const client = fakeClient(script);
  const s = new CallSession({
    client, store, business, now: () => now,
    send: (m) => sent.push(m), notify: async (_b, t) => { texts.push(t); },
    call: { callSid: "CA1", from: "+12165550123" },
  });
  s.turnMode = "none";
  return { s, store, sent, texts, client };
}

const spoken = (sent) => sent.filter((m) => m.type === "text").map((m) => m.token).join("");

test("takes an urgent message, texts the owner, saves the call", async () => {
  const { s, store, sent, texts, client } = session([
    [text("Got it. "), use("take_message", { caller_name: "Tony", callback_number: "216-555-0123", message: "Walk-in freezer at Tony's Pizza is warm", urgent: true })],
    [text("I've sent that to Magdy as urgent. He'll call you back shortly.")],
  ]);
  await s.onPrompt("Hi it's Tony from Tony's Pizza, my walk-in freezer is warm");
  assert.match(spoken(sent), /urgent/);
  assert.equal(sent.at(-1).last, true);
  assert.deepEqual(texts, ["URGENT Message from Tony (+12165550123): Walk-in freezer at Tony's Pizza is warm"]);

  // The business facts and the caller ID go to Claude; the prompt is cached.
  const first = client.calls[0];
  assert.match(first.system[0].text, /M&A Advanced Repair & Service/);
  assert.match(first.system[0].text, /walk-in coolers/);
  assert.deepEqual(first.system[0].cache_control, { type: "ephemeral" });
  assert.match(first.system[1].text, /Caller ID: \+12165550123/);
  assert.match(first.system[1].text, /outside business hours/);
  assert.equal(first.model, "claude-opus-5-5");
  // Second request carries the tool result after the assistant's tool call.
  const second = client.calls[1];
  assert.equal(second.messages.at(-1).content[0].type, "tool_result");

  const rec = await s.finish();
  const r = store.records("ma-advanced-repair");
  assert.equal(r.messages.length, 1);
  assert.equal(r.calls.length, 1);
  assert.equal(r.calls[0].transcript[1].text, "Hi it's Tony from Tony's Pizza, my walk-in freezer is warm");
  assert.equal(rec.outcomes[0].type, "message");
  assert.equal(texts.length, 1, "no extra missed-call text when a message was left");
});

test("books a window, refuses a double booking", async () => {
  let offered;
  const { s, store, texts } = session([
    [use("check_availability", { preferred_date: "" })],
    (p) => { offered = JSON.parse(p.messages.at(-1).content[0].content); return [text(`I have ${offered[0].label}.`)]; },
    (p) => [use("book_appointment", { customer_name: "Ann", callback_number: "+12165550123", company_name: "Ann's Cafe", service_address: "123 Main St, Medina", problem: "Ice machine not making ice", window_start: offered[0].start, urgent: false })],
    [text("You're booked. Magdy will confirm.")],
  ]);
  await s.onPrompt("Can someone look at my ice machine?");
  assert.equal(offered[0].label, "Saturday, December 19 at 7:00 AM to 9:00 AM");
  await s.onPrompt("Yes, Saturday morning works, 123 Main St in Medina");
  const appt = store.records("ma-advanced-repair").appointments[0];
  assert.equal(appt.status, "requested");
  assert.equal(appt.windowStart, "2026-12-19T12:00:00.000Z");
  assert.match(texts[0], /^New booking: Saturday, December 19 at 7:00 AM\. Ann \(Ann's Cafe\)/);

  // Same window again from another call is refused.
  const again = await s.runTool("book_appointment", { customer_name: "Bob", callback_number: "1", company_name: "", service_address: "x", problem: "y", window_start: offered[0].start, urgent: false });
  assert.match(again, /just taken/);
});

test("hang-up without a message texts the owner a missed call", async () => {
  const { s, texts } = session([]);
  await s.finish();
  assert.deepEqual(texts, ["Missed call from +12165550123, no message left."]);
});

test("end_call sends end after the goodbye", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { s, sent } = session([
    [text("Thanks for calling, bye!"), use("end_call", {})],
    [text("")],
  ]);
  await s.onPrompt("That's all, thanks");
  assert.ok(!sent.some((m) => m.type === "end"));
  t.mock.timers.tick(20000);
  assert.equal(sent.at(-1).type, "end");
  assert.match(spoken(sent), /bye! This call was answered by an AI assistant from MonirMyo dot com\./);
});

test("the sign-off ad follows the business setting", async () => {
  for (const [settings, expect] of [
    [{ promoEnabled: false }, null],
    [{ promoText: "Powered by Example dot com." }, /bye! Powered by Example dot com\.$/],
  ]) {
    const { store } = tempStore();
    const business = { ...store.getProfile("ma-advanced-repair"), ...settings };
    const client = fakeClient([[text("Thanks, bye!"), use("end_call", {})], [text("")]]);
    const sent = [];
    const s = new CallSession({ client, store, business, send: (m) => sent.push(m), notify: async () => {}, call: { from: "+12165550123" } });
    await s.onPrompt("That's all, thanks");
    if (expect) assert.match(spoken(sent).trim(), expect);
    else assert.equal(spoken(sent).trim(), "Thanks, bye!");
  }
});

test("a failing API call still answers the caller", async () => {
  const { s, sent } = session([() => { throw new Error("overloaded"); }]);
  const err = console.error; console.error = () => {};
  await s.onPrompt("hello?");
  console.error = err;
  assert.match(spoken(sent), /leave your name and number/);
});

test("waits out a breath and answers the whole thought once", async () => {
  const { store } = tempStore();
  const business = store.getProfile("ma-advanced-repair");
  const client = fakeClient([[text("Got it, the walk-in's warm. Want me to book a visit?")]]);
  const sent = [];
  const s = new CallSession({ client, store, business, send: (m) => sent.push(m), notify: async () => {}, call: { from: "+12165550123" } });
  const first = s.onPrompt("Yeah so my walk-in cooler is, um");   // sounds unfinished: hold
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(client.calls.length, 0, "didn't jump in during the pause");
  const second = s.onPrompt("it's not holding temperature.");
  await Promise.all([first, second]);
  assert.equal(client.calls.length, 1, "one reply for the whole thought");
  assert.equal(client.calls[0].messages.at(-1).content, "Yeah so my walk-in cooler is, um it's not holding temperature.");
});

test("the conversation is saved during the call, once, and marked ended after it", async () => {
  const { s, store } = session([[text("Sure, what's the address?")]]);
  await s.onPrompt("I need someone to look at my ice machine");
  await store.queue;
  const during = store.records("ma-advanced-repair").calls;
  assert.equal(during.length, 1);
  assert.equal(during[0].endedAt, undefined);
  assert.deepEqual(during[0].transcript.slice(1).map((t) => t.text), ["I need someone to look at my ice machine", "Sure, what's the address?"]);
  await s.finish();
  const after = store.records("ma-advanced-repair").calls;
  assert.equal(after.length, 1);
  assert.ok(after[0].endedAt);
});
