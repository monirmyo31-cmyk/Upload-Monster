// The business's customer list: who a phone number belongs to.
// Filled from the owner's phone contacts and from what callers tell the assistant.
import { normalize } from "./store.mjs";

const key = (phone) => String(phone || "").replace(/\D/g, "").slice(-10);

export function findContact(rec, phone) {
  const k = key(phone);
  if (k.length < 10) return null;
  return (rec.contacts || []).find((c) => key(c.phone) === k) || null;
}

const BUSINESS_WORDS = /\b(pizza|pizzeria|grill|bar|pub|tavern|restaurant|cafe|café|diner|kitchen|bistro|eatery|shop|store|market|deli|bakery|bbq|wings|taco|sushi|steak|house|lounge|club|hotel|inn|llc|inc|co|company|corp|church|school)\b|&|\d/i;

/** Phone contacts are often saved as a place ("Pizza shop 83 Madison"), not a person. */
export function splitContactName(name) {
  const n = String(name || "").trim();
  return BUSINESS_WORDS.test(n) ? { name: "", business: n } : { name: n, business: "" };
}

/**
 * Adds or updates a contact. Empty fields never overwrite what we know.
 * `source` is "phone" (imported from contacts) or "call" (learned on a call).
 */
export function upsertContact(rec, info, source, now = new Date()) {
  const phone = normalize(info.phone);
  if (source === "phone" && info.name && !info.business) info = { ...info, ...splitContactName(info.name) };
  if (key(phone).length < 10) return null;
  rec.contacts ||= [];
  let c = findContact(rec, phone);
  if (!c) {
    c = { phone, name: "", business: "", address: "", notes: "", source, createdAt: now.toISOString() };
    rec.contacts.push(c);
  }
  for (const f of ["name", "business", "address", "notes"]) {
    const v = String(info[f] ?? "").trim();
    if (!v) continue;
    // A name saved from the phone's contacts is what the owner calls them; keep it.
    if (f === "name" && c.name && c.source === "phone" && source === "call") continue;
    c[f] = f === "notes" && c.notes && !c.notes.includes(v) ? `${c.notes}; ${v}` : v;
  }
  c.updatedAt = now.toISOString();
  return c;
}

/** Text for the assistant about a known caller. */
export function contactPrompt(c) {
  if (!c) return "Caller is not in the customer list yet. When you learn their name, business or address, call save_caller.";
  const parts = [
    c.name && `Name: ${c.name}`,
    c.business && `Business: ${c.business}`,
    c.address && `Address: ${c.address}`,
    c.notes && `Notes: ${c.notes}`,
  ].filter(Boolean).join("\n");
  return `KNOWN CALLER, already in the customer list:
${parts}
Greet them like a regular. Do NOT ask for anything listed above: use it (for example, book the visit at that address). Don't ask whether the caller ID is the best number either. Only ask for details that are missing, and save them with save_caller. If they say something changed (new address, different location), save the change.`;
}

/** "Tony" from "Tony Russo" or "Tony's Pizza (Tony)". */
export function firstName(c) {
  const n = String(c?.name || "").trim();
  if (!n) return "";
  return n.split(/\s+/)[0].replace(/[^A-Za-z'-]/g, "");
}

/** Personal greeting for a known caller. */
export function greetingFor(business, c) {
  const g = business.greeting || "";
  // Only a person's first name: a saved label like "Pizza shop 83 Madison" isn't something to say out loud.
  const who = firstName(c);
  if (!who) return g;
  if (/^(hi|hey|hello)\b[,!]?\s*/i.test(g)) return g.replace(/^(hi|hey|hello)\b[,!]?\s*/i, `Hi ${who}, `);
  return `Hi ${who}! ${g}`;
}
