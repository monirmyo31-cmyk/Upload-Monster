// When the assistant phones the owner about something it took down.
// Off unless the profile has callAlerts: true. Then every message, booking and
// problem report rings the owner right away, any hour. With callAlertsQuiet: true,
// non-urgent ones only ring 7 AM to 9 PM the business's time.
// Calls that left nothing ("Missed call ...") only go to the app.

export function shouldCallOwner(business, text, now) {
  if (business.callAlerts !== true || !business.ownerCell || !business.aiNumber) return false;
  if (/^Missed call/.test(text)) return false;
  if (text.startsWith("URGENT ") || business.callAlertsQuiet !== true) return true;
  const hour = +new Intl.DateTimeFormat("en-US", { timeZone: business.timezone || "America/New_York", hour: "numeric", hourCycle: "h23" }).format(now);
  return hour >= 7 && hour < 21;
}
