/* ============================================
   MY LEDGER — FIREBASE SYNC (Google Auth) v3
   Rules:
   • Deletes travel as tombstones (nothing resurrects).
     Live listeners NEVER delete local data because a
     cloud document vanished (that is how a "wipe" on one
     device used to wipe the others). Only tombstones delete.
   • We always PULL before we PUSH, and only push
     items that are newer than the cloud copy.
   • If a pull fails we do NOT push (no stale overwrite).
   • Our own writes are ignored by the listeners.
   • Preferences carry the time of the last real edit, so
     merely opening the app never overwrites newer prefs.
   ============================================ */


'use strict';


const FIREBASE_CONFIG = {
  apiKey:            "AIzaSyDnqPIAoW-YMJ4GnC_frfph2TS3_gGUJ7c",
  authDomain:        "my-ledger-155c1.firebaseapp.com",
  projectId:         "my-ledger-155c1",
  storageBucket:     "my-ledger-155c1.firebasestorage.app",
  messagingSenderId: "888515315103",
  appId:             "1:888515315103:web:63fc8ce3a808b4ad77e9aa"
};


const FIREBASE_SCRIPTS = [
  'https://www.gstatic.com/firebasejs/9.23.0/firebase-app-compat.js',
  'https://www.gstatic.com/firebasejs/9.23.0/firebase-auth-compat.js',
  'https://www.gstatic.com/firebasejs/9.23.0/firebase-firestore-compat.js'
];


// A deletion record is kept for 90 days. A device that stays offline longer than
// that can bring a deleted item back (known trade-off; also depends on device clocks).
const TOMBSTONE_MAX_AGE = 90 * 86400000;
const FIREBASE_LOAD_TIMEOUT = 8000;
const SYNC_TIMEOUT = 40000;
const BATCH_JOBS = 200;                    // a job is at most 2 writes; Firestore allows 500 per batch
const _ID_RE = /^[\w.:-]{1,80}$/;


let _firebaseApp   = null;
let _firestore     = null;
let _auth          = null;
let _currentUser   = null;
let _syncReady     = false;
let _unsubscribers = [];
let _prefsUnsub    = null;
let _syncRunning   = false;
let _prefsPulled   = false;
let _loginWired    = false;
let _handledUid    = null;
let _cloudIndex    = {};            // store → Map(id → updatedAt) from the last pull
let _cloudTombs    = new Map();     // "store:id" → tombstone (cloud side)
let _shadowedRefs  = [];            // cloud docs a cloud tombstone says are deleted
let _cloudPrefsTs  = 0;             // updatedAt of the cloud preferences we last saw
let _runId         = 0;             // bumped to cancel a sync that is still running
let _loadAbandoned = false;
let _awaitingAccountConfirm = false;
const _writeQueue  = new Map();     // "store:id" → job
let _flushTimer    = null;


// ---------- helpers ----------
function withTimeout(promise, ms, msg = 'timeout') {
  let t;
  return Promise.race([
    promise,
    new Promise((_, rej) => { t = setTimeout(() => rej(new Error(msg)), ms); })
  ]).finally(() => clearTimeout(t));
}


function userCol(name) {
  return _firestore.collection('users').doc(_currentUser.uid).collection(name);
}


function canSync() { return !!(_syncReady && _currentUser && _firestore); }


function loadScript(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing && existing.dataset.loaded === '1') { resolve(); return; }
    if (existing) existing.remove();                 // a failed earlier attempt
    const s   = document.createElement('script');
    s.src     = src;
    s.crossOrigin = 'anonymous';                     // lets the service worker cache it for offline use
    s.onload  = () => { s.dataset.loaded = '1'; resolve(); };
    s.onerror = () => { s.remove(); reject(new Error('Failed to load ' + src)); };
    document.head.appendChild(s);
  });
}


async function loadFirebase() {
  try {
    for (const src of FIREBASE_SCRIPTS) await loadScript(src);
    if (_loadAbandoned) return false;                // start-up already gave up waiting
    _firebaseApp = firebase.apps.length ? firebase.app() : firebase.initializeApp(FIREBASE_CONFIG);
    _auth      = firebase.auth();
    _firestore = firebase.firestore();
    try { _firestore.settings({ ignoreUndefinedProperties: true, merge: true }); } catch {}
    await _firestore.enablePersistence({ synchronizeTabs: true }).catch(() => {});
    return true;
  } catch (err) {
    console.error('Firebase load error:', err);
    return false;
  }
}


// ---------- start-up ----------
async function initSync() {
  setSyncStatus('pending');


  let loaded = false;
  try {
    loaded = await withTimeout(loadFirebase(), FIREBASE_LOAD_TIMEOUT, 'Firebase load timeout');
  } catch (e) {
    console.warn('Firebase not available:', e && e.message);
  }
  if (!loaded) {
    _loadAbandoned = true;
    setSyncStatus('offline');
    await launchMainApp();
    return;
  }


  wireLoginButtons();
  try { await _auth.getRedirectResult(); } catch (e) { console.warn('redirect result', e); }


  _auth.onAuthStateChanged(async (user) => {
    try {
      if (user) {
        if (_handledUid === user.uid) return;       // one run per sign-in
        _handledUid  = user.uid;
        _currentUser = user;
        setSetting('syncSkipped', false);
        // Signed in before with a DIFFERENT account? Don't upload until the user agrees.
        const prevUid = localStorage.getItem('ml_sync_uid');
        _awaitingAccountConfirm = !!(prevUid && prevUid !== user.uid);
        _syncReady = !_awaitingAccountConfirm;
        await onSignedIn(user);
      } else {
        _runId++;                                   // cancel any sync still running
        _handledUid = null; _currentUser = null; _syncReady = false; _prefsPulled = false;
        _awaitingAccountConfirm = false;
        _cloudIndex = {}; _cloudTombs = new Map(); _shadowedRefs = []; _cloudPrefsTs = 0;
        stopRealtimeListeners();
        if (getSetting('syncSkipped', false)) {
          setSyncStatus('offline');
          await launchMainApp();
          return;
        }
        showSyncLoginScreen();
      }
    } catch (e) {
      console.error('Auth state handler failed:', e);
      try { if (typeof appInitialized !== 'undefined' && !appInitialized) await launchMainApp(); } catch {}
    }
  });
}


function wireLoginButtons() {
  if (_loginWired) return;
  _loginWired = true;


  el('google-signin-btn')?.addEventListener('click', withBusy('google-signin-btn', signInWithGoogle));


  el('sync-skip-btn')?.addEventListener('click', async () => {
    setSetting('syncSkipped', true);
    setSyncStatus('offline');
    hideSyncLoginScreen();
    await launchMainApp();
  });
}


async function signInWithGoogle() {
  const provider = new firebase.auth.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    setSyncStatus('pending');
    await _auth.signInWithPopup(provider);          // onAuthStateChanged does the rest
    setSetting('syncSkipped', false);
  } catch (err) {
    console.error('Sign-in error:', err);
    setSyncStatus('offline');
    const code = err && err.code;
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      showToast('Sign-in cancelled — try again or tap "Skip for now"', 'warning', 3500);
    } else if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
      showToast('Opening Google sign-in…', 'default', 2000);
      try { await _auth.signInWithRedirect(provider); } catch (e2) { showToast('Could not sign in', 'error'); }
    } else if (code === 'auth/network-request-failed') {
      showToast('No connection — try again, or skip for now', 'warning', 3500);
    } else if (code === 'auth/unauthorized-domain') {
      showToast('Sign-in is not allowed from ' + location.host +
        '. Add it in Firebase Console → Authentication → Settings → Authorized domains.', 'error', 7000);
    } else {
      showToast('Sign-in failed. You can skip and sign in later.', 'error', 3500);
    }
  }
}


async function onSignedIn(user) {
  hideSyncLoginScreen();
  if (typeof appInitialized !== 'undefined' && !appInitialized) {
    await launchMainApp();                          // instant: local data first
  }
  updateSyncAccountUI();
  if (_awaitingAccountConfirm) {
    setSyncStatus('offline');
    askAccountSwitch();
    return;
  }
  runFullSync();                                    // background
}


function askAccountSwitch() {
  const email = (_currentUser && _currentUser.email) || 'this account';
  showConfirm('Use a different Google account?',
    'This device was syncing with another Google account. If you continue, the data on this device ' +
    'is uploaded to ' + email + ' and merged with whatever is already there. ' +
    'To keep the two accounts separate, sign out instead.',
    () => { _awaitingAccountConfirm = false; _syncReady = true; runFullSync(); },
    false, { okLabel: 'Sync with this account' });
}


// ---------- full sync = pull, then push the difference ----------
async function runFullSync({ manual = false } = {}) {
  if (!canSync()) { if (manual) showToast('Not signed in to sync', 'warning'); return false; }
  if (_syncRunning) return false;
  _syncRunning = true;
  const myRun = ++_runId;
  const alive = () => { if (myRun !== _runId) throw new Error('Sync cancelled'); };
  const uid = _currentUser.uid;
  setSyncStatus('pending');
  let ok = false;
  try {
    await withTimeout((async () => {
      await pullSettings(alive);
      alive();
      await pullFromCloud(alive);
      alive();
      await pushToCloud(alive);
    })(), SYNC_TIMEOUT, 'Sync timeout');
    ok = true;
    localStorage.setItem('ml_sync_uid', uid);
    setSyncStatus('ok');
    setSetting('lastSynced', new Date().toISOString());
    updateLastSyncedLabel();
  } catch (err) {
    _runId++;                              // a run that timed out stops at its next checkpoint
    console.warn('Sync deferred:', err && err.message ? err.message : err);
    setSyncStatus('offline');
  } finally {
    _syncRunning = false;
  }
  // Listeners are safe either way (Firestore replays when back online)
  startRealtimeListeners();
  startPreferencesListener();
  if (ok && typeof refreshAll === 'function') refreshAll();
  return ok;
}


// ---------- validation of anything arriving from the cloud ----------
function isValidDateStr(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(s)) return false;
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}


function isSafeLogo(v) {
  if (typeof v !== 'string') return false;
  const max = (typeof MAX_LOGO_CHARS !== 'undefined') ? MAX_LOGO_CHARS : 150000;
  if (v.length > max) return false;
  const re = (typeof LOGO_DATA_RE !== 'undefined') ? LOGO_DATA_RE : /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;
  return re.test(v);
}


function sanitizeCloudItem(store, docId, data) {
  if (!data || typeof data !== 'object') return null;
  if (!_ID_RE.test(docId)) return null;
  const it = { ...data, id: docId };
  it.updatedAt = Number(it.updatedAt) || 0;
  if (store === 'transactions') {
    if (typeof VALID_TX_TYPES !== 'undefined' && !VALID_TX_TYPES.includes(it.type)) return null;
    if (!isValidDateStr(it.date)) { console.warn('Skipped a cloud transaction with a bad date:', docId); return null; }
    it.amount = parseAmount(it.amount);
    if (it.fee !== undefined) it.fee = parseAmount(it.fee);
  }
  if (store === 'accounts') {
    it.startingBalance = parseAmount(it.startingBalance);
    if (it.logo !== undefined && !isSafeLogo(it.logo)) delete it.logo;
  }
  if (store === 'debts') {
    it.amount = parseAmount(it.amount);
    // a missing "remaining" means the whole amount is still outstanding
    const blank = it.remaining === undefined || it.remaining === null || it.remaining === '';
    it.remaining = blank ? it.amount : Math.min(Math.max(parseAmount(it.remaining), 0), it.amount);
  }
  if (store === 'goals')  { it.target = parseAmount(it.target); it.current = parseAmount(it.current); }
  if (store === 'budgets') it.amount = parseAmount(it.amount);
  return it;
}


// ---------- PULL ----------
async function pullFromCloud(alive = () => {}) {
  if (!canSync()) return;
  const localTombs = new Map((await dbGetAll('tombstones')).map(t => [t.id, t]));
  const now = Date.now();
  _shadowedRefs = [];


  // cloud tombstones first
  const tSnap = await userCol('tombstones').get({ source: 'server' });
  const cloudTombs = new Map();
  for (const d of tSnap.docs) {
    const t = d.data();
    if (!t || !t.store || !t.itemId) continue;
    if (now - (t.deletedAt || 0) > TOMBSTONE_MAX_AGE) { d.ref.delete().catch(() => {}); continue; }
    cloudTombs.set(d.id, t);
  }
  _cloudTombs = cloudTombs;


  for (const store of SYNC_STORES) {
    alive();
    const snap = await userCol(store).get({ source: 'server' });
    const index = new Map();
    const local = new Map((await dbGetAll(store)).map(i => [i.id, i]));


    for (const d of snap.docs) {
      alive();
      const item = sanitizeCloudItem(store, d.id, d.data());
      if (!item) continue;
      index.set(item.id, item.updatedAt);
      const key  = store + ':' + item.id;
      const tomb = cloudTombs.get(key) || localTombs.get(key);
      if (tomb && tomb.deletedAt >= item.updatedAt) {                // deleted → stays deleted
        if (cloudTombs.has(key)) _shadowedRefs.push(d.ref);          // and the stale cloud copy goes too
        continue;
      }
      const mine = local.get(item.id);
      if (!mine || item.updatedAt > (mine.updatedAt || 0)) await dbPut(store, item);
    }
    _cloudIndex[store] = index;


    // apply remote deletions
    for (const [key, t] of cloudTombs) {
      if (t.store !== store) continue;
      const mine = local.get(t.itemId);
      if (mine && (mine.updatedAt || 0) <= t.deletedAt) await dbDelete(store, t.itemId);
    }
  }
}


// ---------- PUSH (difference only) ----------
async function commitBatches(ops, alive) {
  for (let i = 0; i < ops.length; i += BATCH_JOBS) {
    if (alive) alive();
    const batch = _firestore.batch();
    ops.slice(i, i + BATCH_JOBS).forEach(fn => fn(batch));
    await batch.commit();
  }
}


async function pushToCloud(alive = () => {}) {
  if (!canSync()) return;
  const ops = [];
  const localTombs = await dbGetAll('tombstones');
  const tombKeys = new Map(localTombs.map(t => [t.id, t]));


  for (const store of SYNC_STORES) {
    alive();
    const index = _cloudIndex[store] || new Map();
    const items = await dbGetAll(store);
    for (const it of items) {
      const cloudAt = index.get(it.id);
      const tomb = tombKeys.get(store + ':' + it.id);
      if (tomb && tomb.deletedAt >= (it.updatedAt || 0)) continue;
      if (cloudAt === undefined || (it.updatedAt || 0) > cloudAt) {
        const ref = userCol(store).doc(it.id);
        const data = cleanItem(it);
        ops.push(b => b.set(ref, data));
        if (_cloudTombs.has(store + ':' + it.id)) ops.push(b => b.delete(userCol('tombstones').doc(store + ':' + it.id)));
      }
    }
  }


  // cloud copies that a cloud tombstone already says are deleted
  for (const ref of _shadowedRefs) ops.push(b => b.delete(ref));
  _shadowedRefs = [];


  // local deletions the cloud hasn't seen yet
  for (const t of localTombs) {
    const idx = _cloudIndex[t.store];
    const cloudAt = idx ? idx.get(t.itemId) : undefined;
    if (cloudAt !== undefined && cloudAt <= t.deletedAt) {
      ops.push(b => b.delete(userCol(t.store).doc(t.itemId)));
    }
    if (!_cloudTombs.has(t.id)) {
      const data = { store: t.store, itemId: t.itemId, deletedAt: t.deletedAt };
      ops.push(b => b.set(userCol('tombstones').doc(t.id), data));
    }
    if (Date.now() - t.deletedAt > TOMBSTONE_MAX_AGE) dbDelete('tombstones', t.id).catch(() => {});
  }


  if (ops.length) await commitBatches(ops, alive);
  alive();
  await syncSettings({ stamp: false });
}


// ---------- queued single-item writes (batched, ordered) ----------
function enqueueWrite(key, job) {
  _writeQueue.set(key, job);
  if (_flushTimer) return;
  _flushTimer = setTimeout(flushWrites, 250);
}


async function flushWrites() {
  _flushTimer = null;
  if (!canSync() || !_writeQueue.size) { _writeQueue.clear(); return; }
  const jobs = [..._writeQueue.values()];
  _writeQueue.clear();
  try {
    await commitBatches(jobs);
    setSyncStatus('ok');
  } catch (err) {
    console.error('Sync write error:', err);
    setSyncStatus('offline');      // pushToCloud will reconcile by updatedAt next time
  }
}


function syncItem(store, item) {
  if (!canSync()) return;
  const data = cleanItem(item);
  enqueueWrite(store + ':' + item.id, b => {
    b.set(userCol(store).doc(item.id), data);
    b.delete(userCol('tombstones').doc(store + ':' + item.id));
  });
}


function deleteSyncItem(store, id, deletedAt = Date.now()) {
  if (!canSync()) return;
  enqueueWrite(store + ':' + id, b => {
    b.delete(userCol(store).doc(id));
    b.set(userCol('tombstones').doc(store + ':' + id), { store, itemId: id, deletedAt });
  });
}


// ---------- LIVE LISTENERS ----------
let _refreshTimer = null;
function scheduleRefresh() {
  if (_refreshTimer) clearTimeout(_refreshTimer);
  _refreshTimer = setTimeout(() => {
    if (typeof appInitialized !== 'undefined' && appInitialized && typeof refreshAll === 'function') refreshAll();
  }, 250);
}


async function isTombstoned(store, id, updatedAt) {
  const key = store + ':' + id;
  let t = _cloudTombs.get(key);
  if (!t) { try { t = await dbGet('tombstones', key); } catch { t = null; } }
  return !!(t && (t.deletedAt || 0) >= updatedAt);
}


function startRealtimeListeners() {
  if (!canSync()) return;
  stopRealtimeListeners();


  SYNC_STORES.forEach(store => {
    const unsub = userCol(store).onSnapshot(async (snap) => {
      let changed = false;
      for (const change of snap.docChanges()) {
        if (change.doc.metadata.hasPendingWrites) continue;          // our own write
        // A vanished document is NOT a deletion (it may be a cloud wipe from another
        // device). Real deletions arrive as tombstones, handled below.
        if (change.type === 'removed') continue;
        const id = change.doc.id;
        const item = sanitizeCloudItem(store, id, change.doc.data());
        if (!item) continue;
        const mine = await dbGet(store, id);
        if (!mine || item.updatedAt > (mine.updatedAt || 0)) {
          if (await isTombstoned(store, id, item.updatedAt)) continue;   // deleted → stays deleted
          await dbPut(store, item); changed = true;
        }
      }
      if (changed) scheduleRefresh();
    }, err => console.warn('listener', store, err && err.code));
    _unsubscribers.push(unsub);
  });


  const tUnsub = userCol('tombstones').onSnapshot(async (snap) => {
    let changed = false;
    for (const change of snap.docChanges()) {
      if (change.type === 'removed') { _cloudTombs.delete(change.doc.id); continue; }
      if (change.doc.metadata.hasPendingWrites) continue;
      const t = change.doc.data();
      if (!t || !SYNC_STORES.includes(t.store) || !t.itemId) continue;
      _cloudTombs.set(change.doc.id, t);
      const mine = await dbGet(t.store, t.itemId);
      if (mine && (mine.updatedAt || 0) <= t.deletedAt) { await dbDelete(t.store, t.itemId); changed = true; }
    }
    if (changed) scheduleRefresh();
  }, () => {});
  _unsubscribers.push(tUnsub);
}


function stopRealtimeListeners() {
  _unsubscribers.forEach(u => { try { u(); } catch {} });
  _unsubscribers = [];
  if (_prefsUnsub) { try { _prefsUnsub(); } catch {} _prefsUnsub = null; }
}


// ---------- PREFERENCES ----------
function sanitizeCategories(arr) {
  if (!Array.isArray(arr)) return null;
  const seen = new Set();
  const out = [];
  for (const c of arr) {
    if (!c || typeof c.id !== 'string' || typeof c.label !== 'string') continue;
    if (c.id.length > 60 || !_ID_RE.test(c.id) || seen.has(c.id)) continue;
    const label = c.label.trim().slice(0, 40);
    if (!label) continue;
    seen.add(c.id);
    out.push({ id: c.id, label, icon: (typeof c.icon === 'string' ? c.icon.slice(0, 64) : '📦') });
  }
  return out.length ? out : null;
}


// A plain JSON object of bounded size, without prototype-pollution keys.
function cleanPlainObject(o, maxChars = 100000) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  let s;
  try { s = JSON.stringify(o); } catch { return null; }
  if (s.length > maxChars) return null;
  return JSON.parse(s, (k, v) => (k === '__proto__' || k === 'constructor' || k === 'prototype') ? undefined : v);
}


// First connect only: keep the cloud list, then add categories that exist only on
// this device. Default categories are skipped (if they're missing in the cloud, they were deleted there).
function mergeCategories(cloudList, localList, defaults) {
  const seen = new Set(cloudList.map(c => c.id));
  const defIds = new Set((defaults || []).map(c => c.id));
  const extra = sanitizeCategories((localList || []).filter(c => c && !seen.has(c.id) && !defIds.has(c.id))) || [];
  return cloudList.concat(extra);
}


function mergeVendors(cloudList, localList) {
  const seen = new Set(cloudList.map(v => v.label.trim().toLowerCase()));
  const defLabels = new Set(((typeof DEFAULT_VENDORS !== 'undefined') ? DEFAULT_VENDORS : []).map(v => String(v.label).trim().toLowerCase()));
  const extra = [];
  for (const v of (localList || [])) {
    if (!v || typeof v.label !== 'string') continue;
    const k = v.label.trim().toLowerCase();
    if (!k || seen.has(k) || defLabels.has(k)) continue;
    seen.add(k);
    extra.push({ id: String(v.id || generateId()).slice(0, 80), label: v.label.slice(0, 60),
                 useCount: Number(v.useCount) || 0, lastUsed: Number(v.lastUsed) || 0 });
  }
  return cloudList.concat(extra);
}


function applyPrefs(prefs, opts) {
  const merge = !!(opts && opts.merge);              // first connect to this account on this device
  const cloudTs = Number(prefs.updatedAt) || 0;
  const localTs = Number(localStorage.getItem('ml_prefs_ts')) || 0;
  const cloudWins = !merge || cloudTs > localTs;


  const local = getSettings();
  const cloudS = sanitizeSettings(prefs.settings) || {};
  saveSettings(cloudWins ? { ...local, ...cloudS } : { ...cloudS, ...local });


  const ex = sanitizeCategories(prefs.expenseCategories);
  const inc = sanitizeCategories(prefs.incomeCategories);
  if (ex) saveExpenseCategories(merge
    ? mergeCategories(ex, getExpenseCategories(), typeof DEFAULT_EXPENSE_CATEGORIES !== 'undefined' ? DEFAULT_EXPENSE_CATEGORIES : [])
    : ex);
  if (inc) saveIncomeCategories(merge
    ? mergeCategories(inc, getIncomeCategories(), typeof DEFAULT_INCOME_CATEGORIES !== 'undefined' ? DEFAULT_INCOME_CATEGORIES : [])
    : inc);


  if (Array.isArray(prefs.vendorPresets) && prefs.vendorPresets.length) {
    const cleaned = prefs.vendorPresets.filter(v => v && typeof v.label === 'string' && v.label.trim())
      .map(v => ({ id: String(v.id || generateId()).slice(0, 80), label: v.label.slice(0, 60),
                   useCount: Number(v.useCount) || 0, lastUsed: Number(v.lastUsed) || 0 }));
    if (cleaned.length) saveVendorPresets(merge ? mergeVendors(cleaned, getVendorPresets()) : cleaned);
  }


  const strArr = a => Array.isArray(a) ? a.filter(x => typeof x === 'string' && x.length <= 80) : null;
  const union = (a, b) => Array.from(new Set([...(a || []), ...(b || [])]));
  const sv = strArr(prefs.savingsAccountIds), exl = strArr(prefs.excludedAccountIds);
  if (sv)  localStorage.setItem('ml_savings_accounts',  JSON.stringify(merge ? union(sv,  getSavingsAccountIds())  : sv));
  if (exl) localStorage.setItem('ml_excluded_accounts', JSON.stringify(merge ? union(exl, getExcludedAccountIds()) : exl));


  const usage = cleanPlainObject(prefs.categoryUsage);
  if (usage) localStorage.setItem('ml_cat_usage', JSON.stringify(merge ? { ...getCategoryUsage(), ...usage } : usage));
  const vis = cleanPlainObject(prefs.balanceVisibility, 20000);
  if (vis) {
    const lv = merge ? getBalanceVisibility() : {};
    localStorage.setItem('ml_balance_vis', JSON.stringify(merge ? (cloudWins ? { ...lv, ...vis } : { ...vis, ...lv }) : vis));
  }


  // After a merge this device holds cloud + local-only data, so mark it newer and it gets pushed.
  localStorage.setItem('ml_prefs_ts', String(merge ? Math.max(Date.now(), cloudTs + 1) : (cloudTs || Date.now())));
  document.documentElement.setAttribute('data-theme', getSetting('theme', 'dark'));
}


async function pullSettings(alive = () => {}) {
  if (!canSync()) return;
  const snap = await userCol('preferences').doc('user_prefs').get({ source: 'server' });
  alive();
  const stored = localStorage.getItem('ml_sync_uid');
  // Devices that synced before 6.1 have no stored uid but do have lastSynced: not a first connect.
  const legacy = !stored && !!getSetting('lastSynced', null);
  const firstConnect = stored !== _currentUser.uid && !legacy;


  _cloudPrefsTs = 0;
  if (snap.exists) {
    const prefs = snap.data();
    _cloudPrefsTs = Number(prefs.updatedAt) || 0;
    const localTs = Number(localStorage.getItem('ml_prefs_ts')) || 0;
    if (firstConnect) applyPrefs(prefs, { merge: true });
    else if (_cloudPrefsTs > localTs) applyPrefs(prefs);
  }
  _prefsPulled = true;            // only now may local prefs be pushed
}


// Called with no argument after a real preference edit (stamps "now" and pushes).
// Called with { stamp: false } by the full sync (pushes only if our last edit is newer than the cloud's).
async function syncSettings(opts) {
  const fromFullSync = !!(opts && opts.stamp === false);
  let ts = Number(localStorage.getItem('ml_prefs_ts')) || 0;
  if (!fromFullSync) {
    ts = Math.max(Date.now(), _cloudPrefsTs + 1);     // never behind what the cloud already has
    localStorage.setItem('ml_prefs_ts', String(ts));
  }
  if (!canSync() || !_prefsPulled) return;            // stamp is kept, so the next full sync pushes it
  if (fromFullSync) {
    if (ts && ts <= _cloudPrefsTs) return;            // cloud already has this or newer
    if (!ts) {                                        // nothing in the cloud yet: first upload
      ts = Math.max(Date.now(), _cloudPrefsTs + 1);
      localStorage.setItem('ml_prefs_ts', String(ts));
    }
  }
  try {
    const settings = getSettings();
    DEVICE_ONLY_SETTINGS.forEach(k => delete settings[k]);
    delete settings.pin;
    const prefs = {
      id: 'user_prefs',
      settings,
      expenseCategories:  getExpenseCategories(),
      incomeCategories:   getIncomeCategories(),
      vendorPresets:      getVendorPresets(),
      savingsAccountIds:  getSavingsAccountIds(),
      excludedAccountIds: getExcludedAccountIds(),
      categoryUsage:      getCategoryUsage(),
      balanceVisibility:  getBalanceVisibility(),
      updatedAt:          ts
    };
    await userCol('preferences').doc('user_prefs').set(cleanItem(prefs));
    _cloudPrefsTs = ts;
    setSyncStatus('ok');
  } catch (err) {
    console.error('Sync settings error:', err);
  }
}


function startPreferencesListener() {
  if (!canSync() || _prefsUnsub) return;
  _prefsUnsub = userCol('preferences').doc('user_prefs').onSnapshot((snap) => {
    if (!snap.exists || snap.metadata.hasPendingWrites) return;      // ignore our own writes
    if (!_prefsPulled) return;                                       // the first-connect merge hasn't happened yet
    const prefs = snap.data();
    const cloudTs = Number(prefs.updatedAt) || 0;
    _cloudPrefsTs = Math.max(_cloudPrefsTs, cloudTs);
    const localTs = Number(localStorage.getItem('ml_prefs_ts')) || 0;
    if (cloudTs <= localTs) return;
    applyPrefs(prefs);
    if (typeof appInitialized !== 'undefined' && appInitialized) {
      if (typeof loadSettingsIntoPage === 'function') loadSettingsIntoPage();
      scheduleRefresh();
    }
  }, () => {});
}


// ---------- account actions ----------
async function signOutUser() {
  setSetting('syncSkipped', true);          // BEFORE signOut, so the login screen doesn't cover the app
  _runId++;                                 // cancel any sync in progress
  if (_flushTimer) { clearTimeout(_flushTimer); await flushWrites(); }   // don't lose the last edits
  _writeQueue.clear();
  stopRealtimeListeners();
  try { await _auth.signOut(); } catch (e) { console.warn(e); }
  _syncReady = false; _currentUser = null; _handledUid = null; _prefsPulled = false;
  _awaitingAccountConfirm = false;
  _cloudIndex = {}; _cloudTombs = new Map(); _shadowedRefs = []; _cloudPrefsTs = 0;
  setSyncStatus('offline');
  updateSyncAccountUI();
}


// Deletes the cloud copy only. Other devices are NOT touched (listeners ignore vanished
// documents); the next device that syncs uploads its copy again.
async function wipeCloudData() {
  if (!canSync()) throw new Error('Not signed in');
  _runId++;                                 // cancel any sync in progress
  if (_flushTimer) { clearTimeout(_flushTimer); _flushTimer = null; }
  _writeQueue.clear();
  stopRealtimeListeners();
  try {
    const names = [...SYNC_STORES, 'tombstones', 'preferences'];
    for (const n of names) {
      const snap = await userCol(n).get({ source: 'server' });
      const ops = snap.docs.map(d => b => b.delete(d.ref));
      await commitBatches(ops);
    }
    _cloudIndex = {}; _cloudTombs = new Map(); _shadowedRefs = []; _cloudPrefsTs = 0;
  } finally {
    startRealtimeListeners();
    startPreferencesListener();
  }
}


function updateSyncAccountUI() {
  const lab = el('sync-account-label');
  if (lab) lab.textContent = (_currentUser && _currentUser.email) ? _currentUser.email : 'Not signed in';
  const so = el('sync-signout-row'), si = el('sync-signin-row');
  if (so) so.classList.toggle('hidden', !_currentUser);
  if (si) si.classList.toggle('hidden', !!_currentUser);
}


function showSyncLoginScreen() {
  hide('splash');
  show('sync-login-screen');
}


function hideSyncLoginScreen() {
  hide('sync-login-screen');
}


// ---------- status UI ----------
function setSyncStatus(status) {
  const icons = {
    ok:      el('sync-icon-ok'),
    pending: el('sync-icon-pending'),
    offline: el('sync-icon-offline')
  };
  Object.values(icons).forEach(ic => { if (ic) ic.style.display = 'none'; });
  if (icons[status]) icons[status].style.display = 'block';


  const label = el('sync-state-label');
  if (!label) return;
  const map = {
    ok:      { text: '✅ Synced',     color: 'var(--income)' },
    pending: { text: '🔄 Syncing...', color: 'var(--accent)' },
    offline: { text: '📴 Offline',    color: 'var(--text3)'  }
  };
  if (map[status]) {
    label.textContent = map[status].text;
    label.style.color = map[status].color;
  }
}


function updateLastSyncedLabel() {
  const label = el('last-synced-label');
  if (!label) return;
  const lastSynced = getSetting('lastSynced', null);
  if (!lastSynced) { label.textContent = 'Never'; return; }
  label.textContent = new Date(lastSynced).toLocaleString('en-GH', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
  });
}


function initForceSyncBtn() {
  el('force-sync-btn')?.addEventListener('click', withBusy('force-sync-btn', async () => {
    if (_awaitingAccountConfirm && _currentUser) { askAccountSwitch(); return; }
    if (!canSync()) { showToast('Not signed in to sync', 'warning'); return; }
    showToast('Syncing...', 'default', 1500);
    const ok = await runFullSync({ manual: true });
    showToast(ok ? 'Sync complete ✓' : 'Could not reach the cloud — saved locally', ok ? 'success' : 'warning');
  }));


  el('sync-signout-btn')?.addEventListener('click', () => {
    showConfirm('Sign out of sync?',
      'Your data stays on this device. Changes will stop syncing until you sign in again.',
      () => signOutUser(), false, { okLabel: 'Sign out' });
  });
  el('sync-signin-btn')?.addEventListener('click', async () => {
    if (!_auth || !_loginWired) { showToast('Sync is unavailable offline', 'warning'); return; }
    await signInWithGoogle();               // syncSkipped is cleared once a sign-in actually succeeds
  });
  el('wipe-cloud-btn')?.addEventListener('click', () => {
    if (!canSync()) { showToast('Sign in to sync first', 'warning'); return; }
    showConfirm('Delete cloud copy?',
      'This deletes your synced copy from the cloud. Data on this device stays, and your other devices ' +
      'keep their data too. The next device that syncs will upload its copy again, so this does not ' +
      'remove your data everywhere.',
      async () => {
        try {
          await wipeCloudData();
          showToast('Cloud copy deleted. Tap "Sync now" to upload this device again.', 'success', 4000);
        } catch (e) { showToast('Could not delete cloud data', 'error'); }
      }, true, { okLabel: 'Delete from cloud' });
  });
}


window.addEventListener('online', async () => {
  if (!canSync()) return;
  showToast('Back online — syncing…', 'default', 2000);
  await runFullSync();                 // PULL first, then push the difference
});


window.addEventListener('offline', () => {
  setSyncStatus('offline');
  showToast('Offline. Changes saved on this device.', 'warning', 3000);
});