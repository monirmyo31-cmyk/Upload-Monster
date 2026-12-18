// Owner app: messages, bookings, what the assistant knows, and phone setup.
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

// ---------- shell ----------
async function load() {
  [profile, records] = await Promise.all([api("profile"), api("records")]);
  $("#title").textContent = profile.businessName;
  const unread = records.messages.filter((m) => !m.read).length;
  $('#tabs [data-view="inbox"]').textContent = unread ? `Messages (${unread})` : "Messages";
}

async function show(v) {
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
    if (v === "bookings") renderBookings();
    if (v === "business") renderBusiness();
    if (v === "setup") await renderSetup();
  } catch (e) {
    $("#" + v).innerHTML = `<p class="error">${esc(e.message)}</p>`;
  }
}

async function refresh() {
  await load();
  if (view !== "business") show(view); // don't wipe unsaved edits
}

document.addEventListener("click", async (e) => {
  const t = e.target.closest("button");
  if (!t) return;
  if (t.dataset.view) return show(t.dataset.view);
  if (t.id === "refresh") return refresh();
  if (t.id === "signOut") return signOut();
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

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
document.addEventListener("visibilitychange", () => { if (!document.hidden && auth) refresh().catch(() => {}); });

if (auth) load().then(() => show(view)).catch(() => {});
else show("login");
