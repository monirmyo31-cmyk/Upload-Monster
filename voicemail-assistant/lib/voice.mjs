// The voice on calls comes from Twilio, which offers three makers. The voice name says which:
//   Google      en-US-Chirp3-HD-Charon
//   Amazon      Matthew-Neural, Matthew-Generative
//   ElevenLabs  <20-character id>-<model>-<speed>_<stability>_<similarity>
export function voiceProvider(voice) {
  if (/^[a-z]{2,3}-[A-Z]{2}-/.test(voice)) return "Google";
  if (/^[A-Z][a-z]+-(Neural|Generative)$/.test(voice)) return "Amazon";
  return "ElevenLabs";
}
