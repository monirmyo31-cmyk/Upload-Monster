import test from "node:test";
import assert from "node:assert/strict";
import { zonedToDate, localDate, isOpen, speakable } from "../lib/time.mjs";
import { openWindows, isWindowOpen } from "../lib/availability.mjs";
import { maProfile } from "./helpers.mjs";

const tz = "America/New_York";

test("wall clock to UTC, winter and summer", () => {
  assert.equal(zonedToDate("2026-12-18", "07:00", tz).toISOString(), "2026-12-18T12:00:00.000Z");
  assert.equal(zonedToDate("2026-07-01", "07:00", tz).toISOString(), "2026-07-01T11:00:00.000Z");
  assert.equal(localDate(new Date("2026-12-19T03:00:00Z"), tz), "2026-12-18");
});

test("open hours follow the profile", () => {
  const b = maProfile();
  assert.equal(isOpen(new Date("2026-12-18T15:00:00Z"), b), true);  // Fri 10 AM
  assert.equal(isOpen(new Date("2026-12-20T15:00:00Z"), b), false); // Sun
  assert.equal(isOpen(new Date("2026-12-19T18:00:00Z"), b), false); // Sat 1 PM, closes 12:30
});

test("speakable time", () => {
  assert.equal(speakable(new Date("2026-12-21T14:00:00Z"), tz), "Monday, December 21 at 9:00 AM");
});

test("windows skip Sunday, respect notice, closing time and bookings", () => {
  const b = maProfile();
  const now = new Date("2026-12-18T23:00:00Z"); // Fri 6 PM, closed
  const wins = openWindows(b, [], now, { limit: 20 });
  // Saturday 7-12:30 fits 7-9, 9-11 (11-1 would pass closing).
  assert.deepEqual(wins.slice(0, 2).map((w) => w.label), [
    "Saturday, December 19 at 7:00 AM to 9:00 AM",
    "Saturday, December 19 at 9:00 AM to 11:00 AM",
  ]);
  assert.match(wins[2].label, /^Monday, December 21 at 7:00 AM/);
  assert.ok(!wins.some((w) => w.label.startsWith("Sunday")));

  const booked = [{ windowStart: wins[0].start, status: "requested" }];
  assert.equal(isWindowOpen(b, booked, wins[0].start, now), false);
  assert.equal(isWindowOpen(b, [{ ...booked[0], status: "cancelled" }], wins[0].start, now), true);
  assert.equal(openWindows(b, booked, now)[0].start, wins[1].start);
});

test("preferred date and minimum notice", () => {
  const b = maProfile();
  const now = new Date("2026-12-21T13:30:00Z"); // Mon 8:30 AM
  const wins = openWindows(b, [], now);
  // 2 hours notice: 9 and 11... first window starting >= 10:30 is 11:00.
  assert.match(wins[0].label, /Monday, December 21 at 11:00 AM/);
  const wed = openWindows(b, [], now, { fromDate: "2026-12-23" });
  assert.match(wed[0].label, /^Wednesday, December 23 at 7:00 AM/);
});
