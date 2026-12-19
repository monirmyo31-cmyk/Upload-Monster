// Practice calls speak with the same ElevenLabs voice as real calls when ELEVENLABS_API_KEY is set.
// The profile's voice is Twilio's format: <voiceId>-<model>-<speed>_<stability>_<similarity>.
export function parseVoice(v) {
  let [voiceId, model, settings] = String(v || "").split("-");
  if (model && /^[\d.]+_/.test(model)) { settings = model; model = ""; }
  const [speed, stability, similarity] = (settings || "").split("_").map(Number);
  return {
    voiceId, modelId: model ? "eleven_" + model : "eleven_flash_v2_5",
    settings: { speed: speed || 1.0, stability: stability ?? 0.5, similarity_boost: similarity ?? 0.75 },
  };
}

