/* ============================================
   MY LEDGER — MAIN APP CONTROLLER
   ============================================ */


'use strict';


let currentPage    = 'home';
let previousPage   = 'home';
let fabMenuOpen    = false;
let appInitialized = false;
let _launched      = false;
let _launchMainPromise = null;
let _navToken      = 0;
let _refreshPromise = null;     // a refresh in progress (extra requests share it)
let _refreshDirty   = false;    // something changed while it ran → run once more
let _dayKey         = new Date().toDateString();   // lets us notice that midnight has passed


// ============================================
// STARTUP  (no artificial delay — straight to your data)
// ============================================


document.addEventListener('DOMContentLoaded', async () => {
  try {
    await openDB();
    if (window.Chart) {
      Chart.defaults.color = cssVar('--text2');
      Chart.defaults.font.family = "'Inter', sans-serif";
      Chart.defaults.animation.duration = 350;
    }


    const splash = el('splash');
    if (splash) {
      splash.classList.add('fade-out');
      setTimeout(() => hide(splash), 220);
    }


    if (!getSetting('hasOnboarded', false)) {
      show('onboarding');
      initOnboarding();
      return;
    }
    await launchApp();


  } catch (err) {
    console.error('App startup error:', err);
    showStartupError(err);
  }
});


function showStartupError(err) {
  const splash = el('splash');
  if (!splash) { showToast('Something went wrong. Please refresh.', 'error', 5000); return; }
  splash.classList.remove('fade-out', 'hidden');
  splash.innerHTML = `
    <div style="text-align:center;padding:24px;max-width:340px">
      <div style="font-size:40px;margin-bottom:12px">⚠️</div>
      <div style="font-size:18px;font-weight:600;margin-bottom:8px">Couldn’t open your data</div>
      <div style="font-size:13px;color:var(--text2);margin-bottom:16px">
        ${escapeHTML(String(err && err.message || err || 'Storage is unavailable'))}.
        If you’re in a private window, open the app in a normal one.</div>
      <button class="btn-primary" id="startup-retry" type="button">Try again</button>
    </div>`;
  // (an inline onclick is blocked by the page's security policy, so wire it here)
  el('startup-retry')?.addEventListener('click', () => location.reload());
}


// Runs one start-up step; a failure is logged and the rest of the app still starts.
async function launchStep(label, fn) {
  try { return await fn(); }
  catch (err) { console.error('Start-up step failed (' + label + '):', err); }
}


// ============================================
// ONBOARDING
// ============================================


function initOnboarding() {
  let slide = 0;
  const slides  = qsa('.onboarding-slide');
  const dots    = qsa('.onboarding-dots .dot');
  const nextBtn = el('onboard-next');
  const skipBtn = el('onboard-skip');


  const goToSlide = (index) => {
    slides[slide]?.classList.remove('active');
    slides[slide]?.classList.add('exit');
    const old = slides[slide];
    setTimeout(() => old?.classList.remove('exit'), 400);
    slide = index;
    slides[slide]?.classList.add('active');
    dots.forEach((dot, i) => dot.classList.toggle('active', i === slide));
    if (nextBtn) nextBtn.textContent = slide === slides.length - 1 ? 'Get Started' : 'Next';
  };


  nextBtn?.addEventListener('click', () => {
    if (slide < slides.length - 1) goToSlide(slide + 1);
    else finishOnboarding();
  });
  skipBtn?.addEventListener('click', finishOnboarding);
}


async function finishOnboarding() {
  setSetting('hasOnboarded', true);
  hide('onboarding');
  await launchApp();
}


// ============================================
// LAUNCH APP
// ============================================


async function launchApp() {
  if (_launched) return;
  _launched = true;


  setText('app-version-more', 'My Ledger v' + APP_VERSION);


  // Each step is isolated: if one fails, the others still run and the app still opens.
  const steps = [
    ['accounts',      () => initAccountEvents()],
    ['transactions',  () => initTransactionEvents()],
    ['tx filters',    () => initTransactionFilters()],
    ['pay later',     () => initPayLaterFilters()],
    ['bulk pay',      () => initBulkPayLater()],
    ['stats',         () => initStatsEvents()],
    ['budgets',       () => initBudgetEvents()],
    ['goals',         () => initGoalEvents()],
    ['debts',         () => initDebtEvents()],
    ['search',        () => initSearch()],
    ['settings',      () => initSettings()],
    ['export',        () => initExport()],
    ['backup',        () => initBackupRestore()],
    ['navigation',    () => initNavigation()],
    ['fab',           () => initFabMenu()],
    ['more menu',     () => initMoreMenu()],
    ['sync button',   () => initForceSyncBtn()],
    ['refresh',       () => initRefreshButton()],
    ['notifications', () => initNotificationButton()],
    ['sms paste',     () => initMomoButton()],
    ['global ux',     () => initGlobalUX()],
    ['service worker', () => registerServiceWorker()]
  ];
  for (const [label, fn] of steps) await launchStep(label, fn);


  // Safety net: if sign-in/sync never lets the app open (e.g. a stalled network), open it from local data.
  // (It waits quietly while the sign-in screen is showing, because that is a choice, not a stall.)
  setTimeout(() => {
    if (appInitialized) return;
    const login = el('sync-login-screen');
    if (login && !login.classList.contains('hidden')) return;
    console.warn('Start-up watchdog: opening the app from local data');
    launchMainApp();
  }, 10000);


  try { await initSync(); }
  catch (err) { console.error('Sync start-up error:', err); await launchMainApp(); }
}


// One launch at a time, however many sign-in callbacks fire
function launchMainApp() {
  if (appInitialized) return Promise.resolve();
  if (_launchMainPromise) return _launchMainPromise;
  _launchMainPromise = (async () => {
    await launchStep('account lists', () => populateAccountSelects());
    await launchStep('home screen', () => renderDashboard());


    let pinShowing = false;
    try {
      pinShowing = initPinLock();
    } catch (err) {
      console.error('PIN screen failed to start:', err);
      if (getSetting('pinEnabled', false)) {          // never open a locked app if the lock itself broke
        showStartupError(new Error('The PIN screen could not start'));
        return;
      }
    }
    if (!pinShowing) show('main-app');
    appInitialized = true;


    await launchStep('recurring', () => checkRecurringTransactions());
    await launchStep('notifications', () => updateNotificationBadge());
    await launchStep('shortcut', () => handleLaunchShortcut());
  })().finally(() => { _launchMainPromise = null; });
  return _launchMainPromise;
}


// Home-screen shortcuts (long-press the app icon): #add-expense, #add-income, #paste-momo
function handleLaunchShortcut() {
  const h = (location.hash || '').replace('#', '');
  if (!h) return;
  if (h === 'add-expense') openTransactionModal('expense');
  else if (h === 'add-income') openTransactionModal('income');
  else if (h === 'paste-momo' && typeof openMomoPaste === 'function') openMomoPaste();
  else return;
  history.replaceState(null, '', location.pathname + location.search);
}


// ============================================
// NAVIGATION
// ============================================


function initNavigation() {
  qsa('.nav-btn[data-page]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (btn.id === 'fab-add') return;
      navigateTo(btn.dataset.page);
    });
  });


  const go = (id, page) => el(id)?.addEventListener('click', () => navigateTo(page));
  go('go-accounts', 'accounts');       go('go-transactions', 'transactions');
  go('view-pay-later', 'paylater');    go('go-goals', 'goals');
  go('go-debts', 'debts');             go('go-recurring', 'recurring');
  go('go-settings', 'settings');
  el('go-about')?.addEventListener('click', () => openAboutSheet());


  qsa('.back-btn').forEach(btn => {
    btn.addEventListener('click', () => navigateTo(btn.dataset.back || previousPage));
  });
}


const PAGE_MAP = {
  home: 'page-home', transactions: 'page-transactions', stats: 'page-stats',
  paylater: 'page-paylater', accounts: 'page-accounts', budgets: 'page-budgets',
  more: 'page-more', goals: 'page-goals', debts: 'page-debts',
  recurring: 'page-recurring', settings: 'page-settings', help: 'page-help'
};
const PAGE_TITLES = {
  home: 'My Ledger', transactions: 'Transactions', stats: 'Statistics', paylater: 'Pay Later',
  accounts: 'Accounts', budgets: 'Budgets', more: 'More', goals: 'Savings Goals',
  debts: 'Debts & Loans', recurring: 'Recurring', settings: 'Settings', help: 'How to use'
};


function navigateTo(pageId) {
  const targetId = PAGE_MAP[pageId];
  if (!targetId) return;


  const target = el(targetId);
  const currentActive = qs('.page.active');


  if (currentActive === target) { renderPageContent(pageId); return; }   // already here → just refresh


  const token = ++_navToken;
  if (currentPage !== pageId) previousPage = currentPage;
  currentPage = pageId;


  if (currentActive) {
    currentActive.classList.remove('active');
    currentActive.classList.add('slide-left');
    setTimeout(() => {
      // never hide a page the user has already come back to
      if (!currentActive.classList.contains('active')) {
        currentActive.classList.remove('slide-left');
        currentActive.classList.add('hidden');
      }
    }, 260);
  }


  if (target) {
    target.classList.remove('hidden', 'slide-left');
    requestAnimationFrame(() => { if (token === _navToken) target.classList.add('active'); });
  }


  qsa('.nav-btn[data-page]').forEach(btn => btn.classList.toggle('active', btn.dataset.page === pageId));
  setText('page-title', PAGE_TITLES[pageId] || 'My Ledger');


  renderPageContent(pageId);
  haptic('light');
}


async function renderPageContent(pageId) {
  try {
    switch (pageId) {
      case 'home':         await renderDashboard(); break;
      case 'transactions': await populateAccountSelects(); await renderAllTransactions(); break;
      case 'stats':        await renderStats(); break;
      case 'paylater':     await renderPayLaterPage(); break;
      case 'accounts':     await renderAccountsList(); break;
      case 'budgets':      await renderBudgets(); break;
      case 'goals':        await renderGoals(); break;
      case 'debts':        await renderDebts(); break;
      case 'recurring':    await renderRecurring(); break;
      case 'settings':     await populateAccountSelects(); loadSettingsIntoPage(); if (typeof updateSmartCleanupBadge === 'function') updateSmartCleanupBadge(); break;
      case 'help':         if (typeof renderHelp === 'function') renderHelp(); break;
    }
  } catch (err) {
    console.error('Render error on', pageId, err);
  }
}


// Re-render only what the person is looking at (other pages render when visited).
// Only one refresh runs at a time; a request that arrives meanwhile makes it run once more,
// so a slow older render can never overwrite a newer one.
function refreshAll() {
  if (!appInitialized) return Promise.resolve();
  if (_refreshPromise) { _refreshDirty = true; return _refreshPromise; }
  _refreshPromise = (async () => {
    try {
      do {
        _refreshDirty = false;
        await Promise.all([
          renderPageContent(currentPage),
          Promise.resolve().then(() => updatePayLaterBanner()).catch(err => console.error('Banner error:', err)),
          updateNotificationBadge()
        ]);
      } while (_refreshDirty);
    } finally {
      _refreshPromise = null;
    }
  })();
  return _refreshPromise;
}


// ============================================
// FAB MENU
// ============================================


function initFabMenu() {
  el('fab-add')?.addEventListener('click', () => { fabMenuOpen ? closeFabMenu() : openFabMenu(); });
  qs('.fab-overlay')?.addEventListener('click', closeFabMenu);
}


function openFabMenu() {
  fabMenuOpen = true;
  show('fab-menu');
  haptic('light');
  const fabBtn = el('fab-add');
  if (fabBtn) { fabBtn.style.transform = 'rotate(45deg)'; fabBtn.setAttribute('aria-expanded', 'true'); }
}


function closeFabMenu() {
  fabMenuOpen = false;
  hide('fab-menu');
  const fabBtn = el('fab-add');
  if (fabBtn) { fabBtn.style.transform = 'rotate(0deg)'; fabBtn.setAttribute('aria-expanded', 'false'); }
}


// ============================================
// MORE MENU
// ============================================


function initMoreMenu() {
  const goRecurring = el('go-recurring');
  if (goRecurring && !el('go-budgets')) {
    const budgetBtn = document.createElement('button');
    budgetBtn.className = 'more-item';
    budgetBtn.id        = 'go-budgets';
    budgetBtn.innerHTML = `
      <span class="more-item-icon">🎯</span>
      <span class="more-item-label">Budgets</span>
      <span class="more-item-arrow">›</span>`;
    goRecurring.parentNode.insertBefore(budgetBtn, goRecurring.nextSibling);
    budgetBtn.addEventListener('click', () => navigateTo('budgets'));
  }
}


// ============================================
// RECURRING
// ============================================


async function renderRecurring() {
  const container = el('recurring-list');
  if (!container) return;


  const [recurring, accounts] = await Promise.all([getAllRecurring(), getAllAccounts()]);
  const accountUsable = (id) => !!id && accounts.some(a => a.id === id && !a.archived);


  if (recurring.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">🔄</div>
        <p>No recurring transactions</p>
        <span>Mark a transaction as recurring when adding it</span>
      </div>`;
  } else {
    container.innerHTML = recurring
      .sort((a, b) => toTime(a.nextDate) - toTime(b.nextDate))
      .map(rec => {
        const acc = accounts.find(a => a.id === (rec.accountId || rec.fromAccountId));
        const isInc = rec.type === 'income', isTr = rec.type === 'transfer';
        const cat = isTr ? null : getCategoryById(rec.category, isInc ? 'income' : 'expense');
        const nextStr = parseDate(rec.nextDate).toLocaleDateString('en-GH', { day: 'numeric', month: 'short', year: 'numeric' });
        const sign = isInc ? '+' : isTr ? '' : '-';
        const color = isInc ? 'var(--income)' : isTr ? 'var(--transfer)' : 'var(--expense)';
        const id = escapeHTML(rec.id);
        // checkRecurringTransactions() skips a rule whose account is gone or archived; say so here
        const accountMissing = rec.active && (isTr
          ? !(accountUsable(rec.fromAccountId) && accountUsable(rec.toAccountId))
          : !accountUsable(rec.accountId));
        return `
        <div class="recurring-card${rec.active ? '' : ' paused'}">
          <div class="recurring-icon ${isInc ? 'income' : isTr ? 'transfer' : 'expense'}">${isTr ? '⇄' : iconHTML(cat.icon, 22)}</div>
          <div class="recurring-info">
            <div class="recurring-name">${escapeHTML(rec.description || (cat ? cat.label : 'Transfer'))}</div>
            <div class="recurring-freq">${escapeHTML(getFrequencyLabel(rec.frequency))}${acc ? ' · ' + escapeHTML(acc.name) : ''}${rec.active ? '' : ' · Paused'}${accountMissing ? ' · ⚠️ Account missing, not running' : ''}</div>
          </div>
          <div class="recurring-right">
            <div class="recurring-amount" style="color:${color}">${sign}${maskMoney(rec.amount)}</div>
            <div class="recurring-next">${rec.active ? 'Next: ' + escapeHTML(nextStr) : 'Paused'}</div>
            <div style="display:flex;gap:4px;justify-content:flex-end;margin-top:4px">
              <button class="acf-action-btn toggle-recurring-btn" data-id="${id}" aria-label="${rec.active ? 'Pause' : 'Resume'}">${rec.active ? '⏸️' : '▶️'}</button>
              <button class="acf-action-btn delete-recurring-btn" data-id="${id}" aria-label="Delete">🗑️</button>
            </div>
          </div>
        </div>`;
      }).join('');
  }


  if (!container._bound) {
    container._bound = true;
    container.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-id]');
      if (!btn) return;
      const rec = (await getAllRecurring()).find(r => r.id === btn.dataset.id);
      if (!rec) return;
      if (btn.classList.contains('toggle-recurring-btn')) {
        const updated = { ...rec, active: !rec.active };
        let skipped = false;
        if (updated.active) {
          // Resuming: don't back-fill the time it was paused. Jump to the first date that is today or later.
          const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
          let next = parseDate(rec.nextDate), guard = 0;
          while (next < todayStart && guard++ < 400) next = getNextDate(next, rec.frequency, rec.anchorDay);
          skipped = toTime(next.toISOString()) !== toTime(rec.nextDate);
          updated.nextDate = next.toISOString();
        }
        await saveRecurring(updated);
        showToast(updated.active ? (skipped ? 'Resumed — missed dates were skipped' : 'Resumed') : 'Paused', 'default', skipped ? 3000 : 1800);
        renderRecurring();
      } else if (btn.classList.contains('delete-recurring-btn')) {
        await deleteRecurring(rec.id);
        showToast('Recurring deleted', 'default', 5000, { label: 'Undo', onClick: async () => { await saveRecurring(rec); renderRecurring(); } });
        renderRecurring();
      }
    });
  }


  const addBtn = el('add-recurring-btn');
  if (addBtn && !addBtn._bound) {
    addBtn._bound = true;
    addBtn.addEventListener('click', () => showToast('Toggle "Recurring" when adding a transaction', 'default', 3500));
  }
}


// ============================================
// CHECK RECURRING TRANSACTIONS
// • catches up EVERY missed period
// • ids are deterministic → two devices can never create duplicates
// ============================================


let _recurringRunning = false;


async function checkRecurringTransactions() {
  if (_recurringRunning) return;
  _recurringRunning = true;
  try {
    const [recurring, accounts, allTx] = await Promise.all([getAllRecurring(), getAllAccounts(), getAllTransactions()]);
    const existingIds = new Set(allTx.map(t => t.id));
    const accIds = new Set(accounts.filter(a => !a.archived).map(a => a.id));
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const ops = [];
    let added = 0;


    for (const rec of recurring) {
      if (!rec.active) continue;
      const from = rec.fromAccountId || '', to = rec.toAccountId || '', acc = rec.accountId || '';
      const valid = rec.type === 'transfer' ? (accIds.has(from) && accIds.has(to)) : accIds.has(acc);
      if (!valid) continue;                                    // its account is gone/archived (the list says so)


      let next = parseDate(rec.nextDate);
      let guard = 0, changed = false;
      while (next <= now && guard++ < 400) {
        const id = `rec_${rec.id}_${next.getFullYear()}${pad(next.getMonth() + 1)}${pad(next.getDate())}`;
        if (!existingIds.has(id)) {
          const base = { id, date: next.toISOString(), description: rec.description || '',
                         note: `Auto-added (${getFrequencyLabel(rec.frequency)})`, recurringId: rec.id };
          if (rec.type === 'transfer') {
            ops.push({ store: 'transactions', put: { ...base, type: 'transfer', amount: rec.amount,
              fromAccountId: from, toAccountId: to, fee: rec.fee || 0 } });
            if (rec.fee > 0) ops.push({ store: 'transactions', put: {
              id: id + '_fee', type: 'expense', amount: rec.fee, date: base.date, accountId: from,
              category: 'charges', description: 'Transfer fee', transferRef: id, recurringId: rec.id } });
          } else {
            ops.push({ store: 'transactions', put: { ...base, type: rec.type, amount: rec.amount, accountId: acc,
              category: rec.category, vendor: rec.vendor || '', source: rec.source || '' } });
          }
          existingIds.add(id);
          added++;
        }
        next = getNextDate(next, rec.frequency, rec.anchorDay);
        changed = true;
      }
      if (changed) ops.push({ store: 'recurring', put: { ...rec, nextDate: next.toISOString() } });
    }


    if (ops.length) {
      await applyOps(ops);
      if (added > 0) showToast(`${added} recurring transaction${added > 1 ? 's' : ''} added`, 'default', 3000);
      await refreshAll();
    }
  } catch (err) {
    console.error('Recurring check error:', err);
  } finally {
    _recurringRunning = false;
  }
}


// ============================================
// NOTIFICATIONS
// ============================================


async function getNotificationItems() {
  const [pending, debts, goals] = await Promise.all([getPendingPayLater(), getAllDebts(), getAllGoals()]);
  const now = Date.now();
  const overdue = debts.filter(d => d.dueDate && d.status !== 'paid' && parseAmount(d.remaining) > 0 &&
                                    dueDay(d.dueDate).getTime() + 86400000 <= now);
  const nearGoals = goals.filter(g => { const p = percentage(g.current || 0, g.target || 1); return p >= 90 && p < 100; });


  const items = [
    ...pending.map(tx => ({ icon: '⏰', color: 'var(--paylater)',
      title: `Pay Later: ${tx.description || getCategoryLabel(tx.category, 'expense')}`,
      sub: `${formatCurrency(tx.amount)} pending`, go: 'paylater' })),
    ...overdue.map(d => ({ icon: '⚠️', color: 'var(--expense)',
      title: `${d.debtType === 'owed' ? 'Overdue from' : 'Overdue to'} ${d.person}`,
      sub: `${formatCurrency(d.remaining)} overdue`, go: 'debts' })),
    ...nearGoals.map(g => ({ icon: '🎯', color: 'var(--accent)',
      title: `Goal almost done: ${g.name}`,
      sub: `${percentage(g.current, g.target).toFixed(0)}% complete`, go: 'goals' }))
  ];
  return items;
}


async function updateNotificationBadge() {
  try {
    const items = await getNotificationItems();
    const badge = el('notif-badge');
    if (badge) { badge.textContent = items.length; toggle(badge, items.length > 0); }
  } catch (err) {
    console.error('Notification badge error:', err);
  }
}


function initNotificationButton() {
  el('notif-btn')?.addEventListener('click', openNotificationsSheet);
}


async function openNotificationsSheet() {
  el('notif-sheet')?.remove();
  const items = await getNotificationItems();


  const sheet = document.createElement('div');
  sheet.id = 'notif-sheet';
  sheet.className = 'modal';
  sheet.innerHTML = `
    <div class="modal-backdrop"></div>
    <div class="modal-sheet" style="max-height:70vh">
      <div class="modal-handle"></div>
      <div class="modal-header">
        <button class="modal-close" type="button" aria-label="Close">✕</button>
        <span class="modal-title">Notifications</span>
        <span></span>
      </div>
      <div class="modal-body">
        ${items.length === 0
          ? `<div class="empty-state"><div class="empty-icon">🔔</div><p>All caught up!</p><span>No pending items</span></div>`
          : items.map((item, i) => `
            <button type="button" class="notif-item" data-go="${escapeHTML(item.go)}" style="border-left:3px solid ${item.color}">
              <span style="font-size:20px">${item.icon}</span>
              <div>
                <div class="notif-title">${escapeHTML(item.title)}</div>
                <div class="notif-sub">${escapeHTML(item.sub)}</div>
              </div>
            </button>`).join('')}
        <div class="form-bottom-space"></div>
      </div>
    </div>`;
  document.body.appendChild(sheet);


  const close = () => sheet.remove();
  qs('.modal-backdrop', sheet).addEventListener('click', close);
  qs('.modal-close', sheet).addEventListener('click', close);
  sheet.addEventListener('click', (e) => {
    const b = e.target.closest('.notif-item');
    if (b) { close(); navigateTo(b.dataset.go); }
  });
}


// ============================================
// REFRESH BUTTON
// ============================================


function initRefreshButton() {
  const btn = el('refresh-btn');
  if (!btn) return;
  btn.addEventListener('click', async () => {
    btn.classList.add('spinning');
    haptic('medium');
    let reachedCloud = true;
    try {
      if (typeof canSync === 'function' && canSync()) reachedCloud = await runFullSync({ manual: true });
      await refreshAll();
    } finally {
      setTimeout(() => btn.classList.remove('spinning'), 400);
    }
    if (reachedCloud) showToast('Refreshed ✓', 'success', 1500);
    else showToast('Refreshed on this device — couldn’t reach the cloud', 'warning', 2500);
  });
}


// ============================================
// SERVICE WORKER  (relative path: works at any URL, incl. http://localhost:8080/)
// ============================================


function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;


  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading || !hadController) return;        // ignore the very first claim
    reloading = true; location.reload();
  });


  // updateViaCache:'none' → the browser always checks the server for a new service-worker.js
  navigator.serviceWorker.register('service-worker.js', { updateViaCache: 'none' })
    .then(reg => {
      const offer = (worker) => showToast('A new version is ready', 'default', 10000, {
        label: 'Update', onClick: () => worker.postMessage({ type: 'SKIP_WAITING' })
      });
      if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw?.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) offer(nw);
        });
      });
    })
    .catch(err => console.warn('SW registration failed:', err));
}


// ============================================
// GLOBAL UX HELPERS
// ============================================


function initGlobalUX() {
  // Number fields select their content when focused, so typing REPLACES the old value
  document.addEventListener('focusin', (e) => {
    const t = e.target;
    if (t && t.matches && t.matches('input[type="number"]')) setTimeout(() => { try { t.select(); } catch {} }, 0);
  });


  // Ctrl/Cmd + Enter saves the open form
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      const modals = qsa('.modal:not(.hidden)');
      const top = modals[modals.length - 1];
      const save = top && (qs('.modal-save', top) || qs('[id$="-save-btn"]', top));
      if (save) { e.preventDefault(); save.click(); }
    }
  });


  // Escape closes the top-most sheet (confirm dialog handles its own Esc)
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const modals = qsa('.modal:not(.hidden)').filter(m => m.id !== 'confirm-dialog');
    if (modals.length) {
      const last = modals[modals.length - 1];
      const closeBtn = qs('.modal-close', last) || qs('.modal-backdrop', last);
      if (closeBtn) closeBtn.click();
      return;
    }
    if (fabMenuOpen) closeFabMenu();
  });


  // Don't let a stray rejected promise fail silently
  let lastErrAt = 0;
  window.addEventListener('unhandledrejection', (e) => {
    console.error('Unhandled:', e.reason);
    if (Date.now() - lastErrAt > 4000) { lastErrAt = Date.now(); showToast('Something went wrong. Please try again.', 'error', 3500); }
  });
}


// ============================================
// VISIBILITY CHANGE
// ============================================


document.addEventListener('visibilitychange', async () => {
  if (!appInitialized) return;
  if (document.hidden) {
    if (typeof markHiddenAt === 'function') markHiddenAt();
    return;
  }
  if (typeof maybeAutoLock === 'function') maybeAutoLock();
  setText('greeting', getGreeting());
  await checkRecurringTransactions();
  await updateNotificationBadge();
  // Left open overnight? "Today" and the month totals on screen are from yesterday: redraw.
  const day = new Date().toDateString();
  if (day !== _dayKey) { _dayKey = day; await refreshAll(); }
});