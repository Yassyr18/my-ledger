/* ============================================
   MY LEDGER — DATABASE + SYNC BRIDGE (v2)
   - read cache (fast, single-pass balances)
   - atomic multi-record writes (applyOps)
   - tombstones so deletes sync correctly
   - loan-aware balance maths
   ============================================ */

'use strict';

const DB_NAME    = 'MyLedgerDB';
const DB_VERSION = 2;
const SYNC_STORES = ['accounts','transactions','budgets','goals','debts','recurring'];

let _db = null;
let _dbPromise = null;

// ============================================
// OPEN DATABASE
// ============================================

function openDB() {
  if (_db) return Promise.resolve(_db);
  if (_dbPromise) return _dbPromise;            // concurrent callers share ONE connection attempt

  _dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (event) => {
      const db = event.target.result;

      if (!db.objectStoreNames.contains('accounts')) {
        const acc = db.createObjectStore('accounts', { keyPath: 'id' });
        acc.createIndex('type', 'type', { unique: false });
      }
      if (!db.objectStoreNames.contains('transactions')) {
        const tx = db.createObjectStore('transactions', { keyPath: 'id' });
        tx.createIndex('date',      'date',      { unique: false });
        tx.createIndex('type',      'type',      { unique: false });
        tx.createIndex('accountId', 'accountId', { unique: false });
        tx.createIndex('category',  'category',  { unique: false });
      }
      ['budgets','goals','debts','recurring','tombstones'].forEach(n => {
        if (!db.objectStoreNames.contains(n)) db.createObjectStore(n, { keyPath: 'id' });
      });
    };

    req.onsuccess = (e) => {
      _db = e.target.result;
      _db.onversionchange = () => { _db.close(); _db = null; _dbPromise = null; };
      resolve(_db);
    };
    req.onerror   = (e) => reject(new Error('DB Error: ' + ((e.target.error && e.target.error.message) || e.target.error)));
    req.onblocked = () => reject(new Error('DB blocked — close other tabs of this app and reload'));
  });
  // a failed attempt must not be remembered forever
  _dbPromise.catch(() => { _dbPromise = null; });
  return _dbPromise;
}

// ============================================
// READ CACHE
// ============================================

const _cache = { accounts: null, transactions: null, balances: null };
let _cacheGen = 0;      // bumped on every invalidation, so a slow read can't refill the cache with old data

function invalidateCache(store) {
  _cacheGen++;
  if (store === 'accounts' || store === 'transactions' || !store) {
    _cache.balances = null;
  }
  if (!store) { _cache.accounts = null; _cache.transactions = null; return; }
  if (store in _cache) _cache[store] = null;
}

// ============================================
// GENERIC HELPERS
// ============================================

function dbGetAll(storeName) {
  return openDB().then(db => new Promise((resolve, reject) => {
    const tx    = db.transaction(storeName, 'readonly');
    const req   = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror   = () => reject(req.error);
  }));
}

function dbGet(storeName, id) {
  return openDB().then(db => new Promise((resolve, reject) => {
    const tx    = db.transaction(storeName, 'readonly');
    const req   = tx.objectStore(storeName).get(id);
    req.onsuccess = () => resolve(req.result);
    req.onerror   = () => reject(req.error);
  }));
}

// Raw write (used by sync pulls — does NOT touch updatedAt)
function dbPut(storeName, item) {
  return openDB().then(db => new Promise((resolve, reject) => {
    const tx    = db.transaction(storeName, 'readwrite');
    const req   = tx.objectStore(storeName).put(item);
    tx.oncomplete = () => { invalidateCache(storeName); resolve(req.result); };
    tx.onerror    = () => reject(tx.error);
    tx.onabort    = () => reject(tx.error);
  }));
}

function dbDelete(storeName, id) {
  return openDB().then(db => new Promise((resolve, reject) => {
    const tx    = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(id);
    tx.oncomplete = () => { invalidateCache(storeName); resolve(); };
    tx.onerror    = () => reject(tx.error);
    tx.onabort    = () => reject(tx.error);
  }));
}

function dbClear(storeName) {
  return openDB().then(db => new Promise((resolve, reject) => {
    const tx    = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).clear();
    tx.oncomplete = () => { invalidateCache(storeName); resolve(); };
    tx.onerror    = () => reject(tx.error);
    tx.onabort    = () => reject(tx.error);
  }));
}

// Remove undefined / NaN so IndexedDB + Firestore never choke
function cleanItem(obj) {
  return JSON.parse(JSON.stringify(obj, (k, v) =>
    (typeof v === 'number' && !isFinite(v)) ? 0 : v));
}

/**
 * Apply several writes ATOMICALLY (all or nothing).
 * ops: [{ store, put: item } | { store, del: id }]
 * Items are stamped with id / createdAt / updatedAt.
 * Deletes leave a tombstone so other devices delete too.
 * Cloud sync is triggered after the local commit.
 */
async function applyOps(ops) {
  if (!ops || !ops.length) return [];
  const db  = await openDB();
  const now = Date.now();
  const stores = [...new Set(ops.map(o => o.store).concat('tombstones'))];
  const syncJobs = [];

  await new Promise((resolve, reject) => {
    const t = db.transaction(stores, 'readwrite');
    ops.forEach(o => {
      if (o.put) {
        const it = o.put;
        if (!it.id)        it.id        = generateId();
        if (!it.createdAt) it.createdAt = now;
        it.updatedAt = now;
        t.objectStore(o.store).put(cleanItem(it));
        t.objectStore('tombstones').delete(o.store + ':' + it.id);
        syncJobs.push(() => typeof syncItem === 'function' && syncItem(o.store, it));
      } else if (o.del !== undefined) {
        t.objectStore(o.store).delete(o.del);
        t.objectStore('tombstones').put({
          id: o.store + ':' + o.del, store: o.store, itemId: o.del, deletedAt: now
        });
        syncJobs.push(() => typeof deleteSyncItem === 'function' && deleteSyncItem(o.store, o.del, now));
      }
    });
    t.oncomplete = resolve;
    t.onerror    = () => reject(t.error);
    t.onabort    = () => reject(t.error || new Error('Transaction aborted'));
  });

  new Set(ops.map(o => o.store)).forEach(invalidateCache);
  syncJobs.forEach(j => { try { j(); } catch (e) { console.warn('sync enqueue failed', e); } });
  return ops.map(o => o.put || null);
}

async function saveGeneric(store, item) {
  await applyOps([{ store, put: item }]);
  return item;
}
async function deleteGeneric(store, id) {
  await applyOps([{ store, del: id }]);
}

// ============================================
// ACCOUNTS
// ============================================

async function getAllAccounts() {
  if (!_cache.accounts) {
    const gen = _cacheGen;
    const a = await dbGetAll('accounts');
    a.sort((x, y) => {
      const oa = x.order !== undefined ? x.order : 999;
      const ob = y.order !== undefined ? y.order : 999;
      if (oa !== ob) return oa - ob;
      return (x.createdAt || 0) - (y.createdAt || 0);
    });
    if (gen !== _cacheGen) return a;            // something changed while we were reading: don't cache
    _cache.accounts = a;
  }
  return _cache.accounts.slice();
}

async function getAccount(id) {
  const all = await getAllAccounts();
  return all.find(a => a.id === id);
}

function saveAccount(account)  { return saveGeneric('accounts', account); }
function deleteAccount(id)     { return deleteGeneric('accounts', id); }

async function countAccountTransactions(accountId) {
  const txs = await getAllTransactions();
  return txs.filter(t =>
    t.accountId === accountId || t.fromAccountId === accountId || t.toAccountId === accountId
  ).length;
}

// ============================================
// TRANSACTIONS
// ============================================

async function getAllTransactions() {
  if (!_cache.transactions) {
    const gen = _cacheGen;
    const txs = await dbGetAll('transactions');
    txs.sort((a, b) => (toTime(b.date) - toTime(a.date)) || ((b.createdAt || 0) - (a.createdAt || 0)));
    if (gen !== _cacheGen) return txs;          // stale read: hand it back but don't cache it
    _cache.transactions = txs;
  }
  return _cache.transactions.slice();
}

async function getTransaction(id) {
  const all = await getAllTransactions();
  return all.find(t => t.id === id);
}

function saveTransaction(tx)   { return saveGeneric('transactions', tx); }
function deleteTransaction(id) { return deleteGeneric('transactions', id); }

function getTransactionsByAccount(accountId) {
  return getAllTransactions().then(txs =>
    txs.filter(tx =>
      tx.accountId === accountId || tx.fromAccountId === accountId || tx.toAccountId === accountId
    )
  );
}

// ============================================
// BALANCE MATHS
//
// The ONLY place that decides how a transaction
// moves money. Returns [[accountId, delta], ...]
//   income    +amount  → accountId
//   expense   -amount  → accountId (includes pay-later settlements & transfer fees)
//   transfer  -amount from / +amount to
//   loan      direction 'out' = money leaves accountId (you lent / repaid)
//             direction 'in'  = money enters accountId (you borrowed / got repaid)
//   paylater  nothing (only its settlement expense moves money)
// ============================================
function txEffects(tx) {
  const amt = parseAmount(tx.amount);
  switch (tx.type) {
    case 'income':   return tx.accountId ? [[tx.accountId,  amt]] : [];
    case 'expense':  return tx.accountId ? [[tx.accountId, -amt]] : [];
    case 'transfer': {
      const e = [];
      if (tx.fromAccountId) e.push([tx.fromAccountId, -amt]);
      if (tx.toAccountId)   e.push([tx.toAccountId,    amt]);
      return e;
    }
    case 'loan':
      if (!tx.accountId) return [];
      return [[tx.accountId, tx.direction === 'in' ? amt : -amt]];
    default: return [];
  }
}

async function getBalancesMap() {
  if (_cache.balances) return _cache.balances;
  const gen = _cacheGen;
  const [accounts, txs] = await Promise.all([getAllAccounts(), getAllTransactions()]);
  const m = Object.create(null);                // no inherited keys, so an id like "constructor" can't confuse `in`
  accounts.forEach(a => { m[a.id] = parseAmount(a.startingBalance); });
  txs.forEach(tx => txEffects(tx).forEach(([id, d]) => { if (id in m) m[id] += d; }));
  Object.keys(m).forEach(k => { m[k] = round2(m[k]); });
  if (gen === _cacheGen) _cache.balances = m;
  return m;
}

async function calculateAccountBalance(accountId) {
  const m = await getBalancesMap();
  return m[accountId] || 0;
}

async function getAllAccountsWithBalances() {
  const [accounts, m] = await Promise.all([getAllAccounts(), getBalancesMap()]);
  return accounts.map(a => ({ ...a, balance: m[a.id] || 0 }));
}

async function getTotalBalance() {
  const accounts   = await getAllAccountsWithBalances();
  const excluded   = getExcludedAccountIds();
  const savingsIds = getSavingsAccountIds();
  return round2(accounts
    .filter(a => !a.archived && !excluded.includes(a.id) && !savingsIds.includes(a.id))
    .reduce((s, a) => s + a.balance, 0));
}

async function getTotalSavingsBalance() {
  const accounts   = await getAllAccountsWithBalances();
  const savingsIds = getSavingsAccountIds();
  return round2(accounts
    .filter(a => !a.archived && savingsIds.includes(a.id))
    .reduce((s, a) => s + a.balance, 0));
}

// Running balance after each transaction, for one account
async function getRunningBalances(accountId) {
  const account = await getAccount(accountId);
  if (!account) return {};
  const allTx = await getAllTransactions();
  const accTx = allTx
    .filter(tx => txEffects(tx).some(([id]) => id === accountId))
    .sort((a, b) => (toTime(a.date) - toTime(b.date)) || ((a.createdAt || 0) - (b.createdAt || 0)));

  let running = parseAmount(account.startingBalance);
  const balances = {};
  accTx.forEach(tx => {
    txEffects(tx).forEach(([id, d]) => { if (id === accountId) running += d; });
    balances[tx.id] = round2(running);
  });
  return balances;
}

// ============================================
// PAY LATER
// ============================================

function getPendingPayLater() {
  return getAllTransactions().then(txs =>
    txs.filter(tx => tx.type === 'paylater' && tx.status === 'pending')
  );
}

// ids being settled right now (a fast double-tap can't pay the same item twice)
const _settling = new Set();

/**
 * Settle a pay-later item atomically:
 * marks it paid AND creates the settlement expense in one commit.
 * Refuses if it's already paid (no double payment on double-tap).
 */
async function settlePayLater(plId, { accountId, amount, date, note }) {
  if (_settling.has(plId)) throw new Error('Already paid');
  _settling.add(plId);
  try {
    const cached = await getTransaction(plId);
    if (!cached || cached.type !== 'paylater') throw new Error('Pay-later item not found');
    if (cached.status !== 'pending')           throw new Error('Already paid');
    const paid = round2(parseAmount(amount));
    if (!(paid > 0)) throw new Error('Enter a valid amount');
    if (!accountId)  throw new Error('Choose an account');
    if (!(await getAccount(accountId))) throw new Error('That account no longer exists');

    const when = date || nowISO();
    // work on a COPY: the cached object must not change until the write succeeds
    const pl = { ...cached, status: 'paid', paidAt: when, paidAmount: paid,
                 paidAccountId: accountId, paidNote: note || '' };

    const settlement = {
      id:           generateId(),
      type:         'expense',
      amount:       paid,
      accountId,
      category:     pl.category,
      description:  pl.description,
      vendor:       pl.vendor,
      date:         when,
      note:         note || ('Pay later settled' + (pl.vendor ? ' — ' + pl.vendor : '')),
      payLaterRef:  pl.id,
      necessity:    pl.necessity
    };
    await applyOps([{ store: 'transactions', put: pl }, { store: 'transactions', put: settlement }]);
    return settlement;
  } finally {
    _settling.delete(plId);
  }
}

/** Settle many pay-later items in ONE atomic commit. Skips any already paid. */
async function settlePayLaterMany(ids, { accountId, date, note }) {
  if (!accountId) throw new Error('Choose an account');
  if (!(await getAccount(accountId))) throw new Error('That account no longer exists');
  // each id once, and not while another settle is already running for it
  const want = [...new Set(ids)].filter(id => !_settling.has(id));
  want.forEach(id => _settling.add(id));
  try {
    const all  = await getAllTransactions();
    const byId = new Map(all.map(t => [t.id, t]));
    const when = date || nowISO();
    const ops  = [];
    let n = 0;
    want.forEach(id => {
      const pl = byId.get(id);
      if (!pl || pl.type !== 'paylater' || pl.status !== 'pending') return;
      const amt = round2(parseAmount(pl.amount));
      ops.push({ store: 'transactions', put: { ...pl, status: 'paid', paidAt: when,
        paidAmount: amt, paidAccountId: accountId, paidNote: note || '' } });
      ops.push({ store: 'transactions', put: {
        id: generateId(), type: 'expense', amount: amt, accountId, category: pl.category,
        description: pl.description, vendor: pl.vendor, date: when,
        note: note || 'Bulk payment', payLaterRef: pl.id, necessity: pl.necessity } });
      n++;
    });
    if (ops.length) await applyOps(ops);
    return n;
  } finally {
    want.forEach(id => _settling.delete(id));
  }
}

// ============================================
// CASCADE DELETE (+ undo snapshot)
// Keeps linked records consistent:
//  • settlement expense  → un-pays its pay-later item
//  • paid pay-later      → removes its settlement expense
//  • transfer            → removes its fee expense
//  • fee expense         → zeroes the transfer's fee
//  • loan repayment      → restores the debt's remaining
//  • loan principal      → removes the whole debt + its loan entries
// Returns a snapshot usable with restoreSnapshot().
// ============================================
async function deleteTransactionCascade(id) {
  const all = await getAllTransactions();
  const tx  = all.find(t => t.id === id);
  if (!tx) return null;

  const del = new Map();      // id → item to delete (transactions)
  const mod = [];             // {store, before, after}
  const delDebts = [];
  del.set(tx.id, tx);

  if (tx.type === 'expense' && tx.payLaterRef) {
    const pl = all.find(t => t.id === tx.payLaterRef);
    if (pl && pl.status === 'paid') {
      const after = { ...pl, status: 'pending' };
      delete after.paidAt; delete after.paidAmount; delete after.paidAccountId; delete after.paidNote;
      mod.push({ store: 'transactions', before: pl, after });
    }
  }
  if (tx.type === 'paylater') {
    all.filter(t => t.payLaterRef === tx.id).forEach(t => del.set(t.id, t));
  }
  // fees attached to this entry go with it …
  all.filter(t => t.transferRef === tx.id || t.feeRef === tx.id).forEach(t => del.set(t.id, t));
  // … and deleting a fee on its own zeroes the fee on its parent
  if (tx.type === 'expense' && (tx.transferRef || tx.feeRef)) {
    const parent = all.find(t => t.id === (tx.transferRef || tx.feeRef));
    if (parent) {
      const after = { ...parent, fee: 0 };
      if (after.feeRef === tx.id) delete after.feeRef;      // no link left pointing at a deleted fee
      mod.push({ store: 'transactions', before: parent, after });
    }
  }
  if (tx.type === 'loan' && tx.debtId) {
    const debt = await dbGet('debts', tx.debtId);
    if (debt) {
      if (tx.loanRole === 'repayment') {
        const cap = parseAmount(debt.amount);
        const rem = round2(parseAmount(debt.remaining) + parseAmount(tx.amount));
        mod.push({ store: 'debts', before: debt,
          after: { ...debt, remaining: cap > 0 ? Math.min(rem, cap) : rem, status: 'pending' } });
      } else {
        // principal → whole debt goes
        all.filter(t => t.debtId === debt.id).forEach(t => del.set(t.id, t));
        delDebts.push(debt);
      }
    }
  }

  const ops = [];
  mod.forEach(m => ops.push({ store: m.store, put: { ...m.after } }));
  del.forEach(t => ops.push({ store: 'transactions', del: t.id }));
  delDebts.forEach(d => ops.push({ store: 'debts', del: d.id }));
  await applyOps(ops);

  return {
    deleted:  [...del.values()].map(t => ({ store: 'transactions', item: t }))
                .concat(delDebts.map(d => ({ store: 'debts', item: d }))),
    modified: mod.map(m => ({ store: m.store, item: m.before })),
    count:    del.size
  };
}

async function restoreSnapshot(snap) {
  if (!snap) return;
  const ops = [];
  snap.modified.forEach(m => ops.push({ store: m.store, put: { ...m.item } }));
  snap.deleted.forEach(d => ops.push({ store: d.store, put: { ...d.item } }));
  await applyOps(ops);
}

// ============================================
// BUDGETS / GOALS / DEBTS / RECURRING
// ============================================

function getAllBudgets()  { return dbGetAll('budgets'); }
function saveBudget(b)    { return saveGeneric('budgets', b); }
function deleteBudget(id) { return deleteGeneric('budgets', id); }
function getCurrentMonthBudgets(year, month) {
  return getAllBudgets().then(bs => bs.filter(b => b.year === year && b.month === month));
}

function getAllGoals()    { return dbGetAll('goals').then(g => g.sort((a, b) => (a.createdAt||0) - (b.createdAt||0))); }
function saveGoal(g)      { return saveGeneric('goals', g); }
function deleteGoal(id)   { return deleteGeneric('goals', id); }

function getAllDebts()    { return dbGetAll('debts').then(d => d.sort((a, b) => (a.createdAt||0) - (b.createdAt||0))); }
function saveDebt(d)      { return saveGeneric('debts', d); }
function deleteDebt(id)   { return deleteGeneric('debts', id); }

function getAllRecurring()  { return dbGetAll('recurring'); }
function saveRecurring(r)   { return saveGeneric('recurring', r); }
function deleteRecurring(id){ return deleteGeneric('recurring', id); }

async function seedDefaultAccounts() { return; }

// ============================================
// BACKUP & RESTORE
// ============================================

const BACKUP_VERSION = 2;                 // new optional fields are additive, so no bump needed
const VALID_ACCOUNT_TYPES = ['momo', 'bank', 'cash', 'savings', 'other'];
const MAX_LOGO_CHARS = 150000;

async function exportAllData() {
  const [accounts, transactions, budgets, goals, debts, recurring] = await Promise.all([
    getAllAccounts(), getAllTransactions(), getAllBudgets(),
    getAllGoals(), getAllDebts(), getAllRecurring()
  ]);
  return {
    version:     BACKUP_VERSION,
    exportedAt:  new Date().toISOString(),
    appName:     'My Ledger',
    // whitelisted: no PIN (even a legacy plain-text one) and no device-only keys
    settings:    sanitizeSettings(getSettings()),
    expenseCategories: getExpenseCategories(),
    incomeCategories:  getIncomeCategories(),
    vendors:            getVendorPresets(),
    savingsAccountIds:  getSavingsAccountIds(),
    excludedAccountIds: getExcludedAccountIds(),
    categoryUsage:      getCategoryUsage(),
    accounts, transactions, budgets, goals, debts, recurring
  };
}

const VALID_TX_TYPES = ['income','expense','transfer','paylater','loan'];

function backupIdOk(v) {
  return typeof v === 'string' && v.length > 0 && v.length < 80 && /^[\w.:-]+$/.test(v);
}

// Category lists from a backup: only well-formed entries survive.
// Returns null when nothing usable is left (so the current list is kept).
function cleanCategoryList(list) {
  if (!Array.isArray(list)) return null;
  const seen = new Set(), out = [];
  list.forEach(c => {
    if (!c || typeof c !== 'object' || !backupIdOk(c.id) || seen.has(c.id)) return;
    const label = typeof c.label === 'string' ? c.label.trim().slice(0, 40) : '';
    if (!label) return;
    seen.add(c.id);
    const item = {};
    // keep any other plain values, drop anything nested
    Object.keys(c).forEach(k => {
      const v = c[k];
      if (typeof v === 'number' || typeof v === 'boolean' || (typeof v === 'string' && v.length <= 100)) item[k] = v;
    });
    item.id    = c.id;
    item.label = label;
    item.icon  = (typeof c.icon === 'string' && c.icon && c.icon.length <= 60) ? c.icon : '📦';
    out.push(item);
  });
  return out.length ? out : null;
}

function cleanVendorList(list) {
  if (!Array.isArray(list)) return null;
  const seen = new Set(), out = [];
  list.forEach(v => {
    if (!v || typeof v !== 'object' || !backupIdOk(v.id) || seen.has(v.id)) return;
    const label = typeof v.label === 'string' ? v.label.trim().slice(0, 40) : '';
    if (!label) return;
    seen.add(v.id);
    out.push({ id: v.id, label,
      useCount: Math.max(0, Math.floor(parseAmount(v.useCount))),
      lastUsed: Math.max(0, parseAmount(v.lastUsed)) });
  });
  return out;
}

function cleanUsageMap(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const out = {};
  Object.keys(obj).forEach(k => {
    const n = Math.floor(parseAmount(obj[k]));
    if (backupIdOk(k) && n > 0) out[k] = n;
  });
  return out;
}

// Validate + normalise a backup. Throws with a readable message.
function validateBackup(data) {
  if (!data || typeof data !== 'object' || data.appName !== 'My Ledger')
    throw new Error('This is not a My Ledger backup file');
  if (data.version !== undefined && Number(data.version) > BACKUP_VERSION)
    throw new Error('This backup was made by a newer version of My Ledger. Update the app and try again.');
  const out = { settings: null };
  const idOk = backupIdOk;

  SYNC_STORES.forEach(store => {
    const arr = data[store];
    if (arr === undefined) { out[store] = []; return; }
    if (!Array.isArray(arr)) throw new Error(`"${store}" is not a list`);
    const seen = new Set();
    out[store] = arr.map((raw, i) => {
      if (!raw || typeof raw !== 'object') throw new Error(`${store}[${i}] is not an object`);
      if (!idOk(raw.id)) throw new Error(`${store}[${i}] has an invalid id`);
      if (seen.has(raw.id)) throw new Error(`${store}: duplicate id ${raw.id}`);
      seen.add(raw.id);
      const it = { ...raw };
      if (store === 'transactions') {
        if (!VALID_TX_TYPES.includes(it.type)) throw new Error(`transactions[${i}] has unknown type "${it.type}"`);
        it.amount = parseAmount(it.amount);
        if (it.fee !== undefined) it.fee = parseAmount(it.fee);
        if (isNaN(toTime(it.date))) throw new Error(`transactions[${i}] has an invalid date`);
      }
      if (store === 'accounts') {
        it.startingBalance = round2(parseAmount(it.startingBalance));
        if (typeof it.type !== 'string' || !VALID_ACCOUNT_TYPES.includes(it.type)) it.type = 'other';
        // an uploaded logo must be a real small image data-URL, otherwise it is dropped
        if (it.logo !== undefined &&
            !(typeof it.logo === 'string' && it.logo.length <= MAX_LOGO_CHARS &&
              typeof LOGO_DATA_RE !== 'undefined' && LOGO_DATA_RE.test(it.logo))) {
          delete it.logo;
        }
      }
      if (store === 'debts') {
        it.amount = round2(Math.max(0, parseAmount(it.amount)));
        // a missing "remaining" means nothing has been repaid yet (NOT zero)
        const hasRem = it.remaining !== undefined && it.remaining !== null && it.remaining !== '';
        it.remaining = hasRem ? round2(clamp(parseAmount(it.remaining), 0, it.amount)) : it.amount;
      }
      if (store === 'goals') { it.target = parseAmount(it.target); it.current = parseAmount(it.current); }
      if (store === 'budgets') it.amount = parseAmount(it.amount);
      return it;
    });
  });
  if (data.settings && typeof data.settings === 'object') out.settings = data.settings;
  out.expenseCategories = cleanCategoryList(data.expenseCategories);
  out.incomeCategories  = cleanCategoryList(data.incomeCategories);

  // optional fields (older backups don't have them → null → current values are kept)
  const accIds = new Set(out.accounts.map(a => a.id));
  const idList = v => Array.isArray(v) ? [...new Set(v.filter(x => idOk(x) && accIds.has(x)))] : null;
  out.vendors            = cleanVendorList(data.vendors);
  out.savingsAccountIds  = idList(data.savingsAccountIds);
  out.excludedAccountIds = idList(data.excludedAccountIds);
  out.categoryUsage      = cleanUsageMap(data.categoryUsage);
  return out;
}

// Atomic restore: validate first, then ONE transaction. Nothing is
// touched if the file is bad. Cloud follows via tombstones/puts.
async function importAllData(data) {
  const clean = validateBackup(data);       // throws before anything changes
  const ops = [];
  for (const store of SYNC_STORES) {
    const existing = await dbGetAll(store);
    const keep = new Set(clean[store].map(i => i.id));
    existing.forEach(e => { if (!keep.has(e.id)) ops.push({ store, del: e.id }); });
    clean[store].forEach(it => ops.push({ store, put: it }));
  }
  await applyOps(ops);

  if (clean.settings) {
    // device-only keys (PIN on/off, onboarding, auto-lock…) belong to THIS device: keep them
    const cur = getSettings(), keepLocal = {};
    DEVICE_ONLY_SETTINGS.forEach(k => { if (cur[k] !== undefined) keepLocal[k] = cur[k]; });
    saveSettings({ ...sanitizeSettings(clean.settings), ...keepLocal });
  }
  if (clean.expenseCategories) saveExpenseCategories(clean.expenseCategories);
  if (clean.incomeCategories)  saveIncomeCategories(clean.incomeCategories);
  if (clean.vendors && clean.vendors.length) saveVendorPresets(clean.vendors);
  if (clean.savingsAccountIds)  setSavingsAccountIds(clean.savingsAccountIds);
  if (clean.excludedAccountIds) setExcludedAccountIds(clean.excludedAccountIds);
  if (clean.categoryUsage) localStorage.setItem('ml_cat_usage', JSON.stringify(clean.categoryUsage));
  invalidateCache();
  if (typeof triggerSettingsSync === 'function') triggerSettingsSync();   // push the restored preferences
}

async function clearAllData() {
  const ops = [];
  for (const store of SYNC_STORES) {
    (await dbGetAll(store)).forEach(e => ops.push({ store, del: e.id }));
  }
  await applyOps(ops);       // tombstones make other devices + cloud clear too
  ['ml_settings','ml_balance_vis','ml_savings_accounts','ml_excluded_accounts',
   'ml_expense_cats','ml_income_cats','ml_vendors','ml_cat_usage','ml_pin','ml_smart_model']
    .forEach(k => localStorage.removeItem(k));
  saveSettings({});          // also empties the in-memory settings cache (it was left stale before)
  invalidateCache();
  if (typeof triggerSettingsSync === 'function') triggerSettingsSync();   // push the emptied prefs
}