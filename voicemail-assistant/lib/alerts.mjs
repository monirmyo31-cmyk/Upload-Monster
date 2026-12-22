// When the assistant phones the owner about something it took down.
// Urgent: any time. Other messages and bookings: 7 AM to 9 PM the business's time.
// Off unless the profile has callAlerts: true.
// Calls that left nothing ("Missed call ...") only go to the app.

export function shouldCallOwner(business, text, now) {
  if (business.callAlerts !== true || !business.ownerCell || !business.aiNumber) return false;
  if (/^Missed call/.test(text)) return false;
  if (text.startsWith("URGENT ")) return true;
  const hour = +new Intl.DateTimeFormat("en-US", { timeZone: business.timezone || "America/New_York", hour: "numeric", hourCycle: "h23" }).format(now);
  return hour >= 7 && hour < 21;
}
