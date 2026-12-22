import test from "node:test";
import assert from "node:assert/strict";
import { SupportDesk } from "../lib/support.mjs";
import { CallSession } from "../lib/agent.mjs";
import { PracticeCalls } from "../lib/practice.mjs";
import { TwilioPhone } from "../lib/twilio.mjs";
import { tempStore, fakeClient, text, use } from "./helpers.mjs";

const MA = "ma-advanced-repair", MAGDY = "+12162150863";
const done = (outcome) => use("finish", { outcome, customer_report: `customer: ${outcome}`, owner_report: `owner: ${outcome}` });
const greeting = (g) => use("change_setting", { field: "greeting", value_json: JSON.stringify(g), reason: "Wrong greeting" });

function setup(script, opts = {}) {
  const { store } = tempStore();
  store.saveProfile(MA, { ...store.getProfile(MA), aiNumber: "+12166077474" });
  const client = fakeClient(script);
  const practice = new PracticeCalls({ store, client, deskId: "usapre" });
  const line = { sid: "PN1", voiceUrl: "https://old.example/voice", connected: true };
  const phone = {
    line: async () => line, reconnect: async () => { line.connected = true; },
    calls: async () => [], texts: async () => [],
  };
  const desk = new SupportDesk({ store, practice, phone, client: () => client, deskId: "usapre", ...opts });
  const settle = async (id) => { await desk.chain; return desk.tickets().find((t) => t.id === id); };
  return { store, client, desk, line, settle };
}

test("reconnects a dead phone line, checks it, and reports to both", async () => {
  const sent = [];
  const { desk, line, settle, client } = setup([
    [use("check_system", {})], [use("reconnect_phone_line", {})],
    [done("fixed")], // refused: not checked yet
    [use("check_system", {})], [done("fixed")],
  ], { text: async (m) => { sent.push(m); return true; } });
  line.connected = false;
  const t = await settle((await desk.open({ via: "phone", from: MAGDY, callback: "+12165550000", problem: "Nobody answers my calls" })).id);
  assert.equal(t.status, "fixed");
  assert.equal(line.connected, true);
  assert.equal(client.calls[3].messages.at(-1).content[0].is_error, true);
  assert.equal(t.customerReport, "customer: fixed");
  assert.equal(t.ownerReport, "owner: fixed");
  assert.deepEqual(sent.map((m) => m.to), [MAGDY], "texts the cell on file, not the number they gave");
});

test("a change asked for by phone waits for approval", async () => {
  const { desk, store, settle } = setup([[greeting("Hi, new greeting.")], [done("fixed")]]);
  const before = store.getProfile(MA).greeting;
  let t = await settle((await desk.open({ via: "phone", from: MAGDY, problem: "Greeting is wrong" })).id);
  assert.equal(t.status, "needs_approval");
  assert.equal(store.getProfile(MA).greeting, before);
  await desk.act(t.id, "approve");
  assert.equal(store.getProfile(MA).greeting, "Hi, new greeting.");
  t = await desk.act(t.id, "undo");
  assert.equal(store.getProfile(MA).greeting, before);
  assert.equal(t.changes[0].state, "undone");
});

test("approval is refused if the setting changed in the meantime", async () => {
  const { desk, store, settle } = setup([[greeting("Tech")], [done("needs_owner")]]);
  const t = await settle((await desk.open({ via: "phone", from: MAGDY, problem: "x" })).id);
  store.saveProfile(MA, { ...store.getProfile(MA), greeting: "Magdy's own" });
  await assert.rejects(desk.act(t.id, "approve"), /changed by someone since/);
  assert.equal(store.getProfile(MA).greeting, "Magdy's own");
});

test("a signed-in customer's fix applies right away and is tested", async () => {
  const { desk, store, settle } = setup([
    [greeting("Hi, fixed greeting.")],
    [use("test_assistant", { caller_says: "Hello?" })],
    [text("How can I help?")], // the assistant, on the practice call
    [done("fixed")],
  ]);
  const t = await settle((await desk.open({ via: "app", customerId: MA, problem: "Greeting is wrong" })).id);
  assert.equal(t.status, "fixed");
  assert.equal(store.getProfile(MA).greeting, "Hi, fixed greeting.");
  assert.equal(store.records(MA).calls.length, 0, "the test call isn't saved");
  assert.deepEqual(Object.keys(desk.forCustomer(MA)[0]).sort(), ["createdAt", "customerReport", "id", "problem", "status"]);
});

test("a failed test call doesn't count as a check", async () => {
  const { desk, settle } = setup([
    [greeting("Hi, fixed greeting.")],
    [use("test_assistant", { caller_says: "Hello?" })],
    () => { throw new Error("overloaded"); },
    [done("fixed")], [done("needs_owner")],
  ]);
  const err = console.error; console.error = () => {};
  const t = await settle((await desk.open({ via: "app", customerId: MA, problem: "x" })).id);
  console.error = err;
  assert.equal(t.status, "needs_owner");
});

test("protected settings and bad values are refused", async () => {
  const { desk, store, settle } = setup([
    [use("change_setting", { field: "ownerCell", value_json: '"+15555555555"', reason: "x" }),
      use("change_setting", { field: "constructor", value_json: '"x"', reason: "x" }),
      use("change_setting", { field: "hours", value_json: '{"mon":[["17:00","09:00"]]}', reason: "x" })],
    [done("needs_owner")],
  ]);
  const before = store.getProfile(MA);
  await settle((await desk.open({ via: "app", customerId: MA, problem: "x" })).id);
  assert.deepEqual(store.getProfile(MA), before);
});

test("an unknown caller gets a ticket, but the technician doesn't run", async () => {
  const { desk, client, settle } = setup([]);
  const t = await settle((await desk.open({ via: "phone", from: "+13305551234", businessName: "M&A Advanced Repair", problem: "Change my hours" })).id);
  assert.equal(t.status, "needs_owner");
  assert.equal(t.customerId, "");
  assert.equal(client.calls.length, 0);
});

test("callers' words are only shown for a signed-in customer; daily limit holds", async () => {
  const { desk, store, client, settle } = setup([
    [use("read_recent_calls", {})], [done("explained")], [use("read_recent_calls", {})], [done("explained")],
  ], { maxPerCustomer: 2 });
  await store.update(MA, (r) => { r.calls.push({ id: "c", startedAt: "2026-12-21T00:00:00Z", outcomes: [], transcript: [{ who: "caller", text: "secret words" }] }); });
  await settle((await desk.open({ via: "phone", from: MAGDY, problem: "x" })).id);
  await settle((await desk.open({ via: "app", customerId: MA, problem: "x" })).id);
  assert.doesNotMatch(JSON.stringify(client.calls[1].messages), /secret words/);
  assert.match(JSON.stringify(client.calls[3].messages), /secret words/);
  const t = await settle((await desk.open({ via: "app", customerId: MA, problem: "x" })).id);
  assert.match(t.ownerReport, /daily limit/);
  assert.equal(client.calls.length, 4);
});

test("a technician that fails or is cut off hands over to a person", async () => {
  const { desk, settle } = setup([() => { throw new Error("overloaded"); }]);
  const err = console.error; console.error = () => {};
  const t = await settle((await desk.open({ via: "app", customerId: MA, problem: "x" })).id);
  console.error = err;
  assert.equal(t.status, "needs_owner");
  await desk.patch(t.id, { status: "working" });
  desk.resume();
  assert.match((await settle(t.id)).ownerReport, /restarted/);
});

test("on a call: the support number reports a problem, and a callback hears the update", async () => {
  const { store } = tempStore();
  const opened = [];
  const support = { openTicket: async (t) => { opened.push(t); return { id: "tkt_1", customerId: MA }; }, callerPrompt: () => "Update: all fixed" };
  const client = fakeClient([
    [use("report_problem", { caller_name: "Magdy", business_name: "M&A", callback_number: "2162150863", product: "Voicemail Assistant", problem: "Not answering", urgent: true })],
    [text("The technician is on it.")],
  ]);
  const call = { from: MAGDY };
  const s = new CallSession({ client, store, business: store.getProfile("usapre"), support, send() {}, notify: async () => {}, call });
  s.turnMode = "none";
  await s.onPrompt("My assistant isn't answering.");
  assert.equal(opened[0].from, MAGDY);
  assert.match(client.calls[0].system[0].text, /report_problem/);
  assert.match(client.calls[0].system[1].text, /all fixed/);
  // Every other business is unchanged.
  const other = new CallSession({ client, store, business: store.getProfile(MA), send() {}, notify: async () => {}, call });
  assert.ok(!other.tools.some((t) => t.name === "report_problem"));
  assert.doesNotMatch(other.system[0].text, /report_problem/);
});

test("Twilio line check and reconnect", async () => {
  const reqs = [];
  const p = new TwilioPhone({
    accountSid: "AC1", authToken: "t", webhook: "https://s/voice/incoming",
    fetch: async (url, o) => { reqs.push([o.method, url, String(o.body || "")]); return { ok: true, json: async () => ({ incoming_phone_numbers: [{ sid: "PN1", phone_number: "+12166077474", voice_url: "https://old/x", voice_method: "POST" }] }) }; },
  });
  const line = await p.line("+12166077474");
  assert.equal(line.connected, false);
  await p.reconnect(line.sid);
  assert.match(reqs[1][1], /IncomingPhoneNumbers\/PN1\.json$/);
  assert.match(reqs[1][2], /VoiceUrl=https%3A%2F%2Fs%2Fvoice%2Fincoming/);
});
