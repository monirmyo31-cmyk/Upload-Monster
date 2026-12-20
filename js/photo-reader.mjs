// Shared photo reader: what we ask Claude about a car's photos, and how we read the answer.
// Used by the dealership server (server/server.mjs) and by the hosted app in the browser.
// The caller passes in an Anthropic SDK client.

export const DEFAULT_MODEL = 'claude-opus-5-5';
export const MAX_PHOTOS = 12;
// The API allows at most 16 fields that can be null, so text fields use "" for unknown
// and readPhotos turns that back into null.
const TEXT = ['trim_guess', 'exterior_color', 'interior_color', 'engine_clue', 'vin', 'vin_seen_in', 'price_note'];
const nullable = t => ({ anyOf: [{ type: t }, { type: 'null' }] });
export const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['is_vehicle', 'make', 'model', 'year_best', 'year_min', 'year_max', 'trim_guess', 'trim_clues',
    'body_style', 'exterior_color', 'interior_color', 'interior_material', 'engine_clue', 'drive_clue',
    'features_seen', 'vin', 'vin_seen_in', 'odometer', 'odometer_unit', 'condition_notes', 'confidence', 'summary',
    'year_sure', 'price_low', 'price_high', 'price_suggested', 'price_note'],
  properties: {
    is_vehicle: { type: 'boolean', description: 'false if the photos do not show a car, truck, SUV or van' },
    make: nullable('string'),
    model: nullable('string'),
    year_best: nullable('integer'),
    year_min: nullable('integer'),
    year_max: nullable('integer'),
    trim_guess: { type: 'string' },
    trim_clues: { type: 'array', items: { type: 'string' } },
    body_style: { anyOf: [{ type: 'string', enum: ['Sedan', 'SUV', 'Pickup Truck', 'Coupe', 'Hatchback', 'Convertible', 'Wagon', 'Minivan', 'Van'] }, { type: 'null' }] },
    exterior_color: { type: 'string' },
    interior_color: { type: 'string' },
    interior_material: { anyOf: [{ type: 'string', enum: ['Leather', 'Cloth', 'Synthetic leather', 'Vinyl', 'Suede'] }, { type: 'null' }] },
    engine_clue: { type: 'string' },
    drive_clue: { anyOf: [{ type: 'string', enum: ['FWD', 'RWD', 'AWD', '4x4'] }, { type: 'null' }] },
    features_seen: { type: 'array', items: { type: 'string' } },
    vin: { type: 'string' },
    vin_seen_in: { type: 'string' },
    odometer: nullable('integer'),
    odometer_unit: { anyOf: [{ type: 'string', enum: ['mi', 'km'] }, { type: 'null' }] },
    condition_notes: { type: 'array', items: { type: 'string' } },
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
    summary: { type: 'string' },
    year_sure: { type: 'boolean' },
    price_low: nullable('integer'),
    price_high: nullable('integer'),
    price_suggested: nullable('integer'),
    price_note: { type: 'string' }
  }
};

export const SYSTEM = `You help a used-car dealership list cars for sale. You get photos of ONE vehicle on the lot.
Report only what the photos support. Use null when something can't be seen or worked out, or an empty string in fields that only take text.

- make, model: from badges, grille, lights and body shape. Use the manufacturer's US model name (e.g. "Accord", "F-150", "RAV4").
- year_min / year_max: the model years this body style and design were sold (one generation or refresh).
- year_best: always give your single most likely model year when you know the make and model (use the mileage, wear, tech and any dated sticker). year_sure: true only if something pins it down (a window sticker, a dated door-jamb label, a one-year-only detail).
- trim_guess and trim_clues: trim badges (EX-L, XLT, Limited, TRD...), wheel design, chrome vs black trim, sunroof, seat material, screen size. Say what you saw in trim_clues.
- engine_clue: badges such as "V6", "Hybrid", "EcoBoost", "4xe", "Diesel", "2.0T", or an EV with no tailpipe. Null if none.
- drive_clue: only from a badge (AWD, 4x4, 4WD, xDrive, 4MATIC, quattro...).
- exterior_color and interior_color: plain dealer words ("Pearl White", "Black", "Gray", "Tan").
- features_seen: equipment that is visible, as short listing phrases: "Power moonroof", "Leather seats", "Navigation screen", "Backup camera", "Third-row seating", "Tow hitch", "Running boards", "Heated seats" (only if the buttons are visible), "Alloy wheels".
- vin: copy the 17-character VIN only if it is fully legible (windshield plate, door-jamb sticker, window sticker, title). VINs never contain I, O or Q. Say where you read it in vin_seen_in. If any character is unclear, give null.
- odometer: the number on the instrument cluster if it is readable; odometer_unit mi or km. A trip meter is not the odometer.
- condition_notes: visible damage, wear or anything a buyer would ask about. Keep it short and factual.
- confidence: how sure you are of make, model and years together.
- summary: one plain sentence describing the car.
- price_low / price_high / price_suggested: a typical US dealer retail asking price in whole dollars for this car (your year_best, trim, mileage, visible condition, and the dealership's area if given). price_suggested is a sensible list price inside the range, usually ending in 995 or 900. Use null if you don't know the make and model. price_note: one short line on what the estimate assumes. The salesperson checks it before posting.`;

// Models that take the server-side refusal fallback.
const takesFallback = m => /^claude-(opus|sonnet|fable)/.test(m);

export async function readPhotos(client, { images, hint }, opts = {}) {
  const c = client;
  const model = opts.model || DEFAULT_MODEL;
  const content = [];
  images.slice(0, MAX_PHOTOS).forEach((img, i) => {
    content.push({ type: 'text', text: `Photo ${i + 1}:` });
    content.push({ type: 'image', source: { type: 'base64', media_type: img.media_type || 'image/jpeg', data: img.data } });
  });
  content.push({ type: 'text', text: hint ? `The salesperson also typed: "${hint}". Use it, but trust the photos for what they show.` : 'Read this vehicle for the listing.' });

  const params = {
    model,
    max_tokens: 16000,
    system: SYSTEM,
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
    messages: [{ role: 'user', content }]
  };
  let res;
  if (takesFallback(model)) {
    res = await c.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
  } else {
    res = await c.messages.create(params);
  }
  if (res.stop_reason === 'refusal') {
    const e = new Error('The AI declined to read these photos.'); e.status = 422; throw e;
  }
  if (res.stop_reason === 'max_tokens') {
    const e = new Error('The AI answer was cut off. Try fewer photos.'); e.status = 502; throw e;
  }
  const text = res.content.filter(b => b.type === 'text').map(b => b.text).join('');
  const data = JSON.parse(text);
  for (const k of TEXT) if (!data[k] || !data[k].trim() || /^(null|none|n\/a|unknown)$/i.test(data[k].trim())) data[k] = null;
  // Light clean-up the model can't be trusted to do perfectly
  if (data.vin) {
    data.vin = data.vin.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(data.vin)) data.vin = null;
  }
  if (data.odometer != null && data.odometer_unit === 'km') {
    data.odometer_km = data.odometer;
    data.odometer = Math.round(data.odometer * 0.621371);
    data.odometer_unit = 'mi';
  }
  return { result: data, model: res.model, usage: res.usage };
}


// ---------- research: after the photos are read, look the car up on the web ----------
export const RESEARCH_SYSTEM = `You research a used car for a dealership's online ad. Use web search.
1. Confirm the exact specs for this year, make, model and trim: engine, horsepower, transmission, drivetrain, fuel, seats, and the main standard features of that trim. Prefer the maker's site, Edmunds, KBB, Cars.com or MotorTrend.
2. Find current asking prices of comparable cars for sale (same model, close years and trim, similar mileage), nearest the dealership first. Include the dealership's own listed prices for similar cars if you can find them (Cars.com, KBB, CarGurus dealer pages), because new ads should match how this dealer prices its lot. Note each listing's price, mileage and where you found it.
3. Suggest a competitive asking price from those comparables, adjusted for this car's mileage and visible condition. If the dealer's own similar cars are priced below typical retail, follow the dealer's pricing and say so in price_reason.
If the photos' trim guess looks wrong for that year, say what trim it most likely is.
Finish with ONLY one JSON object, no other text after it, with exactly these keys:
{"trim": string|null, "trim_changed": boolean, "engine": string|null, "hp": integer|null, "transmission": string|null,
 "drivetrain": string|null, "fuel": string|null, "seats": integer|null, "standard_features": [string],
 "comps": [{"title": string, "price": integer, "miles": integer|null, "where": string, "url": string|null}],
 "price_low": integer|null, "price_high": integer|null, "price_suggested": integer|null, "price_reason": string, "notes": string}`;

export async function researchCar(client, { car, area }, opts = {}) {
  const model = opts.model || DEFAULT_MODEL;
  const ask = `Car: ${[car.year, car.make, car.model, car.trim].filter(Boolean).join(' ')}` +
    (car.mileage ? `, ${car.mileage} miles` : '') + (car.extColor ? `, ${car.extColor}` : '') + (car.drivetrain ? `, ${car.drivetrain}` : '') +
    `.\nWhat the photos showed: ${car.summary || 'n/a'}. Trim clues: ${(car.trim_clues || []).join(', ') || 'none'}. Condition notes: ${(car.condition_notes || []).join('; ') || 'none'}.` +
    `\nDealership: ${area || 'United States'}.`;
  const params = {
    model,
    max_tokens: 16000,
    system: RESEARCH_SYSTEM,
    output_config: { effort: 'medium' },
    tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 6 }],
    messages: [{ role: 'user', content: ask }]
  };
  const call = p => takesFallback(model)
    ? client.beta.messages.create({ ...p, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
    : client.messages.create(p);
  let res = await call(params);
  for (let i = 0; i < 4 && res.stop_reason === 'pause_turn'; i++) {
    params.messages = params.messages.concat({ role: 'assistant', content: res.content });
    res = await call(params);
  }
  if (res.stop_reason === 'refusal') { const e = new Error('The AI declined to research this car.'); e.status = 422; throw e; }
  const text = res.content.filter(b => b.type === 'text').map(b => b.text).join('');
  const m = text.match(/\{[\s\S]*\}\s*$/) || text.match(/\{[\s\S]*\}/);
  if (!m) { const e = new Error('The research came back without results.'); e.status = 502; throw e; }
  let data;
  try { data = JSON.parse(m[0]); } catch { const e = new Error('The research answer could not be read.'); e.status = 502; throw e; }
  data.comps = (Array.isArray(data.comps) ? data.comps : []).filter(c => c && c.price > 0).slice(0, 8)
    .map(c => ({ ...c, url: /^https?:\/\//.test(c.url || '') ? c.url : null }));
  data.standard_features = Array.isArray(data.standard_features) ? data.standard_features.slice(0, 15) : [];
  return { result: data, model: res.model, usage: res.usage };
}
