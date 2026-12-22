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
      colors, interior, features and a price. You type the mileage, check the ad, then post.</p>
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
        <div class="photos" id="photos" style="margin-top:10px"></div>
        <div id="aiBox"></div>
      </section>`;
  }
  const hasResult = v => !!(v.ai || v.make || v.manual);

  function renderEditor(isNew) {
    const v = state.current;
    if (!v) return go('inventory');
    renderSidebar();
    // Before the AI has read the car: photos, mileage, Send. Nothing else.
    if (!hasResult(v)) return renderCapture();
    main.innerHTML = `
      <div class="row" style="margin-bottom:6px">
        <button class="btn sm hide-desktop" id="back">‹ Back</button>
        <h1 style="margin:0">Check it, then post</h1>
      </div>
      <section class="card preview" id="preview"></section>
      <details class="card" id="moreBox" ${state.ai ? '' : 'open'}>
        <summary style="cursor:pointer;font-weight:700">${state.ai ? '✏️ Edit the car details' : 'Tell me about the car'}</summary>
        <section class="quick" style="margin-top:12px">
          <p class="small muted" style="margin:0 0 6px">Type a correction the way you'd say it (e.g. "Limited, $23,900") or the VIN.</p>
          <div class="row" style="align-items:stretch">
            <textarea id="quick" placeholder="e.g. 2023 Honda Accord EX-L hybrid, 32k miles, $27,500" style="flex:1"></textarea>
            <button class="btn" id="mic" title="Say it" hidden>🎤</button>
          </div>
          <div class="row" style="margin-top:10px">
            <input type="text" id="vinIn" placeholder="VIN (optional)" maxlength="17" style="flex:1;text-transform:uppercase;min-width:200px" value="${esc(v.vin || '')}">
            <button class="btn" id="scan" hidden>📷 Scan VIN</button>
          </div>
          <div id="scanBox"></div>
          <button class="btn primary big" id="fill" style="margin-top:10px">✨ Update</button>
          <div id="autoOut"></div>
        </section>
        <h2 style="margin-top:18px">Details</h2>
        <div id="form"></div>
        <h2 style="margin-top:18px">Features</h2>
        <div class="chips" id="feats"></div>
        <div id="optFeats" style="margin-top:8px"></div>
        <div class="row" style="margin-top:10px">
          <input type="text" id="featIn" placeholder="Add a feature (e.g. Tow package)" style="flex:1">
          <button class="btn" id="featAdd">Add</button>
        </div>
      </details>
      <div id="ask"></div>
      <section class="card">
        <h2>Post it</h2>
        <div id="sites"></div>
      </section>
      ${photosCard('Photos')}

      <div class="row" style="margin-bottom:20px">
        <button class="btn" id="sold">${v.status === 'sold' ? 'Mark as for sale' : 'Mark as sold'}</button>
        <span class="spacer"></span>
        <button class="btn danger" id="del">Delete car</button>
      </div>`;

    $('#back') && ($('#back').onclick = () => go('inventory'));
    $('#fill').onclick = runFill;
    $('#quick').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); runFill(); } });
    $('#vinIn').addEventListener('keydown', e => { if (e.key === 'Enter') runFill(); });
    setupMic(); setupScan();
    $('#featAdd').onclick = () => { const x = $('#featIn').value.trim(); if (x) { v.features = (v.features || []).concat(x); $('#featIn').value = ''; renderFeatures(); refresh(); } };
    $('#featIn').addEventListener('keydown', e => { if (e.key === 'Enter') $('#featAdd').click(); });
    $('#sold').onclick = () => { v.status = v.status === 'sold' ? 'available' : 'sold'; autosave(); renderEditor(false); };
    $('#del').onclick = async () => {
      if (!confirm('Delete this car and its photos?')) return;
      await Store.deleteVehicle(v); await loadAll(); go('inventory');
    };
    renderPhotos(); renderForm(); renderFeatures(); renderAuto(); refresh();
  }
  // Re-draw everything that shows the ad
  function refresh() { renderPreview(); renderAsk(); renderSites(); autosave(); }

  // ---------- step 1: photos + mileage + Send ----------
  function renderCapture() {
    const v = state.current;
    main.innerHTML = `
      <div class="row" style="margin-bottom:6px">
        <button class="btn sm hide-desktop" id="back">‹ Back</button>
        <h1 style="margin:0">New car</h1>
      </div>
      ${photosCard('1. Snap the car')}
      <section class="card">
        <h2>2. Mileage</h2>
        <input type="text" inputmode="numeric" id="capMiles" placeholder="e.g. 45,000" value="${v.mileage ? DL.num(v.mileage) : ''}" style="font-size:22px;padding:14px">
        <p class="small muted" style="margin:6px 0 0">Or include a photo of the dash and leave this empty.</p>
      </section>
      <button class="btn primary big" id="send" style="width:100%;font-size:20px;padding:18px;margin-bottom:10px">Send ➜</button>
      <p class="small muted" style="text-align:center;margin-bottom:24px">${state.ai ? 'The AI fills in the rest and shows you the ad before anything is posted.' : 'To have the car read from its photos, add your photo reading key in <a href="#" id="toSettings">Settings</a>.'} <a href="#" id="manual">Type it in myself</a></p>`;
    $('#back') && ($('#back').onclick = () => go('inventory'));
    $('#capMiles').addEventListener('input', e => { const n = parseFloat(e.target.value.replace(/[^\d.]/g, '')); v.mileage = isNaN(n) ? '' : n; autosave(); });
    $('#send').onclick = () => {
      if (!(v.photos || []).length) return toast('Add photos of the car first');
      if (!state.ai) { toast('Add your photo reading key in Settings first', 3500); return go('settings'); }
      readFromPhotos();
    };
    $('#manual').onclick = e => { e.preventDefault(); v.manual = true; renderEditor(false); };
    const ts = $('#toSettings'); if (ts) ts.onclick = e => { e.preventDefault(); go('settings'); };
    renderPhotos();
  }

  // ---------- what the AI came up with ----------
  function renderPreview() {
    const v = state.current, box = $('#preview'); if (!box) return;
    const r = v.ai || {}, x = v.research;
    const est = x && x.price_low && x.price_high ? `Local listings: ${DL.money(x.price_low)}–${DL.money(x.price_high)}`
      : r.price_low && r.price_high ? `AI estimate ${DL.money(r.price_low)}–${DL.money(r.price_high)}` : '';
    let rs = '';
    if (state.researching === v.id) rs = `<div class="info" style="margin-top:10px"><span class="spin"></span> Researching this car online: exact specs and what similar cars sell for near you… (up to a minute)</div>`;
    else if (state.researchError) rs = `<div class="warn" style="margin-top:10px">Research didn't finish: ${esc(state.researchError)} <button class="btn sm" id="reResearch">Try again</button></div>`;
    else if (x) rs = `<details class="research" style="margin-top:10px" open><summary><b>🔎 Researched</b> · ${(x.comps || []).length} similar cars for sale${x.trim_changed && x.trim ? ' · trim corrected to ' + esc(x.trim) : ''}</summary>
        ${x.price_reason ? `<p class="small" style="margin:6px 0">${esc(x.price_reason)}</p>` : ''}
        ${(x.comps || []).length ? `<table class="comps">${x.comps.map(c => `<tr><td>${c.url ? `<a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.title)}</a>` : esc(c.title)}<div class="small muted">${esc(c.where || '')}</div></td><td>${c.miles ? DL.num(c.miles) + ' mi' : ''}</td><td><b>${DL.money(c.price)}</b></td></tr>`).join('')}</table>` : ''}
        ${x.notes ? `<p class="small muted" style="margin:6px 0 0">${esc(x.notes)}</p>` : ''}
        <button class="btn sm" id="reResearch" style="margin-top:6px">Research again</button></details>`;
    else if (state.ai && v.make) rs = `<button class="btn sm" id="reResearch" style="margin-top:10px">🔎 Research this car online</button>`;
    box.innerHTML = `
      <div class="pvhead">
        <img id="pvCover" alt="">
        <div style="flex:1;min-width:0">
          <div class="pvtitle">${esc(DL.listingTitle(v) || 'Unknown car')}</div>
          <div class="pvline">${v.mileage ? DL.num(v.mileage) + ' miles' : '<span class="needs-t">mileage?</span>'}${v.extColor ? ' · ' + esc(v.extColor) : ''}${v.drivetrain ? ' · ' + esc(v.drivetrain) : ''}</div>
          <label class="pvprice">$ <input type="text" inputmode="numeric" id="pvPrice" value="${v.price ? DL.num(v.price) : ''}" placeholder="price"></label>
          ${est ? `<div class="small muted">${esc(est)}${v.priceFromAi ? ' · tap the price to change it' : ''}</div>` : ''}
        </div>
      </div>
      <button class="btn" id="editBtn" style="margin-top:10px;width:100%">✏️ Edit anything (year, trim, miles, colors, features, price)</button>
      ${rs}
      <details style="margin-top:10px" id="adBox"><summary class="small" style="cursor:pointer">See and edit the ad text${v.customAd ? ' (edited by you)' : ''}</summary>
        <textarea id="adEdit" class="adtext" rows="14">${esc(adText(v, 'facebook'))}</textarea>
        ${v.customAd ? '<button class="btn sm" id="adReset">Undo my text changes</button>' : '<p class="small muted" style="margin:4px 0 0">Type right in the box. Your text is what gets posted.</p>'}
      </details>`;
    const p = v.photos && v.photos[0];
    if (p) thumbUrl(p).then(u => { const im = $('#pvCover'); if (im) im.src = u; }); else $('#pvCover').remove();
    $('#pvPrice').addEventListener('input', e => {
      const n = parseFloat(e.target.value.replace(/[^\d.]/g, '')); v.price = isNaN(n) ? '' : n; v.priceFromAi = false; (v.edited = v.edited || {}).price = true;
      const f = document.querySelector('#form [data-k="price"]'); if (f) f.value = v.price ? DL.num(v.price) : '';
      renderSites(); autosave();
    });
    $('#editBtn').onclick = () => { const m = $('#moreBox'); m.open = true; m.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    const rr = $('#reResearch'); if (rr) rr.onclick = () => researchCurrent();
    $('#adEdit').addEventListener('input', e => { v.customAd = e.target.value; renderSites(); autosave(); });
    const ar = $('#adReset'); if (ar) ar.onclick = () => { v.customAd = ''; renderPreview(); renderSites(); autosave(); };
  }

  // Only ask what the photos couldn't answer
  function renderAsk() {
    const v = state.current, box = $('#ask'); if (!box) return;
    const r = v.ai || {};
    const qs = [];
    if (!v.make || !v.model) qs.push(`<label class="f needs">What car is it? <input type="text" id="askCar" placeholder="e.g. 2019 Honda CR-V EX"></label>`);
    else {
      const ys = yearChoices(v);
      if (!v.year || (r.year_sure === false && ys.length > 1)) qs.push(`<div class="f ${v.year ? '' : 'needs'}">${v.year ? `Year looks like <b>${v.year}</b>. Tap if it's another:` : 'Which year is it?'}
        <div class="chips" style="margin-top:6px">${ys.map(y => `<button class="chip ${+v.year === y ? 'on' : ''}" data-year="${y}">${y}</button>`).join('')}</div></div>`);
    }
    if (!v.mileage) qs.push(`<label class="f needs">Mileage <input type="text" inputmode="numeric" id="askMiles" placeholder="e.g. 45,000"></label>`);
    if (!v.price) qs.push(`<label class="f needs">Price ($) <input type="text" inputmode="numeric" id="askPrice" placeholder="e.g. 18,995"></label>`);
    box.innerHTML = qs.length ? `<section class="card ask"><h2 style="margin-bottom:6px">Quick check</h2>${qs.join('<div style="height:10px"></div>')}</section>` : '';
    const num = x => { const n = parseFloat(String(x).replace(/[^\d.]/g, '')); return isNaN(n) ? '' : n; };
    box.querySelectorAll('[data-year]').forEach(b => b.onclick = () => { const ch = +v.year !== +b.dataset.year; v.year = +b.dataset.year; v.ai && (v.ai.year_sure = true); refreshYear(); renderForm(); refresh(); if (ch && v.research) researchCurrent(); });
    const am = $('#askMiles'); if (am) am.addEventListener('change', e => { v.mileage = num(e.target.value); renderForm(); refresh(); });
    const ap = $('#askPrice'); if (ap) ap.addEventListener('change', e => { v.price = num(e.target.value); renderForm(); refresh(); });
    const ac = $('#askCar'); if (ac) ac.addEventListener('change', e => { $('#quick').value = e.target.value; runFill(); });
  }

  function runFill() { return fillFrom($('#quick').value.trim(), $('#vinIn').value.trim().toUpperCase()); }
  async function fillFrom(text, vinTyped, quiet) {
    const v = state.current;
    const btn = $('#fill') || document.createElement('button');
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
        btn.disabled = false; btn.innerHTML = '✨ Update';
      }
    }
    if (!text && !vin) { toast('Type the car or enter a VIN first'); return; }
    if (!res.fields.make && !res.fields.year && !vin) res.warnings.push('I couldn\'t find a year, make or model in that. Try "2021 Toyota RAV4 XLE".');
    applyFields(res.fields);
    state.auto = Object.assign(res, { vinNotes: notes });
    renderAuto(); renderForm(); renderFeatures(); refresh();
    if (!quiet) toast(Object.keys(res.fields).length > 3 ? 'Filled in ' + Object.keys(res.fields).length + ' details' : 'Updated');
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
      renderAuto(); renderForm(); renderFeatures(); refresh();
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
    let h = '';
    if (state.reading) h = `<div class="info"><span class="spin"></span> Reading the car from ${Math.min((v.photos || []).length, 12)} photos… (about 20 seconds)</div>`;
    else if (msg) h = `<div class="warn">${esc(msg)}</div>`;
    else if (v.ai && hasResult(v)) h = `<button class="btn sm" id="aiRead" style="margin-top:8px">Read the photos again</button>`;
    box.innerHTML = h;
    const b = $('#aiRead'); if (b) b.onclick = () => readFromPhotos();
    const s = $('#send'); if (s) { s.disabled = state.reading; s.innerHTML = state.reading ? '<span class="spin"></span> Reading the car…' : 'Send ➜'; }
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
      const d = state.dealer, area = d.clArea ? CL.byHost(d.clArea) : null;
      const hint = [v.mileage ? `Mileage: ${DL.num(v.mileage)} miles.` : '',
        area ? `Dealership area: ${area.name}, ${area.state}.` : (d.state ? `Dealership state: ${d.state}.` : ''),
        ($('#quick') && $('#quick').value.trim()) || ''].filter(Boolean).join(' ');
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

  // Hosted app (no server): call the photo reader from this device with the key saved in Settings
  async function readDirect(images, hint) { return aiDirect(r => r.readPhotos, { images, hint }); }
  async function aiDirect(pick, input) {
    const key = await Store.getSetting('claudeKey');
    if (!key) throw new Error('Add your photo reading key in Settings to read cars from photos.');
    const base = document.baseURI;
    const [{ default: Anthropic }, reader] = await Promise.all([
      import(new URL('js/vendor/anthropic-sdk.mjs', base).href),
      import(new URL('js/photo-reader.mjs', base).href)
    ]);
    const client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true });
    try {
      return (await pick(reader)(client, input)).result;
    } catch (err) {
      if (err instanceof Anthropic.AuthenticationError) throw new Error('The photo reading key in Settings is wrong or expired.');
      if (err instanceof Anthropic.PermissionDeniedError) throw new Error('This photo reading key isn\'t allowed to do that. Check the key in Settings.');
      if (err instanceof Anthropic.RateLimitError) throw new Error('Too many requests at once. Wait a minute and try again.');
      if (err instanceof Anthropic.APIConnectionError) throw new Error('Couldn\'t reach the photo reader. Check the internet connection.');
      if (err instanceof Anthropic.APIStatusError) throw new Error('The photo reader returned an error (' + err.status + '). ' + (err.status === 400 && /credit/i.test(err.message) ? 'Add credit to your photo reading account.' : ''));
      throw err;
    }
  }

  // ---------- research: specs + local prices from the web ----------
  async function researchCurrent() {
    const v = state.current;
    if (!v || !v.make || !state.ai || state.researching) return;
    const d = state.dealer, a = d.clArea ? CL.byHost(d.clArea) : null;
    const area = [d.name, d.address, d.city || (a && a.name), d.state || (a && a.state), d.zip].filter(Boolean).join(', ');
    const r = v.ai || {};
    const car = { year: v.year, make: v.make, model: v.model, trim: v.trim, mileage: v.mileage, extColor: v.extColor, drivetrain: v.drivetrain,
      summary: r.summary, trim_clues: r.trim_clues, condition_notes: r.condition_notes };
    state.researching = v.id; state.researchError = '';
    renderPreview();
    try {
      let res;
      if (state.aiMode === 'server') {
        const x = await fetch('api/research', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ car, area }) });
        const j = await x.json().catch(() => ({}));
        if (!x.ok) throw new Error(j.error || 'Research failed (' + x.status + ')');
        res = j.result;
      } else res = await aiDirect(m => m.researchCar, { car, area });
      state.researching = null;
      if (state.current === v) applyResearch(res); else { v.research = res; Store.putVehicle(v); }
    } catch (err) {
      state.researching = null; state.researchError = err.message;
      if (state.current === v) renderPreview();
    }
  }
  function applyResearch(x) {
    const v = state.current;
    v.research = Object.assign({ at: new Date().toISOString() }, x);
    const edited = v.edited || {};
    const set = (k, val) => { if (val != null && val !== '' && !edited[k]) { v[k] = val; state.filled.add(k); } };
    if (x.trim_changed) set('trim', x.trim);
    set('engine', x.engine); set('hp', x.hp); set('transmission', x.transmission); set('drivetrain', x.drivetrain); set('fuel', x.fuel); set('seats', x.seats);
    const add = (x.standard_features || []).filter(f => !(v.features || []).some(y => y.toLowerCase() === f.toLowerCase()));
    if (add.length) v.features = (v.features || []).concat(add).slice(0, 20);
    if (x.price_suggested && !edited.price) { v.price = x.price_suggested; v.priceFromAi = true; }
    renderForm(); renderFeatures(); refresh();
    toast('Research done: ' + (x.comps || []).length + ' local listings checked');
  }

  // Turn what the AI saw into the same inputs staff would type, then run the normal auto-fill
  async function applyPhotoResult(r) {
    const v = state.current;
    if (!r.is_vehicle) { v.ai = null; renderAiBox('These photos don\'t look like a vehicle. Add photos of the car and send again.'); return; }
    v.ai = r;
    const year = r.year_best || (r.year_min && r.year_min === r.year_max ? r.year_min : null) || r.year_max || r.year_min || '';
    const words = [year, r.make, r.model, r.trim_guess, r.engine_clue, r.drive_clue,
      (r.interior_material === 'Leather' ? (r.interior_color || '') + ' leather' : '')].filter(Boolean).join(' ');
    const typedMiles = v.mileage;
    await fillFrom(words, r.vin || '', true);
    if (r.vin && state.auto && state.auto.fromVin) r.year_sure = true;
    const extra = {};
    if (r.exterior_color) extra.extColor = r.exterior_color;
    if (r.interior_color && !v.intColor) extra.intColor = r.interior_color;
    if (r.interior_material) extra.interior = r.interior_material;
    if (typedMiles) extra.mileage = typedMiles; else if (r.odometer) extra.mileage = r.odometer;
    if (r.body_style && !v.body) extra.body = r.body_style;
    if (r.drive_clue && !v.drivetrain) extra.drivetrain = r.drive_clue;
    if (r.price_suggested && !v.price) { extra.price = r.price_suggested; v.priceFromAi = true; }
    applyFields(extra);
    const seen = (r.features_seen || []).filter(f => !(v.features || []).some(x => x.toLowerCase() === f.toLowerCase()));
    if (seen.length) v.features = (v.features || []).concat(seen);
    autosave();
    renderEditor(false);
    toast('Here\'s what I came up with. Now researching it…', 3000);
    researchCurrent();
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
        v[k] = val; (v.edited = v.edited || {})[k] = true;
        state.filled.delete(k); el.closest('label').classList.remove('filled');
        if (k === 'price') v.priceFromAi = false;
        renderPreview(); renderAsk(); renderSites(); autosave();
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
    renderAuto(); renderFeatures();
  }

  // ---------- posting ----------
  const canShareFiles = () => !!(navigator.canShare && navigator.canShare({ files: [new File([''], 'a.jpg', { type: 'image/jpeg' })] }));
  function adText(v, site) {
    const d = state.dealer, area = d.clArea ? CL.byHost(d.clArea) : null;
    const dealer = Object.assign({}, d, { city: d.city || (area ? area.name.replace(/\b\w/g, c => c.toUpperCase()) : '') });
    if (v.customAd && v.customAd.trim()) return v.customAd;
    return DL.description(v, dealer, { noEmoji: site === 'craigslist' });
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

  function igCaption(v) {
    const d = state.dealer, area = d.clArea ? CL.byHost(d.clArea) : null;
    const tag = x => '#' + String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const lines = [`🚗 ${DL.listingTitle(v)}`, [v.price ? DL.money(v.price) : '', v.mileage ? DL.num(v.mileage) + ' miles' : ''].filter(Boolean).join(' · ')];
    const facts = [v.engine, v.drivetrain, [v.intColor, v.interior].filter(Boolean).join(' '), ...(v.features || []).slice(0, 4)].filter(Boolean);
    if (facts.length) lines.push('', ...facts.map(f => '✔ ' + f));
    const phone = d.phone && d.showPhone !== false ? '📞 Call or text ' + d.phone : '💬 DM us for details';
    lines.push('', [d.name, phone].filter(Boolean).join(' · '));
    const city = d.city || (area && area.name) || '';
    lines.push('', ['#carsforsale', '#usedcars', tag(v.make), tag(v.make + v.model), city && tag(city + 'cars'), city && tag(city), '#cardealer'].filter(x => x && x !== '#').join(' '));
    return lines.join('\n');
  }
  const SITE_TABS = [['all', 'All'], ['facebook', 'Facebook'], ['craigslist', 'Craigslist'], ['instagram', 'Instagram'], ['more', 'More']];

  function renderSites() {
    const v = state.current, box = $('#sites'); if (!box) return;
    const d = state.dealer;
    const tab = state.siteTab || 'all';
    const missing = ['year', 'mileage', 'price'].filter(k => v[k] === '' || v[k] == null);
    const a0 = d.clArea ? CL.byHost(d.clArea) : null;
    const area = a0 && Object.assign({}, a0, { name: a0.name.replace(/\b\w/g, c => c.toUpperCase()) });
    const photoLabel = canShareFiles() ? 'Save the photos' : 'Download the photos';
    const posted = id => v.posted && v.posted[id];
    const status = id => `<span class="tag ${posted(id) ? 'done' : ''}">${posted(id) ? 'Posted ' + new Date(posted(id)).toLocaleDateString() : 'Not posted'}</span>`;
    const step = (n, html) => `<div class="row" style="gap:10px;margin:8px 0;align-items:flex-start;flex-wrap:nowrap"><span class="stepn">${n}</span><div style="flex:1">${html}</div></div>`;
    const phoneLine = d.phone
      ? `<label class="row small" style="gap:6px;margin:0 0 10px"><input type="checkbox" id="showPhone" ${d.showPhone !== false ? 'checked' : ''}> Put my number (${esc(d.phone)}) in the ads</label>`
      : `<p class="small muted" style="margin:0 0 10px">Want your phone number in the ads? <a href="#" id="addPhone">Add it in Settings</a> (optional).</p>`;
    const clWhere = `<div class="small" style="margin-bottom:6px">Craigslist city: ${area ? `<b>${esc(area.name)}, ${esc(area.state)}</b> <a href="#" data-act="area">change</a>` : '<b>pick it below</b>'}</div>${area ? '' : areaPicker()}`;
    const SITES_MAIN = {
      facebook: { name: 'Facebook Marketplace', url: () => 'https://www.facebook.com/marketplace/create/vehicle', text: () => adText(v, 'facebook'),
        tip: 'Add the photos, pick the year, make and model in Facebook\'s menus, then paste the ad into the description.' },
      craigslist: { name: 'Craigslist', url: () => a0 && CL.postUrl(a0), text: () => adText(v, 'craigslist'),
        tip: 'Choose "for sale by dealer", then "cars & trucks". Paste the ad and add the photos.' },
      instagram: { name: 'Instagram', url: () => 'https://www.instagram.com/', text: () => igCaption(v),
        tip: 'Tap + then Post, pick the photos (they post as a swipe-through), and paste the caption.' }
    };
    let body = '';
    if (tab === 'all') {
      body = `${step(1, `<button class="btn" data-act="photos">📷 ${photoLabel}</button><div class="small muted" style="margin-top:4px">Once. They go to your phone's photos for every site.</div>`)}
        ${step(2, `<div class="small muted" style="margin-bottom:6px">Tap each site. The ad is copied and the site opens. Paste it, add the photos, post.</div>
          ${Object.entries(SITES_MAIN).map(([id, st]) => `<div class="allrow" data-site="${id}">
            <button class="btn ${posted(id) ? '' : 'primary'}" data-act="go" ${id === 'craigslist' && !area ? 'disabled' : ''}>${posted(id) ? '✓ ' : ''}${esc(st.name)}${id === 'craigslist' && area ? ' ' + esc(area.name) : ''} ➜</button>
            <button class="btn sm" data-act="mark" title="Mark as posted">${posted(id) ? 'Undo' : '✓ Posted'}</button></div>`).join('')}`)}
        ${area ? '' : clWhere}`;
    } else if (SITES_MAIN[tab]) {
      const st = SITES_MAIN[tab];
      const goOk = !(tab === 'craigslist' && !area);
      body = `<div class="site big" data-site="${tab}"><div class="sitehead"><b>${esc(st.name)}</b><span class="spacer"></span>${status(tab)}</div><div class="body">
        ${tab === 'craigslist' ? clWhere : ''}
        ${step(1, `<button class="btn" data-act="photos">📷 ${photoLabel}</button>`)}
        ${step(2, `<button class="btn primary" data-act="go" ${goOk ? '' : 'disabled'}>Copy the ${tab === 'instagram' ? 'caption' : 'ad'} and open ${esc(st.name.split(' ')[0])}</button><div class="small muted" style="margin-top:4px">${esc(st.tip)}</div>`)}
        ${step(3, `<button class="btn ${posted(tab) ? '' : 'ok'}" data-act="mark">${posted(tab) ? 'Undo posted' : 'I posted it'}</button>`)}
        ${tab === 'instagram' ? `<details class="small" style="margin-top:6px"><summary style="cursor:pointer">See the caption</summary><pre class="adtext">${esc(igCaption(v))}</pre></details>`
          : `<details class="small" style="margin-top:6px"><summary style="cursor:pointer">What to pick in ${esc(st.name.split(' ')[0])}'s form</summary>${fieldTable(DL.siteFields(tab, v, Object.assign({}, d, { city: d.city || (area && area.name) })))}</details>`}
      </div></div>`;
    } else {
      body = `<div id="otherSites"></div>`;
    }
    box.innerHTML = `
      ${missing.length ? `<div class="warn" style="margin:0 0 10px">Add the ${missing.join(' and ')} above first.</div>` : ''}
      <div class="tabs" role="tablist">${SITE_TABS.map(([id, label]) => `<button role="tab" class="tab ${tab === id ? 'on' : ''}" data-tab="${id}">${label}</button>`).join('')}</div>
      ${phoneLine}${body}`;

    box.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { state.siteTab = b.dataset.tab; renderSites(); });
    box.querySelectorAll('[data-act=photos]').forEach(b => b.onclick = () => savePhotos(v));
    box.querySelectorAll('[data-site]').forEach(el => {
      const id = el.dataset.site, st = SITES_MAIN[id]; if (!st) return;
      const g = el.querySelector('[data-act=go]'); if (g) g.onclick = () => copyAndOpen(st.text(), st.url());
      const m = el.querySelector('[data-act=mark]'); if (m) m.onclick = () => markPosted(v, id);
      const fields = DL.siteFields(id, v, d);
      el.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => copy(fields.filter(([k]) => !/description|posting body/i.test(k))[+b.dataset.copy][1]));
    });
    const sp = $('#showPhone'); if (sp) sp.onchange = () => { state.dealer.showPhone = sp.checked; Store.setSetting('dealer', state.dealer); renderPreview(); renderSites(); };
    const ap = $('#addPhone'); if (ap) ap.onclick = e => { e.preventDefault(); go('settings'); };
    const ca = box.querySelector('[data-act=area]'); if (ca) ca.onclick = e => { e.preventDefault(); state.dealer.clArea = ''; renderSites(); };
    wireAreaPicker(box, () => renderSites());

    const other = $('#otherSites'); if (!other) return;
    for (const s of DL.SITES.filter(x => x.id !== 'facebook' && x.id !== 'craigslist')) {
      const p = posted(s.id);
      const el = document.createElement('div');
      el.style.cssText = 'border-top:1px solid var(--line);padding:10px 0';
      el.innerHTML = `<div class="row"><b>${esc(s.name)}</b><span class="spacer"></span><span class="tag ${p ? 'done' : ''}">${p ? 'Posted' : s.how === 'feed' ? 'Via feed' : 'Not posted'}</span></div>
        <p class="small muted" style="margin:4px 0">${esc(s.note)}</p>
        <div class="row"><button class="btn sm primary" data-act="go">Copy ad &amp; open</button><button class="btn sm" data-act="photos">${photoLabel}</button><button class="btn sm" data-act="mark">${p ? 'Undo posted' : 'I posted it'}</button></div>`;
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
          ? '<p class="small">On. This app is running with the dealership server, which holds the photo reading key.</p>'
          : `<p class="small muted" style="margin-top:-4px">Paste a photo reading key and the app fills in each car from its photos. The key stays on this phone or computer only. Need a key? Email <a href="mailto:support@usapre.com">support@usapre.com</a> and we help you set it up (pay per use, a few cents a car).</p>
             <label class="f">Photo reading key<input type="password" id="claudeKey" autocomplete="off" placeholder="Paste your key" value="${esc(key)}"></label>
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
    // Built for North Coast Mitsubishi West Cleveland: start with their details (all editable in Settings)
    state.dealer = (await Store.getSetting('dealer')) || { name: 'North Coast Mitsubishi West Cleveland', address: '5700 Brookpark Rd',
      city: 'Cleveland', state: 'OH', zip: '44129', clState: 'OH', clArea: 'cleveland', showPhone: true };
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
