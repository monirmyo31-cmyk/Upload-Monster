// How each US carrier forwards unanswered calls to the AI number.
// Codes are dialed from the owner's own phone, like a normal call.

export function forwardingSteps(aiNumber) {
  const ten = String(aiNumber || "").replace(/\D/g, "").slice(-10);
  const n = ten || "XXXXXXXXXX";
  return [
    {
      carrier: "Verizon (also Visible, Xfinity Mobile, Spectrum Mobile)",
      on: `*71${n}`,
      off: "*73",
      note: "Forwards calls you don't answer and calls that come in while you're busy.",
    },
    {
      carrier: "T-Mobile",
      on: `**61*1${n}**20#`,
      off: "##61#",
      note: "Forwards calls you don't answer after about 20 seconds of ringing (change 20 to anything from 5 to 30). For busy and phone-off too, also dial **67*1" + n + "# and **62*1" + n + "#.",
    },
    {
      carrier: "AT&T and Cricket",
      on: `**61*1${n}**20#`,
      off: "##61#",
      note: "AT&T doesn't publish this code. If it doesn't work, use the Android settings below.",
    },
    {
      carrier: "Any Android phone",
      on: null,
      off: null,
      note: "Phone app > three dots > Settings > Calls (or Supplementary services) > Call forwarding > Forward when unanswered, then enter the AI number. Turn on 'Forward when busy' and 'Forward when unreachable' the same way.",
    },
  ];
}

/** tel: link that dials a code. # must be escaped or the phone drops it. */
export function telLink(code) {
  return "tel:" + code.replace(/#/g, "%23");
}
