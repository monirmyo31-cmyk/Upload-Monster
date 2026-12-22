// The support desk: complaints from customers (the businesses using this service) become
// tickets, the AI technician works on them, and the desk owner sees and approves the rest.
// Tickets live in the desk business's own records.
import { newId, normalize } from "./store.mjs";
import { FIXABLE, getSetting, withSetting } from "./profile.mjs";
import { runTechnician } from "./technician.mjs";

const DAY_MS = 24 * 3600_000;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export class SupportDesk {
  /**
   * @param o.deskId    business that runs support (gets the complaints)
   * @param o.client    () => Anthropic client
   * @param o.phone     TwilioPhone, or null when Twilio isn't set up
   * @param o.practice  PracticeCalls, for test calls that save nothing
   * @param o.text      async ({ to, body }) => boolean, or null when texting reports is off
   * @param o.alert     async (deskId, { title, body }) => void, a phone notification to the desk's app
   * @param o.enabled   false: complaints are saved, but the technician doesn't run
   */
  constructor(o) {
    Object.assign(this, { enabled: true, maxPerDay: 10, maxPerCustomer: 3, now: () => new Date() }, o);
    this.chain = Promise.resolve();
  }

  get active() { return this.store.hasBusiness(this.deskId); }
  isDesk(id) { return id === this.deskId && this.active; }
  tickets() { return this.active ? this.store.records(this.deskId).tickets : []; }

  /** The customer whose own cell is calling. Null if nobody, or more than one, has that number. */
  customerByPhone(phone) {
    const n = normalize(phone);
    if (n.length < 11) return null;
    const hits = this.store.listBusinesses().filter((b) => b.id !== this.deskId && normalize(b.ownerCell) === n);
    return hits.length === 1 ? hits[0] : null;
  }

  /**
   * Saves a complaint and puts the technician on it.
   * via "app": the customer is signed in, so we know it's them.
   * via "phone": caller ID only, which can be faked, so settings changes wait for approval.
   */
  async open({ via, customerId, from, name, businessName, callback, product, problem, urgent }) {
    const customer = via === "app" ? this.store.getProfile(customerId) : this.customerByPhone(from);
    const t = {
      id: newId("tkt"), createdAt: this.now().toISOString(), via,
      customerId: customer?.id || "", customerName: customer?.businessName || String(businessName || "").slice(0, 200),
      name: String(name || customer?.ownerName || "").slice(0, 200),
      phone: normalize(from) || "", callback: String(callback || "").slice(0, 40),
      product: String(product || "").slice(0, 100), problem: String(problem || "").slice(0, 3000), urgent: !!urgent,
      status: "new", changes: [], steps: [], customerReport: "", ownerReport: "",
    };
    await this.store.update(this.deskId, (r) => { r.tickets.push(t); });
    this.start(t.id);
    return t;
  }

  /** Works through tickets one at a time, in the background. */
  start(id, { force = false } = {}) {
    this.chain = this.chain.then(() => this.work(id, force)).catch((e) => console.error("[support]", e));
    return this.chain;
  }

  /** After a restart, pick up tickets that were waiting or cut off. */
  resume() {
    for (const t of this.tickets()) {
      if (t.status === "new") this.start(t.id);
      // It may have been cut off halfway through a fix, so a person looks before it runs again.
      else if (t.status === "working") this.start(t.id, { force: "interrupted" });
    }
  }

  patch(id, fields) {
    return this.store.update(this.deskId, (r) => Object.assign(r.tickets.find((t) => t.id === id) || {}, fields));
  }

  async work(id, force) {
    const t = this.tickets().find((x) => x.id === id);
    if (!t || !["new", "working"].includes(t.status)) return;
    if (force === "interrupted") return this.handOver(t, "The server restarted while the technician was working. Check the steps below, then run it again.");
    if (!t.customerId) {
      return this.handOver(t, "The phone number doesn't match a customer's cell on file, so the technician didn't touch anything. Call them back to check who it is.");
    }
    if (!this.enabled) return this.handOver(t, "The technician is turned off.");
    if (force !== true) {
      const since = new Date(this.now() - DAY_MS).toISOString();
      const runs = this.tickets().filter((x) => x.startedAt > since);
      if (runs.length >= this.maxPerDay || runs.filter((x) => x.customerId === t.customerId).length >= this.maxPerCustomer) {
        return this.handOver(t, "The technician reached its daily limit, which keeps the AI bill under control. Tap Run again to let it work on this one.");
      }
    }
    await this.patch(id, { status: "working", startedAt: this.now().toISOString(), steps: [] });
    let result;
    try {
      result = await runTechnician({ desk: this, ticket: t });
    } catch (e) {
      console.error("[support] technician failed:", e);
      return this.handOver(t, "The technician hit an error and stopped. Any fix it made first is listed below.");
    }
    if (!result) return this.handOver(t, "The technician couldn't finish this one. What it checked is listed below.");
    await this.patch(id, { ...result, finishedAt: this.now().toISOString() });
    await this.report(id);
  }

  async handOver(t, ownerReport) {
    const owner = this.store.getProfile(this.deskId).ownerName || "the owner";
    await this.patch(t.id, {
      status: "needs_owner", ownerReport, finishedAt: this.now().toISOString(),
      customerReport: `We have your problem report. ${owner} needs to look at it personally and will get back to you.`,
    });
    await this.report(t.id);
  }

  /** Texts both sides, if texting is on. The app always shows the reports. */
  async report(id) {
    const t = this.tickets().find((x) => x.id === id);
    if (this.alert && ["needs_approval", "needs_owner"].includes(t.status)) {
      await this.alert(this.deskId, {
        title: t.status === "needs_approval" ? "Support: approval needed" : "Support: needs you",
        body: `${t.customerName || t.phone || "Unknown customer"}: ${t.ownerReport || t.problem || ""}`.slice(0, 300),
      }).catch((e) => console.error("[support alert]", e));
    }
    if (!this.text) return;
    const desk = this.store.getProfile(this.deskId);
    // Only the cell we have on file: never a number somebody gave on the phone.
    const cell = t.customerId && this.store.getProfile(t.customerId).ownerCell;
    const send = (to, body) => (to ? this.text({ to, body }).catch(() => false) : false);
    const customer = await send(cell, `${desk.businessName} support: ${t.customerReport}`);
    const owner = await send(desk.ownerCell, `Support, ${t.customerName || t.phone || "unknown"} (${t.status.replace("_", " ")}): ${t.ownerReport}`);
    await this.patch(id, { texted: { customer, owner } });
  }

  /** Records a settings change. Signed-in customers' changes apply now; phone ones wait. */
  async change(ticketId, field, value, reason) {
    return this.store.update(this.deskId, (r) => {
      const t = r.tickets.find((x) => x.id === ticketId);
      const profile = this.store.getProfile(t.customerId);
      const next = withSetting(profile, field, value);
      const c = { id: newId("chg"), field, label: FIXABLE[field].label, before: getSetting(profile, field) ?? null, after: value, reason, state: "waiting" };
      if (same(c.before, c.after)) throw new Error("That setting already has that value");
      if (t.via === "app") {
        this.store.saveProfile(t.customerId, next);
        c.state = "applied";
      }
      t.changes.push(c);
      return c;
    });
  }

  /** What the desk owner can do from the Support tab. Returns the ticket, or throws with a message to show. */
  async act(id, action) {
    const ticket = await this.store.update(this.deskId, (r) => {
      const t = r.tickets.find((x) => x.id === id);
      if (!t) throw new Error("Ticket not found");
      const waiting = t.changes.filter((c) => c.state === "waiting");
      if (action === "approve" || action === "decline") {
        if (t.status !== "needs_approval" || !waiting.length) throw new Error("Nothing is waiting for approval");
        const names = waiting.map((c) => c.label).join(", ");
        if (action === "approve") {
          let p = this.store.getProfile(t.customerId);
          for (const c of waiting) {
            if (!same(getSetting(p, c.field) ?? null, c.before)) throw new Error(`${c.label} was changed by someone since. Run the technician again.`);
            p = withSetting(p, c.field, c.after);
          }
          this.store.saveProfile(t.customerId, p);
          t.status = "fixed";
          t.customerReport = `Done. We updated this for you: ${names}. It applies from the next call.`;
        } else {
          t.status = "closed";
          t.customerReport = `We looked at this and didn't make the change (${names}). Call us if you have questions.`;
        }
        for (const c of waiting) c.state = action === "approve" ? "applied" : "declined";
      } else if (action === "undo") {
        const applied = t.changes.filter((c) => c.state === "applied");
        if (!applied.length) throw new Error("Nothing to undo");
        let p = this.store.getProfile(t.customerId);
        for (const c of applied.toReversed()) {
          if (!same(getSetting(p, c.field) ?? null, c.after)) throw new Error(`${c.label} was changed again since, so it can't be undone here.`);
          if (c.before === null) { p = { ...p }; delete p[c.field]; }
          else p = withSetting(p, c.field, c.before);
          c.state = "undone";
        }
        this.store.saveProfile(t.customerId, p);
        t.status = "closed";
        t.customerReport = `We put this back the way it was: ${applied.map((c) => c.label).join(", ")}.`;
      } else if (action === "rerun") {
        if (["new", "working"].includes(t.status)) throw new Error("The technician is already on it");
        if (!t.customerId) throw new Error("This ticket isn't linked to a customer");
        for (const c of waiting) c.state = "declined";
        t.status = "new";
      } else if (action === "close") {
        if (["new", "working"].includes(t.status)) throw new Error("The technician is still working on it");
        for (const c of waiting) c.state = "declined";
        t.status = "closed";
      } else throw new Error("Unknown action");
      return t;
    });
    if (action === "rerun") this.start(id, { force: true });
    else if (action !== "close") await this.report(id);
    return ticket;
  }

  /** What a customer may see about their own tickets. */
  forCustomer(id) {
    return this.tickets().filter((t) => t.customerId === id)
      .map(({ id, createdAt, problem, status, customerReport }) => ({ id, createdAt, problem, status, customerReport }));
  }

  /** For the phone assistant: earlier complaints from this phone number. */
  callerPrompt(phone) {
    const n = normalize(phone);
    if (n.length < 11) return "";
    const list = this.tickets().filter((t) => t.phone === n || (t.customerId && t.customerId === this.customerByPhone(n)?.id)).slice(-3);
    if (!list.length) return "";
    return `This caller's earlier problem reports, newest last. If they ask, or it seems to be why they're calling, tell them the update in your own words:\n${list.map((t) =>
      `- ${t.createdAt.slice(0, 10)}: "${t.problem.slice(0, 300)}" Update: ${t.customerReport || "The technician is still working on it."}`).join("\n")}`;
  }
}
