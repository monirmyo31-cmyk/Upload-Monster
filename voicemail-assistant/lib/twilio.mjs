// Twilio pieces without the Twilio SDK: TwiML, webhook signatures and SMS.
import crypto from "node:crypto";
import { voiceProvider } from "./voice.mjs";

export function xmlEscape(s) {
  return String(s ?? "").replace(/[<>&"']/g, (c) =>
    ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]);
}

/**
 * TwiML that hands the call to our AI over ConversationRelay.
 * Twilio does speech-to-text and text-to-speech; we only exchange text.
 * Turn-taking: Twilio's turn detection judges when the caller is done (not just a breath),
 * "uh-huh" and "yeah" don't cut the assistant off, and real speech stops it at once (high sensitivity).
 * turnMinSilence 400 ms is the shortest pause that can end a turn; speechTimeout 1500 ms caps the wait.
 */
export function relayTwiml({ wsUrl, actionUrl, business, greeting }) {
  const voice = business.voice ? ` ttsProvider="${voiceProvider(business.voice)}" voice="${xmlEscape(business.voice)}"` : "";
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect action="${xmlEscape(actionUrl)}">
    <ConversationRelay url="${xmlEscape(wsUrl)}" welcomeGreeting="${xmlEscape(greeting || business.greeting)}" language="en-US" interruptible="speech" interruptSensitivity="high" ignoreBackchannel="true" turnDetection="true" turnMinSilence="400" speechTimeout="1500" dtmfDetection="true"${voice}>
      <Parameter name="businessId" value="${xmlEscape(business.id)}"/>
    </ConversationRelay>
  </Connect>
</Response>`;
}

export function sayTwiml(text) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response><Say>${xmlEscape(text)}</Say><Hangup/></Response>`;
}

export const emptyTwiml = `<?xml version="1.0" encoding="UTF-8"?>\n<Response><Hangup/></Response>`;

/** Checks X-Twilio-Signature (HMAC-SHA1 of URL + sorted POST params). */
export function validSignature(authToken, signature, url, params) {
  if (!signature) return false;
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join("");
  const expected = crypto.createHmac("sha1", authToken).update(data, "utf8").digest("base64");
  const a = Buffer.from(expected), b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Sends a text. Returns false (and logs) if Twilio isn't configured or refuses. */
export async function sendSms({ accountSid, authToken, from, to, body }) {
  if (!accountSid || !authToken || !from || !to) {
    console.log(`[sms] not sent (Twilio not configured) to ${to}: ${body}`);
    return false;
  }
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`, {
    method: "POST",
    headers: {
      Authorization: "Basic " + Buffer.from(`${accountSid}:${authToken}`).toString("base64"),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ From: from, To: to, Body: body.slice(0, 1500) }),
  });
  if (!res.ok) {
    console.error(`[sms] Twilio refused (${res.status}): ${await res.text()}`);
    return false;
  }
  return true;
}

/** Says phone numbers digit by digit: "+12164137049" -> "2 1 6, 4 1 3, 7 0 4 9". */
export function spokenNumbers(text) {
  return String(text).replace(/\+?1?\(?(\d{3})\)?[ -.]?(\d{3})[ -.]?(\d{4})\b/g,
    (_, a, b, c) => `${a.split("").join(" ")}, ${b.split("").join(" ")}, ${c.split("").join(" ")}`);
}

/** TwiML for an alert call to the owner: reads the alert twice, then hangs up. */
export function alertTwiml(intro, text) {
  const say = (t) => `<Say voice="Polly.Matthew">${xmlEscape(t)}</Say>`;
  const body = spokenNumbers(text);
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response><Pause length="1"/>${say(intro)}<Pause length="1"/>${say(body)}<Pause length="1"/>${say("Again.")}${say(body)}${say("It's also in your app. Goodbye.")}<Hangup/></Response>`;
}

/** Phones someone from one of our numbers and plays TwiML. Voice calls need no texting registration. */
export async function placeCall({ accountSid, authToken, from, to, twiml, timeout = 25 }) {
  if (!accountSid || !authToken || !from || !to) {
    console.log(`[call] not placed (Twilio not configured) to ${to}`);
    return false;
  }
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Calls.json`, {
    method: "POST",
    headers: {
      Authorization: "Basic " + Buffer.from(`${accountSid}:${authToken}`).toString("base64"),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ From: from, To: to, Twiml: twiml, Timeout: String(timeout) }),
  });
  if (!res.ok) {
    console.error(`[call] Twilio refused (${res.status}): ${await res.text()}`);
    return false;
  }
  return true;
}

/** Looks at, and reconnects, the phone numbers on our Twilio account. */
export class TwilioPhone {
  constructor({ accountSid, authToken, webhook, fetch: f = fetch }) {
    this.base = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}`;
    this.auth = "Basic " + Buffer.from(`${accountSid}:${authToken}`).toString("base64");
    this.webhook = webhook;
    this.fetch = f;
  }

  async request(path, form) {
    const res = await this.fetch(this.base + path, {
      method: form ? "POST" : "GET",
      headers: { Authorization: this.auth, ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
      body: form && new URLSearchParams(form),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`Twilio answered ${res.status}`);
    return res.json();
  }

  /** Our number and whether calls to it reach this server. Null if it isn't ours. */
  async line(number) {
    const { incoming_phone_numbers: list } = await this.request(`/IncomingPhoneNumbers.json?${new URLSearchParams({ PhoneNumber: number })}`);
    const n = list.find((x) => x.phone_number === number);
    if (!n) return null;
    // ?b=<id> on the webhook is allowed, see incomingCall in server.mjs. Twilio ignores voice_url if an app or trunk is set.
    const connected = (n.voice_url || "").split("?")[0] === this.webhook && n.voice_method === "POST" && !n.voice_application_sid && !n.trunk_sid;
    return { sid: n.sid, voiceUrl: n.voice_url, connected };
  }

  reconnect(sid) {
    return this.request(`/IncomingPhoneNumbers/${sid}.json`, { VoiceUrl: this.webhook, VoiceMethod: "POST", VoiceApplicationSid: "", TrunkSid: "" });
  }

  async calls(number) {
    const { calls } = await this.request(`/Calls.json?${new URLSearchParams({ To: number, PageSize: 10 })}`);
    return calls.map((c) => ({ at: c.start_time, status: c.status, seconds: +c.duration || 0, forwarded: !!c.forwarded_from }));
  }

  /** Every call on the account, in and out, newest first. Twilio keeps 13 months. */
  async callLog() {
    const out = [];
    let page = `/Calls.json?${new URLSearchParams({ PageSize: 1000 })}`;
    for (let i = 0; page && i < 20; i++) {
      const body = await this.request(page);
      out.push(...body.calls);
      page = body.next_page_uri && body.next_page_uri.slice(body.next_page_uri.indexOf("/Calls.json"));
    }
    return out.filter((c) => c.start_time).map((c) => ({
      sid: c.sid, at: new Date(c.start_time).toISOString(), direction: c.direction === "inbound" ? "in" : "out",
      // Twilio repeats the dialed number here when nobody forwarded the call.
      from: c.from, to: c.to, forwardedFrom: c.forwarded_from && c.forwarded_from !== c.to ? c.forwarded_from : "", seconds: +c.duration || 0, status: c.status,
    }));
  }

  async texts(from, to) {
    const { messages } = await this.request(`/Messages.json?${new URLSearchParams({ From: from, To: to, PageSize: 5 })}`);
    return messages.map((m) => ({ at: m.date_sent, status: m.status, error_code: m.error_code }));
  }
}
