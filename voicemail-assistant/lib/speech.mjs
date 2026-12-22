// Calls in the owner's own cloned voice. Twilio can't use a private ElevenLabs voice by name,
// so we make the audio ourselves, one sentence at a time, and have Twilio play it.
import crypto from "node:crypto";
import { parseVoice } from "./voice.mjs";

const KEEP_MS = 5 * 60000;

/** Makes audio clips and serves them once each at an unguessable address. */
export class SpeechClips {
  constructor({ apiKey, baseUrl, fetch: f = fetch }) {
    Object.assign(this, { apiKey, baseUrl, fetch: f });
    this.clips = new Map();
    this.made = new Map(); // audio said often, like the greeting, is made once
    setInterval(() => this.sweep(), 60000).unref();
  }

  /** Does this business have its own voice, and can we use it? */
  available(business) { return !!(this.apiKey && business.ownVoice); }

  /** Resolves with the clip's URL. Throws if the voice service refuses. */
  async make(business, text) {
    const { settings } = parseVoice(business.voice); // same pace as the regular voice
    const key = JSON.stringify([business.ownVoice, settings, text]);
    let audio = this.made.get(key);
    if (!audio) {
      const r = await this.fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(business.ownVoice)}?output_format=mp3_22050_32`, {
        method: "POST",
        headers: { "xi-api-key": this.apiKey, "Content-Type": "application/json", Accept: "audio/mpeg" },
        body: JSON.stringify({ text, model_id: "eleven_flash_v2_5", voice_settings: settings }),
        signal: AbortSignal.timeout(6000),
      });
      if (!r.ok) throw new Error(`ElevenLabs answered ${r.status}`);
      audio = Buffer.from(await r.arrayBuffer());
      this.made.set(key, audio);
      if (this.made.size > 40) this.made.delete(this.made.keys().next().value);
    }
    const id = crypto.randomBytes(18).toString("base64url");
    this.clips.set(id, { audio, at: Date.now() });
    return `${this.baseUrl}/speech/${id}.mp3`;
  }

  get(id) { return this.clips.get(id)?.audio || null; }

  sweep() {
    for (const [id, c] of this.clips) if (Date.now() - c.at > KEEP_MS) this.clips.delete(id);
  }
}

/**
 * Sits between a call and Twilio: turns the assistant's text into clips, sentence by sentence and
 * in order. If a clip can't be made, that sentence is sent as text and Twilio's voice says it.
 */
export class OwnVoice {
  constructor({ clips, business, send }) {
    Object.assign(this, { clips, business, out: send });
    this.buf = "";
    this.turn = 0;
    this.queue = Promise.resolve();
  }

  send = (m) => {
    if (m.type !== "text") {
      this.queue = this.queue.then(() => this.out(m));
      return;
    }
    this.buf += m.token;
    let s;
    while ((s = this.buf.match(/^\s*(\S[\s\S]*?[.!?]["')]?)\s+/))) {
      this.speak(s[1]);
      this.buf = this.buf.slice(s[0].length);
    }
    if (m.last) {
      if (this.buf.trim()) this.speak(this.buf.trim());
      this.buf = "";
    }
  };

  speak(text) {
    const turn = this.turn;
    const clip = this.clips.make(this.business, text).catch((e) => {
      console.error("[speech]", e.message);
      return null;
    });
    this.queue = this.queue.then(async () => {
      const source = await clip;
      if (turn !== this.turn) return; // the caller spoke over it
      this.out(source
        ? { type: "play", source, loop: 1, preemptible: false, interruptible: true }
        : { type: "text", token: text, last: true });
    });
  }

  /** The caller started talking: drop everything not played yet. */
  interrupt() {
    this.turn++;
    this.buf = "";
  }
}
