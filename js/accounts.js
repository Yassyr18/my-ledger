/* ============================================
   MY LEDGER — ACCOUNTS
   ============================================ */


'use strict';


// ============================================
// SMALL HELPERS
// ============================================


function eyeIcon(visible) {
  if (visible) {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
      <circle cx="12" cy="12" r="3"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/>
    <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/>
    <line x1="1" y1="1" x2="23" y2="23"/>
  </svg>`;
}


// In / out / count per account in ONE pass over transactions
async function getAccountFlows(range) {
  const txs = filterByRange(await getAllTransactions(), range);
  const flows = {};
  txs.forEach(tx => {
    txEffects(tx).forEach(([id, d]) => {
      const f = flows[id] || (flows[id] = { in: 0, out: 0, count: 0 });
      if (d >= 0) f.in += d; else f.out += -d;
      f.count++;
    });
  });
  return flows;
}


const activeAccounts = list => list.filter(a => !a.archived);


// "Cash" -> "Cash (2)" when an active account already has the name
function uniqueAccountName(name, all, excludeId) {
  const taken = new Set(all.filter(a => a.id !== excludeId && !a.archived).map(a => a.name.toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  let n = 2;
  while (taken.has(`${name} (${n})`.toLowerCase())) n++;
  return `${name} (${n})`;
}


// Reads a list by trying known function names, then dbGetAll(store). null = couldn't check.
async function loadAccountRefList(names, store) {
  try {
    for (const n of names) {
      if (typeof window[n] === 'function') {
        const r = await window[n]();
        return Array.isArray(r) ? r : null;
      }
    }
    if (typeof dbGetAll === 'function') {
      const r = await dbGetAll(store);
      return Array.isArray(r) ? r : null;
    }
  } catch (e) { /* fall through */ }
  return null;
}


// Everything that points at an account
async function getAccountUsage(accountId) {
  const [tx, goals, debts, recs] = await Promise.all([
    countAccountTransactions(accountId),
    loadAccountRefList(['getAllGoals'], 'goals'),
    loadAccountRefList(['getAllDebts'], 'debts'),
    loadAccountRefList(['getAllRecurring', 'getAllRecurringRules', 'getRecurringRules'], 'recurring')
  ]);
  const hit = o => o && (o.accountId === accountId || o.fromAccountId === accountId || o.toAccountId === accountId);
  return {
    tx,
    goals:     goals ? goals.filter(hit).length : 0,
    debts:     debts ? debts.filter(hit).length : 0,
    recurring: recs  ? recs.filter(hit).length  : 0,
    unknown:   !goals || !debts || !recs
  };
}


// ============================================
// HOME: ACCOUNT CARDS
// ============================================


async function renderAccountCards() {
  const container = el('accounts-scroll');
  if (!container) return;


  const accounts   = activeAccounts(await getAllAccountsWithBalances());
  const savingsIds = getSavingsAccountIds();
  const excluded   = getExcludedAccountIds();
  const mainAccounts = accounts.filter(a => !savingsIds.includes(a.id));


  if (mainAccounts.length === 0) {
    container.innerHTML = `
      <div class="account-card-small" style="opacity:0.5">
        <div class="acc-card-type">No accounts</div>
        <div class="acc-card-name">Add one below</div>
        <div class="acc-card-balance">GH₵ 0.00</div>
      </div>`;
  } else {
    container.innerHTML = mainAccounts.map(acc => {
      const visKey    = `acc_${acc.id}`;
      const isVisible = isBalanceVisible(visKey);
      const color     = safeColor(acc.color);
      return `
      <div class="account-card-small" data-id="${escapeHTML(acc.id)}" role="button" tabindex="0"
           aria-label="${escapeHTML(acc.name)} account">
        <div class="acc-card-bar" style="background:${color}"></div>
        <div class="acc-card-type">
          ${accountIconHTML(acc, 18)} ${getAccountTypeLabel(acc.type)}
          ${excluded.includes(acc.id) ? '<span style="font-size:9px;color:var(--text3)"> · excluded</span>' : ''}
        </div>
        <div class="acc-card-name">${escapeHTML(acc.name)}</div>
        <div class="acc-card-balance-row">
          <div class="acc-card-balance" style="color:${color}">${maskBalance(acc.balance, visKey)}</div>
          <button class="acc-card-eye" data-vis-key="${escapeHTML(visKey)}" data-visible="${isVisible}"
                  aria-label="${isVisible ? 'Hide' : 'Show'} balance">${eyeIcon(isVisible)}</button>
        </div>
      </div>`;
    }).join('');
  }


  renderSavingsCard(accounts, savingsIds);
}


// One delegated handler (tap = peek, long-press = straight to its transactions)
function initAccountCardGestures() {
  const container = el('accounts-scroll');
  if (!container || container._gesturesBound) return;
  container._gesturesBound = true;


  let timer = null, longFired = false, startX = 0, startY = 0;
  const clear = () => { clearTimeout(timer); timer = null; };


  container.addEventListener('pointerdown', (e) => {
    const card = e.target.closest('.account-card-small[data-id]');
    if (!card || e.target.closest('.acc-card-eye')) return;
    longFired = false; startX = e.clientX; startY = e.clientY;
    clear();
    timer = setTimeout(() => {
      longFired = true;
      haptic('medium');
      card.classList.add('long-pressed');
      setTimeout(() => card.classList.remove('long-pressed'), 300);
      showAccountTransactions(card.dataset.id);
    }, 500);
  });
  container.addEventListener('pointermove', (e) => {
    if (timer && (Math.abs(e.clientX - startX) > 8 || Math.abs(e.clientY - startY) > 8)) clear();
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => container.addEventListener(ev, clear));
  container.addEventListener('contextmenu', (e) => {
    if (e.target.closest('.account-card-small')) e.preventDefault();
  });


  container.addEventListener('click', (e) => {
    const eye = e.target.closest('.acc-card-eye');
    if (eye) {
      e.stopPropagation();
      const next = !(eye.dataset.visible === 'true');
      setBalanceVisibility(eye.dataset.visKey, next);
      renderAccountCards();
      haptic('light');
      return;
    }
    const card = e.target.closest('.account-card-small[data-id]');
    if (!card) return;
    if (longFired) { longFired = false; return; }
    openAccountPeek(card.dataset.id);
  });
  container.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const card = e.target.closest('.account-card-small[data-id]');
    if (card) { e.preventDefault(); openAccountPeek(card.dataset.id); }
  });
}


// ============================================
// SAVINGS CARD
// ============================================


async function renderSavingsCard(accounts, savingsIds) {
  const savingsContainer = el('savings-card-container');
  if (!savingsContainer) return;


  const savingsAccounts = accounts.filter(a => savingsIds.includes(a.id));
  if (savingsAccounts.length === 0) { hide(savingsContainer); return; }


  const totalSavings = savingsAccounts.reduce((s, a) => s + a.balance, 0);
  const visKey       = 'savings_total';
  const isVisible    = isBalanceVisible(visKey);


  savingsContainer.innerHTML = `
    <div class="savings-card">
      <div class="savings-card-icon">🏦</div>
      <div class="savings-card-info">
        <div class="savings-card-label">Savings</div>
        <div class="savings-balance-row">
          <div class="savings-card-balance">${maskBalance(totalSavings, visKey)}</div>
          <button class="eye-btn savings-eye-btn" data-vis-key="${escapeHTML(visKey)}"
                  data-visible="${isVisible}" aria-label="${isVisible ? 'Hide' : 'Show'} savings">
            ${eyeIcon(isVisible)}
          </button>
        </div>
        <div style="font-size:11px;color:var(--savings);margin-top:2px">
          ${savingsAccounts.length} account${savingsAccounts.length > 1 ? 's' : ''}
        </div>
      </div>
    </div>`;
  show(savingsContainer);


  qs('.savings-eye-btn', savingsContainer)?.addEventListener('click', (e) => {
    e.stopPropagation();
    setBalanceVisibility(visKey, !isBalanceVisible(visKey));
    renderSavingsCard(accounts, savingsIds);
    haptic('light');
  });
}


// ============================================
// ACCOUNTS PAGE
// ============================================


async function renderAccountsList() {
  const container = el('accounts-list');
  if (!container) return;


  const all        = await getAllAccountsWithBalances();
  const accounts   = activeAccounts(all);
  const archived   = all.filter(a => a.archived);
  const savingsIds = getSavingsAccountIds();
  const excluded   = getExcludedAccountIds();


  const total = accounts
    .filter(a => !savingsIds.includes(a.id) && !excluded.includes(a.id))
    .reduce((s, a) => s + a.balance, 0);
  const totalEl = el('accounts-total-balance');
  if (totalEl) totalEl.textContent = maskBalance(total, 'acc_total');


  if (all.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">🏦</div>
        <p>No accounts yet</p>
        <span>Tap "Add Account" below</span>
      </div>`;
    return;
  }


  const flows = await getAccountFlows(null);
  const sorted = [
    ...accounts.filter(a => !savingsIds.includes(a.id)),
    ...accounts.filter(a =>  savingsIds.includes(a.id))
  ];


  const cardHTML = (acc, isArchived) => {
    const isSavings = savingsIds.includes(acc.id);
    const isExcl    = excluded.includes(acc.id);
    const visKey    = `acc_${acc.id}`;
    const isVisible = isBalanceVisible(visKey);
    const f         = flows[acc.id] || { in: 0, out: 0, count: 0 };
    const color     = safeColor(acc.color);
    const id        = escapeHTML(acc.id);
    return `
    <div class="account-card-full${isArchived ? ' archived' : ''}" data-id="${id}">
      <div class="acf-bar" style="background:${color}"></div>
      <div class="acf-header">
        <div style="display:flex;align-items:flex-start;gap:8px">
          ${isArchived ? '' : `
          <div class="acf-reorder-btns">
            <button class="reorder-btn move-up-btn" data-id="${id}" aria-label="Move up">▲</button>
            <button class="reorder-btn move-down-btn" data-id="${id}" aria-label="Move down">▼</button>
          </div>`}
          <div class="acf-info">
            <div class="acf-name">
              ${escapeHTML(acc.name)}
              ${isSavings ? '<span class="savings-badge">SAVINGS</span>' : ''}
              ${isExcl && !isSavings ? '<span class="excluded-badge">EXCLUDED</span>' : ''}
              ${isArchived ? '<span class="excluded-badge">ARCHIVED</span>' : ''}
            </div>
            <div class="acf-type">
              ${accountIconHTML(acc, 18)} ${getAccountTypeLabel(acc.type)}
              ${acc.bankName ? ' · ' + escapeHTML(acc.bankName) : ''}
            </div>
          </div>
        </div>
        <div class="acf-actions">
          ${isArchived
            ? `<button class="acf-action-btn restore-acc-btn" data-id="${id}" aria-label="Restore account">↩️</button>`
            : `<button class="acf-action-btn edit-acc-btn" data-id="${id}" aria-label="Edit account">✏️</button>
               <button class="acf-action-btn delete-acc-btn" data-id="${id}" aria-label="Delete account">🗑️</button>`}
        </div>
      </div>
      <div class="acf-balance-row">
        <div class="acf-balance" style="color:${color}">${maskBalance(acc.balance, visKey)}</div>
        <button class="eye-btn acf-eye-btn" data-vis-key="${escapeHTML(visKey)}" data-visible="${isVisible}"
                aria-label="${isVisible ? 'Hide' : 'Show'} balance">${eyeIcon(isVisible)}</button>
      </div>
      <div class="acf-stats">
        <div class="acf-stat"><span class="acf-stat-label">Money In</span>
          <span class="acf-stat-value income-val">+${maskMoney(f.in)}</span></div>
        <div class="acf-stat"><span class="acf-stat-label">Money Out</span>
          <span class="acf-stat-value expense-val">-${maskMoney(f.out)}</span></div>
        <div class="acf-stat"><span class="acf-stat-label">Transactions</span>
          <span class="acf-stat-value">${f.count}</span></div>
      </div>
    </div>`;
  };


  container.innerHTML =
    sorted.map(a => cardHTML(a, false)).join('') +
    (archived.length
      ? `<div class="settings-section-title" style="margin-top:18px">Archived</div>` +
        archived.map(a => cardHTML(a, true)).join('')
      : '');


  bindAccountsListEvents(container, sorted);
}


function bindAccountsListEvents(container, sorted) {
  if (container._bound) { container._sorted = sorted; return; }
  container._bound = true;
  container._sorted = sorted;


  container.addEventListener('click', async (e) => {
    const btn = e.target.closest('button');
    const card = e.target.closest('.account-card-full');
    if (btn) {
      e.stopPropagation();
      const id = btn.dataset.id || card?.dataset.id;
      if (btn.classList.contains('acf-eye-btn')) {
        setBalanceVisibility(btn.dataset.visKey, !(btn.dataset.visible === 'true'));
        haptic('light'); renderAccountsList(); return;
      }
      if (btn.classList.contains('edit-acc-btn'))    return openAccountModal(id);
      if (btn.classList.contains('delete-acc-btn'))  return confirmDeleteAccount(id);
      if (btn.classList.contains('restore-acc-btn')) return restoreAccount(id);
      if (btn.classList.contains('move-up-btn'))     return moveAccount(id, 'up', container._sorted);
      if (btn.classList.contains('move-down-btn'))   return moveAccount(id, 'down', container._sorted);
      return;
    }
    if (card && !card.classList.contains('archived')) openAccountPeek(card.dataset.id);
  });
}


// ============================================
// QUICK-PEEK SHEET
// ============================================


async function openAccountPeek(accountId) {
  const acc = (await getAllAccountsWithBalances()).find(a => a.id === accountId);
  if (!acc) return;
  qsa('.account-peek-modal').forEach(m => m.remove());


  const range = getPeriodRange('month');
  const [flows, allTx] = await Promise.all([getAccountFlows(range), getAllTransactions()]);
  const f = flows[acc.id] || { in: 0, out: 0, count: 0 };
  const recent = allTx.filter(tx => txEffects(tx).some(([id]) => id === acc.id)).slice(0, 5);
  const color = safeColor(acc.color);
  const visKey = `acc_${acc.id}`;
  const isSavings = isAccountSavings(acc.id);


  const rows = recent.map(tx => {
    const d = describeTx(tx, acc.id);
    return `<div class="peek-tx" data-id="${escapeHTML(tx.id)}">
      <div class="peek-tx-icon">${d.iconHTML}</div>
      <div class="peek-tx-main"><div class="peek-tx-title">${escapeHTML(d.title)}</div>
        <div class="peek-tx-sub">${escapeHTML(formatDate(tx.date))}${d.sub ? ' · ' + escapeHTML(d.sub) : ''}</div></div>
      <div class="peek-tx-amt ${d.cls}">${maskMoney(Math.abs(d.delta)).replace(/^/, d.delta >= 0 ? '+' : '-')}</div>
    </div>`;
  }).join('') || '<div class="peek-empty">No transactions yet</div>';


  const m = document.createElement('div');
  m.className = 'modal account-peek-modal';
  m.innerHTML = `
    <div class="modal-backdrop"></div>
    <div class="modal-sheet peek-sheet">
      <div class="modal-handle"></div>
      <div class="peek-head">
        <span class="peek-dot" style="background:${color}"></span>
        <div class="peek-head-text">
          <div class="peek-name">${escapeHTML(acc.name)}${isSavings ? ' <span class="savings-badge">SAVINGS</span>' : ''}</div>
          <div class="peek-type">${accountIconHTML(acc, 18)} ${getAccountTypeLabel(acc.type)}${acc.bankName ? ' · ' + escapeHTML(acc.bankName) : ''}</div>
        </div>
        <button class="modal-close" type="button" aria-label="Close">✕</button>
      </div>
      <div class="modal-body">
        <div class="peek-balance" style="color:${color}">${maskBalance(acc.balance, visKey)}</div>
        <div class="peek-flows">
          <div><span>In · ${escapeHTML(range.label.toLowerCase())}</span><b class="income-val">+${maskMoney(f.in)}</b></div>
          <div><span>Out · ${escapeHTML(range.label.toLowerCase())}</span><b class="expense-val">-${maskMoney(f.out)}</b></div>
        </div>
        <div class="peek-section-title">Latest</div>
        <div class="peek-list">${rows}</div>
        <button type="button" class="btn-primary peek-viewall">View all transactions</button>
        <div class="peek-actions">
          <button type="button" class="peek-act" data-act="add"><span>＋</span>Add</button>
          <button type="button" class="peek-act" data-act="transfer"><span>⇄</span>Transfer</button>
          <button type="button" class="peek-act" data-act="edit"><span>✏️</span>Edit</button>
        </div>
        <div class="form-bottom-space"></div>
      </div>
    </div>`;
  document.body.appendChild(m);


  const close = () => m.remove();
  m.querySelector('.modal-backdrop').addEventListener('click', close);
  m.querySelector('.modal-close').addEventListener('click', close);
  m.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  m.querySelector('.peek-viewall').addEventListener('click', () => { close(); showAccountTransactions(acc.id); });
  m.querySelectorAll('.peek-act').forEach(b => b.addEventListener('click', () => {
    close();
    const act = b.dataset.act;
    if (act === 'add')      openTransactionModal('expense', { accountId: acc.id, _freshForAccount: true });
    if (act === 'transfer') openTransactionModal('transfer', { fromAccountId: acc.id });
    if (act === 'edit')     openAccountModal(acc.id);
  }));
  m.querySelectorAll('.peek-tx').forEach(r => r.addEventListener('click', async () => {
    close();
    const tx = await getTransaction(r.dataset.id);
    if (tx) openTxDetailSheet(tx.id);
  }));
  m.querySelector('.peek-viewall').focus();
}


// ============================================
// ACCOUNT MODAL
// ============================================


let _accountLogo;            // undefined = unchanged, '' = removed, 'data:…' = new


function updateAccountLogoPreview() {
  const prev = el('account-logo-preview');
  if (!prev) return;
  const probe = { name: el('account-name').value, bankName: el('account-bank').value, type: el('account-type').value,
                  logo: _accountLogo };
  prev.innerHTML = accountIconHTML(probe, 40);
  toggle('account-logo-remove', !!_accountLogo);
}


async function openAccountModal(accountId = null) {
  const modal         = el('account-modal');
  const titleEl       = el('account-modal-title');
  const idInput       = el('account-id');
  const nameInput     = el('account-name');
  const typeSelect    = el('account-type');
  const bankSelect    = el('account-bank');
  const balInput      = el('account-balance');
  const notesInput    = el('account-notes');
  const bankGroup     = el('bank-name-group');
  const savingsToggle = el('account-is-savings');
  const excludeToggle = el('account-is-excluded');


  _accountLogo = undefined;
  // drop any bank name we added for a previous account
  bankSelect.querySelectorAll('option[data-extra]').forEach(o => o.remove());
  idInput.value = ''; nameInput.value = ''; typeSelect.value = 'momo';
  bankSelect.value = ''; balInput.value = ''; notesInput.value = '';
  if (savingsToggle) savingsToggle.checked = false;
  if (excludeToggle) excludeToggle.checked = false;
  qsa('.color-option').forEach((opt, i) => opt.classList.toggle('active', i === 0));


  const updateBankVisibility = () => toggle(bankGroup, typeSelect.value === 'bank');
  typeSelect.onchange = updateBankVisibility;
  updateBankVisibility();


  if (accountId) {
    titleEl.textContent = 'Edit Account';
    const acc = await getAccount(accountId);
    if (acc) {
      idInput.value    = acc.id;
      nameInput.value  = acc.name;
      typeSelect.value = acc.type;
      // a stored bank name that isn't in the list (older app / restore) must survive an edit
      if (acc.bankName && ![...bankSelect.options].some(o => o.value === acc.bankName)) {
        const extra = document.createElement('option');
        extra.value = acc.bankName;
        extra.textContent = acc.bankName;
        extra.dataset.extra = '1';
        bankSelect.appendChild(extra);
      }
      bankSelect.value = acc.bankName || '';
      balInput.value   = acc.startingBalance || '';
      notesInput.value = acc.notes || '';
      updateBankVisibility();
      if (savingsToggle) savingsToggle.checked = getSavingsAccountIds().includes(acc.id);
      if (excludeToggle) excludeToggle.checked = getExcludedAccountIds().includes(acc.id);
      qsa('.color-option').forEach(opt => opt.classList.toggle('active', opt.dataset.color === acc.color));
      _accountLogo = acc.logo || undefined;
    }
  } else {
    titleEl.textContent = 'Add Account';
  }


  updateAccountLogoPreview();
  modal.classList.remove('hidden');
  setTimeout(() => nameInput.focus(), 150);
}


function closeAccountModal() {
  el('account-modal').classList.add('hidden');
}


async function saveAccountFromModal() {
  const id      = el('account-id').value;
  const name    = el('account-name').value.trim().slice(0, 40);
  const type    = el('account-type').value;
  const bank    = el('account-bank').value;
  const balance = round2(parseAmount(el('account-balance').value));   // negatives allowed (overdraft / credit)
  const notes   = el('account-notes').value.trim().slice(0, 300);
  const color   = qs('.color-option.active')?.dataset.color || '#F5C518';
  const isSavingsChecked = el('account-is-savings')?.checked || false;
  const isExcluded       = el('account-is-excluded')?.checked || false;


  if (!name) {
    showToast('Please enter an account name', 'error');
    el('account-name').focus();
    return;
  }


  const existing = id ? await getAccount(id) : null;
  const all      = await getAllAccounts();
  if (all.some(a => a.id !== id && a.name.toLowerCase() === name.toLowerCase() && !a.archived)) {
    showToast('You already have an account with that name', 'warning');
    return;
  }


  const account = {
    ...(existing || {}),
    id:              existing ? existing.id : generateId(),
    name, type,
    bankName:        type === 'bank' ? bank : '',
    startingBalance: balance,
    color, notes,
    order:           existing && existing.order !== undefined ? existing.order : all.length
  };
  if (_accountLogo === '') delete account.logo;
  else if (_accountLogo) account.logo = _accountLogo;
  await saveAccount(account);


  const savingsIds = getSavingsAccountIds();
  if (isSavingsChecked && !savingsIds.includes(account.id)) {
    setSavingsAccountIds([...savingsIds, account.id]);
  } else if (!isSavingsChecked && savingsIds.includes(account.id)) {
    setSavingsAccountIds(savingsIds.filter(i => i !== account.id));
  }
  const excluded = getExcludedAccountIds();
  if (isExcluded && !excluded.includes(account.id)) {
    setExcludedAccountIds([...excluded, account.id]);
  } else if (!isExcluded && excluded.includes(account.id)) {
    setExcludedAccountIds(excluded.filter(i => i !== account.id));
  }


  closeAccountModal();
  showToast(id ? 'Account updated ✓' : 'Account added ✓', 'success');
  haptic('medium');
  await populateAccountSelects();
  await refreshAll();
}


// Accounts that are in use are ARCHIVED (history stays intact); unused ones can be deleted
async function confirmDeleteAccount(accountId) {
  const acc = await getAccount(accountId);
  if (!acc) return;
  if (acc.archived) { showToast('This account is already archived. Restore it to change it.', 'default'); return; }


  const u = await getAccountUsage(accountId);
  const inUse = u.tx > 0 || u.goals > 0 || u.debts > 0 || u.recurring > 0 || u.unknown;


  if (inUse) {
    const plural = (n, w) => `${n} ${w}${n > 1 ? 's' : ''}`;
    const used = [];
    if (u.tx)        used.push(plural(u.tx, 'transaction'));
    if (u.goals)     used.push(plural(u.goals, 'goal'));
    if (u.debts)     used.push(plural(u.debts, 'debt'));
    if (u.recurring) used.push(plural(u.recurring, 'recurring rule'));
    const usedText = used.length
      ? `It is used by ${used.join(', ')}.`
      : 'It may be used by goals, debts or recurring rules.';


    // what happens to the totals
    let balanceText = '';
    const withBal = (await getAllAccountsWithBalances()).find(a => a.id === accountId);
    const bal = withBal ? withBal.balance : 0;
    if (bal) {
      const where = getSavingsAccountIds().includes(accountId) ? 'your Savings total'
                  : getExcludedAccountIds().includes(accountId) ? null
                  : 'your Total Balance';
      if (where) balanceText = ` Its balance (${formatCurrency(bal)}) will stop counting in ${where}.`;
    }
    const recText = u.recurring ? ' Recurring rules that use it will stop running.' : '';


    showConfirm(
      `Archive "${acc.name}"?`,
      `${usedText} Deleting it would break your history, so it will be archived instead: hidden from lists and totals, history kept.${balanceText}${recText} You can restore it any time.`,
      async () => {
        await saveAccount({ ...acc, archived: true });
        const s = getSettings();
        if (s.defaultExpenseAccount === accountId) setSetting('defaultExpenseAccount', '');
        if (s.defaultIncomeAccount  === accountId) setSetting('defaultIncomeAccount', '');
        showToast('Account archived', 'default', 4000, { label: 'Undo', onClick: async () => {
          const all = await getAllAccounts();
          const current = await getAccount(accountId) || acc;
          await saveAccount({ ...current, archived: false, name: uniqueAccountName(current.name, all, accountId) });
          await populateAccountSelects(); await refreshAll();
        }});
        await populateAccountSelects();
        await refreshAll();
      }, false, { okLabel: 'Archive' });
    return;
  }


  showConfirm('Delete Account', `Delete "${acc.name}"? Nothing is using it.`, async () => {
    const savings = getSavingsAccountIds(), excl = getExcludedAccountIds();
    setSavingsAccountIds(savings.filter(i => i !== accountId));
    setExcludedAccountIds(excl.filter(i => i !== accountId));
    await deleteAccount(accountId);
    showToast('Account deleted', 'default', 4000, { label: 'Undo', onClick: async () => {
      await saveAccount(acc);
      if (savings.includes(accountId)) setSavingsAccountIds(savings);
      if (excl.includes(accountId))    setExcludedAccountIds(excl);
      await populateAccountSelects(); await refreshAll();
    }});
    await populateAccountSelects();
    await refreshAll();
  });
}


async function restoreAccount(accountId) {
  const acc = await getAccount(accountId);
  if (!acc) return;
  const all  = await getAllAccounts();
  const name = uniqueAccountName(acc.name, all, accountId);
  await saveAccount({ ...acc, archived: false, name });
  showToast(name !== acc.name ? `Account restored as "${name}" ✓` : 'Account restored ✓', 'success');
  await populateAccountSelects();
  await refreshAll();
}


// ============================================
// POPULATE ACCOUNT DROPDOWNS
// (never overrides what the user — or an edit — has already chosen;
//  defaults for NEW transactions are applied by setDefaultAccount)
// ============================================


async function populateAccountSelects() {
  const accounts = await getAllAccounts();
  const settings = getSettings();


  const selects = [
    'transaction-account','transfer-from','transfer-to','paynow-account',
    'goal-account','filter-account','default-expense-account','default-income-account',
    'debt-account','debt-pay-account'
  ];


  selects.forEach(selectId => {
    const sel = el(selectId);
    if (!sel) return;


    const hasAll  = selectId === 'filter-account';
    const hasNone = ['goal-account','default-expense-account','default-income-account'].includes(selectId);
    const currentVal = sel.value;
    const frag = document.createDocumentFragment();


    const mk = (v, t) => { const o = document.createElement('option'); o.value = v; o.textContent = t; frag.appendChild(o); };
    if (hasAll)  mk('all', 'All Accounts');
    if (hasNone) mk('', 'None');


    accounts.forEach(acc => {
      // archived accounts only stay selectable where they're already chosen (editing history)
      if (acc.archived && acc.id !== currentVal) return;
      mk(acc.id, `${getAccountIcon(acc.type)} ${acc.name}${acc.archived ? ' (archived)' : ''}`);
    });
    sel.replaceChildren(frag);


    if (currentVal && [...sel.options].some(o => o.value === currentVal)) {
      sel.value = currentVal;
    } else if (selectId === 'default-expense-account') {
      sel.value = settings.defaultExpenseAccount || '';
    } else if (selectId === 'default-income-account') {
      sel.value = settings.defaultIncomeAccount || '';
    }
  });
}


// ============================================
// INIT ACCOUNT EVENTS
// ============================================


function initAccountEvents() {
  el('account-save-btn')?.addEventListener('click', withBusy('account-save-btn', saveAccountFromModal));
  qs('#account-modal .modal-close')?.addEventListener('click', closeAccountModal);
  qs('#account-modal .modal-backdrop')?.addEventListener('click', closeAccountModal);
  el('add-account-btn')?.addEventListener('click', () => openAccountModal());


  qsa('.color-option').forEach(opt => {
    opt.addEventListener('click', () => {
      qsa('.color-option').forEach(o => o.classList.remove('active'));
      opt.classList.add('active');
    });
  });


  // logo: live preview + upload
  ['account-name', 'account-bank', 'account-type'].forEach(id => el(id)?.addEventListener('input', updateAccountLogoPreview));
  el('account-type')?.addEventListener('change', updateAccountLogoPreview);
  el('account-logo-upload')?.addEventListener('click', () => el('account-logo-file').click());
  el('account-logo-file')?.addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { _accountLogo = await fileToLogoDataURL(f); updateAccountLogoPreview(); }
    catch (err) { showToast(err.message || 'Could not use that image', 'error'); }
  });
  el('account-logo-remove')?.addEventListener('click', () => { _accountLogo = ''; updateAccountLogoPreview(); });


  initAccountCardGestures();
}


// ============================================
// REORDER ACCOUNTS (writes only what changed)
// ============================================


async function moveAccount(accountId, direction, currentOrder) {
  const list = currentOrder.slice();
  const index = list.findIndex(a => a.id === accountId);
  if (index === -1) return;
  const newIndex = direction === 'up' ? Math.max(0, index - 1) : Math.min(list.length - 1, index + 1);
  if (index === newIndex) return;


  [list[index], list[newIndex]] = [list[newIndex], list[index]];


  const ops = [];
  for (let i = 0; i < list.length; i++) {
    const acc = await getAccount(list[i].id);
    if (acc && acc.order !== i) ops.push({ store: 'accounts', put: { ...acc, order: i } });
  }
  if (ops.length) await applyOps(ops);


  haptic('medium');
  await renderAccountsList();
  await renderAccountCards();
}