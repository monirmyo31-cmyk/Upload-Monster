// Owner app: messages, bookings, what the assistant knows, and phone setup.
import { renderCalls, callsClick, callsChange } from "./calls.js";

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const DAYS = [["mon", "Mon"], ["tue", "Tue"], ["wed", "Wed"], ["thu", "Thu"], ["fri", "Fri"], ["sat", "Sat"], ["sun", "Sun"]];

let auth = JSON.parse(localStorage.getItem("auth") || "null");
let profile = null;
let records = { messages: [], appointments: [], calls: [] };
let view = localStorage.getItem("view") || "inbox";

async function api(path, opts = {}) {
  const res = await fetch(`/api/b/${auth.businessId}/${path}`, {
    ...opts,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${auth.key}`, ...(opts.headers || {}) },
  });
  if (res.status === 401) { signOut(); throw new Error("Signed out"); }
  const body = await res.json();
  if (!res.ok) throw new Error(body.error || "Something went wrong");
  return body;
}

function signOut() {
  localStorage.removeItem("auth");
  auth = null;
  show("login");
}

const fmtWhen = (iso, tz) => new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
const fmtTime = (iso, tz) => new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
const fmtPhone = (p) => { const d = String(p || "").replace(/\D/g, "").slice(-10); return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : p || "unknown"; };
const callLink = (p) => p ? `<a class="call" href="tel:${esc(p)}">${esc(fmtPhone(p))}</a>` : "unknown number";

function transcriptHtml(callId) {
  const c = records.calls.find((c) => c.id === callId);
  if (!c?.transcript?.length) return "";
  return `<details class="transcript"><summary>Call transcript</summary>${c.transcript.map((t) =>
    `<p><b>${t.who === "caller" ? "Caller" : "Assistant"}:</b> ${esc(t.text)}</p>`).join("")}</details>`;
}

// ---------- Messages ----------
function renderInbox() {
  const tz = profile.timezone;
  const msgs = records.messages;
  const missed = records.calls.filter((c) => !c.outcomes?.length);
  $("#inbox").innerHTML = `
    <div id="alerts"></div>
    <h2>Messages</h2>
    ${msgs.length ? msgs.map((m) => `
      <div class="card ${m.urgent ? "urgent" : m.read ? "" : "unread"}">
        <div class="row spread"><b>${esc(m.callerName || "Caller")}</b><span class="muted">${fmtWhen(m.createdAt, tz)}</span></div>
        <div class="row">${m.urgent ? '<span class="tag urgent">Urgent</span>' : ""} ${callLink(m.phone)}</div>
        <p>${esc(m.message)}</p>
        <div class="row"><button class="small secondary" data-read="${m.id}" data-val="${!m.read}">${m.read ? "Mark unread" : "Mark read"}</button></div>
        ${transcriptHtml(m.callId)}
      </div>`).join("") : '<p class="empty">No messages yet.</p>'}
    <h2>Calls with no message</h2>
    ${missed.length ? missed.slice(0, 30).map((c) => `
      <div class="card"><div class="row spread">${callLink(c.from)}<span class="muted">${fmtWhen(c.startedAt, tz)}</span></div>${transcriptHtml(c.id)}</div>`).join("") : '<p class="empty">None.</p>'}`;
  renderAlerts();
}

// ---------- Phone alerts ----------
// A notification on this phone for every new message or booking (Web Push).
const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

async function currentSubscription() {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

async function renderAlerts() {
  const el = $("#alerts");
  if (!el) return;
  if (!pushSupported()) {
    el.innerHTML = `<div class="card"><b>Phone alerts</b><p class="muted">This browser can't show alerts. On Android, open this app in Chrome.</p></div>`;
    return;
  }
  const sub = await currentSubscription().catch(() => null);
  if (sub && Notification.permission === "granted") {
    el.innerHTML = `<div class="card"><div class="row spread"><span>🔔 Alerts are on for this phone.</span>
      <span class="row"><button class="small secondary" id="testAlert">Send a test</button><button class="small secondary" id="alertsOff">Turn off</button></span></div></div>`;
  } else if (Notification.permission === "denied") {
    el.innerHTML = `<div class="card urgent"><b>Alerts are blocked</b><p>Tap the lock icon next to the address, then Permissions or Notifications, and choose Allow. Then come back here.</p></div>`;
  } else {
    el.innerHTML = `<div class="card urgent"><b>Get an alert for every new message</b>
      <p>Your phone will buzz when the assistant takes a message or books a visit, even when this app is closed.</p>
      <button id="alertsOn">Turn on alerts</button></div>`;
  }
}

function urlB64ToBytes(b64) {
  const s = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

async function alertsOn() {
  try {
    if ((await Notification.requestPermission()) !== "granted") return renderAlerts();
    const { publicKey } = await api("push");
    const reg = await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription())
      || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToBytes(publicKey) });
    await api("push", { method: "POST", body: JSON.stringify({ subscription: sub.toJSON(), device: navigator.userAgent }) });
    await api("push/test", { method: "POST" });
  } catch (e) {
    alert("Couldn't turn on alerts: " + e.message);
  }
  renderAlerts();
}

async function alertsOff() {
  const sub = await currentSubscription();
  if (sub) {
    await api("push", { method: "DELETE", body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
    await sub.unsubscribe();
  }
  renderAlerts();
}

// ---------- Bookings ----------
function renderBookings() {
  const tz = profile.timezone;
  const now = new Date().toISOString();
  const upcoming = records.appointments.filter((a) => a.windowEnd >= now && a.status !== "cancelled");
  const past = records.appointments.filter((a) => !upcoming.includes(a)).reverse().slice(0, 30);
  const card = (a) => `
    <div class="card ${a.urgent ? "urgent" : ""}">
      <div class="row spread"><b>${fmtWhen(a.windowStart, tz)} to ${fmtTime(a.windowEnd, tz)}</b><span class="tag ${a.status}">${a.status}</span></div>
      <div>${esc(a.customerName)}${a.company ? ` · ${esc(a.company)}` : ""} · ${callLink(a.phone)}</div>
      ${a.address ? `<div><a class="call" href="https://maps.google.com/?q=${encodeURIComponent(a.address)}" target="_blank" rel="noopener">${esc(a.address)}</a></div>` : ""}
      <p>${a.urgent ? '<span class="tag urgent">Urgent</span> ' : ""}${esc(a.problem)}</p>
      <div class="row">
        ${a.status === "requested" ? `<button class="small" data-appt="${a.id}" data-status="confirmed">Confirm</button>` : ""}
        ${a.status === "confirmed" ? `<button class="small secondary" data-appt="${a.id}" data-status="done">Done</button>` : ""}
        ${a.status !== "cancelled" && a.status !== "done" ? `<button class="small danger" data-appt="${a.id}" data-status="cancelled">Cancel</button>` : ""}
        ${a.status === "cancelled" && a.windowEnd >= now ? `<button class="small secondary" data-appt="${a.id}" data-status="requested">Restore</button>` : ""}
      </div>
      ${transcriptHtml(a.callId)}
    </div>`;
  $("#bookings").innerHTML = `
    <p class="muted">The assistant books visits as requests. Call the customer, then tap Confirm. Cancelling frees the time slot.</p>
    <h2>Upcoming</h2>${upcoming.length ? upcoming.map(card).join("") : '<p class="empty">No upcoming bookings.</p>'}
    <h2>Past and cancelled</h2>${past.length ? past.map(card).join("") : '<p class="empty">None.</p>'}`;
}

// ---------- Business profile ----------
const lines = (arr) => (arr || []).join("\n");
const faqText = (faqs) => (faqs || []).map((f) => `Q: ${f.q}\nA: ${f.a}`).join("\n\n");
function parseFaqs(text) {
  return text.split(/\n\s*\n/).map((block) => {
    const q = block.match(/Q:\s*([\s\S]*?)(?:\nA:|$)/)?.[1]?.trim();
    const a = block.match(/A:\s*([\s\S]*)/)?.[1]?.trim();
    return q && a ? { q, a } : null;
  }).filter(Boolean);
}
const hoursToText = (r) => (r || []).map(([a, b]) => `${a}-${b}`).join(", ");
function textToHours(t) {
  if (!t.trim() || /closed/i.test(t)) return [];
  return t.split(",").map((s) => s.trim().split(/\s*-\s*/).map((x) => x.padStart(5, "0")));
}

const DEFAULT_PROMO = "This call was answered by an AI assistant from MonirMyo dot com. Want one for your business? Visit MonirMyo dot com.";

function renderBusiness() {
  const p = profile, ap = p.appointments || {};
  $("#business").innerHTML = `
    <p class="muted">Everything here is what the assistant knows and says on calls. Changes apply to the next call.</p>
    <form id="profileForm">
      <h2>Basics</h2>
      <label>Business name <input name="businessName" value="${esc(p.businessName)}" required></label>
      <label>Owner's first name (what the assistant calls you) <input name="ownerName" value="${esc(p.ownerName)}"></label>
      <label>Owner's full name <input name="ownerFullName" value="${esc(p.ownerFullName)}"></label>
      <label>Your cell (texts about calls go here) <input name="ownerCell" type="tel" value="${esc(p.ownerCell)}"></label>
      <label>What the business does <input name="businessType" value="${esc(p.businessType)}"></label>
      <label>Location <input name="location" value="${esc(p.location)}"></label>
      <label>Service area <input name="serviceArea" value="${esc(p.serviceArea)}"></label>
      <label>Website <input name="website" value="${esc(p.website)}"></label>
      <label>About the business <textarea name="about">${esc(p.about)}</textarea></label>
      <label>Services (one per line) <textarea name="services">${esc(lines(p.services))}</textarea></label>

      <h2>Greeting</h2>
      <label>First thing callers hear <textarea name="greeting" required>${esc(p.greeting)}</textarea></label>

      <h2>Sign-off ad</h2>
      <p class="muted">Said after the goodbye, right before the assistant hangs up. Keep it to one or two short sentences.</p>
      <label><input type="checkbox" name="promoEnabled" ${p.promoEnabled !== false ? "checked" : ""} style="display:inline;width:auto"> Play the sign-off ad at the end of every call</label>
      <label>What it says <textarea name="promoText">${esc(p.promoText ?? DEFAULT_PROMO)}</textarea></label>

      <h2>Hours</h2>
      <p class="muted">Like 07:00-16:30. Leave empty for closed. Two shifts: 08:00-12:00, 13:00-17:00</p>
      <div class="hours">${DAYS.map(([k, n]) => `<span>${n}</span><input name="h_${k}" value="${esc(hoursToText(p.hours?.[k]))}" placeholder="Closed">`).join("")}</div>
      <label>Time zone <select name="timezone">${["America/New_York", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu"].map((z) => `<option ${z === p.timezone ? "selected" : ""}>${z}</option>`).join("")}</select></label>
      <label>Emergencies (what counts and what to do) <textarea name="emergencyService">${esc(p.emergencyService)}</textarea></label>

      <h2>Bookings</h2>
      <label><input type="checkbox" name="apptEnabled" ${ap.enabled ? "checked" : ""} style="display:inline;width:auto"> Let the assistant book visits</label>
      <label>What is booked <input name="apptKind" value="${esc(ap.kind || "appointment")}"></label>
      <label>Window length (minutes) <input name="windowMinutes" type="number" min="15" step="15" value="${ap.windowMinutes || 120}"></label>
      <label>Book up to how many days ahead <input name="daysAhead" type="number" min="1" max="60" value="${ap.daysAhead || 7}"></label>
      <label>Hours of notice needed <input name="minNoticeHours" type="number" min="0" max="72" value="${ap.minNoticeHours ?? 2}"></label>
      <label>Bookings allowed per window <input name="maxPerWindow" type="number" min="1" max="20" value="${ap.maxPerWindow || 1}"></label>
      <label><input type="checkbox" name="needsAddress" ${ap.needsAddress ? "checked" : ""} style="display:inline;width:auto"> Ask for the service address</label>

      <h2>Answers to common questions</h2>
      <p class="muted">Write each as "Q: question" on one line and "A: answer" on the next, with a blank line between.</p>
      <label><textarea name="faqs" style="min-height:200px">${esc(faqText(p.faqs))}</textarea></label>
      <label>Rules for the assistant (one per line) <textarea name="rules">${esc(lines(p.rules))}</textarea></label>
      <label><input type="checkbox" name="notifySms" ${p.notifySms !== false ? "checked" : ""} style="display:inline;width:auto"> Text me about every call</label>

      <div class="savebar row"><button type="submit">Save</button><span id="saveStatus"></span></div>
    </form>
    <p><button class="ghost small" id="signOut" style="color:var(--muted)">Sign out</button></p>`;
}

async function saveProfile(form) {
  const f = new FormData(form);
  const get = (k) => String(f.get(k) || "").trim();
  const next = {
    ...profile,
    businessName: get("businessName"), ownerName: get("ownerName"), ownerFullName: get("ownerFullName"),
    ownerCell: get("ownerCell"), businessType: get("businessType"), location: get("location"),
    serviceArea: get("serviceArea"), website: get("website"), about: get("about"),
    services: get("services").split("\n").map((s) => s.trim()).filter(Boolean),
    greeting: get("greeting"), timezone: get("timezone"), emergencyService: get("emergencyService"),
    hours: Object.fromEntries(DAYS.map(([k]) => [k, textToHours(get("h_" + k))])),
    appointments: {
      ...profile.appointments,
      enabled: f.get("apptEnabled") === "on", kind: get("apptKind"),
      windowMinutes: +get("windowMinutes"), daysAhead: +get("daysAhead"),
      minNoticeHours: +get("minNoticeHours"), maxPerWindow: +get("maxPerWindow"),
      needsAddress: f.get("needsAddress") === "on",
    },
    faqs: parseFaqs(get("faqs")),
    rules: get("rules").split("\n").map((s) => s.trim()).filter(Boolean),
    notifySms: f.get("notifySms") === "on",
    promoEnabled: f.get("promoEnabled") === "on",
    promoText: get("promoText"),
  };
  const status = $("#saveStatus");
  try {
    profile = await api("profile", { method: "PUT", body: JSON.stringify(next) });
    status.className = "ok"; status.textContent = "Saved";
    $("#title").textContent = profile.businessName;
  } catch (e) {
    status.className = "error"; status.textContent = e.message;
  }
}

// ---------- Setup ----------
async function renderSetup() {
  const s = await api("setup");
  $("#setup").innerHTML = `
    <div class="card">
      <b>How it works</b>
      <p>When you don't answer, your carrier forwards the call to your assistant's number. The assistant picks up, answers questions, takes a message or books a visit, and texts you right away.</p>
    </div>
    <div class="card">
      <b>Your assistant's number</b>
      <p class="code">${s.aiNumber ? esc(fmtPhone(s.aiNumber)) : "Not set up yet"}</p>
      ${s.aiNumber ? "" : '<p class="muted">Your provider adds this number. Once it shows here, the buttons below fill it in.</p>'}
    </div>
    <h2>Turn on forwarding</h2>
    <p class="muted">Tap the button for your carrier. Your phone opens the dialer with the code filled in. Press call. You'll hear a tone or see a confirmation.</p>
    ${s.carriers.map((c) => `
      <div class="card">
        <b>${esc(c.carrier)}</b>
        <p class="muted">${esc(c.note)}</p>
        ${c.on ? `<div class="row">
          <a href="${s.aiNumber ? esc(c.onLink) : "#"}"><button class="small" ${s.aiNumber ? "" : "disabled"}>Turn on: ${esc(c.on)}</button></a>
          <a href="${esc(c.offLink)}"><button class="small secondary">Turn off: ${esc(c.off)}</button></a>
        </div>` : ""}
      </div>`).join("")}
    <div class="card">
      <b>Test it</b>
      <p>Call your cell from another phone and let it ring. The assistant should answer with your greeting.</p>
    </div>
    <p class="muted">Install this app: in Chrome, tap the three dots, then "Add to Home screen" or "Install app".</p>`;
}

// ---------- Customers ----------
// Who a phone number belongs to. The assistant greets known callers by name and
// never asks them for what's saved here. It also adds new callers itself.
function renderCustomers() {
  const list = records.contacts || [];
  const pickerOk = "contacts" in navigator && "select" in navigator.contacts;
  $("#customers").innerHTML = `
    <p class="muted">When one of these numbers calls, the assistant greets them by name and won't ask for their name, business or address. It adds new callers here by itself.</p>
    <div class="row">
      ${pickerOk ? '<button id="importPhone">Import from phone contacts</button>' : ""}
      <label class="ghost" style="margin:0"><button type="button" class="secondary" id="importFileBtn">Import contacts file</button>
        <input type="file" id="importFile" accept=".vcf,.csv,text/vcard,text/csv" hidden></label>
      <button class="secondary" id="addContact">Add customer</button>
    </div>
    <p class="muted">${pickerOk ? "" : "To import straight from the phone, open this app in Chrome on Android. "}A contacts file can be exported from Google Contacts (Export, vCard or Google CSV).</p>
    <p id="importStatus"></p>
    <h2>${list.length} customers</h2>
    <div id="newContact"></div>
    ${list.length ? list.map(contactCard).join("") : '<p class="empty">No customers yet.</p>'}`;
}

function contactCard(c, i) {
  return `
    <div class="card" data-contact="${esc(c.phone)}">
      <div class="contact-view">
        <div class="row spread"><b>${esc(c.business || c.name || "Unknown")}</b><span class="tag">${c.source === "call" ? "Learned on a call" : c.source === "phone" ? "From contacts" : "Added"}</span></div>
        ${c.business && c.name ? `<div>${esc(c.name)}</div>` : ""}
        <div>${callLink(c.phone)}</div>
        ${c.address ? `<div class="muted">${esc(c.address)}</div>` : ""}
        ${c.notes ? `<div class="muted">${esc(c.notes)}</div>` : ""}
        <div class="row" style="margin-top:6px"><button class="small secondary" data-edit-contact>Edit</button><button class="small danger" data-del-contact>Remove</button></div>
      </div>
      <form class="contact-form">${contactFields(c)}<div class="row"><button type="submit" class="small">Save</button><button type="button" class="small secondary" data-cancel-contact>Cancel</button></div></form>
    </div>`;
}

const contactFields = (c = {}) => `
  <label>Phone <input name="phone" type="tel" value="${esc(c.phone)}" required ${c.phone ? "readonly" : ""}></label>
  <label>Name <input name="name" value="${esc(c.name)}"></label>
  <label>Business <input name="business" value="${esc(c.business)}"></label>
  <label>Address <input name="address" value="${esc(c.address)}"></label>
  <label>Notes <input name="notes" value="${esc(c.notes)}"></label>`;

async function saveContacts(contacts, source = "app") {
  const r = await api("contacts", { method: "POST", body: JSON.stringify({ contacts, source }) });
  await load();
  renderCustomers();
  return r.saved;
}

async function importFromPhone() {
  try {
    const picked = await navigator.contacts.select(["name", "tel", "address"], { multiple: true });
    const list = [];
    for (const c of picked) {
      const addr = c.address?.[0];
      const address = addr ? [addr.addressLine?.join(" "), addr.city, addr.region, addr.postalCode].filter(Boolean).join(", ") : "";
      for (const tel of c.tel || []) list.push({ phone: tel, name: c.name?.[0] || "", address });
    }
    const n = await saveContacts(list, "phone");
    $("#importStatus").textContent = `Imported ${n} numbers.`;
  } catch (e) {
    $("#importStatus").textContent = e.message;
  }
}

/** Reads a vCard (.vcf) or Google Contacts CSV export. */
function parseContactsFile(text) {
  const out = [];
  if (/BEGIN:VCARD/i.test(text)) {
    for (const card of text.split(/END:VCARD/i)) {
      const lines = card.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
      const val = (re) => lines.filter((l) => re.test(l)).map((l) => l.slice(l.indexOf(":") + 1).trim());
      const name = val(/^FN[;:]/i)[0] || "";
      const org = (val(/^ORG[;:]/i)[0] || "").replace(/;+$/, "").replace(/;/g, " ");
      const adr = (val(/^ADR[;:]/i)[0] || "").split(";").filter(Boolean).join(", ");
      for (const tel of val(/^TEL[;:]/i)) out.push({ phone: tel, name, business: org, address: adr });
    }
    return out;
  }
  // CSV with a header row.
  const rows = text.split(/\r?\n/).filter(Boolean).map((line) => {
    const cells = []; let cur = "", q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"' && line[i + 1] === '"' && q) { cur += '"'; i++; }
      else if (ch === '"') q = !q;
      else if (ch === "," && !q) { cells.push(cur); cur = ""; }
      else cur += ch;
    }
    cells.push(cur);
    return cells;
  });
  const head = (rows.shift() || []).map((h) => h.toLowerCase());
  const col = (re) => head.findIndex((h) => re.test(h));
  const iName = col(/^name$|^full name$|display name/), iFirst = col(/^first name$|given name/), iLast = col(/^last name$|family name/);
  const iOrg = col(/organization.*name|^company/), iAddr = col(/address 1 - formatted|^address/);
  const phoneCols = head.map((h, i) => (/phone.*value|^phone|mobile/.test(h) ? i : -1)).filter((i) => i >= 0);
  for (const r of rows) {
    const name = (iName >= 0 ? r[iName] : [r[iFirst], r[iLast]].filter(Boolean).join(" ")) || "";
    for (const i of phoneCols) for (const tel of String(r[i] || "").split(":::")) {
      if (tel.trim()) out.push({ phone: tel.trim(), name, business: iOrg >= 0 ? r[iOrg] : "", address: iAddr >= 0 ? r[iAddr] : "" });
    }
  }
  return out;
}

// ---------- Help and support ----------
// Customers report a problem here. The business that runs support sees everyone's reports.
const STATUS = { new: "Waiting", working: "Technician is on it", fixed: "Fixed", explained: "Answered", needs_approval: "Needs approval", needs_owner: "Needs a person", closed: "Closed" };
// A setting as lines of plain text, so a change can show only the lines that differ.
function valueLines(field, v) {
  if (v == null) return ["Not set"];
  if (typeof v === "boolean") return [v ? "On" : "Off"];
  if (field === "hours") return DAYS.map(([k, n]) => `${n}: ${hoursToText(v[k]) || "Closed"}`);
  if (field === "faqs") return v.map((f) => `${f.q} ${f.a}`);
  return Array.isArray(v) ? v : [String(v)];
}
function changeHtml(c) {
  const before = valueLines(c.field, c.before), after = valueLines(c.field, c.after);
  const only = (a, b) => a.filter((l) => !b.includes(l)).map(esc).join("<br>") || "(nothing)";
  return `<div class="change"><b>${esc(c.label)}</b> (${esc(c.state)})<br><span class="muted">Before:</span> ${only(before, after)}<br><span class="muted">After:</span> ${only(after, before)}</div>`;
}

async function renderSupport() {
  const { desk, tickets } = await api("support");
  const draft = $("#helpForm textarea")?.value || "";
  const card = (t) => `
    <div class="card ${t.urgent ? "urgent" : ""}">
      <div class="row spread"><b>${esc(desk ? t.customerName || "Unknown caller" : "Your report")}</b><span class="tag ${esc(t.status)}">${STATUS[t.status] || esc(t.status)}</span></div>
      <div class="muted">${fmtWhen(t.createdAt, profile.timezone)}${desk ? ` · ${t.via === "app" ? "from their app" : "by phone"}` : ""}</div>
      ${desk && (t.callback || t.phone) ? `<div>${esc(t.name)} ${callLink(t.callback || t.phone)}</div>` : ""}
      <p>${esc(t.problem)}</p>
      ${desk ? `
        ${t.ownerReport ? `<p><b>Technician's report:</b> ${esc(t.ownerReport)}</p>` : ""}
        ${t.changes.map(changeHtml).join("")}
        ${t.customerReport ? `<p class="muted"><b>Customer was told:</b> ${esc(t.customerReport)}</p>` : ""}
        ${t.steps.length ? `<details class="transcript"><summary>What the technician did</summary>${t.steps.map((s) => `<p>${esc(s)}</p>`).join("")}</details>` : ""}
        <div class="row">${ticketButtons(t).map(([a, n, cls]) => `<button class="small ${cls}" data-ticket="${esc(t.id)}" data-act="${a}">${n}</button>`).join("")}</div>`
      : `<p>${esc(t.customerReport || "The technician is looking at it. Tap Refresh for the latest.")}</p>`}
    </div>`;
  $("#support").innerHTML = `
    <h2>Something not working?</h2>
    <form id="helpForm"><label>Tell the technician what's wrong <textarea name="problem" required maxlength="3000" placeholder="Like: it tells callers we're closed on Friday, but we're open.">${esc(draft)}</textarea></label>
      <button type="submit">Send to the technician</button> <span class="error" id="helpError"></span></form>
    <p class="muted">The technician checks your assistant and can fix its settings.</p>
    <h2>${desk ? "Customer problems" : "Your reports"}</h2>
    ${tickets.length ? tickets.map(card).join("") : '<p class="empty">None yet.</p>'}`;
}

function ticketButtons(t) {
  if (["new", "working"].includes(t.status)) return [];
  const out = [];
  if (t.status === "needs_approval") out.push(["approve", "Approve and apply", ""], ["decline", "Decline", "danger"]);
  if (t.changes.some((c) => c.state === "applied")) out.push(["undo", "Undo changes", "secondary"]);
  if (t.customerId && t.status !== "closed") out.push(["rerun", "Run again", "secondary"]);
  if (t.status !== "closed" && t.status !== "needs_approval") out.push(["close", "Close", "secondary"]);
  return out;
}

// ---------- Practice call ----------
// Talk to the assistant from the app. Nothing is saved and nobody is texted.
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const pc = { id: null, queue: [], muted: false, speaking: false, waiting: false, listening: false, rec: null, log: [], status: "" };

function renderPractice() {
  const active = !!pc.id;
  $("#practice").innerHTML = `
    <p class="muted">Practice talking to your assistant, like a customer would. Nothing is saved and nobody gets a text.</p>
    ${active ? `
      <div class="controls">
        <button id="pcMute" class="${pc.muted ? "muted" : "secondary"}">${pc.muted ? "Unmute" : "Mute"}</button>
        <button id="pcStop" class="secondary">Stop</button>
        <button id="pcHang" class="hangup">Hang up</button>
      </div>
      <p class="status" id="pcStatus">${esc(pc.status)}</p>` : `
      <label>Call as <select id="pcCallAs"><option value="">A new caller</option>${(records.contacts || []).map((c) => `<option value="${esc(c.phone)}">${esc(c.business || c.name)} (${esc(fmtPhone(c.phone))})</option>`).join("")}</select></label>
      <button id="pcStart" class="big">Start practice call</button>
      ${Recognition ? "" : '<p class="muted">This browser can\'t listen to your voice, so type instead. Chrome on Android can.</p>'}`}
    <div id="pcLog">${pc.log.map((l) => `<div class="bubble ${l.who}">${l.who === "note" ? "Would text you: " : ""}${esc(l.text)}</div>`).join("")}</div>
    ${active ? `<form id="pcForm" class="row" style="margin-top:10px"><input name="text" placeholder="Or type what a caller would say" style="flex:1;margin:0" autocomplete="off"><button type="submit">Send</button></form>` : ""}`;
  const log = $("#pcLog");
  log.lastElementChild?.scrollIntoView({ block: "nearest" });
}

function pcStatus(text) {
  pc.status = text;
  const el = $("#pcStatus");
  if (el) el.textContent = text;
}

// Speech queue: sentences are spoken in order as they arrive.
const PRACTICE_RATE = 1.2;
let pcVoice = null;
function pickVoice() {
  if (!("speechSynthesis" in window)) return null;
  const vs = speechSynthesis.getVoices().filter((v) => /^en[-_]US/i.test(v.lang));
  // Prefer natural-sounding American male voices.
  const order = [/andrew.*natural/i, /guy.*natural/i, /christopher.*natural/i, /eric.*natural/i, /brian.*natural/i, /natural/i, /\b(david|mark|guy|andrew|eric|brian)\b/i, /google us english/i];
  for (const re of order) { const v = vs.find((x) => re.test(x.name)); if (v) return v; }
  return vs[0] || null;
}
if ("speechSynthesis" in window) speechSynthesis.onvoiceschanged = () => { pcVoice = pickVoice(); };

function pcQueue(text) {
  pc.log.push({ who: "assistant", text });
  renderPractice();
  pc.queue.push(text);
  if (!pc.speaking) pcNext();
}

function pcNext() {
  const text = pc.queue.shift();
  if (!text || !pc.id) {
    pc.speaking = false;
    if (!pc.waiting) pcListen();
    return;
  }
  pc.speaking = true;
  pcStopListening();
  pcStatus("Assistant is talking. Tap Stop to cut it off.");
  const token = (pc.speakToken = {});
  const done = () => { if (pc.speakToken === token) pcNext(); };
  if (!("speechSynthesis" in window)) return done();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-US";
  u.rate = PRACTICE_RATE;
  pcVoice ||= pickVoice();
  if (pcVoice) u.voice = pcVoice;
  u.onend = u.onerror = done;
  speechSynthesis.speak(u);
}

function pcSilence() {
  pc.queue = [];
  pc.speakToken = null;
  pc.speaking = false;
  if ("speechSynthesis" in window) speechSynthesis.cancel();
}

// Same idea as the server's lib/turns.mjs: a breath after "and..." isn't the end of a turn.
const TRAILING = new Set("and but or so because cause cuz if then when while since that which who the a an my our your his her their this these those some any to for of in on at with from about like is are was were it's i'm we're um uh umm uhh er hmm well also just really kind sort maybe i we you".split(" "));
function holdFor(text) {
  const t = text.trim().toLowerCase();
  const last = t.replace(/[.!?]+$/, "").split(/\s+/).pop();
  if (!t || /[,\-]$/.test(t) || TRAILING.has(last)) return 2600; // mid-sentence: wait longer
  if (/[?!.]$/.test(t) && t.split(/\s+/).length >= 3) return 900; // sounds finished
  return 1500;
}

function pcListen() {
  if (!pc.id || pc.speaking || pc.waiting) return;
  if (pc.muted) return pcStatus("You're muted. Tap Unmute to talk, or type below.");
  if (!Recognition) return pcStatus("Type what a caller would say.");
  if (pc.listening) return;
  const rec = new Recognition();
  rec.lang = "en-US";
  rec.continuous = true;      // keep listening through short pauses
  rec.interimResults = true;  // know they're still talking
  pc.rec = rec;
  pc.listening = true;
  pc.heard = "";
  pcStatus("Listening... talk now.");
  rec.onresult = (e) => {
    let final = "", interim = "";
    for (let i = 0; i < e.results.length; i++) {
      if (e.results[i].isFinal) final += e.results[i][0].transcript + " ";
      else interim += e.results[i][0].transcript;
    }
    pc.heard = final.trim();
    clearTimeout(pc.holdTimer);
    if (interim.trim()) { pcStatus("Listening..."); return; } // still mid-phrase
    if (!pc.heard) return;
    // They paused. Wait to see if it's a breath or the end of what they wanted to say.
    pc.holdTimer = setTimeout(() => {
      const said = pc.heard;
      if (said && pc.listening) pcSend(said);
    }, holdFor(pc.heard));
  };
  rec.onerror = (e) => { if (e.error === "not-allowed") pcStatus("Allow the microphone to talk, or type below."); };
  rec.onend = () => {
    pc.listening = false;
    pc.rec = null;
    // The browser stops after long silence; start again unless muted, waiting or talking.
    if (pc.id && !pc.muted && !pc.waiting && !pc.speaking) {
      if (pc.heard) { clearTimeout(pc.holdTimer); const said = pc.heard; pc.heard = ""; return pcSend(said); }
      setTimeout(pcListen, 300);
    }
  };
  try { rec.start(); } catch { pc.listening = false; }
}

function pcStopListening() {
  clearTimeout(pc.holdTimer);
  pc.heard = "";
  if (pc.rec) { pc.rec.onend = null; pc.rec.abort(); }
  pc.rec = null;
  pc.listening = false;
}

async function pcSend(text) {
  if (!pc.id || pc.waiting) return;
  pcStopListening();
  pc.log.push({ who: "caller", text });
  pc.waiting = true;
  pc.cutOff = false;
  renderPractice();
  pcStatus("Assistant is thinking...");
  const id = pc.id;
  try {
    const res = await fetch(`/api/b/${auth.businessId}/practice/${id}/say`, {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${auth.key}` }, body: JSON.stringify({ text }),
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Something went wrong");
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "", final = null;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl); buf = buf.slice(nl + 1);
        if (!line.trim()) continue;
        const m = JSON.parse(line);
        if (pc.id !== id) return; // hung up meanwhile
        if (m.say && !pc.cutOff) pcQueue(m.say);
        if (m.done) final = m;
      }
    }
    if (pc.id !== id) return;
    pc.waiting = false;
    for (const n of final?.wouldText || []) pc.log.push({ who: "note", text: n });
    renderPractice();
    pc.cutOff = false;
    if (!pc.speaking) pcListen();
    if (final?.ended) {
      pcStatus("The assistant ended the call.");
      const wait = () => (pc.id === id && (pc.speaking ? setTimeout(wait, 500) : pcHangUp()));
      setTimeout(wait, 1000);
    }
  } catch (e) {
    pc.waiting = false;
    pcStatus(e.message);
    pcListen();
  }
}

async function pcStart() {
  const r = await api("practice", { method: "POST", body: JSON.stringify({ callerId: $("#pcCallAs")?.value || "" }) });
  Object.assign(pc, { id: r.id, muted: false, log: [], queue: [], waiting: false, cutOff: false });
  pcQueue(r.greeting);
}

function pcStop() {
  // Cut the assistant off mid-sentence, then hand the turn back to you.
  pcSilence();
  if (pc.waiting) {
    pc.cutOff = true;
    api(`practice/${pc.id}/stop`, { method: "POST" }).catch(() => {});
  }
  pcListen();
  if (!pc.listening && !pc.muted) pcStatus("Stopped. Your turn.");
}

function pcToggleMute() {
  pc.muted = !pc.muted;
  if (pc.muted) pcStopListening();
  renderPractice();
  if (pc.muted) pcStatus("You're muted. Tap Unmute to talk, or type below.");
  else if (pc.speaking) pcStatus("Assistant is talking. Tap Stop to cut it off.");
  else pcListen();
}

function pcHangUp() {
  const id = pc.id;
  pc.id = null;
  pc.waiting = false;
  pcSilence();
  pcStopListening();
  if (id) api(`practice/${id}`, { method: "DELETE" }).catch(() => {});
  pc.log.push({ who: "note", text: "Call ended." });
  renderPractice();
}

// ---------- shell ----------
async function load() {
  [profile, records] = await Promise.all([api("profile"), api("records")]);
  $("#title").textContent = profile.businessName;
  const unread = records.messages.filter((m) => !m.read).length;
  $('#tabs [data-view="inbox"]').textContent = unread ? `Messages (${unread})` : "Messages";
  const sup = await api("support").catch(() => null); // not on every server
  const waiting = sup?.desk ? sup.tickets.filter((t) => ["needs_approval", "needs_owner"].includes(t.status)).length : 0;
  const tab = $('#tabs [data-view="support"]');
  tab.hidden = !sup;
  $('#tabs [data-view="calls"]').hidden = !sup?.desk;
  if (!sup?.desk && view === "calls") view = "inbox";
  tab.textContent = sup?.desk ? `Support${waiting ? ` (${waiting})` : ""}` : "Help";
}

const callsUi = { api, el: $("#calls"), esc, fmtWhen, fmtTime, callLink, fmtPhone, showing: () => view === "calls" && !document.hidden };

async function show(v) {
  if (v !== "practice" && pc.id) pcHangUp();
  view = v;
  document.querySelectorAll(".view").forEach((el) => (el.hidden = el.id !== v));
  const signedIn = v !== "login";
  $("#tabs").hidden = !signedIn;
  $("#refresh").hidden = !signedIn;
  if (!signedIn) return;
  localStorage.setItem("view", v);
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.view === v));
  try {
    if (v === "inbox") renderInbox();
    if (v === "calls") await renderCalls(callsUi);
    if (v === "bookings") renderBookings();
    if (v === "business") renderBusiness();
    if (v === "setup") await renderSetup();
    if (v === "practice") renderPractice();
    if (v === "customers") renderCustomers();
    if (v === "support") await renderSupport();
  } catch (e) {
    $("#" + v).innerHTML = `<p class="error">${esc(e.message)}</p>`;
  }
}

async function refresh() {
  await load();
  if (!["business", "practice", "customers"].includes(view)) show(view); // don't wipe unsaved edits or a live practice call
}

document.addEventListener("click", async (e) => {
  const t = e.target.closest("button");
  if (!t) return;
  if (t.dataset.view) return show(t.dataset.view);
  if (t.id === "refresh") return refresh();
  if (t.closest("#calls") && (await callsClick(callsUi, t))) return;
  if (t.id === "alertsOn") return alertsOn();
  if (t.id === "alertsOff") return alertsOff();
  if (t.id === "testAlert") return api("push/test", { method: "POST" }).then((r) => { if (!r.sent) alert("No phone got it. Turn alerts off and on again."); });
  if (t.id === "signOut") return signOut();
  if (t.id === "importPhone") return importFromPhone();
  if (t.id === "importFileBtn") return $("#importFile").click();
  if (t.id === "addContact") {
    $("#newContact").innerHTML = `<div class="card editing" data-contact=""><form class="contact-form">${contactFields()}<div class="row"><button type="submit" class="small">Save</button><button type="button" class="small secondary" data-cancel-contact>Cancel</button></div></form></div>`;
    return;
  }
  if (t.hasAttribute("data-edit-contact")) return t.closest(".card").classList.add("editing");
  if (t.hasAttribute("data-cancel-contact")) return renderCustomers();
  if (t.hasAttribute("data-del-contact")) {
    await api(`contacts/${encodeURIComponent(t.closest(".card").dataset.contact)}`, { method: "DELETE" });
    await load();
    return renderCustomers();
  }
  if (t.id === "pcStart") return pcStart().catch((err) => { $("#practice").insertAdjacentHTML("afterbegin", `<p class="error">${esc(err.message)}</p>`); });
  if (t.id === "pcMute") return pcToggleMute();
  if (t.id === "pcStop") return pcStop();
  if (t.id === "pcHang") return pcHangUp();
  if (t.dataset.ticket) {
    t.disabled = true;
    const error = await api(`support/${t.dataset.ticket}/${t.dataset.act}`, { method: "POST" }).then(() => "", (err) => err.message);
    await load(); // settings may have changed
    await renderSupport();
    $("#helpError").textContent = error;
    return;
  }
  if (t.dataset.read) {
    await api(`messages/${t.dataset.read}`, { method: "PATCH", body: JSON.stringify({ read: t.dataset.val === "true" }) });
    return refresh();
  }
  if (t.dataset.appt) {
    await api(`appointments/${t.dataset.appt}`, { method: "PATCH", body: JSON.stringify({ status: t.dataset.status }) });
    return refresh();
  }
});

document.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (e.target.id === "profileForm") return saveProfile(e.target);
  if (e.target.classList.contains("contact-form")) {
    const f = Object.fromEntries(new FormData(e.target));
    await saveContacts([f], "app");
    return;
  }
  if (e.target.id === "pcForm") {
    const text = String(new FormData(e.target).get("text") || "").trim();
    if (text) pcSend(text);
    return;
  }
  if (e.target.id === "helpForm") {
    const box = e.target.elements.problem;
    try {
      await api("support", { method: "POST", body: JSON.stringify({ problem: box.value }) });
      box.value = "";
      await renderSupport();
    } catch (err) { $("#helpError").textContent = err.message; }
    return;
  }
  if (e.target.id === "loginForm") {
    const f = new FormData(e.target);
    const res = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ businessId: f.get("businessId").trim().toLowerCase(), key: f.get("key").trim() }) });
    const body = await res.json();
    if (!res.ok) { $("#loginError").textContent = body.error; return; }
    auth = { businessId: body.profile.id, key: f.get("key").trim() };
    localStorage.setItem("auth", JSON.stringify(auth));
    await load();
    show("inbox");
  }
});

document.addEventListener("change", async (e) => {
  if (e.target.closest("#calls")) return callsChange(callsUi, e.target);
  if (e.target.id !== "importFile" || !e.target.files[0]) return;
  const list = parseContactsFile(await e.target.files[0].text());
  const n = list.length ? await saveContacts(list, "phone") : 0;
  $("#importStatus").textContent = list.length ? `Imported ${n} numbers.` : "No contacts found in that file.";
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
  navigator.serviceWorker.addEventListener("message", (e) => { if (e.data === "refresh" && auth) refresh(); });
}
document.addEventListener("visibilitychange", () => { if (!document.hidden && auth) refresh().catch(() => {}); });

if (auth) load().then(() => show(view)).catch(() => {});
else show("login");
