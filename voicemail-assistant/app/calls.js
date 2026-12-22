// Calls tab: who called, which number they rang, where the number is from, and what that says for marketing.
// Only the business that runs the service has this tab.
let line = "", days = 7, timer = null, shown = 0;

const RESULTS = {
  booking: ["Booked a visit", "confirmed"], message: ["Left a message", ""], ticket: ["Support report", ""],
  talked: ["Talked, left nothing", "quiet"], none: ["Hung up", "quiet"], unknown: ["No details saved", "quiet"], outgoing: ["We called them", "quiet"],
};
const PERIODS = [[1, "Today"], [7, "Last 7 days"], [30, "Last 30 days"], [0, "All time"]];
const pct = (n, of) => (of ? `${Math.round((100 * n) / of)}%` : "0%");
const length = (s) => (s < 60 ? `${s} sec` : `${Math.floor(s / 60)} min ${s % 60} sec`);
const hourName = (h) => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;
const dayName = (d, opts = { month: "short", day: "numeric" }) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...opts }).format(new Date(`${d}T12:00:00Z`));

export async function renderCalls(ui) {
  const mine = ++shown;
  const data = await ui.api(`calls?line=${encodeURIComponent(line)}&days=${days}`);
  if (mine !== shown) return; // a newer choice is loading
  const { esc } = ui;
  const s = data.stats, tz = data.timezone;
  const lineName = (id) => data.lines.find((l) => l.id === id)?.name || "";
  const numberName = (n) => {
    const l = data.lines.find((x) => x.number === n);
    return l ? `${l.name} line` : "Forwarded from this cell";
  };
  const busiest = s.byHour.indexOf(Math.max(...s.byHour));

  ui.el.innerHTML = `
    <div class="row filters">
      <label>Period <select id="callDays">${PERIODS.map(([d, n]) => `<option value="${d}" ${d === days ? "selected" : ""}>${n}</option>`).join("")}</select></label>
      <label>Line <select id="callLine"><option value="">All lines</option>${data.lines.map((l) => `<option value="${esc(l.id)}" ${l.id === line ? "selected" : ""}>${esc(l.name)} ${esc(ui.fmtPhone(l.number))}</option>`).join("")}</select></label>
    </div>
    <div class="row spread"><span class="muted">${data.updatedAt ? `Updated ${ui.fmtWhen(data.updatedAt, tz)}.` : "Not updated yet."}${data.nextAt ? ` Next update ${ui.fmtTime(data.nextAt, tz)}.` : ""} Ohio time.</span>
      <button class="small secondary" id="callsNow">Update now</button></div>
    ${data.error ? `<p class="error">${esc(data.error)}</p>` : ""}

    <div class="tiles">
      ${tile("Calls", s.calls, "How often the phone rang. When you advertise, watch if this goes up.")}
      ${tile("Different people", s.people, `${s.repeat} of them called more than once. New people show your marketing is reaching someone. Repeat callers show they trust the business.`)}
      ${tile("Leads", s.leads, `${pct(s.leads, s.calls)} of calls. A lead is a call that left a message or booked a visit (${s.bookings} booked). This matters more than the number of calls.`)}
      ${tile("After hours", s.afterHours, `${pct(s.afterHours, s.calls)} of calls came while the business was closed. A good selling point: these would have gone to voicemail.`)}
      ${tile("Average call", length(s.averageSeconds), "Longer calls usually mean real interest. Very short ones are often wrong numbers or spam.")}
    </div>

    <h2>Calls per day</h2>
    <div class="card">${columns(s.byDay.slice(-31).map((d) => ({ name: dayName(d.label, { weekday: "short", month: "short", day: "numeric" }), tick: dayName(d.label), count: d.count })), esc)}
      <p class="muted">Post an ad, then look here for a jump in the next days. That is how you tell if it worked.${s.byDay.length > 31 ? " Showing the last 31 days." : ""}</p></div>

    <h2>Time of day</h2>
    <div class="card">${columns(s.byHour.map((count, h) => ({ name: `${hourName(h)} to ${hourName((h + 1) % 24)}`, tick: hourName(h), count })), esc)}
      <p class="muted">${s.calls ? `Busiest: ${hourName(busiest)} to ${hourName((busiest + 1) % 24)}. ` : ""}Run ads and posts shortly before the busy hours, when people are ready to call.</p></div>

    <h2>Where callers' numbers are from</h2>
    <div class="card">${bars(s.places.slice(0, 10).map((p) => ({ name: esc(p.label), count: p.count })))}
      <p class="muted">Counts people, not calls. This is where the phone number was issued, not where the person is standing. Someone who moved keeps their old number. Use it to choose which cities to advertise in.${s.places.length > 10 ? ` ${s.places.length - 10} more places not shown.` : ""}</p></div>

    <h2>Numbers people dialed</h2>
    <div class="card">${bars(s.dialed.map((d) => ({ name: `${esc(ui.fmtPhone(d.label))}<br><span class="muted">${esc(numberName(d.label))}</span>`, count: d.count })))}
      <p class="muted">Tip: put a different phone number on each ad. Then this list tells you which ad made people call. That is called call tracking.</p></div>

    <h2>Every call</h2>
    <div class="row"><button class="small secondary" id="callsExport">Download all conversations</button><span class="muted">Every conversation is saved word for word, on every line.</span></div>
    ${data.rows.length ? data.rows.map(card).join("") : '<p class="empty">No calls in this period.</p>'}
    ${data.total > data.rows.length ? `<p class="muted">Showing the newest ${data.rows.length} of ${data.total}.</p>` : ""}
    <p class="muted">Before you call or text these people to sell something: US law requires their written OK for marketing texts and automated calls, and you must skip numbers on the Do Not Call list.</p>`;

  function card(r) {
    const [label, cls] = RESULTS[r.result] || [r.result, ""];
    const who = r.business || r.name || (r.internal ? "Your own line" : r.phone ? "Name not known" : "Hidden number");
    const dialed = r.direction === "out" ? `Called from the ${esc(lineName(r.line) || "assistant")} line`
      : r.forwardedFrom ? `Dialed ${esc(ui.fmtPhone(r.forwardedFrom))}, forwarded to ${esc(lineName(r.line) || ui.fmtPhone(r.dialed))}`
      : `Rang ${esc(ui.fmtPhone(r.dialed))}${lineName(r.line) ? ` (${esc(lineName(r.line))})` : ""}`;
    const status = ["busy", "no-answer", "failed", "canceled"].includes(r.status) ? " · not answered" : ` · ${length(r.seconds)}`;
    return `<div class="card ${r.urgent ? "urgent" : ""} ${r.counted ? "" : "uncounted"}">
      <div class="row spread"><b>${esc(who)}</b><span class="muted">${ui.fmtWhen(r.at, tz)}</span></div>
      ${r.business && r.name ? `<div>${esc(r.name)}</div>` : ""}
      <div class="row">${r.phone ? ui.callLink(r.phone) : ""}<span class="tag ${cls}">${label}</span>${r.urgent ? '<span class="tag urgent">Urgent</span>' : ""}${r.afterHours ? '<span class="tag quiet">After hours</span>' : ""}</div>
      ${r.place ? `<div class="muted">Number from ${esc(r.place)}</div>` : ""}
      ${r.address ? `<div class="muted">Address they gave: ${esc(r.address)}</div>` : ""}
      <div class="muted">${dialed}${status}</div>
      ${r.about ? `<p>${esc(r.about)}</p>` : ""}
      ${r.conversation ? `<div class="row"><button class="small secondary" data-talk="${esc(r.id)}" aria-expanded="false">Read the conversation</button></div><div class="talk" hidden></div>` : ""}
      ${r.internal ? '<div class="muted">This is one of our lines or an owner\'s cell, so it isn\'t counted above.</div>'
        : r.phone && r.direction === "in" ? `<div class="row"><button class="small secondary" data-ignore="${esc(r.phone)}" data-val="${!r.ignored}">${r.ignored ? "Count this number again" : "Not a customer"}</button>${r.ignored ? '<span class="muted">Not counted above.</span>' : ""}</div>` : ""}
    </div>`;
  }

  clearTimeout(timer);
  if (data.nextAt) {
    const wait = Math.max(60_000, new Date(data.nextAt) - Date.now() + 15_000);
    timer = setTimeout(() => ui.showing() && renderCalls(ui).catch(() => {}), wait);
  }
}

const tile = (label, value, meaning) => `<div class="card tile"><div>${label}</div><strong>${value}</strong><p class="muted">${meaning}</p></div>`;

/** Columns with a readout line: hover, tap or tab to a column to see its number. */
function columns(items, esc) {
  const max = Math.max(1, ...items.map((i) => i.count));
  const every = Math.max(1, Math.ceil(items.length / 6));
  return `<div class="readout" aria-live="polite">Most: ${max === 1 && !items.some((i) => i.count) ? 0 : max}. Tap a bar for its number.</div>
    <div class="columns">${items.map((i, n) => `<button type="button" class="col" data-readout="${esc(`${i.name}: ${i.count} ${i.count === 1 ? "call" : "calls"}`)}" aria-label="${esc(`${i.name}: ${i.count}`)}">
      <span class="plot"><span class="fill" style="height:${(100 * i.count) / max}%"></span></span><span class="tick">${n % every === 0 ? esc(i.tick) : ""}</span></button>`).join("")}</div>`;
}

/** `name` is HTML, escaped by the caller. */
function bars(items) {
  if (!items.length) return '<p class="muted">Nothing yet.</p>';
  const max = Math.max(...items.map((i) => i.count));
  return items.map((i) => `<div class="bar"><span>${i.name}</span><span class="track"><span class="fill" style="width:${(100 * i.count) / max}%"></span><b>${i.count}</b></span></div>`).join("");
}

function readout(e) {
  const col = e.target.closest?.("[data-readout]");
  if (col) col.closest(".card").querySelector(".readout").textContent = col.dataset.readout;
}
document.addEventListener("pointerover", readout);
document.addEventListener("focusin", readout);

/** True when the click was handled here. */
export async function callsClick(ui, t) {
  if (t.dataset.readout) { readout({ target: t }); return true; }
  if (t.dataset.talk) { await toggleTalk(ui, t); return true; }
  if (t.id === "callsExport") { await download(ui, t); return true; }
  if (t.id !== "callsNow" && !t.dataset.ignore) return false;
  t.disabled = true;
  try {
    if (t.dataset.ignore) await ui.api("calls/ignore", { method: "POST", body: JSON.stringify({ phone: t.dataset.ignore, ignore: t.dataset.val === "true" }) });
    else await ui.api("calls/refresh", { method: "POST" });
    await renderCalls(ui);
  } catch (e) {
    t.disabled = false;
    alert(e.message);
  }
  return true;
}

async function toggleTalk(ui, t) {
  const box = t.parentElement.nextElementSibling;
  if (!box.innerHTML) {
    t.disabled = true;
    try {
      const { conversation } = await ui.api(`calls/${encodeURIComponent(t.dataset.talk)}`);
      box.innerHTML = conversation.map((m) => `<div class="bubble ${m.who === "caller" ? "caller" : "assistant"}"><b>${m.who === "caller" ? "Caller" : "Assistant"}</b><br>${ui.esc(m.text)}</div>`).join("");
    } catch (e) {
      return alert(e.message);
    } finally { t.disabled = false; }
  }
  box.hidden = !box.hidden;
  t.textContent = box.hidden ? "Read the conversation" : "Close the conversation";
  t.setAttribute("aria-expanded", String(!box.hidden));
}

async function download(ui, t) {
  t.disabled = true;
  try {
    const { text } = await ui.api("calls/export");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text || "No conversations yet."], { type: "text/plain" }));
    a.download = `conversations-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  } catch (e) { alert(e.message); } finally { t.disabled = false; }
}

export async function callsChange(ui, el) {
  if (el.id === "callDays") days = +el.value;
  if (el.id === "callLine") line = el.value;
  ui.el.style.opacity = .5;
  try { await renderCalls(ui); } catch (e) { alert(e.message); } finally { ui.el.style.opacity = ""; }
}
