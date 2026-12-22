// One live phone call: talks with Claude and runs its tools.
import { businessPrompt, callPrompt } from "./prompt.mjs";
import { openWindows, isWindowOpen } from "./availability.mjs";
import { speakable } from "./time.mjs";
import { newId, normalize } from "./store.mjs";
import { holdMs } from "./turns.mjs";
import { findContact, upsertContact, contactPrompt, greetingFor } from "./contacts.mjs";

export const DEFAULT_MODEL = "claude-opus-5-5";

const tool = (name, description, properties) => ({
  name, description, strict: true,
  input_schema: { type: "object", properties, required: Object.keys(properties), additionalProperties: false },
});

export const TOOLS = [
  tool("check_availability",
    "Lists open arrival windows for a service visit. Call before offering any time.",
    { preferred_date: { type: "string", description: "YYYY-MM-DD the caller asked for, or empty string for the soonest" } }),
  tool("book_appointment",
    "Books a visit in a window that check_availability returned, after the caller confirmed the details.",
    {
      customer_name: { type: "string" },
      callback_number: { type: "string", description: "Confirmed phone number" },
      company_name: { type: "string", description: "The caller's company, or empty string" },
      service_address: { type: "string", description: "Where the visit is, or empty string if not needed" },
      problem: { type: "string", description: "Equipment and what's wrong, in the caller's words" },
      window_start: { type: "string", description: "The start value of the chosen window, exactly as returned" },
      urgent: { type: "boolean" },
    }),
  tool("take_message",
    "Saves a message for the owner and texts it to them.",
    {
      caller_name: { type: "string" },
      callback_number: { type: "string" },
      message: { type: "string", description: "What the caller wants, with any details they gave" },
      urgent: { type: "boolean", description: "True for emergencies or anything that can't wait" },
    }),
  tool("save_caller",
    "Saves what you learned about this caller to the customer list, so next time you won't have to ask. Call it as soon as you learn their name, business or address. Use empty strings for anything you don't know.",
    {
      name: { type: "string", description: "The caller's name" },
      business_name: { type: "string", description: "Their business, like the restaurant or pizza shop" },
      address: { type: "string", description: "Address of the business or service location" },
      notes: { type: "string", description: "Anything useful for next time, like their equipment" },
    }),
  tool("end_call", "Hangs up after you have said goodbye.", {}),
];

/** Only for the business that runs support for our customers (see support.mjs). */
export const REPORT_PROBLEM = tool("report_problem",
  "Reports that something a customer got from us isn't working. The support technician starts on it right away.",
  {
    caller_name: { type: "string" },
    business_name: { type: "string", description: "The business they are with, or empty string" },
    callback_number: { type: "string", description: "Confirmed phone number" },
    product: { type: "string", description: "Which tool, for example Voicemail Assistant" },
    problem: { type: "string", description: "What isn't working, what they expected and when it started, in their words" },
    urgent: { type: "boolean", description: "True if they are missing calls or losing business right now" },
  });

export const DEFAULT_PROMO =
  "This call was answered by an AI assistant from MonirMyo dot com. Want one for your business? Visit MonirMyo dot com.";

/** The short ad said after the goodbye, or "" when the business turned it off. */
export function promoLine(b) {
  if (b.promoEnabled === false) return "";
  return String(b.promoText ?? DEFAULT_PROMO).trim();
}

const FALLBACK_LINE = (b) =>
  `Sorry, I'm having trouble on my end. Please leave your name and number and ${b.ownerName || "we"} will call you back.`;

export class CallSession {
  /**
   * @param o.client   Anthropic client (or a fake with the same beta.messages.stream)
   * @param o.store    Store
   * @param o.business business profile
   * @param o.call     { callSid, from, callerName }
   * @param o.send     (msg) => void, sends a ConversationRelay message
   * @param o.support  { openTicket, callerPrompt }, only when this business runs support
   * @param o.notify   async (business, text) => void, texts the owner
   */
  constructor(o) {
    Object.assign(this, o);
    this.model = o.model || DEFAULT_MODEL;
    this.now = o.now || (() => new Date());
    this.messages = [];
    this.transcript = [];
    this.outcomes = [];
    this.ending = false;
    this.chain = Promise.resolve();
    this.current = null;
    this.record = {
      id: newId("call"), callSid: o.call.callSid, from: normalize(o.call.from) || o.call.from || "",
      callerName: o.call.callerName || "", startedAt: this.now().toISOString(), transcript: this.transcript,
    };
    this.contact = findContact(o.store.records(o.business.id), this.record.from);
    if (this.contact) this.record.contact = this.contact.name || this.contact.business;
    this.greeting = greetingFor(o.business, this.contact);
    this.tools = o.support ? [...TOOLS, REPORT_PROBLEM] : TOOLS;
    const earlier = o.support?.callerPrompt(this.record.from);
    this.system = [
      { type: "text", text: businessPrompt(o.business, { supportDesk: !!o.support }), cache_control: { type: "ephemeral" } },
      { type: "text", text: `${callPrompt(o.business, this.record, this.now())}\nYour greeting (already spoken): "${this.greeting}"\n\n${contactPrompt(this.contact)}${earlier ? `\n\n${earlier}` : ""}` },
    ];
    this.transcript.push({ who: "assistant", text: this.greeting });
    if (o.warm) this.warmUp();
  }

  /** While the greeting plays, send a tiny request so the connection and prompt cache are warm for the first reply. */
  warmUp() {
    this.client.beta.messages.create({
      model: this.model, max_tokens: 1, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
      output_config: { effort: "low" }, system: this.system, tools: this.tools,
      messages: [{ role: "user", content: "(call connected)" }],
    }).catch(() => {});
  }

  /**
   * The caller said something. We don't answer straight away: if it sounds unfinished
   * (a breath after "and..."), wait a moment for more. Anything they add before we start
   * talking is merged into the same turn, and a reply we were still thinking about is
   * dropped so we never answer half a sentence or talk over them.
   */
  onPrompt(text) {
    this.transcript.push({ who: "caller", text });
    this.saveProgress();
    this.pending = this.pending ? `${this.pending} ${text}` : text;
    clearTimeout(this.holdTimer);
    // They kept talking before we said anything: drop the reply in progress and rethink.
    if (this.current && !this.spokeThisTurn) {
      this.restart = true;
      this.current.abort();
    }
    const wait = holdMs(this.pending, this.turnMode || "call");
    const p = new Promise((r) => (this.waiters ||= []).push(r));
    const go = () => {
      const said = this.pending;
      const waiters = this.waiters;
      this.pending = "";
      this.waiters = [];
      const resolve = () => waiters.forEach((w) => w());
      this.chain = this.chain.then(() => this.turn(said)).catch((e) => {
        console.error("[call] turn failed:", e);
        this.failed = true;
        this.say(FALLBACK_LINE(this.business), true);
        this.transcript.push({ who: "assistant", text: FALLBACK_LINE(this.business) });
        this.saveProgress();
      }).then(resolve);
    };
    if (wait > 0) this.holdTimer = setTimeout(go, wait);
    else go();
    return p;
  }

  /** The caller talked over us: stop the reply that's being spoken. */
  onInterrupt(spokenSoFar) {
    if (this.current) this.current.abort();
    const last = this.transcript.at(-1);
    if (last?.who === "assistant" && spokenSoFar) last.text = spokenSoFar + " [interrupted]";
  }

  say(token, last) {
    this.send({ type: "text", token, last });
  }

  async turn(text) {
    // Merge with the previous user message if the last turn was cut off before Claude answered.
    const prev = this.messages.at(-1);
    if (prev?.role === "user" && typeof prev.content === "string") prev.content += " " + text;
    else this.messages.push({ role: "user", content: text });

    let spoken = "";
    this.spokeThisTurn = false;
    this.restart = false;
    for (let step = 0; step < 6; step++) {
      const stream = this.client.beta.messages.stream({
        model: this.model,
        max_tokens: 2000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low" },
        system: this.system,
        tools: this.tools,
        messages: this.messages,
      });
      this.current = stream;
      stream.on("text", (delta) => {
        if (this.pending) return stream.abort(); // they started talking again
        spoken += delta;
        this.spokeThisTurn = true;
        this.say(delta, false);
      });
      let msg;
      try {
        msg = await stream.finalMessage();
      } catch (e) {
        if (stream.aborted || e?.name === "APIUserAbortError") {
          // Interrupted: keep what was said so far as the assistant's turn.
          // If nothing was said yet, the caller's words merge into their next prompt.
          if (spoken) {
            this.messages.push({ role: "assistant", content: spoken });
            this.say("", true);
            this.transcript.push({ who: "assistant", text: spoken.trim() + " [cut off]" });
          }
          this.current = null;
          return;
        }
        throw e;
      } finally {
        this.current = null;
      }

      if (msg.stop_reason === "refusal") {
        const line = `Sorry, I can't help with that. I can take a message for ${this.business.ownerName || "the owner"} if you like.`;
        this.messages.push({ role: "assistant", content: line });
        this.say(line, false);
        spoken += line;
        break;
      }

      this.messages.push({ role: "assistant", content: msg.content });
      const uses = msg.content.filter((b) => b.type === "tool_use");
      if (msg.stop_reason !== "tool_use" || !uses.length) break;

      const results = [];
      for (const u of uses) {
        let out, isError = false;
        try {
          out = await this.runTool(u.name, u.input || {});
        } catch (e) {
          out = `Error: ${e.message}`;
          isError = true;
        }
        results.push({ type: "tool_result", tool_use_id: u.id, content: typeof out === "string" ? out : JSON.stringify(out), is_error: isError });
      }
      this.messages.push({ role: "user", content: results });
    }

    const promo = this.ending ? promoLine(this.business) : "";
    if (promo) this.say((spoken.trim() ? " " : "") + promo, false);
    this.say("", true);
    if (spoken.trim()) this.transcript.push({ who: "assistant", text: spoken.trim() });
    if (promo) this.transcript.push({ who: "assistant", text: promo });
    this.saveProgress();
    if (this.ending) this.hangUpAfter(`${spoken} ${promo}`);
  }

  hangUpAfter(spoken) {
    // Give text-to-speech time to finish the goodbye before ending.
    const words = spoken.trim().split(/\s+/).filter(Boolean).length;
    setTimeout(() => this.send({ type: "end", handoffData: JSON.stringify({ reason: "assistant-ended" }) }),
      Math.min(15000, 700 + words * 330));
  }

  async runTool(name, input) {
    const b = this.business;
    const tz = b.timezone;
    if (name === "check_availability") {
      if (!b.appointments?.enabled) return "Booking is turned off. Take a message instead.";
      const { appointments } = this.store.records(b.id);
      const wins = openWindows(b, appointments, this.now(), {
        fromDate: /^\d{4}-\d{2}-\d{2}$/.test(input.preferred_date) ? input.preferred_date : undefined,
        limit: 6,
      });
      if (!wins.length) return "No open windows in the booking range. Offer to take a message so the owner can schedule.";
      return wins.map(({ start, label }) => ({ start, label }));
    }

    if (name === "book_appointment") {
      if (!b.appointments?.enabled) return "Booking is turned off. Take a message instead.";
      const start = new Date(input.window_start);
      if (isNaN(start)) return "Error: window_start must be a start value from check_availability.";
      const appt = await this.store.update(b.id, (rec) => {
        if (!isWindowOpen(b, rec.appointments, start.toISOString(), this.now())) return null;
        const a = {
          id: newId("appt"), status: "requested", createdAt: this.now().toISOString(), callId: this.record.id,
          customerName: input.customer_name, phone: normalize(input.callback_number) || input.callback_number,
          company: input.company_name, address: input.service_address, problem: input.problem,
          urgent: !!input.urgent, windowStart: start.toISOString(),
          windowEnd: new Date(start.getTime() + (b.appointments.windowMinutes || 120) * 60000).toISOString(),
        };
        rec.appointments.push(a);
        this.remember(rec, { name: a.customerName, business: a.company, address: a.address });
        return a;
      });
      if (!appt) return "That window was just taken or is no longer available. Call check_availability again.";
      this.outcomes.push({ type: "appointment", id: appt.id });
      await this.notify(b, `${appt.urgent ? "URGENT " : ""}New booking: ${speakable(start, tz)}. ${appt.customerName}${appt.company ? ` (${appt.company})` : ""}, ${appt.phone}. ${appt.address}. ${appt.problem}`);
      return `Booked for ${speakable(start, tz)}. Tell the caller ${b.ownerName || "the owner"} will confirm.`;
    }

    if (name === "take_message") {
      const m = {
        id: newId("msg"), createdAt: this.now().toISOString(), callId: this.record.id, read: false,
        callerName: input.caller_name, phone: normalize(input.callback_number) || input.callback_number,
        message: input.message, urgent: !!input.urgent,
      };
      await this.store.update(b.id, (rec) => {
        rec.messages.push(m);
        this.remember(rec, { name: m.callerName });
      });
      this.outcomes.push({ type: "message", id: m.id });
      await this.notify(b, `${m.urgent ? "URGENT " : ""}Message from ${m.callerName || "a caller"} (${m.phone}): ${m.message}`);
      return "Message saved and sent to the owner.";
    }

    if (name === "save_caller") {
      const c = await this.store.update(b.id, (rec) => this.remember(rec, {
        name: input.name, business: input.business_name, address: input.address, notes: input.notes,
      }));
      return c ? "Saved for next time." : "Can't save: no caller ID on this call.";
    }

    if (name === "report_problem" && this.support) {
      const t = await this.support.openTicket({
        via: "phone", from: this.record.from, name: input.caller_name, businessName: input.business_name,
        callback: normalize(input.callback_number) || input.callback_number, product: input.product, problem: input.problem, urgent: input.urgent,
      });
      this.outcomes.push({ type: "ticket", id: t.id });
      await this.notify(b, `${input.urgent ? "URGENT " : ""}Problem report from ${input.caller_name || "a caller"} (${this.record.from}): ${input.problem}`);
      return t.customerId
        ? "Saved. Tell them the technician is looking at it now, and that they can call this number back for an update or see it in their app under Help."
        : `Saved. This phone number isn't on file, so tell them ${b.ownerName || "the owner"} will look at it and call back.`;
    }

    if (name === "end_call") {
      this.ending = true;
      return "The call will end after your goodbye. Don't say anything else after it.";
    }
    throw new Error(`unknown tool ${name}`);
  }

  /** Saves details to the customer entry for this caller ID. */
  remember(rec, info) {
    const c = upsertContact(rec, { phone: this.record.from, ...info }, "call", this.now());
    if (c) this.contact = c;
    return c;
  }

  /** Adds or replaces this call in the business's records. */
  saveCall(rec) {
    const copy = structuredClone(rec);
    return this.store.update(this.business.id, (r) => {
      const i = r.calls.findIndex((c) => c.id === copy.id);
      if (i < 0) r.calls.push(copy);
      else r.calls[i] = copy;
    });
  }

  /** Saves the conversation as it goes, so a restart in the middle of a call doesn't lose it. */
  saveProgress() {
    if (this.finished) return;
    this.saveCall({ ...this.record, outcomes: this.outcomes }).catch((e) => console.error("[call] save failed", e));
  }

  /** Called when the call is over. Saves the call and reports a hang-up with nothing left. */
  async finish() {
    if (this.finished) return;
    this.finished = true;
    if (this.current) this.current.abort();
    await this.chain.catch(() => {});
    const rec = { ...this.record, endedAt: this.now().toISOString(), outcomes: this.outcomes };
    await this.saveCall(rec);
    if (!this.outcomes.length && this.business.notifySms !== false) {
      const said = this.transcript.filter((t) => t.who === "caller").map((t) => t.text).join(" ").slice(0, 300);
      await this.notify(this.business, `Missed call from ${rec.from || "unknown number"}, no message left.${said ? ` They said: "${said}"` : ""}`);
    }
    return rec;
  }
}
