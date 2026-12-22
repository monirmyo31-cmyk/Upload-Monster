import test from "node:test";
import assert from "node:assert/strict";
import { CallLog } from "../lib/calls.mjs";
import { numberPlace } from "../lib/geo.mjs";
import { TwilioPhone } from "../lib/twilio.mjs";
import { tempStore } from "./helpers.mjs";

const MA = "ma-advanced-repair", MAGDY = "+12162150863", LINE = "+12166077474", DESK_LINE = "+12165001514";
const TONY = "+12164137049", TEXAN = "+12105550123";
const inbound = (sid, at, from, extra = {}) => ({ sid, at, direction: "in", from, to: LINE, forwardedFrom: "", seconds: 60, status: "completed", ...extra });

async function setup(log) {
  const { store } = tempStore();
  store.saveProfile(MA, { ...store.getProfile(MA), aiNumber: LINE, ownerCell: MAGDY });
  store.saveProfile("usapre", { ...store.getProfile("usapre"), aiNumber: DESK_LINE });
  const phone = { callLog: async () => log };
  const calls = new CallLog({ store, deskId: "usapre", phone, now: () => new Date("2026-12-22T15:00:00Z") });
  await calls.refresh();
  return { store, calls, phone };
}

test("a number's place comes from its first six digits", () => {
  assert.equal(numberPlace("+12162290000"), "Cleveland, OH");
  assert.equal(numberPlace(TONY), "Cleveland, OH", "new prefix, but the whole area code is one city");
  assert.equal(numberPlace("+13300000000"), "Ohio");
  assert.equal(numberPlace("+18005550100"), "Toll-free number");
  assert.equal(numberPlace("anonymous"), "");
  assert.equal(numberPlace("+201001234567"), "");
});

test("counts customers, not our own lines, owners or ignored numbers", async () => {
  const { store, calls } = await setup([
    inbound("CA1", "2026-12-22T14:00:00.000Z", TONY, { forwardedFrom: MAGDY }), // Tue 9 AM, open
    inbound("CA2", "2026-12-22T03:00:00.000Z", TONY), // Mon 10 PM, closed
    inbound("CA3", "2026-12-21T15:00:00.000Z", TEXAN, { seconds: 30 }),
    inbound("CA4", "2026-12-21T15:05:00.000Z", MAGDY),
    inbound("CA5", "2026-12-21T15:06:00.000Z", LINE),
    inbound("CA6", "2026-12-21T15:07:00.000Z", "+266696687"),
    inbound("CA7", "2026-12-21T15:08:00.000Z", "+12167704944"),
    { ...inbound("CA8", "2026-12-21T15:09:00.000Z", LINE), direction: "out", to: MAGDY },
  ]);
  await store.update(MA, (r) => {
    r.calls.push({ id: "call_1", callSid: "CA1", from: TONY, startedAt: "2026-12-22T14:00:00.000Z", transcript: [], outcomes: [{ type: "message", id: "m1" }] });
    r.messages.push({ id: "m1", callId: "call_1", message: "Walk-in cooler is warm", urgent: true });
    r.contacts.push({ phone: TONY, name: "Tony", business: "Tony's Pizza", address: "1 Main St" });
  });
  await calls.setIgnored("(216) 770-4944", true);
  const v = calls.view({ days: 7 });
  assert.equal(v.total, 8);
  assert.equal(v.stats.calls, 4);
  assert.equal(v.stats.people, 2, "a hidden number can't be told apart, so it isn't a person");
  assert.equal(v.stats.repeat, 1);
  assert.equal(v.stats.leads, 1);
  assert.equal(v.stats.afterHours, 1);
  assert.deepEqual(v.stats.places, [{ label: "Cleveland, OH", count: 1 }, { label: "San Antonio, TX", count: 1 }]);
  assert.deepEqual(v.stats.dialed, [{ label: LINE, count: 3 }, { label: MAGDY, count: 1 }]);
  assert.equal(v.stats.byDay.length, 7);
  assert.deepEqual(v.stats.byDay.slice(-2), [{ label: "2026-12-21", count: 3 }, { label: "2026-12-22", count: 1 }], "days are Ohio days");
  assert.equal(v.stats.byHour[22], 1);
  const [first] = v.rows;
  assert.equal(first.business, "Tony's Pizza");
  assert.equal(first.about, "Walk-in cooler is warm");
  assert.equal(first.result, "message");
  assert.equal(v.rows.find((r) => r.id === "CA8").result, "outgoing");

  assert.equal(calls.view({ days: 1 }).stats.calls, 1);
  assert.equal(calls.view({ days: 1 }).stats.repeat, 1, "called before the period");
  assert.equal(calls.view({ line: "usapre" }).stats.calls, 0);
  await calls.setIgnored("+12167704944", false);
  assert.equal(calls.view({ days: 7 }).stats.calls, 5);
});

test("a failed update keeps the last good log and says so; new calls still show from our records", async () => {
  const { store, calls, phone } = await setup([inbound("CA1", "2026-12-22T14:00:00.000Z", TONY)]);
  const updatedAt = calls.updatedAt;
  phone.callLog = async () => { throw new Error("down"); };
  const error = console.error; console.error = () => {};
  await calls.refresh();
  console.error = error;
  await store.update(MA, (r) => { r.calls.push({ id: "c2", callSid: "CA2", from: TEXAN, startedAt: "2026-12-22T14:30:00.000Z", endedAt: "2026-12-22T14:31:05.000Z", transcript: [{ who: "caller", text: "Hello?" }], outcomes: [] }); });
  const v = calls.view({ days: 1 });
  assert.equal(v.updatedAt, updatedAt);
  assert.match(v.error, /Couldn't/);
  assert.deepEqual(v.rows.map((r) => [r.id, r.seconds, r.result]), [["CA2", 65, "talked"], ["CA1", 60, "unknown"]]);
});

test("conversations: one call, and all of them as text", async () => {
  const { store, calls } = await setup([inbound("CA1", "2026-12-22T14:00:00.000Z", TONY)]);
  await store.update(MA, (r) => { r.calls.push({ id: "c1", callSid: "CA1", from: TONY, startedAt: "2026-12-22T14:00:00.000Z", transcript: [{ who: "assistant", text: "Hi" }, { who: "caller", text: "My freezer is warm" }], outcomes: [] }); });
  assert.equal(calls.view().rows[0].conversation, true);
  assert.deepEqual(calls.conversation("CA1").at(-1), { who: "caller", text: "My freezer is warm" });
  assert.equal(calls.conversation("CA9"), null);
  assert.match(calls.exportText(), /9:00 AM\n\+12164137049, Cleveland, OH\nLine: M&A[^\n]*\n\nAssistant: Hi\nCaller: My freezer is warm$/);
});

test("reads every page of Twilio's call log", async () => {
  const c = (sid, extra) => ({ sid, start_time: "Tue, 22 Dec 2026 14:00:00 +0000", direction: "inbound", from: TONY, to: LINE, duration: "42", status: "completed", forwarded_from: null, ...extra });
  const pages = [
    { calls: [c("CA1", { forwarded_from: MAGDY }), c("CA2", { start_time: null })], next_page_uri: "/2010-04-01/Accounts/AC1/Calls.json?Page=1&PageToken=x" },
    { calls: [c("CA3", { direction: "outbound-api", forwarded_from: LINE })], next_page_uri: null },
  ];
  const urls = [];
  const phone = new TwilioPhone({ accountSid: "AC1", authToken: "t", fetch: async (u) => { urls.push(u); return { ok: true, json: async () => pages[urls.length - 1] }; } });
  const log = await phone.callLog();
  assert.deepEqual(log.map((x) => [x.sid, x.direction, x.seconds, x.forwardedFrom, x.at]), [
    ["CA1", "in", 42, MAGDY, "2026-12-22T14:00:00.000Z"], ["CA3", "out", 42, "", "2026-12-22T14:00:00.000Z"]]);
  assert.equal(urls[1], "https://api.twilio.com/2010-04-01/Accounts/AC1/Calls.json?Page=1&PageToken=x");
});
