/* ============================================
   MY LEDGER — SMART CATEGORIES (on-device)
   A small naive-Bayes text model trained ONLY on your own past entries,
   plus a small built-in starter dictionary (suggestions only, never auto-filed).
   Nothing leaves the device. Works offline.
   ============================================ */

'use strict';

const SMART_STOP = new Set(('a an the and or of to for in on at by with from is are was were be been am i my me we our you your ' +
  'it its this that these those as so if then than not no yes do did done get got buy bought paid pay ' +
  'gh ghs cedis cedi amount new old one two three').split(' '));
const SMART_SKIP_NOTE = /^(Auto-added|Fee for|Payment for|Pay later settled|Bulk payment|Paid before|MoMo ID|Ref\b)/i;
const SMART_UNCATEGORISED = new Set(['', 'other', undefined, null]);

// Categories (by LABEL) that must never teach the model
const SMART_NEVER_LEARN = new Set(['mismatch fix', 'pay later', 'bank/momo fee']);

// Variants that count as the same item (keys are the folded, lower-case form)
const SMART_ALIAS = new Map([
  ['snak', 'snack'], ['waagashi', 'wagashi'], ['ono', 'omo'], ['voltic', 'water'], ['yogurt', 'yoghurt']
]);
const SMART_PHRASE_ALIAS = [
  [['wheat', 'drink'], ['wheat']],
  [['wi', 'fi'], ['wifi']]
];

// Starter dictionary: category LABEL → words/phrases. Matched against the user's own
// category labels; a label the user doesn't have is simply skipped.
const SMART_SEED = {
  expense: {
    'Food':       ['waakye', 'wagashi', 'kelewele', 'kooko', 'bofrot', 'bread', 'kfc', 'fried rice'],
    'Foodstuffs': ['rice', 'egg', 'indomie', 'oil', 'sugar', 'sardines', 'milo', 'milk'],
    'Snacks':     ['biscuits', 'shawarma', 'sweets', 'gum', 'chocolate', 'doughnut'],
    'Beverage':   ['soda', 'soft drink', 'yoghurt', 'wheat', 'juice', 'bel cola', 'don simon', 'ceres', 'apple drink'],
    'Water':      ['water'],
    'WiFi':       ['wifi', 'telecel broadband', 'weekend bundle'],
    'Data':       ['gb', 'bundle', 'prepaid', 'midnight'],
    'Airtime':    ['mashup', 'airtime'],
    'Toiletries': ['omo', 'soap', 'liquid soap', 'nose mask', 'handkerchief', 'polish', 'pomade'],
    'Health':     ['nhis', 'malin'],
    'Gaming':     ['efootball'],
    'Tech':       ['iphone', 'earbuds', 'phone case', 'screen protector'],
    'Other':      ['urinal', 'rope'],
    'Clothing':   ['boxers', 'jeans', 'shirts', 'shorts', 'trousers', 'vest'],
    'Transport':  ['transport', 'trotro', 'taxi', 'uber'],
    'Gifts':      ['gift', 'donation']
  },
  income: {
    'Momo Interest': ['momo interest'],
    'Bank Interest': ['bank interest'],
    'Freelance':     ['crcc', 'maps'],
    'Salary':        ['salary']
  }
};
const SMART_SEED_P = 0.55;      // below auto-file (0.8) and below Clean-up (0.6) on purpose

let _smartModel = null;          // {expense: M, income: M}
let _smartSig = '';
let _seedIdx = null;

function smartIgnoreBefore() { return Number(localStorage.getItem('ml_smart_model')) || 0; }

function resetSmartModel() {
  localStorage.setItem('ml_smart_model', String(Date.now()));   // start learning again from now
  _smartModel = null; _smartSig = '';
}

function learnFromTransaction() { _smartModel = null; }       // rebuilt lazily next time

// ---------- text → features ----------
function smartFoldWord(w) {
  if (/^\d+(gb|mb)$/.test(w)) return 'gb';
  if (w.length >= 4 && w.endsWith('s') && !/(ss|us|is)$/.test(w)) w = w.slice(0, -1);   // crude plural fold
  return SMART_ALIAS.get(w) || w;
}

// Normalised word list: lower-case, no punctuation/numbers/stop-words, plurals folded, aliases applied
function smartWords(text) {
  const words = String(text || '').toLowerCase()
    .replace(/[^a-z0-9\u00C0-\u024F\s]/g, ' ').split(/\s+/)
    .filter(w => w.length >= 2 && !/^\d+$/.test(w) && !SMART_STOP.has(w))
    .map(smartFoldWord);
  SMART_PHRASE_ALIAS.forEach(([from, to]) => {
    for (let i = 0; i <= words.length - from.length; i++) {
      if (from.every((f, j) => words[i + j] === f)) words.splice(i, from.length, ...to);
    }
  });
  return words;
}

function smartTokens(text) {
  const words = smartWords(text);
  const out = [...words];
  for (let i = 0; i < words.length - 1; i++) out.push(words[i] + '_' + words[i + 1]);
  return out;
}

function smartText(tx) {
  const note = tx.note && !SMART_SKIP_NOTE.test(tx.note) ? tx.note : '';
  return [tx.description, tx.vendor, tx.source, note].filter(Boolean).join(' ');
}

function amountBucket(a) {
  a = parseAmount(a);
  return a < 5 ? 'a0' : a < 20 ? 'a1' : a < 50 ? 'a2' : a < 100 ? 'a3' : a < 300 ? 'a4' : a < 1000 ? 'a5' : 'a6';
}
function hourBucket(date) {
  const h = parseDate(date).getHours();
  return h < 6 ? 'h0' : h < 11 ? 'h1' : h < 16 ? 'h2' : h < 21 ? 'h3' : 'h4';
}

function smartFeatures(tx) {
  const toks = smartTokens(smartText(tx));
  if (!toks.length) return [];
  return [...new Set(toks)].concat(['__' + amountBucket(tx.amount), '__' + hourBucket(tx.date || new Date())]);
}

const normKey = s => smartWords(s).join(' ');

function smartTs(v) {
  if (typeof v === 'number') return v;
  const t = Date.parse(v);
  return isNaN(t) ? 0 : t;
}

// ---------- model ----------
async function getSmartModel() {
  const txs = await getAllTransactions();
  const cutoff = smartIgnoreBefore();
  const expCats = getExpenseCategories(), incCats = getIncomeCategories();
  let maxU = 0;
  txs.forEach(t => { const u = smartTs(t.updatedAt) || smartTs(t.createdAt); if (u > maxU) maxU = u; });
  const sig = txs.length + ':' + maxU + ':' + cutoff + ':' +
    expCats.map(c => c.id).join(',') + '|' + incCats.map(c => c.id).join(',');
  if (_smartModel && sig === _smartSig) return _smartModel;

  const valid = {
    expense: new Set(expCats.map(c => c.id)),
    income:  new Set(incCats.map(c => c.id))
  };
  const never = { expense: new Set(), income: new Set() };
  expCats.forEach(c => { if (SMART_NEVER_LEARN.has(String(c.label).toLowerCase())) never.expense.add(c.id); });
  incCats.forEach(c => { if (SMART_NEVER_LEARN.has(String(c.label).toLowerCase())) never.income.add(c.id); });

  const mk = () => ({ docs: 0, cat: {}, tok: {}, tot: {}, vocab: new Set(), exact: {}, known: new Map() });
  const model = { expense: mk(), income: mk() };
  const bump = (map, k) => map.set(k, (map.get(k) || 0) + 1);

  txs.forEach(tx => {
    if (tx.type !== 'expense' && tx.type !== 'income') return;
    if (tx.transferRef || tx.feeRef || tx.recurringId) return;                       // fees & auto entries add noise
    if ((tx.createdAt || 0) < cutoff) return;
    const c = tx.category;
    if (SMART_UNCATEGORISED.has(c) || c === 'charges' || !valid[tx.type].has(c) || never[tx.type].has(c)) return;
    if ((String(tx.description || '').match(/\d+(?:[.,]\d+)?/g) || []).length >= 3) return;   // multi-item lines
    const feats = smartFeatures(tx);
    if (!feats.length) return;

    const M = model[tx.type];
    M.docs++;
    M.cat[c] = (M.cat[c] || 0) + 1;
    const T = M.tok[c] || (M.tok[c] = {});
    feats.forEach(f => { T[f] = (T[f] || 0) + 1; M.tot[c] = (M.tot[c] || 0) + 1; M.vocab.add(f); });

    [normKey(tx.description), normKey(tx.vendor)].filter(Boolean).forEach(k => {
      const e = M.exact[k] || (M.exact[k] = {});
      e[c] = (e[c] || 0) + 1;
    });

    // "seen before" entries, grouped by normalised description
    const dkey = normKey(tx.description);
    if (dkey) {
      let k = M.known.get(dkey);
      if (!k) {
        k = { words: new Set(smartWords(tx.description)), display: '', last: 0, n: 0,
              cats: new Map(), parties: new Map(), amounts: [] };
        M.known.set(dkey, k);
      }
      const ts = smartTs(tx.date);
      k.n++;
      if (ts >= k.last || !k.display) { k.last = ts; k.display = String(tx.description).trim(); }
      bump(k.cats, c);
      const party = String((tx.type === 'income' ? tx.source : tx.vendor) || '').trim();
      if (party) bump(k.parties, party);
      k.amounts.push(round2(parseAmount(tx.amount)));
    }
  });

  _smartModel = model; _smartSig = sig;
  return model;
}

// ---------- starter dictionary ----------
function smartSeedIndex() {
  if (_seedIdx) return _seedIdx;
  _seedIdx = {};
  ['expense', 'income'].forEach(kind => {
    const map = new Map(); let max = 1;
    Object.entries(SMART_SEED[kind]).forEach(([label, phrases]) => {
      phrases.forEach(p => {
        const w = smartWords(p);
        if (!w.length) return;
        const key = w.join(' ');
        if (!map.has(key)) map.set(key, label);
        if (w.length > max) max = w.length;
      });
    });
    _seedIdx[kind] = { map, max };
  });
  return _seedIdx;
}

// Longest phrase first, earlier words first; only categories the user actually has
function seedPredict(tx, kind) {
  const idx = smartSeedIndex()[kind];
  const words = smartWords([tx.description, tx.vendor, tx.source].filter(Boolean).join(' '));
  if (!words.length) return [];
  const used = new Array(words.length).fill(false);
  const hits = [];
  for (let n = Math.min(idx.max, words.length); n >= 1; n--) {
    for (let i = 0; i + n <= words.length; i++) {
      if (used.slice(i, i + n).some(Boolean)) continue;
      const label = idx.map.get(words.slice(i, i + n).join(' '));
      if (label) {
        for (let j = i; j < i + n; j++) used[j] = true;
        if (!hits.includes(label)) hits.push(label);
      }
    }
  }
  const cats = kind === 'income' ? getIncomeCategories() : getExpenseCategories();
  const out = [];
  hits.forEach(label => {
    const c = cats.find(x => String(x.label).toLowerCase() === label.toLowerCase());
    if (c) out.push({ id: c.id, p: out.length ? 0.4 : SMART_SEED_P, seed: true });
  });
  return out.slice(0, 3);
}

// ---------- prediction ----------
function smartHistoryPredict(tx, M) {
  if (M.docs < 3) return [];

  // exact repeat of a previous description / vendor → trust the majority
  for (const k of [normKey(tx.description), normKey(tx.vendor)]) {
    if (k && M.exact[k]) {
      const entries = Object.entries(M.exact[k]);
      const n = entries.reduce((s, [, v]) => s + v, 0);
      const [best, cnt] = entries.sort((a, b) => b[1] - a[1])[0];
      if (cnt / n >= 0.6) {
        const rest = entries.filter(([id]) => id !== best).map(([id, v]) => ({ id, p: 0.5 * v / n }));
        return [{ id: best, p: Math.min(0.97, 0.7 + 0.27 * (cnt / n)) }, ...rest].slice(0, 3);
      }
    }
  }

  const feats = smartFeatures(tx).filter(f => M.vocab.has(f));
  const textFeats = feats.filter(f => !f.startsWith('__'));
  if (!textFeats.length) return [];                                      // nothing we recognise

  const V = M.vocab.size, alpha = 0.5;
  const scores = Object.keys(M.cat).map(c => {
    let lp = 0.5 * Math.log(M.cat[c] / M.docs);                          // dampened prior
    const T = M.tok[c] || {}, tot = M.tot[c] || 0;
    feats.forEach(f => { lp += Math.log(((T[f] || 0) + alpha) / (tot + alpha * V)); });
    return { id: c, lp };
  });
  const max = Math.max(...scores.map(s => s.lp));
  const exps = scores.map(s => Math.exp(s.lp - max));
  const sum = exps.reduce((a, b) => a + b, 0);
  return scores.map((s, i) => ({ id: s.id, p: exps[i] / sum })).sort((a, b) => b.p - a.p).slice(0, 3);
}

/**
 * Predict categories for a draft/entry.
 * Returns [{id, p}] best first (excluding "other"); [] if there's no real evidence.
 * Your own history wins; the starter dictionary only fills the gaps (p ≤ 0.55).
 */
async function predictCategories(tx, type) {
  const kind = type === 'income' ? 'income' : 'expense';
  const M = (await getSmartModel())[kind];
  const hist = smartHistoryPredict(tx, M);
  if (hist.length && hist[0].p >= 0.5) return hist;
  const seed = seedPredict(tx, kind);
  if (!seed.length) return hist;
  const ids = new Set(seed.map(s => s.id));
  return [...seed, ...hist.filter(h => !ids.has(h.id))].slice(0, 3);
}

// Used when saving with no category chosen: only a confident guess is applied
async function smartPickForSave(tx, type) {
  if (getSetting('smartSuggest', true) === false) return null;
  const preds = await predictCategories(tx, type);
  return preds.length && preds[0].p >= 0.8 ? preds[0] : null;
}

// ---------- "seen before" entries ----------
function smartTop(map) {
  let best = '', n = 0;
  map.forEach((v, k) => { if (v > n) { n = v; best = k; } });
  return best;
}

function smartTypicalAmount(list) {
  if (!list.length) return 0;
  const counts = new Map();
  list.forEach(a => counts.set(a, (counts.get(a) || 0) + 1));
  let best = 0, n = 0;
  counts.forEach((v, a) => { if (v > n) { n = v; best = a; } });
  if (n >= 2) return best;
  const s = [...list].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

async function suggestKnownEntries(text, type) {
  const raw = String(text || '').toLowerCase();
  if (raw.trim().length < 2) return [];
  const rawWords = raw.replace(/[^a-z0-9\u00C0-\u024F\s]/g, ' ').split(/\s+/).filter(Boolean);
  let partial = /\s$/.test(raw) ? '' : (rawWords.pop() || '');
  if (/^\d+$/.test(partial)) partial = '';
  const full = smartWords(rawWords.join(' '));
  if (!full.length && partial.length < 2) return [];

  const kind = type === 'income' ? 'income' : 'expense';
  const M = (await getSmartModel())[kind];
  const now = Date.now(), month = 30 * 864e5;
  const found = [];
  M.known.forEach(k => {
    if (!full.every(w => k.words.has(w))) return;
    if (partial) {
      const dw = k.display.toLowerCase().split(/[^a-z0-9\u00C0-\u024F]+/);
      const hit = [...k.words].some(w => w.startsWith(partial)) || dw.some(w => w.startsWith(partial));
      if (!hit) return;
    }
    found.push({ k, score: k.n * (1 + 1 / (1 + Math.max(0, now - k.last) / month)) });
  });
  return found.sort((a, b) => b.score - a.score).slice(0, 4).map(({ k }) => ({
    description: k.display,
    catId:  smartTop(k.cats),
    party:  smartTop(k.parties),
    amount: smartTypicalAmount(k.amounts),
    n:      k.n
  }));
}

// ---------- live suggestions in the Add form ----------
let _smartBound = false;
let _smartReq = 0;
let _knownShown = [];

function smartKnownBox() {
  let box = el('smart-known');
  if (box) return box;
  const d = el('transaction-description');
  if (!d) return null;
  box = document.createElement('div');
  box.id = 'smart-known';
  box.className = 'smart-suggest hidden';
  d.insertAdjacentElement('afterend', box);
  return box;
}

function initSmartSuggest() {
  const box = el('smart-suggest');
  if (!box) return;
  const kbox = smartKnownBox();
  _smartReq++;                                       // invalidate anything still in flight
  box.classList.add('hidden'); box.innerHTML = '';
  if (kbox) { kbox.classList.add('hidden'); kbox.innerHTML = ''; }
  _knownShown = [];

  if (_smartBound) return;
  _smartBound = true;

  const enabled = () => getSetting('smartSuggest', true) !== false;

  // category chips
  const run = debounce(async () => {
    const req = ++_smartReq;
    const t = el('transaction-type').value;
    if (t === 'transfer' || !enabled()) { box.classList.add('hidden'); return; }
    if (qs('#category-grid .cat-option.selected')) { box.classList.add('hidden'); return; }

    const draft = {
      description: el('transaction-description').value,
      vendor:      el('transaction-vendor').value,
      source:      el('transaction-source').value,
      note:        el('transaction-note').value,
      amount:      el('transaction-amount').value,
      date:        el('transaction-date').value || new Date().toISOString()
    };
    if (!smartText(draft).trim()) { box.classList.add('hidden'); return; }

    const preds = (await predictCategories(draft, t)).filter(p => p.id !== 'other' && p.p >= 0.3);
    if (req !== _smartReq) return;                   // a newer keystroke (or a reopened form) took over
    if (!preds.length) { box.classList.add('hidden'); return; }

    const kind = t === 'income' ? 'income' : 'expense';
    box.innerHTML = `<span class="smart-label">✨ Suggested</span>` + preds.slice(0, 3).map(p => {
      const c = getCategoryById(p.id, kind);
      return `<button type="button" class="smart-chip" data-cat="${escapeHTML(p.id)}">${iconHTML(c.icon, 16)} ${escapeHTML(c.label)}</button>`;
    }).join('');
    box.classList.remove('hidden');
  }, 220);

  ['transaction-description', 'transaction-vendor', 'transaction-source', 'transaction-note', 'transaction-amount']
    .forEach(id => el(id)?.addEventListener('input', run));

  box.addEventListener('click', (e) => {
    const chip = e.target.closest('.smart-chip');
    if (!chip) return;
    selectCategoryInGrid(chip.dataset.cat);
    box.classList.add('hidden');
    haptic('light');
  });
  el('category-grid')?.addEventListener('click', () => box.classList.add('hidden'));

  // "seen before" chips under Description
  if (!kbox) return;
  let knownReq = 0;
  const runKnown = debounce(async () => {
    const req = ++knownReq;
    const t = el('transaction-type').value;
    if (t === 'transfer' || !enabled() || el('transaction-id').value) { kbox.classList.add('hidden'); return; }
    const list = await suggestKnownEntries(el('transaction-description').value, t);
    if (req !== knownReq) return;
    _knownShown = list;
    if (!list.length) { kbox.classList.add('hidden'); return; }
    const kind = t === 'income' ? 'income' : 'expense';
    kbox.innerHTML = `<span class="smart-label">🕘 Seen before</span>` + list.map((k, i) => {
      const meta = [k.catId ? getCategoryById(k.catId, kind).label : '', k.party,
                    k.amount > 0 ? formatCurrency(k.amount) : ''].filter(Boolean).join(' · ');
      return `<button type="button" class="smart-chip" data-k="${i}">${escapeHTML(k.description)}${meta ? ` <small>· ${escapeHTML(meta)}</small>` : ''}</button>`;
    }).join('');
    kbox.classList.remove('hidden');
  }, 200);
  el('transaction-description')?.addEventListener('input', runKnown);

  kbox.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-k]');
    if (!chip) return;
    const k = _knownShown[Number(chip.dataset.k)];
    if (!k) return;
    const t = el('transaction-type').value;
    el('transaction-description').value = k.description;
    if (k.catId) selectCategoryInGrid(k.catId);
    const amt = el('transaction-amount');
    if (k.amount > 0 && !amt.value.trim()) amt.value = String(k.amount);
    const partyEl = el(t === 'income' ? 'transaction-source' : 'transaction-vendor');
    if (k.party && partyEl && !partyEl.value.trim()) {
      partyEl.value = k.party;
      partyEl.dispatchEvent(new Event('input', { bubbles: true }));    // keeps the vendor chips in sync
    }
    kbox.classList.add('hidden');
    box.classList.add('hidden');
    haptic('light');
  });
}

// ============================================
// CLEAN-UP: file uncategorised entries, propose new categories
// ============================================

const isUncategorised = tx => {
  if (!tx || tx.transferRef || tx.feeRef) return false;
  // paid Pay Later items are skipped: their payment entry carries its own copy of the category
  const ok = tx.type === 'expense' || tx.type === 'income' || (tx.type === 'paylater' && tx.status === 'pending');
  return ok && SMART_UNCATEGORISED.has(tx.category) && smartText(tx).trim().length > 0;
};

const smartKindOf = tx => (tx.type === 'income' ? 'income' : 'expense');

async function countUncategorised() {
  return (await getAllTransactions()).filter(isUncategorised).length;
}

async function updateSmartCleanupBadge() {
  const n = await countUncategorised();
  const e = el('smart-cleanup-count');
  if (e) { e.textContent = n ? `${n} to review` : 'All sorted'; e.classList.toggle('has-items', n > 0); }
}

function titleCase(s) { return s.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()); }

async function analyseCleanup() {
  const txs = (await getAllTransactions()).filter(isUncategorised);
  const result = { moves: [], clusters: [], total: txs.length };

  for (const kind of ['expense', 'income']) {
    const pool = txs.filter(t => smartKindOf(t) === kind);
    if (!pool.length) continue;

    // 1) confident matches with EXISTING categories (history only: starter words are below 0.6)
    const byCat = {};
    const leftovers = [];
    for (const tx of pool) {
      const pr = (await predictCategories(tx, kind)).filter(p => p.id !== 'other');
      if (pr.length && pr[0].p >= 0.6) (byCat[pr[0].id] || (byCat[pr[0].id] = [])).push(tx);
      else leftovers.push(tx);
    }
    Object.entries(byCat).forEach(([id, list]) => result.moves.push({ kind, catId: id, txs: list }));

    // 2) leftovers → propose NEW categories from recurring words
    let rest = [...leftovers];
    const existingLabels = new Set([...getExpenseCategories(), ...getIncomeCategories()].map(c => c.label.toLowerCase()));
    for (let round = 0; round < 6 && rest.length >= 3; round++) {
      const df = {};
      rest.forEach(tx => {
        new Set(smartTokens(smartText(tx)).filter(t => !t.includes('_') && t.length >= 3)).forEach(t => { df[t] = (df[t] || 0) + 1; });
      });
      const best = Object.entries(df).filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1])[0];
      if (!best) break;
      const [tok] = best;
      const members = rest.filter(tx => smartTokens(smartText(tx)).includes(tok));
      rest = rest.filter(tx => !members.includes(tx));

      // nicer name: most common bigram containing the word, else the word itself
      const bg = {};
      members.forEach(tx => smartTokens(smartText(tx)).filter(t => t.includes('_') && t.split('_').includes(tok)).forEach(t => { bg[t] = (bg[t] || 0) + 1; }));
      const bgBest = Object.entries(bg).sort((a, b) => b[1] - a[1])[0];
      const name = titleCase(bgBest && bgBest[1] >= Math.ceil(members.length * 0.6) ? bgBest[0] : tok);
      const icons = searchIcons(tok);
      result.clusters.push({
        kind, name, txs: members, exists: existingLabels.has(name.toLowerCase()),
        icon: icons.length ? 'ti:' + icons[0] : '📦', samples: members.slice(0, 3).map(t => t.description || t.vendor || t.source)
      });
    }
  }
  return result;
}

async function openSmartCleanup() {
  el('smart-sheet')?.remove();
  const sheet = document.createElement('div');
  sheet.id = 'smart-sheet';
  sheet.className = 'modal';
  sheet.innerHTML = `
    <div class="modal-backdrop"></div>
    <div class="modal-sheet" style="max-height:92vh">
      <div class="modal-handle"></div>
      <div class="modal-header">
        <button class="modal-close" type="button" aria-label="Close">✕</button>
        <span class="modal-title">Smart Categories</span><span></span>
      </div>
      <div class="modal-body" id="smart-body"><div class="stats-empty">Looking through your entries…</div></div>
    </div>`;
  document.body.appendChild(sheet);
  const close = () => sheet.remove();
  qs('.modal-backdrop', sheet).addEventListener('click', close);
  qs('.modal-close', sheet).addEventListener('click', close);

  const res = await analyseCleanup();
  const body = el('smart-body');
  if (!body) return;

  if (res.total === 0) {
    body.innerHTML = `<div class="empty-state"><div class="empty-icon">🎉</div><p>Everything is categorised</p>
      <span>New suggestions appear as you add entries.</span></div>`;
    return;
  }
  if (!res.moves.length && !res.clusters.length) {
    body.innerHTML = `<div class="empty-state"><div class="empty-icon">🤔</div><p>${res.total} uncategorised, but no clear pattern yet</p>
      <span>Once a few entries share a word, I can group them. Keep adding vendors and descriptions.</span></div>`;
    return;
  }

  const state = { moves: res.moves.map(m => ({ ...m, on: true })), clusters: res.clusters.map(c => ({ ...c, on: true })) };
  const draw = () => {
    const nMove = state.moves.filter(m => m.on).reduce((s, m) => s + m.txs.length, 0);
    const nClu = state.clusters.filter(c => c.on).reduce((s, c) => s + c.txs.length, 0);
    body.innerHTML = `
      <p class="smart-intro">I learned from your past entries. Review, untick anything that looks wrong, then apply. You can undo right after.</p>
      ${state.moves.length ? `<div class="settings-section-title">File into your categories</div>` + state.moves.map((m, i) => {
        const c = getCategoryById(m.catId, m.kind);
        return `<label class="smart-row"><input type="checkbox" data-mv="${i}" ${m.on ? 'checked' : ''}>
          <span class="smart-row-main"><b>${iconHTML(c.icon, 18)} ${escapeHTML(c.label)}</b>
          <small>${m.txs.length} entr${m.txs.length > 1 ? 'ies' : 'y'}: ${escapeHTML(m.txs.slice(0, 3).map(t => t.description || t.vendor || t.source).join(', '))}${m.txs.length > 3 ? '…' : ''}</small></span></label>`;
      }).join('') : ''}
      ${state.clusters.length ? `<div class="settings-section-title" style="margin-top:14px">New categories I’d create</div>` + state.clusters.map((c, i) => `
        <div class="smart-row smart-new">
          <input type="checkbox" data-cl="${i}" ${c.on ? 'checked' : ''} aria-label="Create ${escapeHTML(c.name)}">
          <button type="button" class="icon-pick-btn mini" data-clicon="${i}" aria-label="Choose icon">${iconHTML(c.icon, 22)}</button>
          <span class="smart-row-main">
            <input type="text" class="form-input smart-name" data-clname="${i}" value="${escapeHTML(c.name)}" maxlength="30" aria-label="Category name">
            <small>${c.txs.length} entries (${c.kind}): ${escapeHTML(c.samples.join(', '))}${c.exists ? ' · name already exists, will reuse it' : ''}</small>
          </span>
        </div>`).join('') : ''}
      <button type="button" class="btn-primary" id="smart-apply" ${nMove + nClu ? '' : 'disabled'} style="margin-top:14px">
        Apply to ${nMove + nClu} entr${nMove + nClu === 1 ? 'y' : 'ies'}</button>
      <div class="form-bottom-space"></div>`;
  };
  draw();

  body.addEventListener('change', (e) => {
    const mv = e.target.dataset.mv, cl = e.target.dataset.cl;
    if (mv !== undefined) { state.moves[mv].on = e.target.checked; draw(); }
    if (cl !== undefined) { state.clusters[cl].on = e.target.checked; draw(); }
  });
  body.addEventListener('input', (e) => {
    if (e.target.dataset.clname !== undefined) state.clusters[e.target.dataset.clname].name = e.target.value;
  });
  body.addEventListener('click', (e) => {
    const ib = e.target.closest('[data-clicon]');
    if (ib) { const i = ib.dataset.clicon; openIconPicker(state.clusters[i].icon, ic => { state.clusters[i].icon = ic; draw(); }); return; }
    if (e.target.closest('#smart-apply')) applyCleanup(state, close);
  });
}

async function applyCleanup(state, closeSheet) {
  const onMoves    = state.moves.filter(m => m.on);
  const onClusters = state.clusters.filter(c => c.on);

  // Re-read every entry now: anything edited since the list was drawn is left alone
  const wanted = new Set();
  onMoves.forEach(m => m.txs.forEach(t => wanted.add(t.id)));
  onClusters.forEach(c => c.txs.forEach(t => wanted.add(t.id)));
  const fresh = new Map();
  await Promise.all([...wanted].map(async id => {
    const t = await getTransaction(id);
    if (t && isUncategorised(t)) fresh.set(id, t);
  }));

  const ops = [];
  const before = [];                          // originals, for undo
  const applied = new Map();                  // id → category we set
  const createdCats = { expense: [], income: [] };
  const put = (t, catId) => {
    before.push(t); applied.set(t.id, catId);
    ops.push({ store: 'transactions', put: { ...t, category: catId } });
  };

  onMoves.forEach(m => m.txs.forEach(t => { const f = fresh.get(t.id); if (f) put(f, m.catId); }));

  for (const c of onClusters) {
    const name = c.name.trim().slice(0, 30);
    if (!name) continue;
    const members = c.txs.map(t => fresh.get(t.id)).filter(Boolean);
    if (!members.length) continue;            // nothing left to file → don't create the category
    const list = c.kind === 'income' ? getIncomeCategories() : getExpenseCategories();
    let cat = list.find(x => x.label.toLowerCase() === name.toLowerCase());
    if (!cat) {
      cat = { id: generateId(), label: name, icon: c.icon };
      createdCats[c.kind].push(cat);
      if (c.kind === 'income') saveIncomeCategories([...list, cat]); else saveExpenseCategories([...list, cat]);
    }
    members.forEach(t => put(t, cat.id));
  }

  if (!ops.length) {
    showToast(wanted.size ? 'Those entries changed — nothing to update' : 'Nothing selected', 'warning');
    return;
  }
  await applyOps(ops);
  if (typeof triggerSettingsSync === 'function') triggerSettingsSync();
  _smartModel = null;
  closeSheet();

  const skipped = wanted.size - fresh.size;
  const nNew = createdCats.expense.length + createdCats.income.length;
  showToast(`Updated ${ops.length} entries${nNew ? ` · ${nNew} new categor${nNew > 1 ? 'ies' : 'y'}` : ''}${skipped ? ` · ${skipped} skipped (changed)` : ''} ✓`, 'success', 6000, {
    label: 'Undo',
    onClick: async () => {
      const undo = [];
      for (const orig of before) {
        const cur = await getTransaction(orig.id);
        if (!cur || cur.category !== applied.get(orig.id)) continue;      // deleted or edited since: leave it
        const u = { ...cur };
        if (orig.category === undefined) delete u.category; else u.category = orig.category;
        undo.push({ store: 'transactions', put: u });
      }
      if (undo.length) await applyOps(undo);

      // remove a category we created only if nothing uses it any more
      const inUse = new Set((await getAllTransactions()).map(t => t.category));
      const drop = list => list.filter(c => !inUse.has(c.id));
      if (createdCats.expense.length) {
        const gone = new Set(drop(createdCats.expense).map(c => c.id));
        saveExpenseCategories(getExpenseCategories().filter(c => !gone.has(c.id)));
      }
      if (createdCats.income.length) {
        const gone = new Set(drop(createdCats.income).map(c => c.id));
        saveIncomeCategories(getIncomeCategories().filter(c => !gone.has(c.id)));
      }
      if (typeof triggerSettingsSync === 'function') triggerSettingsSync();
      _smartModel = null;
      showToast('Undone ✓', 'success'); await refreshAll();
    }
  });
  await refreshAll();
  updateSmartCleanupBadge();
}