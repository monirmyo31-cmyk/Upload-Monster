// Rules for what a valid business profile looks like, and which settings the AI technician may touch.

export function checkProfile(b) {
  if (!b || typeof b !== "object") return "Missing profile";
  if (!String(b.businessName || "").trim()) return "Business name is required";
  if (!String(b.greeting || "").trim()) return "Greeting is required";
  try { new Intl.DateTimeFormat("en-US", { timeZone: b.timezone }); } catch { return "Unknown time zone"; }
  for (const [day, ranges] of Object.entries(b.hours || {})) {
    if (!Array.isArray(ranges)) return `Hours for ${day} look wrong`;
    for (const r of ranges) {
      if (!Array.isArray(r) || r.length !== 2 || !r.every((t) => /^\d{2}:\d{2}$/.test(t)) || r[0] >= r[1]) {
        return `Hours for ${day} look wrong`;
      }
    }
  }
  return null;
}

const text = (max) => (v) => typeof v === "string" && v.length <= max;
const textList = (v) => Array.isArray(v) && v.length <= 60 && v.every(text(500));
const bool = (v) => typeof v === "boolean";
const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

/**
 * Settings the technician may change. Left out on purpose: the owner's cell (it's how we
 * recognise customers), the AI phone number, the voice and the sign-off ad (paid option).
 */
export const FIXABLE = {
  greeting: { label: "Greeting", ok: (v) => text(600)(v) && !!v.trim() },
  hours: { label: "Business hours", ok: (v) => !!v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).every((d) => DAYS.includes(d)) },
  services: { label: "Services", ok: textList },
  faqs: { label: "Answers to common questions", ok: (v) => Array.isArray(v) && v.length <= 60 && v.every((f) => f && text(500)(f.q) && text(1000)(f.a)) },
  rules: { label: "Rules for the assistant", ok: textList },
  emergencyService: { label: "Emergencies", ok: text(1000) },
  notifySms: { label: "Text alerts", ok: bool },
  callAlerts: { label: "Call alerts", ok: bool },
  bookings: { label: "Booking visits", ok: bool },
};

export const getSetting = (p, field) => (field === "bookings" ? !!p.appointments?.enabled : p[field]);

/** A copy of the profile with one setting changed. Throws if the setting or value isn't allowed. */
export function withSetting(p, field, value) {
  const rule = Object.hasOwn(FIXABLE, field) ? FIXABLE[field] : null;
  if (!rule) throw new Error(`"${field}" can't be changed by the technician`);
  if (!rule.ok(value)) throw new Error(`That isn't a valid value for ${rule.label}`);
  const next = field === "bookings"
    ? { ...p, appointments: { ...p.appointments, enabled: value } }
    : { ...p, [field]: value };
  const problem = checkProfile(next);
  if (problem) throw new Error(problem);
  return next;
}
