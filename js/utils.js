/* ============================================
   MY LEDGER — UTILITY FUNCTIONS
   ============================================ */

'use strict';

// ============================================
// CURRENCY FORMATTING
// ============================================

function formatCurrency(amount) {
  const settings = getSettings();
  const show     = settings.showPesewas !== false;
  const num      = parseFloat(amount) || 0;
  if (show) {
    return 'GH₵ ' + num.toLocaleString('en-GH', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }
  return 'GH₵ ' + Math.round(num).toLocaleString('en-GH');
}

function formatAmount(amount) {
  const num = parseFloat(amount) || 0;
  return num.toLocaleString('en-GH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function parseAmount(v) {
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  if (v === null || v === undefined) return 0;
  let s = String(v).trim().replace(/[^\d.,-]/g, '');
  const neg = s.startsWith('-');
  s = s.replace(/-/g, '');
  const lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
  if (lc > -1 && ld > -1) {
    s = lc > ld ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (lc > -1) {
    s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  }
  const n = parseFloat(s);
  if (isNaN(n)) return 0;
  return neg ? -n : n;
}

// Money formatting that obeys the global "hide balances" switch
function maskMoney(amount) {
  return getSetting('hideBalances', false) ? '••••••' : formatCurrency(amount);
}

// ============================================
// DATE & TIME
// ============================================

// Date-only strings ("2026-12-06") are LOCAL dates, not UTC.
function parseDate(v) {
  if (v instanceof Date) return v;
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const [y, m, d] = v.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  return new Date(v);
}
function toTime(v) { return parseDate(v).getTime(); }

function formatDate(dateStr) {
  const date      = parseDate(dateStr);
  const now       = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (isSameDay(date, now))       return 'Today';
  if (isSameDay(date, yesterday)) return 'Yesterday';
  return date.toLocaleDateString('en-GH', {
    day:   'numeric',
    month: 'short',
    year:  date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined
  });
}

function formatDateTime(dateStr) {
  const date = parseDate(dateStr);
  return date.toLocaleDateString('en-GH', {
    day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });
}

function formatTime(dateStr) {
  const date = parseDate(dateStr);
  return date.toLocaleTimeString('en-GH', {
    hour: '2-digit', minute: '2-digit'
  });
}

function formatMonthYear(dateStr) {
  const date = parseDate(dateStr);
  return date.toLocaleDateString('en-GH', {
    month: 'long', year: 'numeric'
  });
}

function formatMonthShort(dateStr) {
  const date = parseDate(dateStr);
  return date.toLocaleDateString('en-GH', {
    month: 'short', year: 'numeric'
  });
}

function isSameDay(a, b) {
  return a.getFullYear() === b.getFullYear() &&
         a.getMonth()    === b.getMonth()    &&
         a.getDate()     === b.getDate();
}

function isSameMonth(a, b) {
  return a.getFullYear() === b.getFullYear() &&
         a.getMonth()    === b.getMonth();
}

function getDateOnly(dateStr) {
  const d = parseDate(dateStr);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function nowISO() {
  const now = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}` +
         `T${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

function todayISO() {
  const now = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}`;
}

function getStartOfWeek(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);                       // midnight, so Monday-morning entries count
  const startDay = getSetting('weekStart', 'mon') === 'sun' ? 0 : 1;
  const diff = (d.getDay() - startDay + 7) % 7;
  d.setDate(d.getDate() - diff);
  return d;
}

function getStartOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function getEndOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59, 999);
}

function getStartOfYear(date) {
  return new Date(date.getFullYear(), 0, 1);
}

// ============================================
// GREETING
// ============================================

function getGreeting() {
  const hour     = new Date().getHours();
  const settings = getSettings();
  const name     = settings.userName || 'there';
  let greet;
  if      (hour < 12) greet = 'Good morning';
  else if (hour < 17) greet = 'Good afternoon';
  else if (hour < 21) greet = 'Good evening';
  else                greet = 'Good night';
  return `${greet}, ${name}! 👋`;
}

// ============================================
// SETTINGS (localStorage)
// ============================================

let _settingsCache = null;

function getSettings() {
  if (_settingsCache === null) {
    try { _settingsCache = JSON.parse(localStorage.getItem('ml_settings') || '{}') || {}; }
    catch { _settingsCache = {}; }
  }
  return { ..._settingsCache };
}

// Raw save — NO sync trigger. Used internally and by pullSettings.
function saveSettings(settings) {
  _settingsCache = { ...settings };
  localStorage.setItem('ml_settings', JSON.stringify(_settingsCache));
}

function getSetting(key, defaultVal) {
  if (_settingsCache === null) getSettings();
  return _settingsCache[key] !== undefined ? _settingsCache[key] : defaultVal;
}

// Settings that belong to ONE device and are never synced or exported
const DEVICE_ONLY_SETTINGS = ['lastSynced','syncSkipped','prefsUpdatedAt','pinEnabled','autoLockMinutes','hasOnboarded'];

// Whitelist + type-check settings coming from a backup / the cloud
function sanitizeSettings(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  const str  = (k, max = 60) => { if (typeof raw[k] === 'string') out[k] = raw[k].slice(0, max); };
  const bool = k => { if (typeof raw[k] === 'boolean') out[k] = raw[k]; };
  str('userName', 40);
  if (raw.theme === 'light' || raw.theme === 'dark') out.theme = raw.theme;
  bool('showPesewas'); bool('hideBalances'); bool('haptics'); bool('smartSuggest');
  str('defaultExpenseAccount', 80); str('defaultIncomeAccount', 80);
  if (raw.weekStart === 'mon' || raw.weekStart === 'sun') out.weekStart = raw.weekStart;
  const md = parseInt(raw.monthStartDay, 10);
  if (md >= 1 && md <= 28) out.monthStartDay = md;
  return out;
}

// Public setter — triggers sync
function setSetting(key, value) {
  const s = getSettings();
  s[key]  = value;
  saveSettings(s);
  if (!DEVICE_ONLY_SETTINGS.includes(key)) triggerSettingsSync();
}

// ============================================
// BALANCE VISIBILITY (per-item eye toggle)
// ============================================

function getBalanceVisibility() {
  try {
    return JSON.parse(localStorage.getItem('ml_balance_vis') || '{}');
  } catch { return {}; }
}

function setBalanceVisibility(key, visible) {
  const vis = getBalanceVisibility();
  vis[key]  = visible;
  localStorage.setItem('ml_balance_vis', JSON.stringify(vis));
  triggerSettingsSync();
}

function isBalanceVisible(key) {
  const vis = getBalanceVisibility();
  return vis[key] !== false;
}

function maskedOrReal(amount, key) {
  if (getSetting('hideBalances', false)) return '••••••';
  if (!isBalanceVisible(key)) return '••••••';
  return formatCurrency(amount);
}

// ============================================
// ID GENERATION
// ============================================

function generateId() {
  let rnd;
  try {
    const a = new Uint32Array(2);
    crypto.getRandomValues(a);
    rnd = a[0].toString(36) + a[1].toString(36);
  } catch { rnd = Math.random().toString(36).slice(2, 11); }
  return Date.now().toString(36) + rnd;
}

// ============================================
// CATEGORIES
// ============================================

const DEFAULT_EXPENSE_CATEGORIES = [
  { id: 'food',        label: 'Food',        icon: '🍛'    },
  { id: 'beverage',    label: 'Beverage',    icon: '🍾'    },
  { id: 'transport',   label: 'Transport',   icon: '🚕'    },
  { id: 'airtime',     label: 'Airtime',     icon: '📱'    },
  { id: 'data',        label: 'Data',        icon: '📶'    },
  { id: 'clothing',    label: 'Clothing',    icon: '👕'    },
  { id: 'health',      label: 'Health',      icon: '💊'    },
  { id: 'education',   label: 'Education',   icon: '📚'    },
  { id: 'gifts',       label: 'Gifts',       icon: '🎁'    },
  { id: 'mosque',      label: 'Mosque',      icon: '🕌'    },
  { id: 'haircut',     label: 'Haircut',     icon: '💇‍♂️'  },
  { id: 'tech',        label: 'Tech',        icon: '💻'    },
  { id: 'accessories', label: 'Accessories', icon: '🎧'    },
  { id: 'toiletries',  label: 'Toiletries',  icon: '🧴'    },
  { id: 'fragrance',   label: 'Fragrance',   icon: '🌸'    },
  { id: 'grooming',    label: 'Grooming',    icon: '🪮'    },
  { id: 'other',       label: 'Other',       icon: '📦'    },
];

const DEFAULT_INCOME_CATEGORIES = [
  { id: 'sales',     label: 'Sales',         icon: '🛒' },
  { id: 'freelance', label: 'Freelance',     icon: '💻' },
  { id: 'business',  label: 'Business',      icon: '🏢' },
  { id: 'loan_in',   label: 'Loan Received', icon: '💰' },
  { id: 'gift',      label: 'Gift',          icon: '🎁' },
  { id: 'salary',    label: 'Salary',        icon: '💼' },
  { id: 'other',     label: 'Other',         icon: '📦' },
];

// Compatibility aliases
const EXPENSE_CATEGORIES = DEFAULT_EXPENSE_CATEGORIES;
const INCOME_CATEGORIES  = DEFAULT_INCOME_CATEGORIES;

function getExpenseCategories() {
  try {
    const saved = localStorage.getItem('ml_expense_cats');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {}
  return DEFAULT_EXPENSE_CATEGORIES;
}

function getIncomeCategories() {
  try {
    const saved = localStorage.getItem('ml_income_cats');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {}
  return DEFAULT_INCOME_CATEGORIES;
}

// Raw saves — no sync trigger (called during pull)
function saveExpenseCategories(cats) {
  localStorage.setItem('ml_expense_cats', JSON.stringify(cats));
}

function saveIncomeCategories(cats) {
  localStorage.setItem('ml_income_cats', JSON.stringify(cats));
}

// Smart ordering: sort by usage frequency
function getSortedCategories(type) {
  const cats  = type === 'income'
    ? getIncomeCategories()
    : getExpenseCategories();
  const usage = getCategoryUsage();
  return [...cats].sort((a, b) =>
    (usage[b.id] || 0) - (usage[a.id] || 0)
  );
}

function getCategoryUsage() {
  try {
    return JSON.parse(localStorage.getItem('ml_cat_usage') || '{}');
  } catch { return {}; }
}

// Usage counters are device statistics: they must NOT stamp or push preferences
// (that made "last device to open wins"). They travel with the next real preference change.
function recordCategoryUsage(catId) {
  if (!catId) return;
  const usage  = getCategoryUsage();
  usage[catId] = (usage[catId] || 0) + 1;
  localStorage.setItem('ml_cat_usage', JSON.stringify(usage));
}

function getCategoryById(id, type) {
  const list = type === 'income'
    ? getIncomeCategories()
    : getExpenseCategories();
  return list.find(c => c.id === id) || { id, label: id ? 'Unknown category' : 'Other', icon: '📦' };
}

function getCategoryIcon(id, type) {
  return getCategoryById(id, type).icon;
}
// Safe HTML for a category's icon (emoji or bundled SVG)
function getCategoryIconHTML(id, type, size) {
  return iconHTML(getCategoryById(id, type).icon, size);
}

function getCategoryLabel(id, type) {
  return getCategoryById(id, type).label;
}

// "Mismatch Fix" entries are balance corrections, not real spending or income.
// Recognised by the category's LABEL (its id is random per person).
// The id set is rebuilt only when the stored category list changes.
const _adjCache = { expense: { raw: null, ids: new Set() }, income: { raw: null, ids: new Set() } };
function isAdjustment(tx) {
  if (!tx || (tx.type !== 'expense' && tx.type !== 'income')) return false;
  const kind = tx.type;
  let raw = '';
  try { raw = localStorage.getItem(kind === 'income' ? 'ml_income_cats' : 'ml_expense_cats') || ''; } catch {}
  const c = _adjCache[kind];
  if (c.raw !== raw) {
    const list = kind === 'income' ? getIncomeCategories() : getExpenseCategories();
    c.ids = new Set(list
      .filter(x => x && typeof x.label === 'string' && x.label.trim().toLowerCase() === 'mismatch fix')
      .map(x => x.id));
    c.raw = raw;
  }
  return c.ids.has(tx.category);
}

// ============================================
// VENDOR PRESETS
// ============================================

const DEFAULT_VENDORS = [
  { id: 'store-water',  label: 'Store-water',  useCount: 0, lastUsed: 0 },
  { id: 'store-things', label: 'Store-things', useCount: 0, lastUsed: 0 },
  { id: 'other-stores', label: 'Other Stores', useCount: 0, lastUsed: 0 },
  { id: 'mma-hawa',     label: 'Mma Hawa',     useCount: 0, lastUsed: 0 },
  { id: 'by-grace',     label: 'By Grace',     useCount: 0, lastUsed: 0 },
];

function getVendorPresets() {
  try {
    const saved = localStorage.getItem('ml_vendors');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {}
  return DEFAULT_VENDORS.map(v => ({ ...v }));      // copies, so callers can't change the constant
}

// Raw save — no sync trigger
function saveVendorPresets(vendors) {
  localStorage.setItem('ml_vendors', JSON.stringify(vendors));
}

function getSortedVendors() {
  const vendors = getVendorPresets();
  return [...vendors].sort((a, b) => {
    if ((b.useCount || 0) !== (a.useCount || 0))
      return (b.useCount || 0) - (a.useCount || 0);
    return (b.lastUsed || 0) - (a.lastUsed || 0);
  });
}

// Usage counters: no preference stamp / push (see recordCategoryUsage)
function recordVendorUsage(vendorLabel) {
  const name = String(vendorLabel === null || vendorLabel === undefined ? '' : vendorLabel).trim().toLowerCase();
  if (!name) return;
  const vendors = getVendorPresets();
  const vendor  = vendors.find(v => String(v.label || '').toLowerCase() === name);
  if (vendor) {
    vendor.useCount = (vendor.useCount || 0) + 1;
    vendor.lastUsed = Date.now();
    saveVendorPresets(vendors);
  }
}

function addVendorPreset(label) {
  const name = String(label === null || label === undefined ? '' : label).trim();
  if (!name) return false;
  const vendors = getVendorPresets();
  const exists  = vendors.find(v =>
    String(v.label || '').toLowerCase() === name.toLowerCase()
  );
  if (exists) return false;
  vendors.push({
    id:       generateId(),
    label:    name,
    useCount: 0,
    lastUsed: 0
  });
  saveVendorPresets(vendors);
  triggerSettingsSync();
  return true;
}

function deleteVendorPreset(id) {
  const vendors = getVendorPresets().filter(v => v.id !== id);
  saveVendorPresets(vendors);
  triggerSettingsSync();
}

function updateVendorPreset(id, newLabel) {
  const name = String(newLabel === null || newLabel === undefined ? '' : newLabel).trim();
  if (!name) return false;
  const vendors = getVendorPresets();
  const vendor  = vendors.find(v => v.id === id);
  if (!vendor) return false;
  vendor.label = name;
  saveVendorPresets(vendors);
  triggerSettingsSync();
  return true;
}

// ============================================
// ACCOUNT TYPE HELPERS
// ============================================

function getAccountTypeLabel(type) {
  const map = {
    momo:    'Mobile Money',
    bank:    'Bank Account',
    cash:    'Cash',
    savings: 'Savings / Susu',
    other:   'Other'
  };
  return map[type] || 'Account';
}

function getAccountIcon(type) {
  const map = {
    momo:    '📱',
    bank:    '🏦',
    cash:    '💵',
    savings: '🏛️',
    other:   '💰'
  };
  return map[type] || '💰';
}

// ============================================
// SAVINGS ACCOUNTS
// ============================================

function getSavingsAccountIds() {
  try {
    return JSON.parse(
      localStorage.getItem('ml_savings_accounts') || '[]'
    );
  } catch { return []; }
}

function setSavingsAccountIds(ids) {
  localStorage.setItem('ml_savings_accounts', JSON.stringify(ids));
  triggerSettingsSync();
}

function isAccountSavings(accountId) {
  return getSavingsAccountIds().includes(accountId);
}

function getExcludedAccountIds() {
  try {
    return JSON.parse(
      localStorage.getItem('ml_excluded_accounts') || '[]'
    );
  } catch { return []; }
}

function setExcludedAccountIds(ids) {
  localStorage.setItem('ml_excluded_accounts', JSON.stringify(ids));
  triggerSettingsSync();
}

function isAccountExcluded(accountId) {
  return getExcludedAccountIds().includes(accountId);
}

// ============================================
// TOAST NOTIFICATION
// ============================================

let toastTimer = null;

/**
 * showToast(message, type, duration, action)
 * action = { label: 'Undo', onClick: fn }  → shows a tappable button.
 */
function showToast(message, type = 'default', duration = 2800, action = null) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.className = `toast ${type}${action ? ' has-action' : ''}`;
  toast.replaceChildren();
  const span = document.createElement('span');
  span.textContent = message;
  toast.appendChild(span);
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'toast-action';
    b.textContent = action.label || 'Undo';
    b.addEventListener('click', () => {
      toast.classList.add('hidden');
      if (toastTimer) clearTimeout(toastTimer);
      try { action.onClick(); } catch (e) { console.error(e); }
    }, { once: true });
    toast.appendChild(b);
    duration = Math.max(duration, 5000);
  }
  toast.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add('hidden'), duration);
}

// Run an async handler once at a time (stops double-tap duplicates)
function withBusy(target, fn) {
  const btn = typeof target === 'string' ? el(target) : target;
  return async function (...args) {
    if (btn && btn._busy) return;
    if (btn) { btn._busy = true; btn.classList.add('is-busy'); btn.setAttribute('aria-busy', 'true'); }
    try { return await fn.apply(this, args); }
    finally { if (btn) { btn._busy = false; btn.classList.remove('is-busy'); btn.removeAttribute('aria-busy'); } }
  };
}

// ============================================
// CONFIRM DIALOG
// ============================================

let _confirmCleanup = null;

function showConfirm(title, message, onConfirm, dangerMode = true, opts = {}) {
  const dialog   = document.getElementById('confirm-dialog');
  if (!dialog) { if (window.confirm(message)) onConfirm(); return; }
  if (_confirmCleanup) _confirmCleanup();           // never stack handlers

  const titleEl  = document.getElementById('confirm-title');
  const msgEl    = document.getElementById('confirm-message');
  const okBtn    = document.getElementById('confirm-ok');
  const cancelBtn= document.getElementById('confirm-cancel');
  const backdrop = dialog.querySelector('.modal-backdrop');

  titleEl.textContent = title;
  msgEl.textContent   = message;
  okBtn.textContent     = opts.okLabel     || 'Delete';
  cancelBtn.textContent = opts.cancelLabel || 'Cancel';
  if (!opts.okLabel && !dangerMode) okBtn.textContent = 'Confirm';
  okBtn.className     = dangerMode ? 'btn-danger' : 'btn-primary';
  dialog.classList.remove('hidden');
  setTimeout(() => cancelBtn.focus(), 30);

  const cleanup = () => {
    okBtn.removeEventListener('click', onOk);
    cancelBtn.removeEventListener('click', onCancel);
    backdrop && backdrop.removeEventListener('click', onCancel);
    document.removeEventListener('keydown', onKey, true);
    dialog.classList.add('hidden');
    _confirmCleanup = null;
  };
  const onOk     = () => { cleanup(); try { const r = onConfirm(); if (r && r.catch) r.catch(e => console.error(e)); } catch (e) { console.error(e); showToast('Something went wrong', 'error'); } };
  const onCancel = () => { cleanup(); if (opts.onCancel) opts.onCancel(); };
  const onKey    = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancel(); } };

  okBtn.addEventListener('click', onOk);
  cancelBtn.addEventListener('click', onCancel);
  backdrop && backdrop.addEventListener('click', onCancel);
  document.addEventListener('keydown', onKey, true);
  _confirmCleanup = cleanup;
}

// ============================================
// DOM HELPERS
// ============================================

function el(id) { return document.getElementById(id); }
function qs(selector, parent = document) {
  return parent.querySelector(selector);
}
function qsa(selector, parent = document) {
  return Array.from(parent.querySelectorAll(selector));
}
function show(element) {
  if (typeof element === 'string') element = el(element);
  if (element) element.classList.remove('hidden');
}
function hide(element) {
  if (typeof element === 'string') element = el(element);
  if (element) element.classList.add('hidden');
}
function toggle(element, condition) {
  if (typeof element === 'string') element = el(element);
  if (!element) return;
  if (condition) show(element); else hide(element);
}
function setHTML(id, html) {
  const e = el(id); if (e) e.innerHTML = html;
}
function setText(id, text) {
  const e = el(id); if (e) e.textContent = text;
}

// ============================================
// NUMBER HELPERS
// ============================================

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}
function percentage(part, total) {
  if (!total) return 0;
  return clamp((part / total) * 100, 0, 100);
}
function round2(num) {
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

// ============================================
// FILTER HELPERS
// ============================================

/**
 * Resolve a period name to {from, to, label} (Date objects, inclusive).
 * Honours the "month starts on day N" setting (salary-cycle months).
 * Returns null for "all".
 */
function getPeriodRange(period, customFrom, customTo, now = new Date()) {
  const sod = d => { const x = new Date(d); x.setHours(0,0,0,0); return x; };
  const eod = d => { const x = new Date(d); x.setHours(23,59,59,999); return x; };
  switch (period) {
    case 'today': return { from: sod(now), to: eod(now), label: 'Today' };
    case 'week': {
      const from = getStartOfWeek(now);
      const to = new Date(from); to.setDate(to.getDate() + 6);
      return { from, to: eod(to), label: 'This week' };
    }
    case 'month': {
      const day = clamp(parseInt(getSetting('monthStartDay', 1), 10) || 1, 1, 28);
      let y = now.getFullYear(), m = now.getMonth();
      if (now.getDate() < day) m -= 1;
      const from = new Date(y, m, day);
      const to   = new Date(y, m + 1, day - 1, 23, 59, 59, 999);
      return { from, to, label: day === 1 ? 'This month' : 'This cycle' };
    }
    case 'year':
      return { from: new Date(now.getFullYear(), 0, 1),
               to: new Date(now.getFullYear(), 11, 31, 23, 59, 59, 999), label: 'This year' };
    case 'custom': {
      if (!customFrom || !customTo) return null;
      let from = sod(parseDate(customFrom)), to = eod(parseDate(customTo));
      if (from > to) { const t = from; from = sod(to); to = eod(t); }
      return { from, to, label: 'Custom range' };
    }
    default: return null;
  }
}

// The range immediately before `range` (for comparisons).
// If `range` is still running (e.g. day 5 of a month), the previous range is cut to the
// SAME number of days, so you compare like with like. Then it carries { partial: true, days }.
function getPreviousRange(range, period) {
  if (!range) return null;
  let prev;
  if (period === 'month') {
    const from = new Date(range.from.getFullYear(), range.from.getMonth() - 1, range.from.getDate());
    prev = { from, to: new Date(range.from.getTime() - 1) };
  } else if (period === 'year') {
    prev = { from: new Date(range.from.getFullYear() - 1, 0, 1),
             to: new Date(range.from.getFullYear() - 1, 11, 31, 23, 59, 59, 999) };
  } else {
    const span = range.to.getTime() - range.from.getTime() + 1;
    prev = { from: new Date(range.from.getTime() - span), to: new Date(range.from.getTime() - 1) };
  }

  const now = new Date();
  if (range.from.getTime() <= now.getTime() && range.to.getTime() > now.getTime()) {
    const sod = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const elapsed = Math.round((sod(now) - sod(range.from)) / 86400000) + 1;
    const total   = Math.round((sod(range.to) - sod(range.from)) / 86400000) + 1;
    if (elapsed < total) {
      const cut = new Date(prev.from.getFullYear(), prev.from.getMonth(), prev.from.getDate() + elapsed).getTime() - 1;
      if (cut < prev.to.getTime()) return { from: prev.from, to: new Date(cut), partial: true, days: elapsed };
    }
  }
  return prev;
}

function filterByPeriod(transactions, period, customFrom, customTo) {
  const range = getPeriodRange(period, customFrom, customTo);
  if (!range) return transactions;
  const a = range.from.getTime(), b = range.to.getTime();
  return transactions.filter(tx => { const t = toTime(tx.date); return t >= a && t <= b; });
}

function filterByRange(transactions, range) {
  if (!range) return transactions;
  const a = range.from.getTime(), b = range.to.getTime();
  return transactions.filter(tx => { const t = toTime(tx.date); return t >= a && t <= b; });
}

// ============================================
// CHART COLORS
// ============================================

const CHART_COLORS = [
  '#F5C518','#22C55E','#3B82F6','#EF4444',
  '#A855F7','#F97316','#EC4899','#14B8A6',
  '#FACC15','#84CC16','#06B6D4','#8B5CF6',
  '#F43F5E','#10B981','#6366F1','#D97706'
];

function getChartColor(index) {
  return CHART_COLORS[index % CHART_COLORS.length];
}

// ============================================
// SMART INSIGHTS
// ============================================

function generateInsight(transactions, accounts) {
  if (!transactions || transactions.length === 0) return null;

  // the current month / salary cycle (same rule as Stats), balance corrections left out
  const now   = new Date();
  const range = getPeriodRange('month', null, null, now);
  const when  = range.label === 'This month' ? 'this month' : 'this cycle';
  const from  = range.from.getTime(), to = range.to.getTime();
  const month = transactions.filter(tx => {
    if (tx.type === 'transfer' || tx.type === 'loan' || isAdjustment(tx)) return false;
    const t = toTime(tx.date);
    return t >= from && t <= to;
  });
  const expenses = month.filter(tx => tx.type === 'expense');
  const incomes  = month.filter(tx => tx.type === 'income');
  if (expenses.length === 0 && incomes.length === 0) return null;

  const totalExp = expenses.reduce((s, tx) => s + parseAmount(tx.amount), 0);
  const totalInc = incomes.reduce((s, tx)  => s + parseAmount(tx.amount), 0);
  const insights = [];

  if (totalInc > 0) {
    const net = totalInc - totalExp;
    if (net > 0) {
      const rate = (net / totalInc * 100).toFixed(0);
      insights.push(`You've saved ${rate}% of your income ${when}. 🎉`);
    } else if (net < 0) {
      insights.push(`You've spent more than you earned ${when}.`);
    } else {
      insights.push(`You've spent everything you earned ${when}.`);
    }
  }

  const catTotals = {};
  expenses.forEach(tx => {
    catTotals[tx.category] = (catTotals[tx.category] || 0) + parseAmount(tx.amount);
  });
  const topCat = Object.entries(catTotals)
    .sort((a, b) => b[1] - a[1])[0];
  if (topCat) {
    const cat = getCategoryById(topCat[0], 'expense');
    insights.push(
      `Biggest expense: ${iconText(cat.icon)} ${cat.label} ` +
      `at ${formatCurrency(topCat[1])}.`
    );
  }

  const dayTotals = Array(7).fill(0);
  expenses.forEach(tx => {
    dayTotals[parseDate(tx.date).getDay()] += parseAmount(tx.amount);
  });
  const days   = ['Sunday','Monday','Tuesday','Wednesday',
                  'Thursday','Friday','Saturday'];
  const topDay = dayTotals.indexOf(Math.max(...dayTotals));
  if (dayTotals[topDay] > 0) {
    insights.push(
      `You tend to spend the most on ${days[topDay]}s.`
    );
  }

  // pace: only once there are a few days of data (day 1 gives wild numbers)
  const sod = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const daysPassed = Math.round((sod(now) - range.from) / 86400000) + 1;
  const totalDays  = Math.round((sod(range.to) - range.from) / 86400000) + 1;
  if (daysPassed >= 3 && totalExp > 0) {
    const projected = (totalExp / daysPassed) * totalDays;
    insights.push(
      `At this rate, you'll spend about ` +
      `${formatCurrency(projected)} ${when}.`
    );
  }

  if (insights.length === 0) return null;
  // stable per day (no flicker on every re-render)
  const dayKey = Math.floor(Date.now() / 86400000);
  return insights[dayKey % insights.length];
}

// ============================================
// DEBOUNCE
// ============================================

function debounce(fn, delay) {
  let timer;
  return function(...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), delay);
  };
}

// ============================================
// HAPTIC FEEDBACK
// ============================================

function haptic(type = 'light') {
  if (getSetting('haptics', true) && window.navigator && window.navigator.vibrate) {
    const patterns = { light: 10, medium: 20, heavy: 40 };
    window.navigator.vibrate(patterns[type] || 10);
  }
}

// ============================================
// RECURRING HELPERS
// ============================================

function getFrequencyLabel(freq) {
  const map = {
    daily: 'Daily', weekly: 'Weekly',
    biweekly: 'Every 2 Weeks',
    monthly: 'Monthly', yearly: 'Yearly'
  };
  return map[freq] || freq;
}

function daysInMonth(y, m) { return new Date(y, m + 1, 0).getDate(); }

// anchorDay keeps "31st" rules on the 31st (clamped in short months).
// Always returns a LATER date (an unknown frequency is stepped like "monthly"),
// so a caller's "while (next <= today)" loop can never get stuck.
function getNextDate(lastDate, frequency, anchorDay) {
  const d = new Date(parseDate(lastDate).getTime());     // a copy; date-only strings are local dates
  switch (frequency) {
    case 'daily':    d.setDate(d.getDate() + 1);  break;
    case 'weekly':   d.setDate(d.getDate() + 7);  break;
    case 'biweekly': d.setDate(d.getDate() + 14); break;
    case 'yearly': {
      const day = anchorDay || d.getDate();
      d.setDate(1);
      d.setFullYear(d.getFullYear() + 1);
      d.setDate(Math.min(day, daysInMonth(d.getFullYear(), d.getMonth())));
      break;
    }
    case 'monthly':
    default: {
      const day = anchorDay || d.getDate();
      d.setDate(1);
      d.setMonth(d.getMonth() + 1);
      d.setDate(Math.min(day, daysInMonth(d.getFullYear(), d.getMonth())));
      break;
    }
  }
  return d;
}

// ============================================
// EXPORT HELPERS
// ============================================

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a   = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function downloadJSON(data, filename) {
  triggerDownload(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), filename);
}

// Neutralise spreadsheet formulas (=,+,-,@) in user text
function csvSafe(cell) {
  let t = String(cell === null || cell === undefined ? '' : cell);
  if (/^[=+\-@\t\r]/.test(t) && !/^-?\d+(\.\d+)?$/.test(t)) t = "'" + t;
  return '"' + t.replace(/"/g, '""') + '"';
}

function downloadCSV(rows, filename) {
  const csv = rows.map(r => r.map(csvSafe).join(',')).join('\r\n');
  // BOM so Excel on Windows reads UTF-8 (₵, emoji) correctly
  triggerDownload(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }), filename);
}

// ============================================
// LIGHT / DARK MODE
// ============================================

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  setSetting('theme', theme);
}

function initTheme() {
  const theme = getSetting('theme', 'dark');
  document.documentElement.setAttribute('data-theme', theme);
}

initTheme();

// ============================================
// HTML ESCAPE
// ============================================

function escapeHTML(str) {
  return String(str === null || str === undefined ? '' : str)
    .replace(/&/g,  '&amp;')
    .replace(/</g,  '&lt;')
    .replace(/>/g,  '&gt;')
    .replace(/"/g,  '&quot;')
    .replace(/'/g,  '&#39;');
}

// Only allow plain CSS colours in style attributes
function safeColor(c, fallback = '#F5C518') {
  const v = String(c || '').trim();
  return /^(#[0-9a-fA-F]{3,8}|(rgb|hsl)a?\([\d\s.,%\/]+\))$/.test(v) ? v : fallback;
}

// ============================================
// MASK BALANCE
// ============================================

function maskBalance(amount, key = 'total') {
  return maskedOrReal(amount, key);
}

// ============================================
// TRIGGER SETTINGS SYNC
// ============================================

function triggerSettingsSync() {
  // remember WHEN prefs last changed locally so an older cloud copy can't overwrite them
  try { localStorage.setItem('ml_prefs_ts', String(Date.now())); } catch {}
  if (typeof syncSettings !== 'function') return;
  if (window._settingsSyncTimer) {
    clearTimeout(window._settingsSyncTimer);
  }
  window._settingsSyncTimer = setTimeout(() => {
    syncSettings();
  }, 1500);
}