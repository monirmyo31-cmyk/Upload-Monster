// Practice calls: the owner talks to their assistant from the app, no phone needed.
// Same assistant and tools as a real call, but nothing is saved and nobody is texted:
// bookings go into a scratch copy of the records that is thrown away afterwards.
import crypto from "node:crypto";
import { CallSession } from "./agent.mjs";

const IDLE_MS = 15 * 60000;

/** Reads the real records, writes to a private copy. */
class ScratchStore {
  constructor(store, businessId) {
    this.store = store;
    this.copy = structuredClone(store.records(businessId));
  }
  records() { return structuredClone(this.copy); }
  async update(_id, fn) { return fn(this.copy); }
}

export class PracticeCalls {
  constructor({ store, client, model, deskId }) {
    this.deskId = deskId; // the business that takes problem reports
    this.store = store;
    this.client = client;
    this.model = model;
    this.calls = new Map();
    setInterval(() => this.sweep(), 60000).unref();
  }

  /** callerId lets the owner pretend to be a saved customer, to hear how regulars are greeted. */
  start(business, callerId = "") {
    const id = crypto.randomBytes(8).toString("hex");
    const entry = { businessId: business.id, out: [], ended: false, seen: Date.now(), notes: [] };
    const support = business.id === this.deskId && {
      callerPrompt: () => "",
      openTicket: async () => ({ id: "practice", customerId: "practice" }),
    };
    entry.session = new CallSession({
      support: support || undefined,
      client: typeof this.client === "function" ? this.client() : this.client,
      model: this.model,
      store: new ScratchStore(this.store, business.id),
      business,
      call: { callSid: "practice-" + id, from: callerId || "+10000000000", callerName: "Practice call" },
      send: (m) => {
        if (m.type === "text") {
          entry.out.push(m.token);
          entry.onToken?.(m.token, m.last);
        }
        if (m.type === "end") entry.ended = true;
      },
      // Show what would have been texted instead of sending it.
      notify: async (_b, text) => { entry.notes.push(text); },
    });
    entry.session.turnMode = "none"; // the app already waits for the owner to finish talking
    this.calls.set(id, entry);
    return { id, greeting: entry.session.greeting, knownAs: entry.session.contact?.name || entry.session.contact?.business || "" };
  }

  get(id, businessId) {
    const e = this.calls.get(id);
    if (!e || e.businessId !== businessId) return null;
    e.seen = Date.now();
    return e;
  }

  /**
   * Caller says something; resolves with the assistant's full reply.
   * onSentence(text) gets each sentence as soon as it's written, so the app can start speaking.
   */
  async say(id, businessId, text, onSentence) {
    const e = this.get(id, businessId);
    if (!e) return null;
    e.out = [];
    e.notes = [];
    let buf = "";
    e.onToken = (tok, last) => {
      buf += tok;
      let m;
      while ((m = buf.match(/^([\s\S]*?[.!?])(\s+)/))) {
        if (m[1].trim()) onSentence?.(m[1].trim());
        buf = buf.slice(m[0].length);
      }
      if (last && buf.trim()) { onSentence?.(buf.trim()); buf = ""; }
    };
    await e.session.onPrompt(text);
    e.onToken = null;
    const willEnd = e.session.ending;
    return { reply: e.out.join("").trim(), ended: willEnd, wouldText: e.notes, failed: !!e.session.failed };
  }

  /** The owner pressed Stop while the assistant was still thinking or talking. */
  interrupt(id, businessId) {
    const e = this.get(id, businessId);
    if (e) e.session.onInterrupt("");
    return !!e;
  }

  end(id, businessId) {
    const e = this.get(id, businessId);
    if (!e) return false;
    if (e.session.current) e.session.current.abort();
    this.calls.delete(id);
    return true;
  }

  sweep() {
    const cutoff = Date.now() - IDLE_MS;
    for (const [id, e] of this.calls) if (e.seen < cutoff) this.end(id, e.businessId);
  }
}
