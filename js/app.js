/* UI for phone and desktop. Same code; the layout switches at 960px wide. */
(function () {
  const { Store, resizeImage, makeZip, download, aiImage } = window.DLStore;
  const $ = (s, el = document) => el.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const main = $('#main'), side = $('#sidebar');
  const isDesktop = () => matchMedia('(min-width: 960px)').matches;

  const state = { view: 'inventory', vehicles: [], current: null, dealer: {}, auto: null, filled: new Set(), thumbs: {}, q: '', ai: false, reading: false };

  // ---------- helpers ----------
  function toast(msg, ms = 2200) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), ms);
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(String(text)); toast('Copied'); }
    catch (e) {
      const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
      document.execCommand('copy'); ta.remove(); toast('Copied');
    }
  }
  async function thumbUrl(pid) {
    if (state.thumbs[pid]) return state.thumbs[pid];
    const p = await Store.getPhoto(pid);
    if (!p) return '';
    return (state.thumbs[pid] = URL.createObjectURL(p.thumb || p.blob));
  }
  async function loadAll() {
    state.vehicles = (await Store.allVehicles()).sort((a, b) => (b.updated || '').localeCompare(a.updated || ''));
  }
  let saveT = null;
  function autosave() {
    clearTimeout(saveT);
    saveT = setTimeout(async () => {
      if (!state.current) return;
      state.current.updated = new Date().toISOString();
      await Store.putVehicle(state.current);
      await loadAll();
      if (isDesktop()) renderSidebar();
    }, 400);
  }

  // ---------- navigation ----------
  function go(view, id) {
    state.view = view;
    document.querySelectorAll('[data-go]').forEach(b => b.classList.toggle('active', b.dataset.go === view));
    if (view === 'new') { state.current = DL.blankVehicle(); state.auto = null; state.filled = new Set(); return renderEditor(true); }
    if (view === 'edit') { state.current = state.vehicles.find(v => v.id === id); state.auto = null; state.filled = new Set(); return renderEditor(false); }
    if (view === 'settings') return renderSettings();
    return isDesktop() ? renderDesktopHome() : renderInventory(main);
  }
  document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => go(b.dataset.go)));

  // ---------- inventory ----------
  function filtered() {
    const q = state.q.toLowerCase();
    return state.vehicles.filter(v => !q || [DL.listingTitle(v), v.vin, v.stock, v.extColor].join(' ').toLowerCase().includes(q));
  }
  async function invItems(el) {
    const list = filtered();
    if (!list.length) {
      el.insertAdjacentHTML('beforeend', `<div class="empty">${state.vehicles.length ? 'No cars match.' : 'No cars yet.<br>Tap <b>New car</b> to add your first one.'}</div>`);
      return;
    }
    for (const v of list) {
      const posted = DL.SITES.filter(s => v.posted && v.posted[s.id]);
      const d = document.createElement('div');
      d.className = 'inv-item' + (state.current && state.current.id === v.id && state.view === 'edit' ? ' sel' : '');
      d.innerHTML = `<div class="thumb">${v.photos && v.photos.length ? '' : '📷'}</div>
        <div style="min-width:0">
          <div class="t">${esc(DL.listingTitle(v) || 'Untitled car')}</div>
          <div class="small muted">${v.mileage ? DL.num(v.mileage) + ' mi · ' : ''}${esc(v.extColor || '')}${v.stock ? ' · #' + esc(v.stock) : ''}</div>
          <div class="p">${v.price ? DL.money(v.price) : '<span class="muted small">No price</span>'}</div>
          <div class="badges">${v.status === 'sold' ? '<span class="b sold">Sold</span>' : ''}
            ${posted.map(s => `<span class="b on">${esc(s.name.split(' ')[0])}</span>`).join('')}
            ${!posted.length && v.status !== 'sold' ? '<span class="b">Not posted</span>' : ''}</div>
        </div>`;
      d.onclick = () => go('edit', v.id);
      el.appendChild(d);
      if (v.photos && v.photos[0]) thumbUrl(v.photos[0]).then(u => { if (u) d.querySelector('.thumb').style.backgroundImage = `url(${u})`; });
    }
  }
  function invHeader(compact) {
    const n = state.vehicles.length, live = state.vehicles.filter(v => v.status !== 'sold').length;
    return `<div class="row" style="margin-bottom:10px">
        <h1 style="margin:0">Inventory</h1><span class="muted small">${live} for sale · ${n} total</span>
      </div>
      <input type="search" id="q" placeholder="Search year, make, VIN, stock #" value="${esc(state.q)}" style="margin-bottom:10px">
      <details class="card" style="padding:10px 14px"${compact ? '' : ''}>
        <summary style="cursor:pointer;font-weight:600">Export &amp; feeds</summary>
        <p class="small muted">Send these files to your listing-site rep or feed provider. Photo links need a "Photo web address" in Dealer settings.</p>
        <div class="row">
          <button class="btn sm" id="exFb">Facebook catalog CSV</button>
          <button class="btn sm" id="exDealer">Dealer feed CSV (AutoTrader, Cars.com, CarGurus)</button>
          <button class="btn sm" id="exBackup">Backup</button>
          <button class="btn sm" id="imBackup">Restore backup</button>
        </div>
      </details>`;
  }
  function wireInvHeader(el) {
    const q = $('#q', el);
    q.oninput = () => { state.q = q.value; const box = $('#invlist', el); box.innerHTML = ''; invItems(box); };
    const forSale = () => state.vehicles.filter(v => v.status !== 'sold');
    $('#exFb', el).onclick = () => download(new Blob([DL.facebookCatalogCsv(forSale(), state.dealer)], { type: 'text/csv' }), 'facebook-catalog.csv');
    $('#exDealer', el).onclick = () => download(new Blob([DL.dealerFeedCsv(forSale(), state.dealer)], { type: 'text/csv' }), 'dealer-inventory-feed.csv');
    $('#exBackup', el).onclick = exportBackup;
    $('#imBackup', el).onclick = () => $('#importInput').click();
  }
  function renderInventory(el) {
    const setup = !state.dealer.clArea
      ? `<div class="card setup" id="setupCard"><h2>Where do you sell?</h2><p class="small muted" style="margin-top:-4px">Pick your city once, so Craigslist posts go to the right place.</p>${areaPicker()}</div>` : '';
    el.innerHTML = setup + invHeader() + '<div id="invlist"></div>';
    const sc = $('#setupCard', el); if (sc) wireAreaPicker(sc, () => renderInventory(el));
    wireInvHeader(el);
    invItems($('#invlist', el));
  }
  function renderSidebar() { if (isDesktop()) renderInventory(side); }
  function renderDesktopHome() {
    renderSidebar();
    main.innerHTML = `<div class="card" style="text-align:center;padding:40px">
      <h1>List a car in under a minute</h1>
      <p class="muted">Snap the car. The app reads the photos and fills in the make, model, trim, engine,
      colors, interior and features. You add the year, mileage and price, then post to Facebook and Craigslist.</p>
      <button class="btn primary big" style="max-width:280px" id="startNew">+ New car</button></div>`;
    $('#startNew').onclick = () => go('new');
  }

  async function exportBackup() {
    const out = { version: 1, dealer: state.dealer, vehicles: [] };
    for (const v of state.vehicles) {
      const photos = [];
      for (const pid of v.photos || []) {
        const p = await Store.getPhoto(pid);
        if (p) photos.push({ id: pid, data: await blobToDataUrl(p.blob) });
      }
      out.vehicles.push(Object.assign({}, v, { _photos: photos }));
    }
    download(new Blob([JSON.stringify(out)], { type: 'application/json' }), `upload-monster-backup-${new Date().toISOString().slice(0, 10)}.json`);
  }
  const blobToDataUrl = b => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
  $('#importInput').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (data.dealer) { state.dealer = data.dealer; await Store.setSetting('dealer', data.dealer); }
      for (const v of data.vehicles || []) {
        for (const p of v._photos || []) {
          const blob = await (await fetch(p.data)).blob();
          await Store.putPhoto({ id: p.id, blob, thumb: blob });
        }
        delete v._photos;
        await Store.putVehicle(v);
      }
      await loadAll(); toast(`Restored ${(data.vehicles || []).length} cars`); go('inventory');
    } catch (err) { toast('That file is not a valid backup'); }
    e.target.value = '';
  };

  // ---------- editor ----------
  const EXAMPLES = ['2023 Honda Accord EX-L hybrid 32k miles $27,500 white black leather', '2022 F150 Lariat 5.0 4x4 45k mi $41,900 black',
    '2020 Camry XSE V6 silver', '2023 Honda Accord V6'];

  function photosCard(title) {
    return `<section class="card">
        <div class="row"><h2 style="margin:0">${title}</h2><span class="spacer"></span><span class="small muted" id="phCount"></span></div>
        <p class="small muted" style="margin:4px 0 10px">${state.ai
          ? 'Take or pick the photos. The app reads the car from them: make, model, trim, engine, colors, interior and equipment. A dash photo gives it the mileage.'
          : 'The first photo is the cover. Use the arrows to reorder. (Add your Claude key in Settings and the app reads the car from the photos.)'}</p>
        <div class="photos" id="photos"></div>
        <div id="aiBox"></div>
      </section>`;
  }

  function renderEditor(isNew) {
    const v = state.current;
    if (!v) return go('inventory');
    renderSidebar();
    main.innerHTML = `
      <div class="row" style="margin-bottom:6px">
        <button class="btn sm hide-desktop" id="back">‹ Back</button>
        <h1 style="margin:0">${isNew ? 'New car' : esc(DL.listingTitle(v) || 'Edit car')}</h1>
      </div>

      ${photosCard('1. Snap the car')}

      <section class="card" id="qaCard">
        <h2>2. Just three quick answers</h2>
        <div id="qa"></div>
      </section>

      <section class="card">
        <h2>3. Post it</h2>
        <div id="sites"></div>
      </section>

      <details class="card" id="moreBox" ${state.ai ? '' : 'open'}>
        <summary style="cursor:pointer;font-weight:700">${state.ai ? 'Check or change the details (optional)' : 'Tell me about the car'}</summary>
        <section class="quick" style="margin-top:12px">
          <p class="small muted" style="margin:0 0 6px">${state.ai ? 'Type anything the photos can\'t show (trim, options). It wins over the photos.' : 'Type the car the way you\'d say it, or the VIN. The app fills in the rest.'}</p>
          <div class="row" style="align-items:stretch">
            <textarea id="quick" placeholder="e.g. 2023 Honda Accord EX-L hybrid, 32k miles, $27,500, white, black leather" style="flex:1"></textarea>
            <button class="btn" id="mic" title="Say it" hidden>🎤</button>
          </div>
          <div class="examples">Try: ${EXAMPLES.map(x => `<button data-ex="${esc(x)}">${esc(x)}</button>`).join('')}</div>
          <div class="row" style="margin-top:10px">
            <input type="text" id="vinIn" placeholder="VIN (optional)" maxlength="17" style="flex:1;text-transform:uppercase;min-width:200px" value="${esc(v.vin || '')}">
            <button class="btn" id="scan" hidden>📷 Scan VIN</button>
          </div>
          <div id="scanBox"></div>
          <button class="btn primary big" id="fill" style="margin-top:10px">✨ Fill in the details</button>
          <div id="autoOut"></div>
        </section>
        <h2 style="margin-top:18px">Details</h2>
        <p class="small muted" style="margin-top:-4px">Blue fields were filled in for you. Change anything that's different on this car.</p>
        <div id="form"></div>
        <h2 style="margin-top:18px">Features</h2>
        <div class="chips" id="feats"></div>
        <div id="optFeats" style="margin-top:8px"></div>
        <div class="row" style="margin-top:10px">
          <input type="text" id="featIn" placeholder="Add a feature (e.g. Tow package)" style="flex:1">
          <button class="btn" id="featAdd">Add</button>
        </div>
      </details>

      <div class="row" style="margin-bottom:20px">
        <button class="btn" id="sold">${v.status === 'sold' ? 'Mark as for sale' : 'Mark as sold'}</button>
        <span class="spacer"></span>
        <button class="btn danger" id="del">Delete car</button>
      </div>`;

    $('#back') && ($('#back').onclick = () => go('inventory'));
    document.querySelectorAll('[data-ex]').forEach(b => b.onclick = () => { $('#quick').value = b.dataset.ex; $('#vinIn').value = ''; runFill(); });
    $('#fill').onclick = runFill;
    $('#quick').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); runFill(); } });
    $('#vinIn').addEventListener('keydown', e => { if (e.key === 'Enter') runFill(); });
    setupMic(); setupScan();
    $('#featAdd').onclick = () => { const x = $('#featIn').value.trim(); if (x) { v.features = (v.features || []).concat(x); $('#featIn').value = ''; renderFeatures(); autosave(); } };
    $('#featIn').addEventListener('keydown', e => { if (e.key === 'Enter') $('#featAdd').click(); });
    $('#sold').onclick = () => { v.status = v.status === 'sold' ? 'available' : 'sold'; autosave(); renderEditor(false); };
    $('#del').onclick = async () => {
      if (!confirm('Delete this car and its photos?')) return;
      await Store.deleteVehicle(v); await loadAll(); go('inventory');
    };
    renderPhotos(); renderForm(); renderFeatures(); renderQA(); renderSites(); renderAuto();
  }

  async function runFill() {
    const v = state.current;
    const text = $('#quick').value.trim();
    const vinTyped = $('#vinIn').value.trim().toUpperCase();
    const btn = $('#fill');
    let res = text ? DL.autofill(text) : { fields: {}, options: [], warnings: [], parsed: {} };
    const vin = vinTyped || res.fields.vin;
    let notes = [];
    if (vin) {
      const chk = DL.vinCheck(vin);
      if (!chk.ok && !chk.soft) { res.warnings.push(chk.reason); }
      else {
        if (chk.soft) res.warnings.push(chk.reason);
        btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Looking up VIN…';
        try {
          const dec = await DL.decodeVin(vin);
          const enriched = DL.enrichFromLibrary(dec.fields);
          // what was typed (price, miles, colour, trim words) still wins over the VIN for those fields
          const typed = {};
          ['price', 'mileage', 'extColor', 'intColor'].forEach(k => { if (res.fields[k] != null) typed[k] = res.fields[k]; });
          let options = enriched.options;
          if (text && res.parsed.hints && res.parsed.hints.length && enriched.spec) {
            const ranked = DL.rankTrims(enriched.spec, res.parsed.hints.concat((enriched.fields.trim || '').split(' ')));
            const ok = new Set(enriched.options.map(o => o.trim.name + '|' + o.engineKey));
            options = ranked.filter(o => ok.has(o.trim.name + '|' + o.engineKey));
            if (options[0]) Object.assign(enriched.fields, DL.specFields(enriched.spec, options[0].trim, options[0].engineKey));
          }
          res = { fields: Object.assign(enriched.fields, typed), options, spec: enriched.spec, warnings: res.warnings.filter(w => !/library/.test(w)), parsed: res.parsed, fromVin: true };
          notes = dec.notes;
          if (!enriched.spec) res.info = 'Specs came from the VIN. Interior and features aren\'t in VIN data for this model yet, so add them below.';
        } catch (err) {
          res.warnings.push('Couldn\'t reach the VIN lookup service (' + err.message + '). Filled what we could from your text.');
        }
        btn.disabled = false; btn.innerHTML = '✨ Fill in the details';
      }
    }
    if (!text && !vin) { toast('Type the car or enter a VIN first'); return; }
    if (!res.fields.make && !res.fields.year && !vin) res.warnings.push('I couldn\'t find a year, make or model in that. Try "2021 Toyota RAV4 XLE".');
    applyFields(res.fields);
    state.auto = Object.assign(res, { vinNotes: notes });
    renderAuto(); renderForm(); renderFeatures(); renderQA(); renderSites();
    autosave();
    toast(Object.keys(res.fields).length > 3 ? 'Filled in ' + Object.keys(res.fields).length + ' details' : 'Updated');
  }

  function applyFields(f) {
    const v = state.current;
    for (const k in f) {
      if (f[k] === '' || f[k] == null) continue;
      v[k] = Array.isArray(f[k]) ? f[k].slice() : f[k];
      state.filled.add(k);
    }
  }

  function renderAuto() {
    const box = $('#autoOut'); if (!box) return;
    const a = state.auto;
    if (!a) { box.innerHTML = ''; return; }
    let h = '';
    (a.warnings || []).forEach(w => h += `<div class="warn">⚠️ ${esc(w)}</div>`);
    if (a.info) h += `<div class="info">${esc(a.info)}</div>`;
    // distinct trim/engine choices
    const opts = (a.options || []).slice(0, 12);
    if (opts.length > 1) {
      const v = state.current;
      h += `<div style="margin-top:12px"><div class="small muted" style="margin-bottom:6px"><b>Which one is it?</b> Tap to switch. Everything below updates.</div><div class="chips">`;
      opts.forEach((o, i) => {
        const on = v.trim === o.trim.name && v.engine === o.engine.label;
        h += `<button class="chip ${on ? 'on' : ''}" data-opt="${i}">${esc(o.trim.name)} <small>· ${esc(o.engine.label)}${o.engine.power !== 'Gas' ? '' : ''}</small></button>`;
      });
      h += `</div></div>`;
    }
    box.innerHTML = h;
    box.querySelectorAll('[data-opt]').forEach(b => b.onclick = () => {
      const o = opts[+b.dataset.opt];
      const f = DL.specFields(a.spec, o.trim, o.engineKey);
      if (a.parsed && a.parsed.interior) f.interior = a.parsed.interior;
      applyFields(f);
      renderAuto(); renderForm(); renderFeatures(); renderQA(); renderSites(); autosave();
    });
  }

  // ---------- photos ----------
  async function renderPhotos() {
    const v = state.current, box = $('#photos'); if (!box) return;
    box.innerHTML = '';
    const add = document.createElement('button');
    add.className = 'addph'; add.innerHTML = '<div>📷<br><b>Add photos</b><br><span class="small">camera or gallery</span></div>';
    add.onclick = () => $('#photoInput').click();
    for (let i = 0; i < (v.photos || []).length; i++) {
      const pid = v.photos[i];
      const d = document.createElement('div'); d.className = 'ph';
      d.innerHTML = `<img alt="">${i === 0 ? '<span class="badge">Cover</span>' : ''}
        <div class="tools"><button data-a="l" title="Move left">◀</button>${i ? '<button data-a="c" title="Make cover">★</button>' : ''}<button data-a="x" title="Remove">🗑</button><button data-a="r" title="Move right">▶</button></div>`;
      thumbUrl(pid).then(u => d.querySelector('img').src = u);
      d.querySelectorAll('[data-a]').forEach(b => b.onclick = async () => {
        const a = b.dataset.a, arr = v.photos;
        if (a === 'l' && i > 0) [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]];
        if (a === 'r' && i < arr.length - 1) [arr[i + 1], arr[i]] = [arr[i], arr[i + 1]];
        if (a === 'c') { arr.splice(i, 1); arr.unshift(pid); }
        if (a === 'x') { arr.splice(i, 1); await Store.deletePhoto(pid); }
        renderPhotos(); autosave();
      });
      box.appendChild(d);
    }
    box.appendChild(add);
    $('#phCount').textContent = (v.photos || []).length + ' photos';
    renderAiBox();
  }

  // ---------- reading the car from its photos (AI, through the dealership's server) ----------
  function renderAiBox(msg) {
    const box = $('#aiBox'); if (!box) return;
    const v = state.current;
    if (!state.ai) { box.innerHTML = ''; return; }
    if (state.reading) { box.innerHTML = `<div class="info"><span class="spin"></span> Reading the car from ${Math.min((v.photos || []).length, 12)} photos…</div>`; return; }
    const r = v.ai;
    let h = '';
    if (msg) h += `<div class="warn">${esc(msg)}</div>`;
    if (r) {
      const yrs = r.year_best || (r.year_min && r.year_max ? (r.year_min === r.year_max ? r.year_min : r.year_min + '–' + r.year_max) : '');
      h += `<div class="info"><b>From the photos:</b> ${esc(r.summary || '')}
        ${yrs ? `<br>Years: ${esc(yrs)}` : ''}${r.vin ? `<br>VIN read from ${esc(r.vin_seen_in || 'a photo')}: <b>${esc(r.vin)}</b>` : ''}
        ${r.odometer ? `<br>Odometer: <b>${DL.num(r.odometer)} mi</b>${r.odometer_km ? ` (${DL.num(r.odometer_km)} km)` : ''}` : ''}
        ${(r.trim_clues || []).length ? `<br>Trim clues: ${esc(r.trim_clues.join(', '))}` : ''}
        ${(r.condition_notes || []).length ? `<br>Condition to check: ${esc(r.condition_notes.join('; '))}` : ''}
        <br><span class="small">Confidence: ${esc(r.confidence)}</span></div>`;
    }
    if ((v.photos || []).length) h += `<button class="btn sm" id="aiRead" style="margin-top:8px">${r ? 'Read the photos again' : 'Read the car from these photos'}</button>`;
    box.innerHTML = h;
    const b = $('#aiRead'); if (b) b.onclick = () => readFromPhotos();
  }

  async function readFromPhotos() {
    const v = state.current;
    if (!v || !(v.photos || []).length || state.reading) return;
    state.reading = true; renderAiBox();
    try {
      const images = [];
      for (const pid of v.photos.slice(0, 12)) {
        const p = await Store.getPhoto(pid);
        if (p) images.push(await aiImage(p.blob));
      }
      const hint = ($('#quick') && $('#quick').value.trim()) || '';
      let result;
      if (state.aiMode === 'server') {
        const r = await fetch('api/read-photos', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ images, hint }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'Photo reading failed (' + r.status + ')');
        result = j.result;
      } else {
        result = await readDirect(images, hint);
      }
      state.reading = false;
      await applyPhotoResult(result);
    } catch (err) {
      state.reading = false;
      renderAiBox(err.message);
    }
  }

  // Hosted app (no server): call Claude from this device with the key saved in Settings
  async function readDirect(images, hint) {
    const key = await Store.getSetting('claudeKey');
    if (!key) throw new Error('Add your Claude API key in Settings to read cars from photos.');
    const base = document.baseURI;
    const [{ default: Anthropic }, reader] = await Promise.all([
      import(new URL('js/vendor/anthropic-sdk.mjs', base).href),
      import(new URL('js/photo-reader.mjs', base).href)
    ]);
    const client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true });
    try {
      return (await reader.readPhotos(client, { images, hint })).result;
    } catch (err) {
      if (err instanceof Anthropic.AuthenticationError) throw new Error('The Claude API key in Settings is wrong or expired.');
      if (err instanceof Anthropic.PermissionDeniedError) throw new Error('This Claude key isn\'t allowed to do that. Check the key in Settings.');
      if (err instanceof Anthropic.RateLimitError) throw new Error('Too many photo reads at once. Wait a minute and try again.');
      if (err instanceof Anthropic.APIConnectionError) throw new Error('Couldn\'t reach Claude. Check the internet connection.');
      if (err instanceof Anthropic.APIStatusError) throw new Error('Claude returned an error (' + err.status + '). ' + (err.status === 400 && /credit/i.test(err.message) ? 'Add credit to your Claude account.' : ''));
      throw err;
    }
  }

  // Turn what the AI saw into the same inputs staff would type, then run the normal auto-fill
  async function applyPhotoResult(r) {
    const v = state.current;
    v.ai = r;
    if (!r.is_vehicle) { renderAiBox('These photos don\'t look like a vehicle.'); return; }
    const exactYear = r.year_best || (r.year_min && r.year_min === r.year_max ? r.year_min : null);
    const lookupYear = exactYear || r.year_max || r.year_min || '';
    const quick = $('#quick');
    const typed = quick.value.trim();
    const words = [lookupYear, r.make, r.model, r.trim_guess, r.engine_clue, r.drive_clue,
      (r.interior_material === 'Leather' ? (r.interior_color || '') + ' leather' : '')].filter(Boolean).join(' ');
    // Typed words go last so they win where they disagree (e.g. a price or trim the photos can't show)
    quick.value = typed ? words + ' ' + typed : words;
    if (r.vin && !$('#vinIn').value.trim()) $('#vinIn').value = r.vin;
    await runFill();
    quick.value = typed; // leave the box as staff left it
    const extra = {};
    if (r.exterior_color && !v.extColor) extra.extColor = r.exterior_color;
    if (r.interior_color && !v.intColor) extra.intColor = r.interior_color;
    if (r.interior_material) extra.interior = r.interior_material === 'Synthetic leather' ? 'Synthetic leather' : r.interior_material;
    if (r.odometer && !v.mileage) extra.mileage = r.odometer;
    if (r.body_style && !v.body) extra.body = r.body_style;
    if (r.drive_clue && !v.drivetrain) extra.drivetrain = r.drive_clue;
    applyFields(extra);
    const seen = (r.features_seen || []).filter(f => !(v.features || []).some(x => x.toLowerCase() === f.toLowerCase()));
    if (seen.length) v.features = (v.features || []).concat(seen);
    // A year range from photos alone isn't good enough for an ad
    if (!exactYear && !(state.auto && state.auto.fromVin)) {
      v.year = ''; state.filled.delete('year'); // asked in the quick answers, with the possible years as buttons
    }
    renderAuto(); renderForm(); renderFeatures(); renderQA(); renderSites(); renderAiBox(); autosave();
    toast('Filled in from the photos');
  }
  $('#photoInput').onchange = async e => {
    const v = state.current; if (!v) return;
    const files = [...e.target.files]; e.target.value = '';
    toast(`Adding ${files.length} photo${files.length > 1 ? 's' : ''}…`, 60000);
    for (const f of files) {
      try {
        const r = await resizeImage(f);
        const id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
        await Store.putPhoto({ id, blob: r.blob, thumb: r.thumb, w: r.width, h: r.height });
        v.photos = (v.photos || []).concat(id);
      } catch (err) { console.error(err); }
    }
    toast('Photos added'); renderPhotos(); autosave();
    if (state.ai && files.length) readFromPhotos();
  };

  async function photoFiles(v) {
    const out = [];
    for (let i = 0; i < (v.photos || []).length; i++) {
      const p = await Store.getPhoto(v.photos[i]);
      if (p) out.push(new File([p.blob], `${DL.slug(v)}-${String(i + 1).padStart(2, '0')}.jpg`, { type: 'image/jpeg' }));
    }
    return out;
  }

  // ---------- details form ----------
  const FIELDS = [
    ['Price ($)', 'price', 'number'], ['Mileage', 'mileage', 'number'],
    ['Year', 'year', 'number'], ['Make', 'make'], ['Model', 'model'], ['Trim', 'trim'],
    ['VIN', 'vin'], ['Stock #', 'stock'],
    ['Exterior color', 'extColor', 'list:colors'], ['Interior color', 'intColor', 'list:colors'],
    ['Interior material', 'interior', 'list:Cloth,Leather,SofTex synthetic leather,Synthetic (vegan) leather,Vinyl,Suede'],
    ['Body style', 'body', 'select:Sedan,SUV,Pickup Truck,Coupe,Hatchback,Convertible,Wagon,Minivan,Van'],
    ['Engine', 'engine'], ['Horsepower', 'hp', 'number'],
    ['Gas / hybrid / electric', 'powertrain', 'select:Gas,Hybrid,Plug-in Hybrid,Electric,Diesel'], ['Fuel', 'fuel'],
    ['Transmission', 'transmission'], ['Drive', 'drivetrain', 'list:FWD,RWD,AWD,4x4,4x2'],
    ['Doors', 'doors', 'number'], ['Seats', 'seats', 'number'],
    ['Condition', 'condition', 'select:New,Like new,Excellent,Very good,Good,Fair,Poor'],
    ['Title', 'titleStatus', 'select:Clean,Rebuilt,Salvage,Lien'],
  ];
  function renderForm() {
    const v = state.current, box = $('#form'); if (!box) return;
    let h = '<div class="grid3">';
    for (const [label, key, type] of FIELDS) {
      const val = v[key] == null ? '' : v[key];
      const cls = state.filled.has(key) ? 'f filled' : 'f';
      if (type && type.startsWith('select:')) {
        const opts = type.slice(7).split(',');
        if (val && !opts.includes(String(val))) opts.unshift(String(val));
        h += `<label class="${cls}">${label}<select data-k="${key}"><option value=""></option>${opts.map(o => `<option ${String(val) === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
      } else if (type && type.startsWith('list:')) {
        const opts = type === 'list:colors' ? ['Black', 'White', 'Silver', 'Gray', 'Red', 'Blue', 'Green', 'Brown', 'Beige', 'Tan', 'Gold', 'Orange', 'Yellow', 'Burgundy', 'Pearl White', 'Charcoal'] : type.slice(5).split(',');
        h += `<label class="${cls}">${label}<input type="text" data-k="${key}" list="dl-${key}" value="${esc(val)}"><datalist id="dl-${key}">${opts.map(o => `<option value="${esc(o)}">`).join('')}</datalist></label>`;
      } else {
        const num = type === 'number';
        h += `<label class="${cls}">${label}<input type="${num ? 'text' : 'text'}" ${num ? 'inputmode="numeric"' : ''} data-k="${key}" value="${esc(num && val !== '' && (key === 'price' || key === 'mileage') ? Number(val).toLocaleString('en-US') : val)}"></label>`;
      }
    }
    h += `</div><label class="f" style="margin-top:10px">Extra notes for the ad (optional)<textarea data-k="notes" placeholder="One owner, new tires, warranty, financing…">${esc(v.notes || '')}</textarea></label>`;
    box.innerHTML = h;
    box.querySelectorAll('[data-k]').forEach(el => {
      el.addEventListener('input', () => {
        const k = el.dataset.k;
        const f = FIELDS.find(x => x[1] === k);
        let val = el.value;
        if (f && f[2] === 'number') { const n = parseFloat(val.replace(/[^\d.]/g, '')); val = isNaN(n) ? '' : n; }
        if (k === 'vin') val = val.toUpperCase();
        v[k] = val;
        state.filled.delete(k); el.closest('label').classList.remove('filled');
        if (k === 'year' || k === 'mileage' || k === 'price') renderQA();
        renderSites(); autosave();
      });
    });
  }

  function renderFeatures() {
    const v = state.current, box = $('#feats'); if (!box) return;
    box.innerHTML = (v.features || []).map((f, i) => `<span class="chip feat">${esc(f)} <button data-rm="${i}" style="border:0;background:none;padding:0 0 0 4px;color:#94a3b8">✕</button></span>`).join('')
      || '<span class="small muted">Features fill in automatically after step 1.</span>';
    box.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { v.features.splice(+b.dataset.rm, 1); renderFeatures(); renderSites(); autosave(); });
    const opt = (v.optionalFeatures || []).filter(f => !(v.features || []).includes(f));
    $('#optFeats').innerHTML = opt.length ? `<div class="small muted" style="margin-bottom:6px">Optional on this trim. Tap any this car has:</div><div class="chips">${opt.map((f, i) => `<button class="chip suggest" data-add="${esc(f)}">+ ${esc(f)}</button>`).join('')}</div>` : '';
    $('#optFeats').querySelectorAll('[data-add]').forEach(b => b.onclick = () => { v.features = (v.features || []).concat(b.dataset.add); renderFeatures(); renderSites(); autosave(); });
  }


  // ---------- the only questions we ask: year, mileage, price ----------
  function yearChoices(v) {
    const r = v.ai;
    if (r && r.year_min && r.year_max && r.year_max - r.year_min <= 8) {
      const out = []; for (let y = r.year_max; y >= r.year_min; y--) out.push(y); return out;
    }
    return [];
  }
  function renderQA() {
    const v = state.current, box = $('#qa'); if (!box) return;
    const ys = yearChoices(v);
    const need = k => (v[k] === '' || v[k] == null) ? ' needs' : '';
    box.innerHTML = `
      <label class="f${need('year')}">Year${ys.length ? ' <span class="small">(the photos show one of these)</span>' : ''}
        ${ys.length ? `<div class="chips" style="margin:4px 0 6px">${ys.map(y => `<button class="chip ${+v.year === y ? 'on' : ''}" data-year="${y}">${y}</button>`).join('')}</div>` : ''}
        <input type="text" inputmode="numeric" maxlength="4" id="qaYear" placeholder="e.g. 2021" value="${esc(v.year || '')}"></label>
      <div class="grid2" style="margin-top:10px">
        <label class="f${need('mileage')}">Mileage${v.ai && v.ai.odometer && +v.mileage === v.ai.odometer ? ' <span class="small">(read from the dash)</span>' : ''}
          <input type="text" inputmode="numeric" id="qaMiles" placeholder="e.g. 45,000" value="${v.mileage ? DL.num(v.mileage) : ''}"></label>
        <label class="f${need('price')}">Price ($)
          <input type="text" inputmode="numeric" id="qaPrice" placeholder="e.g. 18,995" value="${v.price ? DL.num(v.price) : ''}"></label>
      </div>`;
    const num = x => { const n = parseFloat(String(x).replace(/[^\d.]/g, '')); return isNaN(n) ? '' : n; };
    const set = (k, val) => {
      v[k] = val; state.filled.delete(k);
      const f = document.querySelector(`#form [data-k="${k}"]`); if (f) f.value = val === '' ? '' : (k === 'year' ? val : DL.num(val));
      renderSites(); autosave();
    };
    box.querySelectorAll('[data-year]').forEach(b => b.onclick = () => { set('year', +b.dataset.year); refreshYear(); renderQA(); });
    $('#qaYear').addEventListener('input', e => set('year', num(e.target.value)));
    $('#qaYear').addEventListener('change', refreshYear);
    $('#qaMiles').addEventListener('input', e => set('mileage', num(e.target.value)));
    $('#qaPrice').addEventListener('input', e => set('price', num(e.target.value)));
  }
  // When the year is picked after the photos were read, the spec library can now pick the exact generation
  function refreshYear() {
    const v = state.current;
    if (!v.year || !v.make || !v.model || (state.auto && state.auto.fromVin)) return;
    const spec = DL.findSpec(v.make, v.model, +v.year);
    if (!spec || (state.auto && state.auto.spec === spec)) return;
    const hints = [v.trim, v.ai && v.ai.engine_clue, v.ai && v.ai.trim_guess].filter(Boolean).join(' ').toLowerCase().split(/\s+/);
    const ranked = DL.rankTrims(spec, hints);
    const keep = { extColor: v.extColor, intColor: v.intColor, interior: v.interior };
    applyFields(DL.specFields(spec, ranked[0].trim, ranked[0].engineKey));
    Object.assign(v, keep);
    state.auto = Object.assign(state.auto || {}, { spec, options: ranked, warnings: [] });
    renderAuto(); renderForm(); renderFeatures(); renderSites(); autosave();
  }

  // ---------- posting ----------
  const canShareFiles = () => !!(navigator.canShare && navigator.canShare({ files: [new File([''], 'a.jpg', { type: 'image/jpeg' })] }));
  function adText(v, site) {
    return DL.listingTitle(v) + (v.mileage ? ' - ' + DL.num(v.mileage) + ' miles' : '') + '\n\n' + DL.description(v, state.dealer, { noEmoji: site === 'craigslist' });
  }
  // Copy and open in the same tap (phones block pop-ups that come after a wait)
  function copyAndOpen(text, url) {
    try { navigator.clipboard.writeText(text).then(() => toast('Ad copied. Paste it into the description.', 3500), () => {}); } catch (e) { /* ignore */ }
    window.open(url, '_blank', 'noopener');
  }
  async function savePhotos(v) {
    const files = await photoFiles(v);
    if (!files.length) return toast('Add photos first');
    if (canShareFiles()) {
      try { await navigator.share({ files, title: DL.listingTitle(v) }); return; }
      catch (err) { if (err.name === 'AbortError') return; }
    }
    download(await makeZip(files.map(f => ({ name: f.name, blob: f }))), DL.slug(v) + '-photos.zip');
  }
  function markPosted(v, id) {
    v.posted = v.posted || {};
    if (v.posted[id]) delete v.posted[id]; else v.posted[id] = new Date().toISOString();
    renderSites(); autosave();
  }
  function fieldTable(fields) {
    return fields.filter(([k]) => !/description|posting body/i.test(k)).map(([k, val], i) => `<div class="fld"><div class="k">${esc(k)}</div><div class="v ${val === '' || val == null ? 'empty' : ''}">${esc(val === '' || val == null ? '(not set)' : (typeof val === 'number' && /price|mileage|odometer/i.test(k) ? DL.num(val) : val))}</div>
      ${val === '' || val == null ? '' : `<button class="btn sm" data-copy="${i}">Copy</button>`}</div>`).join('');
  }

  function renderSites() {
    const v = state.current, box = $('#sites'); if (!box) return;
    const d = state.dealer;
    const missing = ['year', 'mileage', 'price'].filter(k => v[k] === '' || v[k] == null);
    const area = d.clArea ? CL.byHost(d.clArea) : null;
    const photoLabel = canShareFiles() ? 'Save the photos' : 'Download the photos';
    const phoneLine = d.phone
      ? `<label class="row small" style="gap:6px;margin:0 0 10px"><input type="checkbox" id="showPhone" ${d.showPhone !== false ? 'checked' : ''}> Put my number (${esc(d.phone)}) in the ad</label>`
      : `<p class="small muted" style="margin:0 0 10px">Want your phone number in the ad? <a href="#" id="addPhone">Add it in Settings</a> (optional).</p>`;
    const step = (n, html) => `<div class="row" style="gap:10px;margin:8px 0;align-items:flex-start;flex-wrap:nowrap"><span class="stepn">${n}</span><div style="flex:1">${html}</div></div>`;
    const fbPosted = v.posted && v.posted.facebook, clPosted = v.posted && v.posted.craigslist;

    box.innerHTML = `
      ${missing.length ? `<div class="warn" style="margin:0 0 10px">Add the ${missing.join(' and ')} above first.</div>` : ''}
      ${phoneLine}
      <div class="site big" data-site="facebook">
        <div class="sitehead"><b>Facebook Marketplace</b><span class="spacer"></span><span class="tag ${fbPosted ? 'done' : ''}">${fbPosted ? 'Posted ' + new Date(fbPosted).toLocaleDateString() : 'Not posted'}</span></div>
        <div class="body">
          ${step(1, `<button class="btn" data-act="photos">📷 ${photoLabel}</button>`)}
          ${step(2, `<button class="btn primary" data-act="go">Copy the ad and open Facebook</button><div class="small muted" style="margin-top:4px">Add the photos, pick the year, make and model in Facebook's menus, then paste the ad into the description.</div>`)}
          ${step(3, `<button class="btn ${fbPosted ? '' : 'ok'}" data-act="mark">${fbPosted ? 'Undo posted' : 'I posted it'}</button>`)}
          <details class="small" style="margin-top:6px"><summary style="cursor:pointer">What to pick in Facebook's form</summary>${fieldTable(DL.siteFields('facebook', v, d))}</details>
        </div>
      </div>
      <div class="site big" data-site="craigslist">
        <div class="sitehead"><b>Craigslist</b><span class="spacer"></span><span class="tag ${clPosted ? 'done' : ''}">${clPosted ? 'Posted ' + new Date(clPosted).toLocaleDateString() : 'Not posted'}</span></div>
        <div class="body">
          <div class="small" style="margin-bottom:6px">Posting to: ${area ? `<b>${esc(area.name)}, ${esc(area.state)}</b> <a href="#" data-act="area">change</a>` : '<b>pick your city first</b>'}</div>
          ${area ? '' : areaPicker()}
          ${step(1, `<button class="btn" data-act="photos">📷 ${photoLabel}</button>`)}
          ${step(2, `<button class="btn primary" data-act="go" ${area ? '' : 'disabled'}>Copy the ad and open Craigslist${area ? ' ' + esc(area.name) : ''}</button><div class="small muted" style="margin-top:4px">Choose "for sale by dealer", then "cars &amp; trucks". Paste the ad into the description and add the photos.</div>`)}
          ${step(3, `<button class="btn ${clPosted ? '' : 'ok'}" data-act="mark">${clPosted ? 'Undo posted' : 'I posted it'}</button>`)}
          <details class="small" style="margin-top:6px"><summary style="cursor:pointer">What to pick in Craigslist's form</summary>${fieldTable(DL.siteFields('craigslist', v, Object.assign({}, d, { city: d.city || (area && area.name) })))}</details>
        </div>
      </div>
      <details class="site" data-site="others"><summary>More sites (OfferUp, AutoTrader, Cars.com, CarGurus)</summary><div class="body" id="otherSites"></div></details>`;

    const wire = (id, url) => {
      const el = box.querySelector(`[data-site="${id}"]`);
      const fields = DL.siteFields(id, v, d);
      el.querySelectorAll('[data-act=photos]').forEach(b => b.onclick = () => savePhotos(v));
      el.querySelector('[data-act=go]').onclick = () => copyAndOpen(adText(v, id), url());
      el.querySelector('[data-act=mark]').onclick = () => markPosted(v, id);
      el.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => copy(fields.filter(([k]) => !/description|posting body/i.test(k))[+b.dataset.copy][1]));
    };
    wire('facebook', () => 'https://www.facebook.com/marketplace/create/vehicle');
    wire('craigslist', () => CL.postUrl(CL.byHost(state.dealer.clArea)));
    const sp = $('#showPhone'); if (sp) sp.onchange = () => { state.dealer.showPhone = sp.checked; Store.setSetting('dealer', state.dealer); renderSites(); };
    const ap = $('#addPhone'); if (ap) ap.onclick = e => { e.preventDefault(); go('settings'); };
    const ca = box.querySelector('[data-act=area]'); if (ca) ca.onclick = e => { e.preventDefault(); state.dealer.clArea = ''; renderSites(); };
    wireAreaPicker(box, () => renderSites());

    // Other sites: the field-by-field list, as before
    const other = $('#otherSites');
    for (const s of DL.SITES.filter(x => x.id !== 'facebook' && x.id !== 'craigslist')) {
      const fields = DL.siteFields(s.id, v, d);
      const posted = v.posted && v.posted[s.id];
      const el = document.createElement('div');
      el.style.cssText = 'border-top:1px solid var(--line);padding:10px 0';
      el.innerHTML = `<div class="row"><b>${esc(s.name)}</b><span class="spacer"></span><span class="tag ${posted ? 'done' : ''}">${posted ? 'Posted' : s.how === 'feed' ? 'Via feed' : 'Not posted'}</span></div>
        <p class="small muted" style="margin:4px 0">${esc(s.note)}</p>
        <div class="row"><button class="btn sm primary" data-act="go">Copy ad &amp; open</button><button class="btn sm" data-act="photos">${photoLabel}</button><button class="btn sm" data-act="mark">${posted ? 'Undo posted' : 'I posted it'}</button></div>`;
      el.querySelector('[data-act=go]').onclick = () => copyAndOpen(adText(v, s.id), s.url);
      el.querySelector('[data-act=photos]').onclick = () => savePhotos(v);
      el.querySelector('[data-act=mark]').onclick = () => markPosted(v, s.id);
      other.appendChild(el);
    }
  }

  // State + Craigslist city picker, shared by Settings and the posting card
  function areaPicker() {
    const d = state.dealer;
    const st = d.clState || '';
    return `<div class="areapick grid2" style="margin:6px 0 10px">
      <label class="f">State<select data-pick="state"><option value="">Pick a state</option>${Object.entries(CL.STATES).map(([k, n]) => `<option value="${k}" ${k === st ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
      <label class="f">Craigslist city<select data-pick="area" ${st ? '' : 'disabled'}><option value="">${st ? 'Pick a city' : 'Pick a state first'}</option>${st ? CL.areasIn(st).map(a => `<option value="${a.host}" ${a.host === d.clArea ? 'selected' : ''}>${esc(a.name)}</option>`).join('') : ''}</select></label>
      ${navigator.geolocation ? '<button class="btn sm" data-pick="gps" style="grid-column:1/-1">📍 Use my location</button>' : ''}
    </div>`;
  }
  function wireAreaPicker(root, after) {
    const save = () => Store.setSetting('dealer', state.dealer);
    root.querySelectorAll('[data-pick=state]').forEach(sel => sel.onchange = () => { state.dealer.clState = sel.value; state.dealer.clArea = ''; save(); after(); });
    root.querySelectorAll('[data-pick=area]').forEach(sel => sel.onchange = () => { state.dealer.clArea = sel.value; if (!state.dealer.state) state.dealer.state = state.dealer.clState; save(); after(); });
    root.querySelectorAll('[data-pick=gps]').forEach(b => b.onclick = () => {
      b.textContent = 'Finding you…';
      navigator.geolocation.getCurrentPosition(p => {
        const a = CL.nearest(p.coords.latitude, p.coords.longitude);
        Object.assign(state.dealer, { clState: a.state, clArea: a.host });
        if (!state.dealer.state) state.dealer.state = a.state;
        save(); toast('Craigslist city: ' + a.name); after();
      }, () => { b.textContent = 'Location not available. Pick from the list.'; }, { timeout: 10000 });
    });
  }

  // ---------- voice + VIN scan (where the device supports them) ----------
  function setupMic() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const b = $('#mic'); if (!SR || !b) return;
    b.hidden = false;
    b.onclick = () => {
      const r = new SR(); r.lang = 'en-US'; r.interimResults = false;
      b.textContent = '⏺'; r.start();
      r.onresult = e => { $('#quick').value = e.results[0][0].transcript; runFill(); };
      r.onend = () => (b.textContent = '🎤');
    };
  }
  function setupScan() {
    const b = $('#scan'); if (!b || !('BarcodeDetector' in window)) return;
    b.hidden = false;
    b.onclick = async () => {
      const box = $('#scanBox');
      if (box.innerHTML) { stopScan(); return; }
      box.innerHTML = '<video class="scan" playsinline muted></video><div class="small muted">Point at the VIN barcode on the door jamb or windshield.</div>';
      const vid = box.querySelector('video');
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        vid.srcObject = stream; await vid.play();
        const det = new BarcodeDetector({ formats: ['code_39', 'code_128', 'qr_code', 'data_matrix'] });
        const tick = async () => {
          if (!vid.srcObject) return;
          const codes = await det.detect(vid).catch(() => []);
          for (const c of codes) {
            const m = (c.rawValue || '').toUpperCase().replace(/^I/, '').match(/[A-HJ-NPR-Z0-9]{17}/);
            if (m) { $('#vinIn').value = m[0]; stopScan(); toast('VIN scanned'); return runFill(); }
          }
          requestAnimationFrame(tick);
        };
        tick();
      } catch (e) { box.innerHTML = '<div class="warn">Camera not available. Type the VIN instead.</div>'; }
    };
    function stopScan() {
      const vid = $('#scanBox video');
      if (vid && vid.srcObject) vid.srcObject.getTracks().forEach(t => t.stop());
      $('#scanBox').innerHTML = '';
    }
  }

  // ---------- settings ----------
  const DEALER_FIELDS = [['Dealership or seller name (optional)', 'name'], ['Your phone number (optional)', 'phone'], ['City', 'city'], ['ZIP', 'zip']];
  const FEED_FIELDS = [['Street address', 'address'], ['State', 'state'], ['Website', 'website'], ['Hours (shown in ads)', 'hours'], ['Dealer ID (for feeds)', 'dealerId'], ['Photo web address (for feeds)', 'photoBaseUrl']];
  async function renderSettings() {
    renderSidebar();
    const d = state.dealer;
    const key = (await Store.getSetting('claudeKey')) || '';
    main.innerHTML = `<h1>Settings</h1>
      <div class="card"><h2>Where you sell</h2>
        <p class="small muted" style="margin-top:-4px">Craigslist posts go to this city's Craigslist.</p>
        <div id="areaBox">${areaPicker()}</div></div>
      <div class="card"><h2>Your info in the ads</h2>
        <div class="grid2">${DEALER_FIELDS.map(([l, k]) => `<label class="f">${l}<input type="${k === 'phone' ? 'tel' : 'text'}" data-d="${k}" value="${esc(d[k] || '')}"></label>`).join('')}</div>
        <label class="row small" style="gap:6px;margin-top:10px"><input type="checkbox" id="setShowPhone" ${d.showPhone !== false ? 'checked' : ''}> Put my phone number in ads (you can also turn this off per car)</label>
        <label class="f" style="margin-top:10px">Closing line for every ad (optional)<textarea data-d="blurb" placeholder="Financing available. Trade-ins welcome. Message me to set up a test drive!">${esc(d.blurb || '')}</textarea></label>
      </div>
      <div class="card"><h2>Reading cars from photos</h2>
        ${state.aiMode === 'server'
          ? '<p class="small">On. This app is running with the dealership server, which holds the Claude key.</p>'
          : `<p class="small muted" style="margin-top:-4px">Paste a Claude API key and the app fills in each car from its photos. The key stays on this phone or computer only. Get one at <a href="https://platform.claude.com" target="_blank" rel="noopener">platform.claude.com</a> (pay per use, a few cents a car).</p>
             <label class="f">Claude API key<input type="password" id="claudeKey" autocomplete="off" placeholder="sk-ant-..." value="${esc(key)}"></label>
             <div class="small muted" style="margin-top:6px">${key ? 'Photo reading is on.' : 'Photo reading is off until a key is added.'}</div>`}
      </div>
      <details class="card"><summary style="cursor:pointer;font-weight:700">Dealer feeds and extra details (optional)</summary>
        <div class="grid2" style="margin-top:10px">${FEED_FIELDS.map(([l, k]) => `<label class="f">${l}<input type="text" data-d="${k}" value="${esc(d[k] || '')}"></label>`).join('')}</div>
      </details>
      <div class="card small muted">Everything is saved on this device. Use <b>Backup</b> on the Inventory page to move cars to another device.</div>`;
    main.querySelectorAll('[data-d]').forEach(el => el.addEventListener('input', () => {
      state.dealer[el.dataset.d] = el.value; Store.setSetting('dealer', state.dealer);
    }));
    $('#setShowPhone').onchange = e => { state.dealer.showPhone = e.target.checked; Store.setSetting('dealer', state.dealer); };
    const k = $('#claudeKey');
    if (k) k.addEventListener('change', async () => {
      await Store.setSetting('claudeKey', k.value.trim());
      state.aiMode = k.value.trim() ? 'direct' : null; state.ai = !!state.aiMode;
      toast(k.value.trim() ? 'Photo reading is on' : 'Photo reading is off');
      renderSettings();
    });
    const rewire = () => { $('#areaBox').innerHTML = areaPicker(); wireAreaPicker($('#areaBox'), rewire); };
    wireAreaPicker($('#areaBox'), rewire);
  }

  // ---------- start ----------
  (async function init() {
    state.dealer = (await Store.getSetting('dealer')) || {};
    state.aiMode = null;
    if (location.protocol.startsWith('http')) {
      try { const r = await fetch('api/status'); if (r.ok && (await r.json()).ai === true) state.aiMode = 'server'; } catch (e) { /* no server: hosted mode */ }
    }
    if (!state.aiMode && await Store.getSetting('claudeKey')) state.aiMode = 'direct';
    state.ai = !!state.aiMode;
    await loadAll();
    go('inventory');
    let wasDesk = isDesktop();
    addEventListener('resize', () => { if (isDesktop() !== wasDesk) { wasDesk = isDesktop(); if (state.current && (state.view === 'edit' || state.view === 'new')) renderEditor(false); else go(state.view); } });
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
  })();
})();
