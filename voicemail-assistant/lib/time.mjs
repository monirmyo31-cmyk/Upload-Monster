// Time helpers that work in the business's own time zone (no dependencies).

const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

function parts(date, timeZone) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", weekday: "short",
  });
  const out = {};
  for (const p of fmt.formatToParts(date)) out[p.type] = p.value;
  return {
    year: +out.year, month: +out.month, day: +out.day,
    hour: +out.hour, minute: +out.minute, second: +out.second,
    weekday: out.weekday.toLowerCase().slice(0, 3),
  };
}

/** Offset of `timeZone` from UTC at `date`, in minutes (e.g. -300 for EST). */
function offsetMinutes(date, timeZone) {
  const p = parts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - date.getTime()) / 60000);
}

/** Wall-clock time in a zone -> Date. dateStr "YYYY-MM-DD", timeStr "HH:MM". */
export function zonedToDate(dateStr, timeStr, timeZone) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = timeStr.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let off = offsetMinutes(new Date(guess), timeZone);
  let t = guess - off * 60000;
  const off2 = offsetMinutes(new Date(t), timeZone);
  if (off2 !== off) t = guess - off2 * 60000; // DST edge
  return new Date(t);
}

/** Local calendar date "YYYY-MM-DD" of `date` in the zone. */
export function localDate(date, timeZone) {
  const p = parts(date, timeZone);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

export function weekdayKey(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return DAY_KEYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

/** "Friday, December 19 at 9:00 AM" in the zone. */
export function speakable(date, timeZone) {
  const day = new Intl.DateTimeFormat("en-US", {
    timeZone, weekday: "long", month: "long", day: "numeric",
  }).format(date);
  return `${day} at ${speakableTime(date, timeZone)}`;
}

export function speakableTime(date, timeZone) {
  return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(date);
}

/** True if `date` falls inside the business's posted hours. */
export function isOpen(date, business) {
  const tz = business.timezone;
  const day = localDate(date, tz);
  const ranges = business.hours?.[weekdayKey(day)] || [];
  return ranges.some(([a, b]) => date >= zonedToDate(day, a, tz) && date < zonedToDate(day, b, tz));
}

export function nowDescription(date, business) {
  const tz = business.timezone;
  const s = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, weekday: "long", year: "numeric", month: "long", day: "numeric",
    hour: "numeric", minute: "2-digit", timeZoneName: "short",
  }).format(date);
  if (!Object.keys(business.hours || {}).length) return s;
  return `${s} (${isOpen(date, business) ? "during business hours" : "outside business hours"})`;
}
