// Where a US or Canadian phone number was issued, from its first six digits.
// That is where the number is from, not where the caller is: people keep their cell when they move.
// area-codes.json is built from Google's libphonenumber geocoding data (Apache License 2.0).
import fs from "node:fs";

const AREAS = JSON.parse(fs.readFileSync(new URL("./area-codes.json", import.meta.url), "utf8"));
const TOLL_FREE = new Set(["800", "833", "844", "855", "866", "877", "888"]);

/** "Cleveland, OH", or the state when the city isn't known, or "" when we can't tell. */
export function numberPlace(phone) {
  const m = String(phone || "").match(/^\+1(\d{3})(\d{3})\d{4}$/);
  if (!m) return "";
  if (TOLL_FREE.has(m[1])) return "Toll-free number";
  const area = AREAS[m[1]];
  if (!area) return "";
  for (const [city, prefixes] of Object.entries(area.cities || {})) {
    if (prefixes.split(" ").includes(m[2])) return city;
  }
  return area.name;
}
