// Runs the server with a fake client so the photo flow can be tested without an API key.
// node tests/photo-reader-mock.mjs  -> http://localhost:8799
import { start, SCHEMA } from '../server/server.mjs';
export const FAKE = {
  is_vehicle: true, make: 'Honda', model: 'Accord', year_best: null, year_min: 2023, year_max: 2025,
  trim_guess: 'EX-L', trim_clues: ['Hybrid badge on trunk', 'Black leather seats', 'Sunroof'], body_style: 'Sedan',
  exterior_color: 'Platinum White Pearl', interior_color: 'Black', interior_material: 'Leather', engine_clue: 'Hybrid',
  drive_clue: null, features_seen: ['Power moonroof', 'Leather seats', 'Backup camera', 'Alloy wheels'],
  vin: process.env.FAKE_VIN || null, vin_seen_in: process.env.FAKE_VIN ? 'driver door jamb sticker' : null,
  odometer: 21430, odometer_unit: 'mi', condition_notes: ['Small scuff on rear bumper'], confidence: 'high',
  summary: 'A white 11th-generation Honda Accord Hybrid sedan with black leather interior.',
  year_sure: false,
  // the app must ignore these: the dealer sets the price
  price_low: 29000, price_high: 33000, price_suggested: 31000, comps: [{ title: 'Similar car', price: 31000 }], standard_features: ['Heated seats']
};
for (const k of SCHEMA.required) if (!(k in FAKE)) throw new Error('fake result missing ' + k);
export const calls = [];
const fakeClient = { beta: { messages: { create: async (p) => { calls.push(p); return { model: p.model, stop_reason: 'end_turn', usage: {}, content: [{ type: 'text', text: JSON.stringify(FAKE) }] }; } } },
  messages: { create: async (p) => { calls.push(p); return { model: p.model, stop_reason: 'end_turn', usage: {}, content: [{ type: 'text', text: JSON.stringify(FAKE) }] }; } } };
const s = await start({ port: 8799, client: fakeClient });
console.log('mock server on', s.address().port);
process.on('SIGTERM', () => { console.log('calls', calls.length, calls[0] && JSON.stringify({ model: calls[0].model, fallbacks: calls[0].fallbacks, betas: calls[0].betas, images: calls[0].messages[0].content.filter(c => c.type === 'image').length, effort: calls[0].output_config.effort })); process.exit(0); });
