// Works out which arrival windows can still be offered to a caller.
import { zonedToDate, localDate, weekdayKey, addDays, speakable, speakableTime } from "./time.mjs";

/**
 * @param business  business profile
 * @param booked    existing appointments [{ windowStart: ISO, status }]
 * @param now       Date
 * @param opts      { fromDate?: "YYYY-MM-DD", days?: number, limit?: number }
 * @returns [{ id, start, end, label }]
 */
export function openWindows(business, booked, now = new Date(), opts = {}) {
  const tz = business.timezone;
  const cfg = business.appointments || {};
  const winMin = cfg.windowMinutes || 120;
  const minNotice = (cfg.minNoticeHours ?? 2) * 3600000;
  const maxPer = cfg.maxPerWindow || 1;
  const daysAhead = cfg.daysAhead || 7;
  const today = localDate(now, tz);
  let from = opts.fromDate && opts.fromDate > today ? opts.fromDate : today;
  const lastDay = addDays(today, daysAhead);
  const days = Math.min(opts.days || daysAhead, daysAhead);
  const limit = opts.limit || 8;

  const taken = new Map();
  for (const a of booked) {
    if (a.status === "cancelled") continue;
    taken.set(a.windowStart, (taken.get(a.windowStart) || 0) + 1);
  }

  const out = [];
  for (let i = 0; i < days && out.length < limit; i++) {
    const day = addDays(from, i);
    if (day > lastDay) break;
    for (const [open, close] of business.hours?.[weekdayKey(day)] || []) {
      const closeAt = zonedToDate(day, close, tz).getTime();
      let t = zonedToDate(day, open, tz).getTime();
      // A window must end by closing time.
      while (t + winMin * 60000 <= closeAt && out.length < limit) {
        const start = new Date(t);
        const iso = start.toISOString();
        if (t - now.getTime() >= minNotice && (taken.get(iso) || 0) < maxPer) {
          const end = new Date(t + winMin * 60000);
          out.push({
            id: iso,
            start: iso,
            end: end.toISOString(),
            label: `${speakable(start, tz)} to ${speakableTime(end, tz)}`,
          });
        }
        t += winMin * 60000;
      }
    }
  }
  return out;
}

/** True if `windowStart` is still one of the offered windows. */
export function isWindowOpen(business, booked, windowStart, now = new Date()) {
  const day = localDate(new Date(windowStart), business.timezone);
  return openWindows(business, booked, now, { fromDate: day, days: 1, limit: 50 })
    .some((w) => w.start === new Date(windowStart).toISOString());
}
