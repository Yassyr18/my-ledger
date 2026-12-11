/* ============================================
   MY LEDGER — ICONS
   An icon is either an emoji ("🍛") or a bundled
   SVG reference ("ti:pizza"). Tabler Icons (MIT).
   ============================================ */

'use strict';

const ICON_RE = /^ti:[a-z0-9-]{1,60}$/;

function isSvgIcon(icon) {
  return typeof icon === 'string' && ICON_RE.test(icon) &&
         window.ML_ICONS && window.ML_ICONS[icon.slice(3)] !== undefined;
}

/** Safe HTML for any icon value. Emoji are escaped; SVG comes from the bundled set only. */
function iconHTML(icon, size = 20) {
  const px = Number(size) || 20;
  if (isSvgIcon(icon)) {
    const body = window.ML_ICONS[icon.slice(3)];
    return `<svg class="ti-icon" viewBox="0 0 24 24" width="${px}" height="${px}" ` +
           `fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" ` +
           `stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
  }
  // a "ti:name" the bundle doesn't have (e.g. synced from a newer version): don't print the raw text
  if (typeof icon === 'string' && ICON_RE.test(icon)) return `<span class="emoji-icon" aria-hidden="true">📦</span>`;
  return `<span class="emoji-icon" aria-hidden="true">${escapeHTML(icon || '📦')}</span>`;
}

/** Plain-text version (charts, CSV, toasts): emoji, or '' for SVG icons. */
function iconText(icon) {
  if (isSvgIcon(icon)) return '';
  if (typeof icon === 'string' && ICON_RE.test(icon)) return '';
  return icon || '';
}

// Search aliases so "tro tro", "momo", "airtime" etc. find sensible icons.
// (Names that aren't in the bundled icon set are skipped automatically.)
const ICON_ALIASES = {
  food:      ['soup','pizza','burger','salad','bowl','cooker','chef-hat','sandwich','egg','fish','meat','tools-kitchen-2','apple','carrot'],
  snack:     ['cookie','candy','lollipop','ice-cream','cake','popcorn','cheese','pizza','apple'],
  groceries: ['shopping-cart','basket','shopping-bag','carrot','apple','egg','fish','bread','milk','bottle'],
  grocery:   ['shopping-cart','basket','shopping-bag','carrot','apple','egg','fish','bread','milk','bottle'],
  foodstuffs:['basket','shopping-cart','carrot','apple','egg','fish','bread','milk','bottle'],
  drink:     ['cup','glass','bottle','beer','wine','coffee','mug','milk','droplet','glass-full'],
  beverage:  ['cup','glass','bottle','beer','wine','coffee','mug','milk','glass-full'],
  transport: ['bus','car','taxi','bike','motorbike','train','plane','ship','truck','road','gas-station'],
  trotro:    ['bus','car','taxi'],
  fuel:      ['gas-station','droplet','engine'],
  phone:     ['phone','device-mobile','antenna','sim'],
  airtime:   ['phone','device-mobile','sim','antenna'],
  data:      ['wifi','router','antenna','cloud','signal'],
  wifi:      ['wifi','router','antenna','signal'],
  internet:  ['wifi','router','antenna','cloud','signal'],
  momo:      ['device-mobile','wallet','cash','coin','moneybag'],
  money:     ['cash','coin','coins','moneybag','wallet','pig-money','credit-card','report-money','building-bank'],
  bank:      ['building-bank','bank','credit-card','wallet','businessplan'],
  clothes:   ['shirt','hanger','shoe','tie','jacket','sunglasses','bag'],
  shoe:      ['shoe','shoe-off'],
  health:    ['pill','heartbeat','stethoscope','bandage','vaccine','first-aid-kit','hospital','medical-cross','tooth'],
  school:    ['school','book','backpack','pencil','notebook','certificate','writing'],
  gift:      ['gift','confetti','cake','ribbon','candle','heart'],
  pray:      ['pray','mosque','building-mosque','building-church','candle','moon','star'],
  mosque:    ['building-mosque','pray','moon','star'],
  church:    ['building-church','pray','cross','candle'],
  hair:      ['scissors','cut','brush','massage','mood-smile'],
  grooming:  ['scissors','brush','bath','shower','wash','droplet'],
  toiletries:['bath','shower','wash','droplet','brush','tooth','spray','bottle'],
  soap:      ['bath','shower','wash','droplet','bottle'],
  tech:      ['device-laptop','device-mobile','device-desktop','headphones','keyboard','mouse','printer','robot','bulb'],
  gaming:    ['device-gamepad-2','device-gamepad','dice','puzzle','trophy','ball-football','headphones'],
  home:      ['home','armchair','bed','sofa','lamp','door','key','tools','bath','chair'],
  rent:      ['home','key','building','door','home-dollar'],
  light:     ['bolt','bulb','plug','lamp','charging'],
  electricity:['bolt','plug','bulb'],
  water:     ['droplet','bottle','bath','shower','wash'],
  baby:      ['baby-carriage','baby-bottle','mood-kid','toy','stroller'],
  pet:       ['paw','dog','cat','bone','fish'],
  fun:       ['movie','music','headphones','ticket','dice','confetti','device-gamepad-2','beach','golf'],
  fitness:   ['barbell','dumbbell','run','yoga','bike','swimming','heartbeat'],
  work:      ['briefcase','building','laptop','clipboard','tool','tools'],
  tax:       ['receipt','percentage','report-money','scale','gavel'],
  loan:      ['heart-handshake','coins','cash','moneybag','building-bank'],
  savings:   ['pig-money','moneybag','coins','building-bank','growth','seeding'],
  salary:    ['cash','briefcase','wallet','building-bank','coins'],
  shop:      ['shopping-cart','shopping-bag','basket','store','building-store','tag','package'],
  market:    ['basket','shopping-cart','building-store','carrot','apple','fish'],
  travel:    ['plane','luggage','map','compass','beach','tent','hotel','train'],
  beauty:    ['brush','flower','perfume','mood-smile','sparkles','diamond'],
  fragrance: ['flower','perfume','droplet','spray','sparkles']
};

const EMOJI_QUICK = ['🍛','🍲','🍗','🥘','🍞','🍚','🥤','🍾','🚕','🚌','⛽','📱','📶','👕','👟','💊','🏥','📚','🎓','🎁','🕌','⛪','💇','💻','🎧','🧴','🌸','🪮','🏠','💡','💧','🔧','🛒','🛍️','👶','🐶','🎬','🎮','⚽','✈️','💼','💰','🏦','📦','🧾','🤝','🌾','🐟'];

/** Returns icon NAMES (without "ti:") matching a free-text query. */
function searchIcons(query) {
  const all = Object.keys(window.ML_ICONS || {});
  const allSet = new Set(all);
  const q = String(query || '').trim().toLowerCase().replace(/[\s_]+/g, '-');
  if (!q) return all;
  const out = new Set();

  // Alias keys match on WHOLE words (or the start of a word once it has 3+ letters):
  // "tra" → transport, "tro tro" → trotro, "snacks" → snack — but "headphones" ≠ "phone".
  const words = q.split('-').filter(Boolean);
  const cands = new Set(words);
  if (words.length > 1) cands.add(words.join(''));
  words.forEach(w => { if (w.length > 3 && w.endsWith('s')) cands.add(w.slice(0, -1)); });

  Object.keys(ICON_ALIASES).forEach(k => {
    for (const w of cands) {
      if (k === w || (w.length >= 3 && k.startsWith(w))) {
        ICON_ALIASES[k].forEach(n => { if (allSet.has(n)) out.add(n); });
        break;
      }
    }
  });
  all.forEach(n => { if (n.includes(q)) out.add(n); });
  return [...out];
}

/**
 * Bottom-sheet picker. onPick(iconString) is called with "ti:name" or an emoji.
 */
function openIconPicker(current, onPick) {
  qsa('.icon-picker-modal').forEach(m => m.remove());

  const m = document.createElement('div');
  m.className = 'modal icon-picker-modal';
  m.setAttribute('role', 'dialog');
  m.setAttribute('aria-modal', 'true');
  m.innerHTML = `
    <div class="modal-backdrop"></div>
    <div class="modal-sheet">
      <div class="modal-handle"></div>
      <div class="modal-header">
        <button class="modal-close" type="button" aria-label="Close">✕</button>
        <span class="modal-title">Choose Icon</span>
        <span style="width:44px"></span>
      </div>
      <div class="modal-body">
        <div class="icon-tabs" role="tablist">
          <button type="button" class="icon-tab active" data-tab="icons" role="tab">Icons</button>
          <button type="button" class="icon-tab" data-tab="emoji" role="tab">Emoji</button>
        </div>
        <div id="ip-icons">
          <input type="search" id="ip-search" class="form-input" aria-label="Search icons"
                 placeholder="Search: food, bus, phone, school…" autocomplete="off" />
          <div id="ip-grid" class="icon-grid" role="listbox" aria-label="Icons"></div>
          <button type="button" id="ip-more" class="btn-ghost icon-more hidden">Show more</button>
        </div>
        <div id="ip-emoji" class="hidden">
          <input type="text" id="ip-emoji-input" class="form-input" aria-label="Emoji"
                 maxlength="8" placeholder="Type or paste an emoji" />
          <div class="icon-grid emoji-grid" id="ip-emoji-grid"></div>
        </div>
        <div class="form-bottom-space"></div>
      </div>
    </div>`;
  document.body.appendChild(m);

  const close = () => { m.remove(); };
  let picked = false;                                  // never report a pick twice
  const pick = (icon) => { if (picked) return; picked = true; onPick(icon); close(); };

  m.querySelector('.modal-backdrop').addEventListener('click', close);
  m.querySelector('.modal-close').addEventListener('click', close);
  m.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });

  const grid = m.querySelector('#ip-grid');
  const more = m.querySelector('#ip-more');
  let results = [], shown = 0;
  const PAGE = 96;

  const cell = (name) => {
    const sel = current === 'ti:' + name;
    return `<button type="button" class="icon-cell${sel ? ' selected' : ''}" ` +
           `data-icon="ti:${name}" title="${escapeHTML(name.replace(/-/g, ' '))}" ` +
           `role="option" aria-selected="${sel}">${iconHTML('ti:' + name, 24)}</button>`;
  };
  const renderMore = () => {
    const next = results.slice(shown, shown + PAGE);
    grid.insertAdjacentHTML('beforeend', next.map(cell).join(''));
    shown += next.length;
    more.classList.toggle('hidden', shown >= results.length);
  };
  const runSearch = () => {
    results = searchIcons(m.querySelector('#ip-search').value);
    shown = 0; grid.innerHTML = '';
    if (!results.length) {
      grid.innerHTML = '<div class="icon-empty">No icons found. Try another word, or use the Emoji tab.</div>';
      more.classList.add('hidden'); return;
    }
    renderMore();
  };

  m.querySelector('#ip-search').addEventListener('input', debounce(runSearch, 120));
  more.addEventListener('click', renderMore);
  grid.addEventListener('click', e => {
    const b = e.target.closest('.icon-cell');
    if (!b) return;
    haptic('light');
    pick(b.dataset.icon);
  });

  // Emoji tab
  const eg = m.querySelector('#ip-emoji-grid');
  eg.innerHTML = EMOJI_QUICK.map(e =>
    `<button type="button" class="icon-cell" data-icon="${escapeHTML(e)}">${escapeHTML(e)}</button>`).join('');
  eg.addEventListener('click', e => {
    const b = e.target.closest('.icon-cell'); if (!b) return;
    pick(b.dataset.icon);
  });
  m.querySelector('#ip-emoji-input').addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      const v = e.target.value.trim();
      if (v) pick(v.slice(0, 8));
    }
  });
  m.querySelector('#ip-emoji-input').addEventListener('change', e => {
    const v = e.target.value.trim();
    if (v) pick(v.slice(0, 8));
  });

  m.querySelectorAll('.icon-tab').forEach(t => t.addEventListener('click', () => {
    m.querySelectorAll('.icon-tab').forEach(x => x.classList.toggle('active', x === t));
    m.querySelector('#ip-icons').classList.toggle('hidden', t.dataset.tab !== 'icons');
    m.querySelector('#ip-emoji').classList.toggle('hidden', t.dataset.tab !== 'emoji');
  }));

  runSearch();
  setTimeout(() => m.querySelector('#ip-search')?.focus(), 60);
}

/* ============================================
   ACCOUNT LOGOS
   Known providers get a coloured badge automatically.
   (These are simple monogram badges, NOT the official trademarked logos —
   upload your own image on any account for the exact artwork.)
   ============================================ */

const ACCOUNT_BRANDS = {
  mtn:        { text: 'MoMo', bg: '#FFCC00', fg: '#1A1A1A' },
  telecel:    { text: 'Tc',   bg: '#E60000', fg: '#FFFFFF' },
  airteltigo: { text: 'AT',   bg: '#D4001A', fg: '#FFFFFF' },
  gtbank:     { text: 'GT',   bg: '#E8590C', fg: '#FFFFFF' },
  calbank:    { text: 'CAL',  bg: '#0B5CAB', fg: '#FFFFFF' },
  ecobank:    { text: 'Eco',  bg: '#00629B', fg: '#FFFFFF' },
  stanbic:    { text: 'SB',   bg: '#0033A1', fg: '#FFFFFF' },
  absa:       { text: 'Absa', bg: '#AF144B', fg: '#FFFFFF' },
  fidelity:   { text: 'Fid',  bg: '#00875A', fg: '#FFFFFF' },
  access:     { text: 'Acc',  bg: '#F58220', fg: '#1A1A1A' },
  zenith:     { text: 'Zen',  bg: '#B3282D', fg: '#FFFFFF' },
  uba:        { text: 'UBA',  bg: '#D71920', fg: '#FFFFFF' },
  gcb:        { text: 'GCB',  bg: '#00743F', fg: '#FFFFFF' },
  republic:   { text: 'Rep',  bg: '#1E3A8A', fg: '#FFFFFF' },
  sg:         { text: 'SG',   bg: '#E60028', fg: '#FFFFFF' },
  scb:        { text: 'SC',   bg: '#0473EA', fg: '#FFFFFF' },
  firstbank:  { text: '1st',  bg: '#003B71', fg: '#FFFFFF' },
  prudential: { text: 'PBL',  bg: '#5B2C83', fg: '#FFFFFF' },
  adb:        { text: 'ADB',  bg: '#2E7D32', fg: '#FFFFFF' },
  cbg:        { text: 'CBG',  bg: '#37474F', fg: '#FFFFFF' }
};

const BRAND_RULES = [
  [/telecel|vodafone|voda\s?cash/, 'telecel'],
  [/airtel|tigo/, 'airteltigo'],
  [/\bmomo\b|\bmtn\b|mobile money/, 'mtn'],
  [/gtb|gtbank|guaranty|\bgt\b/, 'gtbank'],
  [/calbank|\bcal\b/, 'calbank'],
  [/ecobank|\beco\b/, 'ecobank'],
  [/stanbic/, 'stanbic'], [/absa/, 'absa'], [/fidelity/, 'fidelity'],
  [/\baccess\b/, 'access'], [/zenith/, 'zenith'], [/\buba\b/, 'uba'], [/\bgcb\b/, 'gcb'],
  [/republic/, 'republic'], [/societe|\bsg\b/, 'sg'], [/standard chartered|stanchart/, 'scb'],
  [/first ?bank/, 'firstbank'], [/prudential|\bpbl\b/, 'prudential'],
  [/agricultural|\badb\b/, 'adb'], [/consolidated|\bcbg\b/, 'cbg']
];

function detectBrand(acc) {
  acc = acc || {};
  const text = `${acc.name || ''} ${acc.bankName || ''}`.toLowerCase();
  for (const [re, key] of BRAND_RULES) if (re.test(text)) return key;
  if (acc.type === 'momo') return 'mtn';
  return null;
}

const LOGO_DATA_RE = /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/;

/** Logo (uploaded image) → brand badge → emoji, as safe HTML. */
function accountIconHTML(acc, size = 22) {
  acc = acc || {};
  const sz = Number(size) || 22;
  const px = `width:${sz}px;height:${sz}px`;
  if (acc.logo && LOGO_DATA_RE.test(acc.logo)) {
    return `<img class="acc-logo" src="${escapeHTML(acc.logo)}" alt="" style="${px}">`;
  }
  const brand = ACCOUNT_BRANDS[detectBrand(acc)];
  if (brand) {
    const fs = Math.max(8, Math.round(sz * (brand.text.length > 3 ? 0.30 : brand.text.length > 2 ? 0.34 : 0.42)));
    return `<span class="acc-logo badge" style="${px};background:${brand.bg};color:${brand.fg};font-size:${fs}px" aria-hidden="true">${escapeHTML(brand.text)}</span>`;
  }
  return `<span class="acc-logo emoji" style="${px};font-size:${Math.round(sz * 0.8)}px" aria-hidden="true">${escapeHTML(getAccountIcon(acc.type))}</span>`;
}

/** Resize an uploaded image to a small square data-URL (kept tiny so it syncs fine). */
function fileToLogoDataURL(file, size = 96) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type)) { reject(new Error('Please choose an image')); return; }
    if (file.size > 8 * 1024 * 1024) { reject(new Error('Image is too large')); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
        if (!iw || !ih) throw new Error('Could not read that image');
        const k = Math.min(size / iw, size / ih);
        const w = iw * k, h = ih * k;
        const paint = (whiteBg) => {
          const c = document.createElement('canvas');
          c.width = c.height = size;
          const ctx = c.getContext('2d');
          if (whiteBg) { ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, size, size); }   // JPEG has no transparency
          ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
          return c;
        };
        let out = paint(false).toDataURL('image/png');
        if (out.length > 90000) out = paint(true).toDataURL('image/jpeg', 0.85);
        URL.revokeObjectURL(url);
        resolve(out);
      } catch (e) { URL.revokeObjectURL(url); reject(e); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that image')); };
    img.src = url;
  });
}