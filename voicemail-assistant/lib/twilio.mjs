// Twilio pieces without the Twilio SDK: TwiML, webhook signatures and SMS.
import crypto from "node:crypto";

export function xmlEscape(s) {
  return String(s ?? "").replace(/[<>&"']/g, (c) =>
    ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]);
}

/**
 * TwiML that hands the call to our AI over ConversationRelay.
 * Twilio does speech-to-text and text-to-speech; we only exchange text.
 * Turn-taking: Twilio's turn detection judges when the caller is done (not just a breath),
 * "uh-huh" and "yeah" don't cut the assistant off, and real speech stops it at once (high sensitivity).
 * turnMinSilence 400 ms is the shortest pause that can end a turn; speechTimeout 1500 ms caps the wait.
 */
export function relayTwiml({ wsUrl, actionUrl, business, greeting }) {
  const voice = business.voice ? ` ttsProvider="ElevenLabs" voice="${xmlEscape(business.voice)}"` : "";
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect action="${xmlEscape(actionUrl)}">
    <ConversationRelay url="${xmlEscape(wsUrl)}" welcomeGreeting="${xmlEscape(greeting || business.greeting)}" language="en-US" interruptible="speech" interruptSensitivity="high" ignoreBackchannel="true" turnDetection="true" turnMinSilence="400" speechTimeout="1500" dtmfDetection="true"${voice}>
      <Parameter name="businessId" value="${xmlEscape(business.id)}"/>
    </ConversationRelay>
  </Connect>
</Response>`;
}

export function sayTwiml(text) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response><Say>${xmlEscape(text)}</Say><Hangup/></Response>`;
}

export const emptyTwiml = `<?xml version="1.0" encoding="UTF-8"?>\n<Response><Hangup/></Response>`;

/** Checks X-Twilio-Signature (HMAC-SHA1 of URL + sorted POST params). */
export function validSignature(authToken, signature, url, params) {
  if (!signature) return false;
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join("");
  const expected = crypto.createHmac("sha1", authToken).update(data, "utf8").digest("base64");
  const a = Buffer.from(expected), b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Sends a text. Returns false (and logs) if Twilio isn't configured or refuses. */
export async function sendSms({ accountSid, authToken, from, to, body }) {
  if (!accountSid || !authToken || !from || !to) {
    console.log(`[sms] not sent (Twilio not configured) to ${to}: ${body}`);
    return false;
  }
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`, {
    method: "POST",
    headers: {
      Authorization: "Basic " + Buffer.from(`${accountSid}:${authToken}`).toString("base64"),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ From: from, To: to, Body: body.slice(0, 1500) }),
  });
  if (!res.ok) {
    console.error(`[sms] Twilio refused (${res.status}): ${await res.text()}`);
    return false;
  }
  return true;
}
