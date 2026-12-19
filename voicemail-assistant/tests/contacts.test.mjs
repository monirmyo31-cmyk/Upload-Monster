import test from "node:test";
import assert from "node:assert/strict";
import { upsertContact, findContact, greetingFor, splitContactName } from "../lib/contacts.mjs";
import { CallSession } from "../lib/agent.mjs";
import { PracticeCalls } from "../lib/practice.mjs";
import { tempStore, fakeClient, maProfile, text, use } from "./helpers.mjs";

test("phone contacts saved as a place become the business", () => {
  assert.deepEqual(splitContactName("Pizza shop 83 Madison"), { name: "", business: "Pizza shop 83 Madison" });
  assert.deepEqual(splitContactName("Tony Russo"), { name: "Tony Russo", business: "" });
  const rec = { contacts: [] };
  upsertContact(rec, { phone: "(216) 555-0123", name: "Pizza shop 83 Madison" }, "phone");
  upsertContact(rec, { phone: "216.555.0123", name: "Tony", address: "83 Madison Ave, Lakewood" }, "call");
  assert.equal(rec.contacts.length, 1);
  assert.deepEqual(findContact(rec, "+12165550123"), { ...rec.contacts[0] });
  const c = rec.contacts[0];
  assert.equal(c.business, "Pizza shop 83 Madison");
  assert.equal(c.name, "Tony");
  assert.equal(c.address, "83 Madison Ave, Lakewood");
  // Empty values never erase what we know.
  upsertContact(rec, { phone: "2165550123", name: "", address: "" }, "call");
  assert.equal(c.address, "83 Madison Ave, Lakewood");
});

test("known caller: greeted by name, told not to ask for saved details", async () => {
  const { store } = tempStore();
  await store.update("ma-advanced-repair", (r) => upsertContact(r, { phone: "+12165550123", name: "Tony", business: "Tony's Pizza", address: "83 Madison Ave" }, "app"));
  const client = fakeClient([[text("Hey Tony, sorry to hear that.")]]);
  const s = new CallSession({ client, store, business: store.getProfile("ma-advanced-repair"), send: () => {}, notify: async () => {}, call: { from: "+12165550123" } });
  s.turnMode = "none";
  assert.match(s.greeting, /^Hi Tony, you've reached M&A/);
  await s.onPrompt("My oven quit.");
  const callInfo = client.calls[0].system[1].text;
  assert.match(callInfo, /KNOWN CALLER/);
  assert.match(callInfo, /Business: Tony's Pizza/);
  assert.match(callInfo, /Address: 83 Madison Ave/);
  assert.match(callInfo, /Do NOT ask for anything listed above/);
});

test("new caller's details are saved during the call for next time", async () => {
  const { store } = tempStore();
  const client = fakeClient([
    [use("save_caller", { name: "Ann", business_name: "Ann's Cafe", address: "12 Elm St, Medina", notes: "" })],
    [text("Thanks Ann.")],
  ]);
  const s = new CallSession({ client, store, business: store.getProfile("ma-advanced-repair"), send: () => {}, notify: async () => {}, call: { from: "+13305550142" } });
  s.turnMode = "none";
  assert.match(client.calls.length === 0 && s.system[1].text, /not in the customer list yet/);
  await s.onPrompt("This is Ann from Ann's Cafe on Elm Street in Medina.");
  const c = findContact(store.records("ma-advanced-repair"), "+13305550142");
  assert.equal(c.business, "Ann's Cafe");
  assert.equal(c.source, "call");
  // Next call from the same number is recognized.
  const s2 = new CallSession({ client: fakeClient([]), store, business: store.getProfile("ma-advanced-repair"), send: () => {}, notify: async () => {}, call: { from: "330-555-0142" } });
  assert.match(s2.greeting, /^Hi Ann,/);
});

test("practice can call as a saved customer without changing the list", async () => {
  const { store } = tempStore();
  await store.update("ma-advanced-repair", (r) => upsertContact(r, { phone: "+12165550123", name: "Pizza shop 83 Madison" }, "phone"));
  const pcs = new PracticeCalls({ store, client: fakeClient([[use("save_caller", { name: "Tony", business_name: "", address: "", notes: "" })], [text("Thanks Tony.")]]) });
  const { id, greeting, knownAs } = pcs.start(store.getProfile("ma-advanced-repair"), "+12165550123");
  assert.equal(knownAs, "Pizza shop 83 Madison");
  assert.match(greeting, /^Hi, you've reached/, "no awkward 'Hi Pizza shop'");
  await pcs.say(id, "ma-advanced-repair", "It's Tony.");
  assert.equal(findContact(store.records("ma-advanced-repair"), "+12165550123").name, "", "practice didn't save");
});

test("greeting without a known caller is unchanged", () => {
  assert.equal(greetingFor(maProfile(), null), maProfile().greeting);
});
