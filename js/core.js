/*
 * Core logic: understands what staff type, fills in specs, decodes VINs,
 * and writes listing text and inventory feeds for each site.
 * No UI code here, so the phone app, the desktop app and the tests share it.
 */
(function (root) {
  const SPECS = (typeof module !== 'undefined' && module.exports)
    ? require('./specs.js').SPECS
    : root.DL_SPECS.SPECS;

  // ---------- reference lists ----------
  const MAKES = {
    acura: 'Acura', 'alfa romeo': 'Alfa Romeo', audi: 'Audi', bmw: 'BMW', buick: 'Buick', cadillac: 'Cadillac',
    chevrolet: 'Chevrolet', chevy: 'Chevrolet', chrysler: 'Chrysler', dodge: 'Dodge', fiat: 'Fiat', ford: 'Ford',
    genesis: 'Genesis', gmc: 'GMC', honda: 'Honda', hyundai: 'Hyundai', infiniti: 'Infiniti', jaguar: 'Jaguar',
    jeep: 'Jeep', kia: 'Kia', 'land rover': 'Land Rover', lexus: 'Lexus', lincoln: 'Lincoln', mazda: 'Mazda',
    'mercedes-benz': 'Mercedes-Benz', mercedes: 'Mercedes-Benz', benz: 'Mercedes-Benz', mini: 'MINI',
    mitsubishi: 'Mitsubishi', nissan: 'Nissan', porsche: 'Porsche', ram: 'Ram', subaru: 'Subaru', tesla: 'Tesla',
    toyota: 'Toyota', volkswagen: 'Volkswagen', vw: 'Volkswagen', volvo: 'Volvo', rivian: 'Rivian', polestar: 'Polestar'
  };
  const COLORS = ['black', 'white', 'silver', 'gray', 'grey', 'red', 'blue', 'green', 'brown', 'beige', 'tan', 'gold',
    'orange', 'yellow', 'purple', 'burgundy', 'maroon', 'charcoal', 'pearl', 'bronze', 'navy', 'ivory', 'cream'];
  // Words that describe an engine or powertrain; used to warn when the car never came that way.
  const POWER_WORDS = ['v6', 'v8', 'v8s', 'i4', 'i6', '4cyl', '6cyl', '8cyl', 'hybrid', 'diesel', 'electric', 'ev',
    'turbo', 'ecoboost', 'powerboost', 'hemi', 'plug-in', 'phev', 'duramax', 'manual'];

  const titleCase = s => String(s || '').toLowerCase().replace(/\b([a-z])/g, m => m.toUpperCase());
  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9.\- ]+/g, ' ').replace(/\s+/g, ' ').trim();

  // ---------- quick text parser ----------
  // "2023 Honda Accord EX-L hybrid, 32k miles, $27,500, white w/ black leather"
  function parseQuick(text) {
    const out = { hints: [], raw: text || '' };
    let t = ' ' + String(text || '') + ' ';

    const vin = t.match(/\b([A-HJ-NPR-Z0-9]{17})\b/i);
    if (vin) { out.vin = vin[1].toUpperCase(); t = t.replace(vin[0], ' '); }

    const price = t.match(/\$\s?([\d,]+(?:\.\d{1,2})?)\s?(k)?\b/i) || t.match(/\bprice[:\s]+([\d,]+)\s?(k)?\b/i);
    if (price) {
      let p = parseFloat(price[1].replace(/,/g, ''));
      if (price[2]) p *= 1000;
      out.price = Math.round(p);
      t = t.replace(price[0], ' ');
    }

    const miles = t.match(/\b([\d,.]+)\s?(k)?\s?(?:mi|miles|mile|mileage|odo)\b/i) || t.match(/\b(?:miles|mileage|odo)[:\s]+([\d,.]+)\s?(k)?\b/i);
    if (miles) {
      let m = parseFloat(miles[1].replace(/,/g, ''));
      if (miles[2]) m *= 1000;
      out.mileage = Math.round(m);
      t = t.replace(miles[0], ' ');
    }

    const year = t.match(/\b(19[89]\d|20[0-3]\d)\b/) || t.match(/'(\d{2})\b/);
    if (year) {
      let y = parseInt(year[1], 10);
      if (y < 100) y += y > 40 ? 1900 : 2000;
      out.year = y;
      t = t.replace(year[0], ' ');
    }

    // Interior: "black leather", "tan interior", "black w/ tan leather"
    const intr = t.match(/\b([a-z]+)\s+(leather|cloth|interior|seats)\b/i);
    if (intr && COLORS.includes(intr[1].toLowerCase())) {
      out.intColor = titleCase(intr[1]);
      if (/leather/i.test(intr[2])) out.interior = 'Leather';
      if (/cloth/i.test(intr[2])) out.interior = 'Cloth';
      t = t.replace(intr[0], ' ');
    }
    let n = norm(t);

    // Make (longest names first so "land rover" wins over "rover")
    const makeKeys = Object.keys(MAKES).sort((a, b) => b.length - a.length);
    for (const k of makeKeys) {
      const re = new RegExp('(^| )' + k.replace(/[-]/g, '\\-') + '( |$)');
      if (re.test(n)) { out.make = MAKES[k]; n = n.replace(re, ' ').trim(); break; }
    }

    // Model from the library (also lets "accord" alone imply Honda)
    const models = SPECS.filter(s => !out.make || s.make === out.make);
    let best = null;
    for (const s of models) {
      for (const a of s.aliases.concat([s.model.toLowerCase()])) {
        const re = new RegExp('(^| )' + a.replace(/[-]/g, '\\-') + '( |$)');
        if (re.test(n) && (!best || a.length > best.alias.length)) best = { spec: s, alias: a, re };
      }
    }
    if (best) {
      out.make = best.spec.make;
      out.model = best.spec.model;
      n = n.replace(best.re, ' ').trim();
    }

    // Exterior colour: first colour word left
    for (const w of n.split(' ')) {
      if (COLORS.includes(w)) { out.extColor = titleCase(w === 'grey' ? 'gray' : w); n = n.replace(new RegExp('\\b' + w + '\\b'), ' '); break; }
    }
    if (/\bleather\b/.test(n)) out.interior = out.interior || 'Leather';

    // If make known but model not in library, take the next word as the model
    const rest = n.replace(/\b(with|w|and|in|on|the|a|an|for|sale|clean|title|one|owner|1 owner|interior|exterior)\b/g, ' ')
      .replace(/\s+/g, ' ').trim();
    if (out.make && !out.model && rest) {
      const words = rest.split(' ');
      out.model = titleCase(words.shift());
      out.hints = words;
    } else {
      out.hints = rest ? rest.split(' ') : [];
    }
    if (/\b(4x4|4wd)\b/i.test(text)) out.drive = '4x4';
    else if (/\bawd\b/i.test(text)) out.drive = 'AWD';
    return out;
  }

  // ---------- library lookups ----------
  function findSpec(make, model, year) {
    const mk = norm(make), md = norm(model);
    const cands = SPECS.filter(s => norm(s.make) === mk &&
      (norm(s.model) === md || s.aliases.includes(md) || md.startsWith(norm(s.model))));
    if (!cands.length) return null;
    if (!year) return cands[0];
    return cands.find(s => year >= s.years[0] && year <= s.years[1]) || null;
  }

  function yearsCovered(make, model) {
    const mk = norm(make), md = norm(model);
    return SPECS.filter(s => norm(s.make) === mk && (norm(s.model) === md || s.aliases.includes(md)))
      .map(s => s.years[0] + '–' + s.years[1]);
  }

  // Score every trim + engine pairing against what was typed
  function rankTrims(spec, hints) {
    const h = (hints || []).map(x => norm(x)).filter(Boolean);
    const hs = ' ' + h.join(' ') + ' ';
    const wantsHybrid = /\bhybrid\b/.test(hs);
    const wantsPlugin = /\b(plug-in|phev|prime|4xe)\b/.test(hs);
    const results = [];
    for (const trim of spec.trims) {
      trim.engines.forEach((ek, idx) => {
        const eng = spec.engines[ek];
        let score = 0; const why = [];
        const tn = norm(trim.name);
        const toks = tn.split(/[ \/]+/).filter(x => x && (wantsHybrid || x !== 'hybrid'));
        const hit = toks.filter(x => h.includes(x)).length;
        // Longer names that match win ("xle premium" beats "xle"); word order doesn't matter
        let ts = hs.includes(' ' + tn + ' ') ? 10 + 2 * tn.split(' ').length : 0;
        if (hit) ts = Math.max(ts, 4 * hit + (hit === toks.length ? 2 * toks.length : 0));
        // "exl" -> "ex-l" (only for names written with a dash)
        if (/-/.test(tn) && h.includes(tn.replace(/ hybrid$/, '').replace(/[- ]/g, ''))) ts = Math.max(ts, 12);
        if (ts) { score += ts; why.push('trim'); }
        for (const tag of eng.tags) if (h.includes(tag)) { score += 4; why.push(tag); }
        if (h.includes('leather') && /leather/i.test(trim.interior) && !/synthetic|vegan/i.test(trim.interior)) { score += 2; why.push('leather'); }
        if (wantsPlugin && eng.power === 'Plug-in Hybrid') score += 6;
        else if (wantsHybrid && eng.power === 'Hybrid') score += 6;
        else if (!wantsHybrid && !wantsPlugin && eng.power !== 'Gas' && eng.power !== 'Diesel' && eng.power !== 'Electric') score -= 1;
        if (idx === 0) score += 0.5; // the trim's usual engine
        results.push({ trim, engineKey: ek, engine: eng, score, why });
      });
    }
    results.sort((a, b) => b.score - a.score);
    return results;
  }

  // Warn about engine words that this model/year never had (e.g. 2023 Accord V6)
  function powertrainWarnings(spec, hints) {
    const h = (hints || []).map(norm);
    const asked = h.filter(x => POWER_WORDS.includes(x));
    const all = Object.values(spec.engines);
    const missing = asked.filter(w => {
      if (w === 'ev' || w === 'electric') return !all.some(e => e.power === 'Electric');
      if (w === 'hybrid') return !all.some(e => /hybrid/i.test(e.power));
      if (w === 'plug-in' || w === 'phev') return !all.some(e => e.power === 'Plug-in Hybrid');
      if (w === 'diesel') return !all.some(e => e.power === 'Diesel');
      if (w === 'manual') return !all.some(e => /manual/i.test(e.trans));
      return !all.some(e => e.tags.includes(w) || norm(e.label).includes(w));
    });
    return missing.map(w =>
      `The ${spec.years[0]}–${spec.years[1]} ${spec.make} ${spec.model} was not sold with "${w.toUpperCase()}". ` +
      `Engines offered: ${all.map(e => e.label).join(', ')}. Pick the right one below.`);
  }

  // Turn a chosen trim + engine into vehicle fields
  function specFields(spec, trim, engineKey) {
    const eng = spec.engines[engineKey];
    return {
      make: spec.make, model: spec.model, trim: trim.name, body: spec.body, doors: spec.doors, seats: spec.seats,
      engine: eng.label, cylinders: eng.cyl || '', displacement: eng.disp || '', hp: eng.hp || '',
      fuel: eng.fuel, powertrain: eng.power, transmission: eng.trans, drivetrain: trim.drive,
      interior: trim.interior,
      // "(avail.)" items were optional on that trim, so they are offered, not claimed
      features: trim.features.filter(f => !/\(avail/i.test(f)),
      optionalFeatures: trim.features.filter(f => /\(avail/i.test(f)).map(f => f.replace(/\s*\(avail[^)]*\)/i, ''))
    };
  }

  // One call that does everything the "Auto-fill" button needs (without VIN)
  function autofill(text) {
    const p = parseQuick(text);
    const res = { parsed: p, fields: {}, options: [], warnings: [], spec: null };
    ['year', 'make', 'model', 'price', 'mileage', 'extColor', 'intColor', 'interior', 'vin'].forEach(k => {
      if (p[k] != null) res.fields[k] = p[k];
    });
    if (p.make && p.model) {
      const spec = findSpec(p.make, p.model, p.year);
      if (spec) {
        res.spec = spec;
        const ranked = rankTrims(spec, p.hints.concat(p.interior === 'Leather' ? ['leather'] : []));
        res.options = ranked;
        res.warnings = powertrainWarnings(spec, p.hints);
        const top = ranked[0];
        Object.assign(res.fields, specFields(spec, top.trim, top.engineKey));
        if (p.interior) res.fields.interior = p.interior; // what staff said wins
        res.confident = top.score >= 8 || ranked.length === 1;
      } else if (p.year) {
        const yrs = yearsCovered(p.make, p.model);
        res.warnings.push(yrs.length
          ? `The built-in library covers the ${p.make} ${p.model} for ${yrs.join(', ')}, not ${p.year}. Add the VIN to fill the specs.`
          : `The ${p.make} ${p.model} isn't in the built-in library yet. Add the VIN to fill the specs.`);
      }
    }
    if (p.drive) res.fields.drivetrain = p.drive;
    return res;
  }

  // ---------- VIN ----------
  const VIN_MAP = { A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9, S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9 };
  const VIN_W = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];
  function vinCheck(vin) {
    vin = String(vin || '').toUpperCase().trim();
    if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) return { ok: false, reason: 'A VIN is 17 letters and numbers (no I, O or Q).' };
    let sum = 0;
    for (let i = 0; i < 17; i++) {
      const c = vin[i];
      const v = /\d/.test(c) ? +c : VIN_MAP[c];
      sum += v * VIN_W[i];
    }
    const r = sum % 11, expect = r === 10 ? 'X' : String(r);
    if (vin[8] !== expect) return { ok: false, soft: true, reason: 'The VIN check digit doesn\'t match. Check it for a typo.' };
    return { ok: true };
  }

  // Free US government decoder (NHTSA vPIC). Works for 1981+ vehicles sold in the US.
  async function decodeVin(vin, fetchImpl) {
    const f = fetchImpl || (typeof fetch !== 'undefined' ? fetch : null);
    const url = `https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${encodeURIComponent(vin)}?format=json`;
    const r = await f(url);
    if (!r.ok) throw new Error('VIN service answered ' + r.status);
    const j = await r.json();
    return mapVpic(j.Results && j.Results[0], vin);
  }

  function mapVpic(d, vin) {
    if (!d) throw new Error('No VIN data returned');
    const fields = { vin: String(vin).toUpperCase() };
    if (d.ModelYear) fields.year = parseInt(d.ModelYear, 10);
    if (d.Make) fields.make = MAKES[d.Make.toLowerCase()] || titleCase(d.Make);
    if (d.Model) fields.model = d.Model;
    const trimTxt = [d.Trim, d.Trim2, d.Series].filter(Boolean).join(' ').trim();
    if (trimTxt) fields.trim = trimTxt;
    if (d.BodyClass) fields.body = simplifyBody(d.BodyClass);
    if (d.Doors) fields.doors = +d.Doors;
    if (d.Seats) fields.seats = +d.Seats;
    if (d.DriveType) fields.drivetrain = simplifyDrive(d.DriveType);
    if (d.EngineCylinders) fields.cylinders = +d.EngineCylinders;
    if (d.DisplacementL) fields.displacement = Math.round(parseFloat(d.DisplacementL) * 10) / 10;
    if (d.EngineHP) fields.hp = Math.round(parseFloat(d.EngineHP));
    const elec = (d.ElectrificationLevel || '').toLowerCase();
    const fuel1 = d.FuelTypePrimary || '', fuel2 = d.FuelTypeSecondary || '';
    let power = 'Gas';
    if (/bev|battery electric/.test(elec) || /^electric/i.test(fuel1)) power = 'Electric';
    else if (/phev|plug-in/.test(elec)) power = 'Plug-in Hybrid';
    else if (/hev|hybrid/.test(elec) || /electric/i.test(fuel2)) power = 'Hybrid';
    else if (/diesel/i.test(fuel1)) power = 'Diesel';
    fields.powertrain = power;
    fields.fuel = power === 'Hybrid' ? 'Gasoline/Electric Hybrid' : power === 'Plug-in Hybrid' ? 'Plug-in Hybrid'
      : power === 'Electric' ? 'Electric' : (fuel1 || 'Gasoline');
    if (power !== 'Electric' && fields.displacement) {
      const cfg = (d.EngineConfiguration || '').toLowerCase();
      const layout = cfg.includes('v-shaped') ? 'V' : cfg.includes('in-line') ? 'I' : cfg.includes('flat') || cfg.includes('horizontally') ? 'H' : '';
      const turbo = /yes/i.test(d.Turbo || '') ? ' Turbo' : '';
      fields.engine = `${fields.displacement.toFixed(1)}L${turbo} ${layout}${fields.cylinders || ''}${power === 'Hybrid' ? ' Hybrid' : power === 'Plug-in Hybrid' ? ' Plug-in Hybrid' : ''}`.replace(/\s+/g, ' ').trim();
    } else if (power === 'Electric') fields.engine = 'Electric motor';
    if (d.TransmissionStyle) {
      fields.transmission = (d.TransmissionSpeeds ? d.TransmissionSpeeds + '-speed ' : '') + d.TransmissionStyle.replace(/\s*\(.*\)/, '').toLowerCase();
    }
    const errs = (d.ErrorText || '').split(';').map(s => s.trim()).filter(s => s && !/^0 - /.test(s));
    return { fields, notes: errs, raw: d };
  }

  // After a VIN decode, use the library to fill what the VIN doesn't carry (interior, features, exact trim)
  function enrichFromLibrary(fields) {
    const spec = findSpec(fields.make, fields.model, fields.year);
    if (!spec) return { fields, options: [], spec: null };
    const hints = norm([fields.trim, fields.engine, fields.powertrain === 'Hybrid' ? 'hybrid' : '',
      fields.displacement ? String(fields.displacement) : '', fields.cylinders === 6 ? 'v6' : fields.cylinders === 8 ? 'v8' : ''].join(' ')).split(' ');
    const ranked = rankTrims(spec, hints).filter(r => {
      // keep only pairings consistent with the decoded engine
      if (fields.displacement && r.engine.disp && Math.abs(r.engine.disp - fields.displacement) > 0.15) return false;
      if (fields.powertrain && r.engine.power !== fields.powertrain && !(fields.powertrain === 'Gas' && r.engine.power === 'Diesel')) return false;
      return true;
    });
    if (!ranked.length) return { fields, options: [], spec };
    const top = ranked[0];
    const lib = specFields(spec, top.trim, top.engineKey);
    const merged = Object.assign({}, lib, stripEmpty(fields));
    // Library has nicer names for these; VIN data is often vague
    merged.trim = top.trim.name;
    merged.engine = lib.engine;
    merged.interior = lib.interior;
    merged.features = lib.features;
    merged.optionalFeatures = lib.optionalFeatures;
    if (!fields.drivetrain) merged.drivetrain = lib.drivetrain;
    return { fields: merged, options: ranked, spec };
  }

  function stripEmpty(o) { const r = {}; for (const k in o) if (o[k] !== '' && o[k] != null && !(typeof o[k] === 'number' && isNaN(o[k]))) r[k] = o[k]; return r; }

  function simplifyBody(b) {
    b = b.toLowerCase();
    if (b.includes('pickup')) return 'Pickup Truck';
    if (b.includes('sport utility') || b.includes('suv') || b.includes('multi-purpose')) return 'SUV';
    if (b.includes('crossover')) return 'SUV';
    if (b.includes('minivan')) return 'Minivan';
    if (b.includes('van')) return 'Van';
    if (b.includes('convertible') || b.includes('cabriolet')) return 'Convertible';
    if (b.includes('coupe')) return 'Coupe';
    if (b.includes('hatchback')) return 'Hatchback';
    if (b.includes('wagon')) return 'Wagon';
    if (b.includes('sedan') || b.includes('saloon')) return 'Sedan';
    return titleCase(b);
  }
  function simplifyDrive(d) {
    d = d.toLowerCase();
    if (d.includes('4wd') || d.includes('4x4')) return '4x4';
    if (d.includes('awd') || d.includes('all-wheel')) return 'AWD';
    if (d.includes('fwd') || d.includes('front')) return 'FWD';
    if (d.includes('rwd') || d.includes('rear')) return 'RWD';
    return titleCase(d);
  }

  // ---------- listing text ----------
  const money = n => (n || n === 0) && n !== '' ? '$' + Number(n).toLocaleString('en-US') : '';
  const num = n => (n || n === 0) && n !== '' ? Number(n).toLocaleString('en-US') : '';

  function listingTitle(v) {
    return [v.year, v.make, v.model, v.trim].filter(Boolean).join(' ');
  }

  function description(v, dealer, opts) {
    dealer = dealer || {}; opts = opts || {};
    const L = [];
    const head = [listingTitle(v), v.mileage ? num(v.mileage) + ' miles' : '', v.price ? money(v.price) : ''].filter(Boolean).join(' | ');
    L.push(head);
    L.push('');
    const spec = [];
    if (v.engine) spec.push(`Engine: ${v.engine}${v.hp ? ' (' + v.hp + ' hp)' : ''}`);
    if (v.powertrain && v.powertrain !== 'Gas') spec.push(`Powertrain: ${v.powertrain}`);
    if (v.fuel) spec.push(`Fuel: ${v.fuel}`);
    if (v.transmission) spec.push(`Transmission: ${v.transmission}`);
    if (v.drivetrain) spec.push(`Drive: ${v.drivetrain}`);
    if (v.extColor) spec.push(`Exterior: ${v.extColor}`);
    if (v.intColor || v.interior) spec.push(`Interior: ${[v.intColor, v.interior].filter(Boolean).join(' ')}`);
    if (v.body) spec.push(`Body: ${v.body}${v.seats ? ', seats ' + v.seats : ''}`);
    if (v.titleStatus) spec.push(`Title: ${v.titleStatus}`);
    if (v.vin) spec.push(`VIN: ${v.vin}`);
    if (v.stock) spec.push(`Stock #: ${v.stock}`);
    spec.forEach(s => L.push('• ' + s));
    const feats = (v.features || []).filter(Boolean);
    if (feats.length) {
      L.push('');
      L.push('Features:');
      feats.forEach(f => L.push('✔ ' + f));
    }
    if (v.notes) { L.push(''); L.push(v.notes); }
    if (dealer.blurb) { L.push(''); L.push(dealer.blurb); }
    const cityLine = [dealer.city, [dealer.state, dealer.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    // The phone number is optional: only shown when one is saved and "show my number" is on
    const phone = dealer.phone && dealer.showPhone !== false ? 'Call or text ' + dealer.phone : '';
    const contact = [dealer.name, phone, [dealer.address, cityLine].filter(Boolean).join(', ')].filter(Boolean);
    if (contact.length) { L.push(''); L.push(contact.join('\n')); }
    if (dealer.hours) L.push(dealer.hours);
    if (opts.noEmoji) return L.join('\n').replace(/[✔]/g, '-');
    return L.join('\n');
  }

  // Field-by-field values that match each site's posting form
  function fbBodyStyle(b) {
    const m = { 'Pickup Truck': 'Truck', SUV: 'SUV', Sedan: 'Sedan', Coupe: 'Coupe', Hatchback: 'Hatchback', Convertible: 'Convertible', Wagon: 'Wagon', Minivan: 'Minivan', Van: 'Minivan' };
    return m[b] || 'Other';
  }
  function fbFuel(v) {
    return { Electric: 'Electric', Hybrid: 'Hybrid', 'Plug-in Hybrid': 'Plug-in hybrid', Diesel: 'Diesel' }[v.powertrain] || 'Gasoline';
  }
  const isManual = v => /manual/i.test(v.transmission || '') && !/manual or|avail/i.test(v.transmission || '');

  function siteFields(site, v, dealer) {
    dealer = dealer || {};
    const t = listingTitle(v);
    if (site === 'facebook') return [
      ['Vehicle type', /truck/i.test(v.body || '') ? 'Car/Truck' : 'Car/Truck'],
      ['Year', v.year], ['Make', v.make], ['Model', [v.model, v.trim].filter(Boolean).join(' ')],
      ['Mileage', v.mileage], ['Price', v.price], ['Location', [dealer.city, dealer.state].filter(Boolean).join(', ')],
      ['Body style', fbBodyStyle(v.body)], ['Exterior color', v.extColor], ['Interior color', v.intColor],
      ['Vehicle condition', v.condition || 'Excellent'], ['Fuel type', fbFuel(v)],
      ['Transmission', isManual(v) ? 'Manual transmission' : 'Automatic transmission'],
      ['Clean title', (v.titleStatus || 'Clean') === 'Clean' ? 'Yes (tick the box)' : 'No'],
      ['Description', description(v, dealer)]
    ];
    if (site === 'craigslist') return [
      ['Posting title', t + (v.mileage ? ' - ' + num(v.mileage) + ' mi' : '')], ['Price', v.price],
      ['City or neighborhood', dealer.city], ['ZIP code', dealer.zip],
      ['Make and model', [v.year, v.make, v.model, v.trim].filter(Boolean).join(' ').toLowerCase()],
      ['Condition', clCondition(v.condition)], ['Cylinders', v.cylinders ? v.cylinders + ' cylinders' : (v.powertrain === 'Electric' ? 'other' : '')],
      ['Drive', /4x4|4wd|awd/i.test(v.drivetrain || '') ? '4wd' : /rwd/i.test(v.drivetrain || '') ? 'rwd' : 'fwd'],
      ['Fuel', { Electric: 'electric', Hybrid: 'hybrid', 'Plug-in Hybrid': 'hybrid', Diesel: 'diesel' }[v.powertrain] || 'gas'],
      ['Odometer', v.mileage], ['Paint color', (v.extColor || '').toLowerCase()],
      ['Title status', (v.titleStatus || 'clean').toLowerCase()], ['Transmission', isManual(v) ? 'manual' : 'automatic'],
      ['Type', { 'Pickup Truck': 'pickup', SUV: 'SUV', Sedan: 'sedan', Coupe: 'coupe', Hatchback: 'hatchback', Convertible: 'convertible', Wagon: 'wagon', Minivan: 'mini-van', Van: 'van' }[v.body] || 'other'],
      ['VIN', v.vin], ['Posting body', description(v, dealer, { noEmoji: true })]
    ];
    // AutoTrader / Cars.com / CarGurus / OfferUp private-style forms
    return [
      ['Title', t], ['VIN', v.vin], ['Year', v.year], ['Make', v.make], ['Model', v.model], ['Trim', v.trim],
      ['Mileage', v.mileage], ['Price', v.price], ['Exterior color', v.extColor], ['Interior color', v.intColor],
      ['Engine', v.engine], ['Transmission', v.transmission], ['Drivetrain', v.drivetrain], ['Fuel', v.fuel],
      ['Description', description(v, dealer)]
    ];
  }
  function clCondition(c) {
    return { New: 'new', 'Like new': 'like new', Excellent: 'excellent', 'Very good': 'good', Good: 'good', Fair: 'fair', Poor: 'fair' }[c || 'Excellent'] || 'excellent';
  }

  const SITES = [
    { id: 'facebook', name: 'Facebook Marketplace', url: 'https://www.facebook.com/marketplace/create/vehicle', how: 'copy', note: 'Facebook has no posting API for individual car listings. Use the copy buttons, or the catalog feed (Export) if you join Facebook\'s automotive inventory program through a partner.' },
    { id: 'craigslist', name: 'Craigslist', url: 'https://post.craigslist.org/', how: 'copy', note: 'Dealer posts cost a small fee per ad. Craigslist\'s bulk posting interface is only for approved paid accounts.' },
    { id: 'autotrader', name: 'AutoTrader', url: 'https://www.autotrader.com/', how: 'feed', note: 'Dealers list through an inventory feed. Export the dealer feed CSV and send it to your AutoTrader rep or feed provider.' },
    { id: 'carscom', name: 'Cars.com', url: 'https://www.cars.com/', how: 'feed', note: 'Dealer inventory comes in through a feed. Use the dealer feed CSV.' },
    { id: 'cargurus', name: 'CarGurus', url: 'https://www.cargurus.com/', how: 'feed', note: 'Dealer inventory comes in through a feed. Use the dealer feed CSV.' },
    { id: 'offerup', name: 'OfferUp', url: 'https://offerup.com/', how: 'copy', note: 'Post from the OfferUp app with the copied text and saved photos.' }
  ];

  // ---------- feeds ----------
  function csvCell(x) {
    if (x == null) return '';
    const s = Array.isArray(x) ? x.join('|') : String(x);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCsv(rows) { return rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n'; }

  function photoUrls(v, dealer) {
    const base = (dealer && dealer.photoBaseUrl || '').replace(/\/+$/, '');
    if (!base) return [];
    return (v.photos || []).map((p, i) => `${base}/${slug(v)}-${i + 1}.jpg`);
  }
  function slug(v) { return (v.stock || v.vin || v.id || 'car').toString().replace(/[^A-Za-z0-9_-]+/g, '-'); }

  // Facebook Automotive Inventory catalog (feed) format
  function facebookCatalogCsv(list, dealer) {
    dealer = dealer || {};
    const maxImgs = 10;
    const head = ['vehicle_id', 'title', 'description', 'url', 'make', 'model', 'year', 'mileage.value', 'mileage.unit',
      'body_style', 'exterior_color', 'interior_color', 'state_of_vehicle', 'price', 'vin', 'fuel_type', 'transmission',
      'drivetrain', 'trim', 'address.addr1', 'address.city', 'address.region', 'address.postal_code', 'address.country']
      .concat(Array.from({ length: maxImgs }, (_, i) => `image[${i}].url`));
    const rows = [head];
    for (const v of list) {
      const imgs = photoUrls(v, dealer);
      rows.push([slug(v), listingTitle(v), description(v, dealer, { noEmoji: true }), dealer.website || '', v.make, v.model, v.year,
        v.mileage || 0, 'MI', fbBodyStyle(v.body).toUpperCase(), v.extColor, v.intColor, v.condition === 'New' ? 'NEW' : 'USED',
        (v.price || 0) + ' USD', v.vin, fbFuel(v).toUpperCase().replace(/ /g, '_'), isManual(v) ? 'MANUAL' : 'AUTOMATIC',
        /4x4|4wd/i.test(v.drivetrain || '') ? '4X4' : /awd/i.test(v.drivetrain || '') ? 'AWD' : /rwd/i.test(v.drivetrain || '') ? 'RWD' : 'FWD',
        v.trim, dealer.address, dealer.city, dealer.state, dealer.zip, 'US']
        .concat(Array.from({ length: maxImgs }, (_, i) => imgs[i] || '')));
    }
    return toCsv(rows);
  }

  // Common dealer feed layout most listing sites and feed providers accept
  function dealerFeedCsv(list, dealer) {
    dealer = dealer || {};
    const rows = [['DealerID', 'DealerName', 'StockNumber', 'VIN', 'Type', 'Year', 'Make', 'Model', 'Trim', 'Body', 'Doors',
      'ExteriorColor', 'InteriorColor', 'InteriorMaterial', 'Engine', 'Cylinders', 'Displacement', 'Horsepower', 'Transmission',
      'Drivetrain', 'FuelType', 'Mileage', 'Price', 'Features', 'Description', 'ImageURLs', 'DateInStock']];
    for (const v of list) {
      rows.push([dealer.dealerId || '', dealer.name || '', v.stock, v.vin, v.condition === 'New' ? 'New' : 'Used', v.year, v.make, v.model, v.trim,
        v.body, v.doors, v.extColor, v.intColor, v.interior, v.engine, v.cylinders, v.displacement, v.hp, v.transmission,
        v.drivetrain, v.fuel, v.mileage, v.price, v.features || [], description(v, dealer, { noEmoji: true }),
        photoUrls(v, dealer), (v.created || '').slice(0, 10)]);
    }
    return toCsv(rows);
  }

  function blankVehicle() {
    const now = new Date().toISOString();
    return {
      id: 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      status: 'available', condition: 'Excellent', titleStatus: 'Clean', features: [], photos: [], posted: {},
      created: now, updated: now
    };
  }

  const api = {
    MAKES, COLORS, parseQuick, findSpec, rankTrims, powertrainWarnings, specFields, autofill, vinCheck, decodeVin,
    mapVpic, enrichFromLibrary, listingTitle, description, siteFields, SITES, facebookCatalogCsv, dealerFeedCsv,
    toCsv, blankVehicle, money, num, slug
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DL = api;
})(typeof window !== 'undefined' ? window : globalThis);
