// The Calls tab: every call on every line, for whoever runs the service (the support desk business).
// Twilio's call log says who rang which number and for how long. It's fetched once an hour.
// Our own records add who the caller is and what came of the call.
import { normalize } from "./store.mjs";
import { numberPlace } from "./geo.mjs";
import { isOpen, localDate, addDays } from "./time.mjs";

const HOUR_MS = 3600_000;
const real = (phone) => /^\+1\d{10}$/.test(phone) || (/^\+\d{8,15}$/.test(phone) && phone !== "+266696687"); // 266696687 spells ANONYMOUS

export class CallLog {
  /**
   * @param o.store   Store
   * @param o.deskId  the only business that may see this
   * @param o.phone   TwilioPhone, or null when Twilio isn't set up
   */
  constructor(o) {
    Object.assign(this, { now: () => new Date() }, o);
    this.log = [];
    this.updatedAt = null;
    this.triedAt = 0;
    this.error = "";
  }

  /** Fetches now and then every hour. */
  start() {
    this.refresh();
    this.timer = setInterval(() => this.refresh(), HOUR_MS);
    this.timer.unref();
  }

  /** Two callers at once share one fetch. A failed fetch keeps the last good log. */
  refresh() {
    return (this.running ||= this.fetchLog().finally(() => { this.running = null; }));
  }

  async fetchLog() {
    if (!this.phone) { this.error = "The phone company isn't connected on this server."; return; }
    this.triedAt = this.now().getTime();
    try {
      this.log = await this.phone.callLog();
      this.updatedAt = this.now().toISOString();
      this.error = "";
    } catch (e) {
      console.error("[calls] refresh failed:", e.message);
      this.error = "Couldn't get the latest calls from the phone company. It tries again every hour.";
    }
  }

  /** The "Update now" button: at most once a minute. */
  async refreshNow() {
    if (this.now().getTime() - this.triedAt >= 60_000) await this.refresh();
  }

  setIgnored(phone, ignore) {
    const n = normalize(phone);
    if (!real(n)) throw new Error("That isn't a phone number");
    return this.store.update(this.deskId, (r) => {
      r.ignoredCallers = (r.ignoredCallers || []).filter((p) => p !== n);
      if (ignore) r.ignoredCallers.push(n);
    });
  }

  /** Every call, newest first. */
  rows() {
    const businesses = this.store.listBusinesses();
    const byNumber = new Map(businesses.filter((b) => b.aiNumber).map((b) => [normalize(b.aiNumber), b]));
    // Our own lines and the owners' cells are never customers.
    const ours = new Set(businesses.flatMap((b) => [b.aiNumber, b.ownerCell]).map(normalize).filter(Boolean));
    const ignored = new Set(this.store.records(this.deskId).ignoredCallers || []);
    const records = new Map(businesses.map((b) => [b.id, this.store.records(b.id)]));
    const saved = new Map();
    for (const [id, r] of records) for (const c of r.calls) if (c.callSid) saved.set(c.callSid, { id, call: c });

    const rows = [];
    const add = (c, b, call) => {
      const caller = normalize(c.direction === "out" ? c.to : c.from);
      const known = real(caller);
      const rec = b && records.get(b.id);
      const contact = known && rec?.contacts.find((x) => normalize(x.phone) === caller);
      const row = {
        id: c.sid, at: c.at, direction: c.direction, seconds: c.seconds, status: c.status,
        line: b?.id || "", dialed: normalize(c.to), forwardedFrom: normalize(c.forwardedFrom),
        phone: known ? caller : "", name: contact?.name || "", business: contact?.business || "", address: contact?.address || "",
        place: known ? numberPlace(caller) : "",
        conversation: !!call?.transcript?.some((t) => t.who === "caller"),
        internal: ours.has(caller), ignored: ignored.has(caller),
        afterHours: !!b && Object.values(b.hours || {}).some((h) => h.length) && !isOpen(new Date(c.at), b),
        ...(c.direction === "in" ? outcome(call, rec) : { result: "outgoing", about: "", urgent: false }),
      };
      row.counted = row.direction === "in" && !row.internal && !row.ignored;
      rows.push(row);
    };
    const seen = new Set();
    for (const c of this.log) {
      seen.add(c.sid);
      const s = saved.get(c.sid);
      const b = s ? businesses.find((x) => x.id === s.id) : byNumber.get(normalize(c.direction === "out" ? c.from : c.to));
      add(c, b, s?.call);
    }
    // Calls that ended after the last hourly fetch are already in our own records.
    for (const [sid, { id, call }] of saved) {
      if (seen.has(sid)) continue;
      const b = businesses.find((x) => x.id === id);
      add({
        sid, at: call.startedAt, direction: "in", from: call.from, to: b.aiNumber, forwardedFrom: "", status: "completed",
        seconds: Math.max(0, Math.round((new Date(call.endedAt || call.startedAt) - new Date(call.startedAt)) / 1000)),
      }, b, call);
    }
    return rows.sort((a, b) => b.at.localeCompare(a.at));
  }

  /** The words of one call, by its row ID. Null if we have none. */
  conversation(sid) {
    for (const b of this.store.listBusinesses()) {
      const call = this.store.records(b.id).calls.find((c) => c.callSid === sid);
      if (call) return (call.transcript || []).map(({ who, text }) => ({ who, text }));
    }
    return null;
  }

  /** Every saved conversation as plain text, newest first, for a copy to keep somewhere else. */
  exportText() {
    const tz = this.store.getProfile(this.deskId).timezone;
    const when = new Intl.DateTimeFormat("en-US", { timeZone: tz, dateStyle: "full", timeStyle: "short" });
    return this.rows().filter((r) => r.conversation).map((r) => [
      when.format(new Date(r.at)),
      [r.business, r.name, r.phone || "Hidden number", r.place].filter(Boolean).join(", "),
      `Line: ${this.store.getProfile(r.line).businessName}`, "",
      ...this.conversation(r.id).map((t) => `${t.who === "caller" ? "Caller" : "Assistant"}: ${t.text}`),
    ].join("\n")).join(`\n\n${"-".repeat(40)}\n\n`);
  }

  /** What the Calls tab shows. `line` is a business ID or "" for all, `days` is 0 for all time. */
  view({ line = "", days = 0 } = {}) {
    const businesses = this.store.listBusinesses().filter((b) => b.aiNumber);
    const tz = this.store.getProfile(this.deskId).timezone;
    const onLine = this.rows().filter((r) => !line || r.line === line);
    const today = localDate(this.now(), tz);
    const from = days ? addDays(today, 1 - days) : "";
    const rows = onLine.filter((r) => localDate(new Date(r.at), tz) >= from);
    return {
      updatedAt: this.updatedAt, nextAt: this.triedAt ? new Date(this.triedAt + HOUR_MS).toISOString() : null, error: this.error,
      timezone: tz,
      lines: businesses.map((b) => ({ id: b.id, name: b.businessName, number: normalize(b.aiNumber) })),
      stats: summarize(rows, onLine, { tz, today, from }),
      total: rows.length, rows: rows.slice(0, 200),
    };
  }
}

/** What came of a call, from what the assistant saved during it. */
function outcome(call, rec) {
  if (!call) return { result: "unknown", about: "", urgent: false };
  const booked = rec.appointments.find((a) => a.callId === call.id);
  if (booked) return { result: "booking", about: booked.problem || "", urgent: !!booked.urgent };
  const message = rec.messages.find((m) => m.callId === call.id);
  if (message) return { result: "message", about: message.message || "", urgent: !!message.urgent };
  if (call.outcomes?.some((o) => o.type === "ticket")) return { result: "ticket", about: "Reported a problem to support", urgent: false };
  const said = (call.transcript || []).filter((t) => t.who === "caller").map((t) => t.text).join(" ");
  return { result: said ? "talked" : "none", about: said.slice(0, 200), urgent: false };
}

const LEADS = ["booking", "message"];
const tally = (list) => {
  const m = new Map();
  for (const k of list) m.set(k, (m.get(k) || 0) + 1);
  return [...m].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
};

/** Marketing numbers for a period. `all` has earlier calls too, to tell new callers from returning ones. */
export function summarize(rows, all, { tz, today, from }) {
  const calls = rows.filter((r) => r.counted);
  const times = tally(all.filter((r) => r.counted && r.phone).map((r) => r.phone));
  const total = new Map(times.map((t) => [t.label, t.count]));
  const people = new Map();
  for (const r of calls) if (r.phone && !people.has(r.phone)) people.set(r.phone, r);
  const hour = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", hour: "2-digit" });

  // One entry per day, quiet days included.
  const perDay = new Map(tally(calls.map((r) => localDate(new Date(r.at), tz))).map((d) => [d.label, d.count]));
  const first = from || [...perDay.keys()].sort()[0] || today;
  const byDay = [];
  for (let d = first; d <= today; d = addDays(d, 1)) byDay.push({ label: d, count: perDay.get(d) || 0 });

  const byHour = Array(24).fill(0);
  for (const r of calls) byHour[+hour.format(new Date(r.at))]++;
  return {
    calls: calls.length,
    people: people.size,
    repeat: [...people.keys()].filter((p) => total.get(p) > 1).length,
    leads: calls.filter((r) => LEADS.includes(r.result)).length,
    bookings: calls.filter((r) => r.result === "booking").length,
    afterHours: calls.filter((r) => r.afterHours).length,
    averageSeconds: calls.length ? Math.round(calls.reduce((s, r) => s + r.seconds, 0) / calls.length) : 0,
    byDay, byHour,
    // People, not calls, so one person calling ten times doesn't make their town look big.
    places: tally([...people.values()].map((r) => r.place || "Unknown")),
    dialed: tally(calls.map((r) => r.forwardedFrom || r.dialed)),
  };
}
