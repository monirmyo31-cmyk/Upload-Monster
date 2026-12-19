// Adds a business: node scripts/new-business.mjs <id> "<Business name>" "<Owner first name>" <owner cell> [AI number]
// Then sign in to the app with the printed key and fill in the rest of the profile.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Store, normalize } from "../lib/store.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const [id, businessName, ownerName, ownerCell, aiNumber = ""] = process.argv.slice(2);
if (!id || !/^[a-z0-9-]+$/.test(id) || !businessName || !ownerName || !ownerCell) {
  console.error('Usage: npm run new-business -- <id-like-this> "Business Name" "Owner" <owner cell> [AI number]');
  process.exit(1);
}
const store = new Store(process.env.DATA_DIR || path.join(here, "..", "data"));
if (store.hasBusiness(id)) {
  console.error(`"${id}" already exists.`);
  process.exit(1);
}
store.createBusiness({
  id, businessName, ownerName, ownerFullName: ownerName,
  ownerCell: normalize(ownerCell), aiNumber: normalize(aiNumber),
  website: "", location: "", serviceArea: "", timezone: "America/New_York",
  businessType: "", about: "", services: [],
  hours: { mon: [["09:00", "17:00"]], tue: [["09:00", "17:00"]], wed: [["09:00", "17:00"]], thu: [["09:00", "17:00"]], fri: [["09:00", "17:00"]], sat: [], sun: [] },
  emergencyService: "",
  appointments: { enabled: true, kind: "appointment", windowMinutes: 60, daysAhead: 14, minNoticeHours: 2, maxPerWindow: 1, needsAddress: false },
  faqs: [], rules: [],
  greeting: `Hi, you've reached ${businessName}. ${ownerName} can't pick up right now. I'm the assistant. I can take a message, answer questions, or book an appointment. How can I help?`,
  voice: "", notifySms: true,
});
