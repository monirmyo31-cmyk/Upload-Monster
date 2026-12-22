// AI answering service: Twilio voice webhooks, the live call websocket,
// the owner app's API, and the owner app itself.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { WebSocketServer } from "ws";
import { Store } from "./lib/store.mjs";
import { CallSession } from "./lib/agent.mjs";
import { relayTwiml, sayTwiml, emptyTwiml, validSignature, sendSms, placeCall, alertTwiml, TwilioPhone } from "./lib/twilio.mjs";
import { forwardingSteps, telLink } from "./lib/forwarding.mjs";
import { hoursText } from "./lib/prompt.mjs";
import { PracticeCalls } from "./lib/practice.mjs";
import { checkProfile } from "./lib/profile.mjs";
import { SupportDesk } from "./lib/support.mjs";
import { findContact, upsertContact, greetingFor } from "./lib/contacts.mjs";
import { Push } from "./lib/push.mjs";
import { shouldCallOwner } from "./lib/alerts.mjs";
import { CallLog } from "./lib/calls.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
loadEnv(path.join(here, ".env"));

const PORT = +(process.env.PORT || 8090);
const PUBLIC_URL = (process.env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/$/, "");
const TWILIO_SID = process.env.TWILIO_ACCOUNT_SID || "";
const TWILIO_TOKEN = process.env.TWILIO_AUTH_TOKEN || "";
const MODEL = process.env.AI_MODEL || undefined;

const store = new Store(process.env.DATA_DIR || path.join(here, "data"), path.join(here, "businesses"));
let client = null;
const anthropic = () => (client ||= new Anthropic());
const DESK = process.env.SUPPORT_DESK || "usapre";
const practice = new PracticeCalls({ store, client: anthropic, model: MODEL, deskId: DESK });
const phone = TWILIO_SID && TWILIO_TOKEN
  ? new TwilioPhone({ accountSid: TWILIO_SID, authToken: TWILIO_TOKEN, webhook: PUBLIC_URL + "/voice/incoming" }) : null;
const callLog = new CallLog({ store, deskId: DESK, phone });
const support = new SupportDesk({
  store, practice, client: anthropic, deskId: DESK,
  model: process.env.TECHNICIAN_MODEL || undefined,
  enabled: process.env.TECHNICIAN !== "off",
  phone,
  alert: (id, m) => push.send(id, m),
  // Off until US carriers approve texting from our numbers (A2P 10DLC).
  text: process.env.SUPPORT_TEXTS === "on"
    ? ({ to, body }) => sendSms({ accountSid: TWILIO_SID, authToken: TWILIO_TOKEN, from: store.getProfile(DESK).aiNumber, to, body }) : null,
});

const push = new Push({ dir: store.dir, subject: PUBLIC_URL, store });

// Alerts the owner: a phone notification from the app (free, always on), plus a
// text when texts are on (needs A2P 10DLC approval from US carriers).
async function notifyOwner(business, text) {
  const urgent = text.startsWith("URGENT ");
  await push.send(business.id, {
    title: `${urgent ? "URGENT: " : ""}${business.businessName}`,
    body: urgent ? text.slice(7) : text,
    urgent,
  }).catch((e) => console.error("[push]", e));
  if (shouldCallOwner(business, text, new Date())) {
    // A phone call needs nothing set up on the owner's side: he just picks up.
    await placeCall({
      accountSid: TWILIO_SID, authToken: TWILIO_TOKEN, from: business.aiNumber, to: business.ownerCell,
      twiml: alertTwiml(`This is your ${business.businessName} answering assistant${urgent ? " with an urgent message" : ""}.`, urgent ? text.slice(7) : text),
    }).catch((e) => console.error("[call]", e));
  }
  if (business.notifySms === false) return;
  await sendSms({
    accountSid: TWILIO_SID, authToken: TWILIO_TOKEN,
    from: business.aiNumber, to: business.ownerCell, body: `${business.businessName} assistant: ${text}`,
  }).catch((e) => console.error("[sms]", e));
}

// ---------- HTTP ----------

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, PUBLIC_URL);
    const p = url.pathname;

    if (req.method === "POST" && p === "/voice/incoming") return incomingCall(req, res, url);
    if (req.method === "POST" && p === "/voice/after") {
      await readForm(req);
      return send(res, 200, emptyTwiml, "text/xml");
    }
    if (p.startsWith("/api/")) return api(req, res, url);
    if (p === "/" || p === "/app") return redirect(res, "/app/");
    if (p.startsWith("/app/")) return serveStatic(res, p.slice(5) || "index.html");
    if (p === "/health") return json(res, 200, { ok: true });
    send(res, 404, "Not found");
  } catch (e) {
    console.error(e);
    if (!res.headersSent) json(res, 500, { error: "Server error" });
  }
});

async function incomingCall(req, res, url) {
  const params = await readForm(req);
  if (TWILIO_TOKEN && !validSignature(TWILIO_TOKEN, req.headers["x-twilio-signature"], PUBLIC_URL + url.pathname + url.search, params)) {
    return send(res, 403, "Bad signature");
  }
  // The AI number that was called tells us which business this is.
  // ?b=<id> on the webhook URL works too (handy while testing).
  const bid = url.searchParams.get("b");
  const business = (bid && store.hasBusiness(bid) && store.getProfile(bid)) || store.findByNumber(params.To);
  if (!business) {
    console.warn(`[voice] no business for number ${params.To}`);
    return send(res, 200, sayTwiml("Sorry, this number isn't set up yet. Goodbye."), "text/xml");
  }
  console.log(`[voice] ${business.id}: call from ${params.From} (forwarded from ${params.ForwardedFrom || "n/a"})`);
  if (params.From && params.From === business.aiNumber) {
    // Our own alert call to the owner went unanswered and his phone forwarded it back here. Don't answer it.
    console.log(`[voice] ${business.id}: own alert call came back, hanging up`);
    return send(res, 200, emptyTwiml, "text/xml");
  }
  const wsUrl = PUBLIC_URL.replace(/^http/, "ws") + "/relay";
  const greeting = greetingFor(business, findContact(store.records(business.id), params.From));
  send(res, 200, relayTwiml({ wsUrl, actionUrl: PUBLIC_URL + "/voice/after", business, greeting }), "text/xml");
}

// ---------- Live call websocket (Twilio ConversationRelay) ----------

const wss = new WebSocketServer({ noServer: true });
server.on("upgrade", (req, socket, head) => {
  const url = new URL(req.url, PUBLIC_URL);
  if (url.pathname !== "/relay") return socket.destroy();
  if (TWILIO_TOKEN && !validSignature(TWILIO_TOKEN, req.headers["x-twilio-signature"], PUBLIC_URL.replace(/^http/, "ws") + url.pathname + url.search, {})) {
    console.warn("[relay] rejected websocket with a bad signature");
    return socket.destroy();
  }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
});

wss.on("connection", (ws) => {
  let session = null;
  const sendMsg = (m) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(m));

  ws.on("message", (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (m.type === "setup") {
      const id = m.customParameters?.businessId;
      const business = id && store.hasBusiness(id) ? store.getProfile(id) : store.findByNumber(m.to);
      if (!business) return ws.close();
      session = new CallSession({
        client: anthropic(), store, business, model: MODEL, send: sendMsg, notify: notifyOwner, warm: true,
        support: support.isDesk(business.id) ? { openTicket: (t) => support.open(t), callerPrompt: (p) => support.callerPrompt(p) } : undefined,
        call: { callSid: m.callSid, from: m.from, callerName: m.callerName },
      });
    } else if (m.type === "prompt" && session) {
      if (m.last !== false && m.voicePrompt?.trim()) session.onPrompt(m.voicePrompt.trim());
    } else if (m.type === "interrupt" && session) {
      session.onInterrupt(m.utteranceUntilInterrupt);
    } else if (m.type === "dtmf" && session) {
      session.onPrompt(`(caller pressed ${m.digit} on the keypad)`);
    } else if (m.type === "error") {
      console.error("[relay] Twilio error:", m.description);
    }
  });
  ws.on("close", () => session?.finish().catch((e) => console.error("[call] save failed", e)));
});

// ---------- Owner app API ----------

async function api(req, res, url) {
  const parts = url.pathname.split("/").filter(Boolean); // api, b, <id>, ...
  if (req.method === "POST" && parts[1] === "login") {
    const { businessId, key } = await readJson(req);
    if (!businessId || !store.hasBusiness(businessId) || !store.checkKey(businessId, key)) {
      return json(res, 401, { error: "That business ID and key don't match." });
    }
    return json(res, 200, { ok: true, profile: store.getProfile(businessId) });
  }
  if (parts[1] !== "b" || !parts[2]) return json(res, 404, { error: "Not found" });
  const id = parts[2];
  const key = (req.headers.authorization || "").replace(/^Bearer /, "");
  if (!/^[a-z0-9-]+$/.test(id) || !store.hasBusiness(id) || !store.checkKey(id, key)) {
    return json(res, 401, { error: "Sign in again." });
  }
  const what = parts[3];

  if (what === "profile" && req.method === "GET") return json(res, 200, store.getProfile(id));
  if (what === "profile" && req.method === "PUT") {
    const body = await readJson(req);
    const problem = checkProfile(body);
    if (problem) return json(res, 400, { error: problem });
    // The AI number decides whose calls these are, so it's set on the server, not from the app.
    store.saveProfile(id, { ...body, aiNumber: store.getProfile(id).aiNumber });
    return json(res, 200, store.getProfile(id));
  }
  if (what === "records" && req.method === "GET") {
    const r = store.records(id);
    const newest = (a, b) => (b.createdAt || b.startedAt).localeCompare(a.createdAt || a.startedAt);
    return json(res, 200, {
      messages: r.messages.sort(newest),
      appointments: r.appointments.sort((a, b) => a.windowStart.localeCompare(b.windowStart)),
      calls: r.calls.sort(newest).slice(0, 100),
      contacts: r.contacts.sort((a, b) => (a.business || a.name).localeCompare(b.business || b.name)),
    });
  }
  if (what === "appointments" && parts[4] && req.method === "PATCH") {
    const { status } = await readJson(req);
    if (!["requested", "confirmed", "done", "cancelled"].includes(status)) return json(res, 400, { error: "Bad status" });
    const a = await store.update(id, (r) => {
      const x = r.appointments.find((a) => a.id === parts[4]);
      if (x) x.status = status;
      return x;
    });
    return a ? json(res, 200, a) : json(res, 404, { error: "Not found" });
  }
  if (what === "messages" && parts[4] && req.method === "PATCH") {
    const { read } = await readJson(req);
    const m = await store.update(id, (r) => {
      const x = r.messages.find((m) => m.id === parts[4]);
      if (x) x.read = !!read;
      return x;
    });
    return m ? json(res, 200, m) : json(res, 404, { error: "Not found" });
  }
  if (what === "support" && support.active) {
    const desk = support.isDesk(id);
    if (req.method === "GET") return json(res, 200, { desk, tickets: (desk ? support.tickets() : support.forCustomer(id)).toReversed().slice(0, 100) });
    if (req.method === "POST" && !parts[4]) {
      const { problem } = await readJson(req);
      if (!String(problem || "").trim()) return json(res, 400, { error: "Tell us what isn't working" });
      const t = await support.open({ via: "app", customerId: id, product: "Voicemail Assistant", problem: String(problem).trim() });
      return json(res, 200, { id: t.id });
    }
    if (req.method === "POST" && desk) {
      try { return json(res, 200, await support.act(parts[4], parts[5])); } catch (e) { return json(res, 409, { error: e.message }); }
    }
  }
  // Every line's calls, so only the business that runs the service gets it.
  if (what === "calls" && support.isDesk(id)) {
    if (req.method === "GET" && parts[4] === "export") return json(res, 200, { text: callLog.exportText() });
    if (req.method === "GET" && parts[4]) {
      const conversation = callLog.conversation(parts[4]);
      return conversation ? json(res, 200, { conversation }) : json(res, 404, { error: "No conversation saved for this call" });
    }
    if (req.method === "GET") {
      return json(res, 200, callLog.view({ line: url.searchParams.get("line") || "", days: +url.searchParams.get("days") || 0 }));
    }
    if (req.method === "POST" && parts[4] === "refresh") {
      await callLog.refreshNow();
      return json(res, 200, { ok: true });
    }
    if (req.method === "POST" && parts[4] === "ignore") {
      const { phone, ignore } = await readJson(req);
      try { await callLog.setIgnored(phone, !!ignore); } catch (e) { return json(res, 400, { error: e.message }); }
      return json(res, 200, { ok: true });
    }
  }
  if (what === "practice") {
    const pid = parts[4], action = parts[5];
    if (!pid && req.method === "POST") {
      const b = store.getProfile(id);
      const { callerId } = await readJson(req);
      return json(res, 200, practice.start(b, callerId));
    }
    if (pid && action === "say" && req.method === "POST") {
      const { text } = await readJson(req);
      if (!String(text || "").trim()) return json(res, 400, { error: "Say something first" });
      if (!practice.get(pid, id)) return json(res, 404, { error: "That practice call ended. Start a new one." });
      // Streams one JSON line per sentence, then a final line, so the app can talk sooner.
      res.writeHead(200, { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" });
      const out = await practice.say(pid, id, String(text).trim().slice(0, 1000), (sentence) => res.write(JSON.stringify({ say: sentence }) + "\n"));
      res.end(JSON.stringify({ done: true, ...(out || {}) }) + "\n");
      return;
    }
    if (pid && action === "stop" && req.method === "POST") return json(res, 200, { ok: practice.interrupt(pid, id) });
    if (pid && !action && req.method === "DELETE") return json(res, 200, { ok: practice.end(pid, id) });
  }
  if (what === "contacts" && req.method === "POST") {
    // Import or edit: [{ phone, name, business, address, notes }]
    const body = await readJson(req);
    const list = Array.isArray(body.contacts) ? body.contacts.slice(0, 5000) : [];
    const source = body.source === "phone" ? "phone" : "app";
    const saved = await store.update(id, (r) => list.map((c) => upsertContact(r, c, source)).filter(Boolean).length);
    return json(res, 200, { saved });
  }
  if (what === "contacts" && parts[4] && req.method === "DELETE") {
    const phone = decodeURIComponent(parts[4]);
    const removed = await store.update(id, (r) => {
      const before = r.contacts.length;
      r.contacts = r.contacts.filter((c) => c.phone !== phone);
      return before - r.contacts.length;
    });
    return json(res, 200, { removed });
  }
  if (what === "push") {
    if (req.method === "GET") return json(res, 200, { publicKey: push.publicKey, phones: push.list(id).length });
    if (req.method === "POST" && parts[4] === "test") {
      const sent = await push.send(id, { title: store.getProfile(id).businessName, body: "Test alert: phone notifications are working.", tag: "test" });
      return json(res, 200, { sent });
    }
    if (req.method === "POST") {
      const { subscription, device } = await readJson(req);
      try { return json(res, 200, { phones: push.add(id, subscription, device) }); }
      catch (e) { return json(res, 400, { error: e.message }); }
    }
    if (req.method === "DELETE") {
      const { endpoint } = await readJson(req);
      return json(res, 200, { phones: push.remove(id, endpoint) });
    }
  }
  if (what === "setup" && req.method === "GET") {
    const b = store.getProfile(id);
    return json(res, 200, {
      aiNumber: b.aiNumber,
      webhook: `${PUBLIC_URL}/voice/incoming`,
      hoursText: hoursText(b.hours),
      carriers: forwardingSteps(b.aiNumber).map((c) => ({ ...c, onLink: c.on && telLink(c.on), offLink: c.off && telLink(c.off) })),
    });
  }
  json(res, 404, { error: "Not found" });
}

// ---------- helpers ----------

function readBody(req, limit = 200_000) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => {
      data += c;
      if (data.length > limit) { reject(new Error("too large")); req.destroy(); }
    });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}
async function readForm(req) {
  return Object.fromEntries(new URLSearchParams(await readBody(req)));
}
async function readJson(req) {
  try { return JSON.parse((await readBody(req)) || "{}"); } catch { return {}; }
}
function send(res, status, body, type = "text/plain") {
  res.writeHead(status, { "Content-Type": `${type}; charset=utf-8` });
  res.end(body);
}
function json(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(obj));
}
function redirect(res, to) {
  res.writeHead(302, { Location: to });
  res.end();
}
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png" };
function serveStatic(res, rel) {
  const root = path.join(here, "app");
  const file = path.join(root, path.normalize(rel));
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(res, 404, "Not found");
  res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
}
function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

server.listen(PORT, () => {
  support.resume();
  if (support.active) callLog.start();
  console.log(`Answering service on ${PUBLIC_URL}`);
  console.log(`  Owner app:      ${PUBLIC_URL}/app/`);
  console.log(`  Twilio webhook: ${PUBLIC_URL}/voice/incoming`);
  for (const b of store.listBusinesses()) console.log(`  Business: ${b.id} (AI number ${b.aiNumber || "not set"})`);
});
