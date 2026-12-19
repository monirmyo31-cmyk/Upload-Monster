// When has the caller finished talking? A short breath isn't the end of a turn.
// Words that almost never end a thought ("and", "so", "um", "my"...) mean they're mid-sentence.
const TRAILING = new Set([
  "and", "but", "or", "so", "because", "cause", "cuz", "if", "then", "when", "while", "since", "that", "which", "who",
  "the", "a", "an", "my", "our", "your", "his", "her", "their", "this", "these", "those", "some", "any",
  "to", "for", "of", "in", "on", "at", "with", "from", "about", "like", "is", "are", "was", "were", "it's", "i'm", "we're",
  "um", "uh", "umm", "uhh", "er", "hmm", "well", "also", "just", "really", "kind", "sort", "maybe", "i", "we", "you",
]);

/** "complete", "incomplete" or "unclear", judged from the words so far. */
export function turnShape(text) {
  const t = String(text || "").trim().toLowerCase();
  if (!t) return "incomplete";
  if (/[,\-–]$|\.\.\.$/.test(t)) return "incomplete";
  const last = t.replace(/[.!?]+$/, "").split(/\s+/).pop();
  if (TRAILING.has(last)) return "incomplete";
  if (/[?!]$/.test(t)) return "complete";
  if (/[.]$/.test(t) && t.split(/\s+/).length >= 3) return "complete";
  return "unclear";
}

/**
 * Extra milliseconds to wait for more speech before answering.
 * Real calls: Twilio's turn detection already waited, so only add time when the words sound unfinished.
 * Practice calls: the browser reports text after any short pause, so wait longer.
 */
export function holdMs(text, mode = "call") {
  if (mode === "none") return 0;
  const shape = turnShape(text);
  if (mode === "practice") return { complete: 900, unclear: 1500, incomplete: 2600 }[shape];
  return { complete: 0, unclear: 400, incomplete: 1500 }[shape];
}
