/* ============================================
   MY LEDGER — TRANSACTIONS
   ============================================ */

'use strict';

const TX_PAGE_SIZE = 120;

// ============================================
// PRESENTATION HELPER (used by lists, peek sheet, search)
// ============================================

function describeTx(tx, perspectiveAccountId = null, accounts = null, debtsById = null) {
  const isTransfer = tx.type === 'transfer';
  const isPayLater = tx.type === 'paylater';
  const isLoan     = tx.type === 'loan';
  const isIncome   = tx.type === 'income';
  const isFee      = tx.type === 'expense' && !!(tx.transferRef || tx.feeRef);
  const accName = id => { const a = (accounts || []).find(x => x.id === id); return a ? a.name : '?'; };

  let iconMarkup, title, sub = '', cls;
  if (isTransfer)      { iconMarkup = '⇄'; cls = 'transfer'; }
  else if (isPayLater) { iconMarkup = '⏰'; cls = 'paylater'; }
  else if (isLoan)     { iconMarkup = iconHTMLSafe('ti:heart-handshake'); cls = 'loan'; }
  else if (isFee)      { iconMarkup = iconHTMLSafe('ti:receipt'); cls = 'expense'; }
  else                 { iconMarkup = getCategoryIconHTML(tx.category, tx.type, 22); cls = isIncome ? 'income' : 'expense'; }

  title = tx.description || '';
  if (!title) {
    if (isTransfer)      title = 'Transfer';
    else if (isPayLater) title = getCategoryLabel(tx.category, 'expense');
    else if (isLoan)     title = tx.direction === 'in' ? 'Loan money in' : 'Loan money out';
    else                 title = getCategoryLabel(tx.category, tx.type);
  }

  if (isTransfer)        sub = `${accName(tx.fromAccountId)} → ${accName(tx.toAccountId)}`;
  else if (isLoan) {
    const debt = debtsById && debtsById[tx.debtId];
    sub = (debt ? debt.person + ' · ' : '') + (accounts ? accName(tx.accountId) : '');
  }
  else if (tx.vendor)    sub = tx.vendor;
  else if (tx.source)    sub = tx.source;
  else if (accounts)     sub = accName(tx.accountId);

  let delta = 0;
  txEffects(tx).forEach(([id, d]) => { if (!perspectiveAccountId || id === perspectiveAccountId) delta += d; });
  if (isPayLater) delta = -parseAmount(tx.amount);
  return { iconHTML: iconMarkup, title, sub, cls, delta, isFee };
}

function iconHTMLSafe(i) { return iconHTML(i, 22); }

// The category the user has tapped in the form's grid ('' if none)
function selectedCategoryId() {
  const o = qs('#category-grid .cat-option.selected');
  return o ? o.dataset.id : '';
}

// ============================================
// OPEN / CLOSE / RESET TRANSACTION MODAL
// ============================================

async function openTransactionModal(type = 'expense', prefill = {}) {
  const modal     = el('transaction-modal');
  const titleEl   = el('transaction-modal-title');
  const typeInput = el('transaction-type');
  const editing   = !!prefill.id;

  const titles = { expense: 'Add Expense', income: 'Add Income', transfer: 'Add Transfer', paylater: 'Add Pay Later' };
  titleEl.textContent = editing ? 'Edit Transaction' : (titles[type] || 'Add Transaction');
  typeInput.value = type;

  resetTransactionForm();
  updateTransactionFormLayout(type, editing);
  el('transaction-date').value = nowISO();
  toggle('recurring-group', !editing);          // recurring rules are created with NEW entries only

  // a category can come from an existing entry (edit) or from a pasted SMS (new entry)
  renderCategoryGrid(type, prefill.category || null, editing);
  await populateAccountSelects();
  prefillTransactionForm(prefill, type);
  if (!editing) applyDefaultAccount(type, prefill);
  renderVendorPresets(prefill.vendor || '');
  if (typeof initSmartSuggest === 'function') initSmartSuggest(type);

  modal.classList.remove('hidden');
  setTimeout(() => (prefill._focus === 'description' ? el('transaction-description') : el('transaction-amount')).focus(), 250);
}

function closeTransactionModal() {
  el('transaction-modal').classList.add('hidden');
  resetTransactionForm();
}

function resetTransactionForm() {
  el('transaction-id').value           = '';
  el('transaction-amount').value       = '';
  el('transaction-description').value  = '';
  el('transaction-vendor').value       = '';
  el('transaction-source').value       = '';
  el('transaction-note').value         = '';
  el('transfer-fee').value             = '';          // placeholder shows 0.00 — nothing to erase
  if (el('expense-fee')) el('expense-fee').value = '';
  if (el('transaction-momoid')) el('transaction-momoid').value = '';
  el('transaction-recurring').checked  = false;
  el('necessity-slider').value         = 3;
  hide('recurring-options');
  qsa('#category-grid .cat-option').forEach(opt => opt.classList.remove('selected'));
  qsa('.vendor-preset-chip').forEach(chip => chip.classList.remove('selected'));
  const sg = el('smart-suggest'); if (sg) { sg.innerHTML = ''; sg.classList.add('hidden'); }
}

// A date-only value (from a pasted SMS) keeps today's clock time instead of landing at 00:00
function dateForPrefill(d) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(d))) {
    const n = new Date(), pad = x => String(x).padStart(2, '0');
    return `${d}T${pad(n.getHours())}:${pad(n.getMinutes())}`;
  }
  return formatDateForInput(d);
}

function prefillTransactionForm(data, type) {
  if (!data) return;
  if (data.id)          el('transaction-id').value          = data.id;
  if (data.amount)      el('transaction-amount').value      = data.amount;
  if (data.description) el('transaction-description').value = data.description;
  if (data.vendor)      el('transaction-vendor').value      = data.vendor;
  if (data.source)      el('transaction-source').value      = data.source;
  if (data.note)        el('transaction-note').value        = data.note;
  if (data.date)        el('transaction-date').value        = dateForPrefill(data.date);
  if (data.necessity)   el('necessity-slider').value        = data.necessity;
  if (data.accountId)   el('transaction-account').value     = data.accountId;
  if (data.momoId && el('transaction-momoid')) el('transaction-momoid').value = data.momoId;
  if (type === 'expense' && data.fee && el('expense-fee')) el('expense-fee').value = data.fee;

  if (type === 'transfer') {
    const from = data.fromAccountId || data.from;
    const to   = data.toAccountId   || data.to;
    if (from)     el('transfer-from').value = from;
    if (to)       el('transfer-to').value   = to;
    if (data.fee) el('transfer-fee').value  = data.fee;
  }
}

function formatDateForInput(dateStr) {
  const d   = parseDate(dateStr);
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function updateTransactionFormLayout(type, editing = !!el('transaction-id').value) {
  toggle('account-group',       type !== 'transfer' && type !== 'paylater');
  toggle('transfer-from-group', type === 'transfer');
  toggle('transfer-to-group',   type === 'transfer');
  toggle('transfer-fee-group',  type === 'transfer');
  toggle('category-group',      type !== 'transfer');
  toggle('vendor-group',        type === 'expense' || type === 'paylater');
  toggle('source-group',        type === 'income');
  toggle('necessity-group',     type === 'expense' || type === 'paylater');
  toggle('expense-fee-group',   type === 'expense');
  toggle('momo-paste-row',      (type === 'expense' || type === 'income' || type === 'transfer') && !editing);
}

// Defaults apply to NEW entries only (never while editing)
function applyDefaultAccount(type, prefill = {}) {
  if (prefill.accountId || prefill.fromAccountId) return;
  const settings = getSettings();
  const sel = el('transaction-account');
  const has = id => id && sel && [...sel.options].some(o => o.value === id);

  if (type === 'transfer' || !sel) return;
  let pick = '';
  if (type === 'expense' || type === 'paylater') pick = settings.defaultExpenseAccount;
  else if (type === 'income')                    pick = settings.defaultIncomeAccount;
  if (!has(pick)) pick = localStorage.getItem('ml_last_acc_' + (type === 'income' ? 'income' : 'expense'));
  if (has(pick)) sel.value = pick;
}

function rememberAccountChoice(type, accountId) {
  try { localStorage.setItem('ml_last_acc_' + (type === 'income' ? 'income' : 'expense'), accountId); } catch {}
}

// ============================================
// VENDOR PRESETS
// ============================================

function renderVendorPresets(selectedVendor = '') {
  const group = el('vendor-group');
  if (!group) return;
  const old = qs('.vendor-presets', group);
  if (old) old.remove();

  const vendors = getSortedVendors();
  if (vendors.length === 0) return;

  const presetsWrap = document.createElement('div');
  presetsWrap.className = 'vendor-presets';

  vendors.forEach(v => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'vendor-preset-chip' + (v.label === selectedVendor ? ' selected' : '');
    chip.textContent = v.label;
    chip.dataset.label = v.label;
    chip.addEventListener('click', () => {
      const input = el('transaction-vendor');
      const isSelected = chip.classList.contains('selected');
      qsa('.vendor-preset-chip', presetsWrap).forEach(c => c.classList.remove('selected'));
      if (isSelected) { input.value = ''; }
      else { chip.classList.add('selected'); input.value = v.label; input.dispatchEvent(new Event('input', { bubbles: true })); }
      haptic('light');
    });
    presetsWrap.appendChild(chip);
  });

  const input = el('transaction-vendor');
  group.insertBefore(presetsWrap, input);

  if (!input._chipSync) {
    input._chipSync = true;
    input.addEventListener('input', () => {
      const val = input.value.trim().toLowerCase();
      qsa('.vendor-preset-chip', group).forEach(c =>
        c.classList.toggle('selected', c.dataset.label.toLowerCase() === val));
    });
  }
}

// ============================================
// CATEGORY GRID
// ============================================

function renderCategoryGrid(type, selectedId = null, keepOrphan = false) {
  const grid = el('category-grid');
  if (!grid) return;

  const kind = type === 'income' ? 'income' : 'expense';
  let cats = getSortedCategories(kind);
  // editing a transaction whose category was later deleted → keep it selectable (and say so)
  if (keepOrphan && selectedId && !cats.some(c => c.id === selectedId)) {
    cats = [...cats, { id: selectedId, label: 'Unknown category', icon: '📦' }];
  }

  grid.innerHTML = cats.map(cat => `
    <button class="cat-option${cat.id === selectedId ? ' selected' : ''}" data-id="${escapeHTML(cat.id)}" type="button">
      <span class="cat-option-icon">${iconHTML(cat.icon, 24)}</span>
      <span>${escapeHTML(cat.label)}</span>
    </button>`).join('');

  if (!grid._bound) {
    grid._bound = true;
    grid.addEventListener('click', (e) => {
      const opt = e.target.closest('.cat-option');
      if (!opt) return;
      const was = opt.classList.contains('selected');
      qsa('.cat-option', grid).forEach(o => o.classList.remove('selected'));
      if (!was) opt.classList.add('selected');
      haptic('light');
    });
  }
}

function selectCategoryInGrid(catId) {
  let found = false;
  qsa('#category-grid .cat-option').forEach(o => {
    const on = o.dataset.id === catId;
    o.classList.toggle('selected', on);
    if (on) { found = true; o.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  });
  return found;
}

// ============================================
// SAVE TRANSACTION
// ============================================

async function saveTransactionFromModal() {
  const type   = el('transaction-type').value;
  const id     = el('transaction-id').value;
  const amount = round2(parseAmount(el('transaction-amount').value));

  if (!(amount > 0)) { showToast('Please enter a valid amount', 'error'); el('transaction-amount').focus(); return; }
  if (amount > 1e9)  { showToast('That amount is too large', 'error'); return; }

  const dateVal = el('transaction-date').value;
  const when = dateVal ? new Date(dateVal) : null;
  if (!when || isNaN(when.getTime())) { showToast('Please choose a valid date', 'error'); return; }
  const date = when.toISOString();

  const existing = id ? await getTransaction(id) : null;
  if (id && !existing) { showToast('That transaction no longer exists', 'warning'); closeTransactionModal(); await refreshAll(); return; }

  // Start from the existing record so linked fields (payLaterRef, transferRef, …) are never lost
  const tx = {
    ...(existing || {}),
    id:          existing ? existing.id : generateId(),
    type,
    amount,
    date,
    description: el('transaction-description').value.trim().slice(0, 120),
    note:        el('transaction-note').value.trim().slice(0, 500)
  };
  const ops = [];
  let usedVendor = '';      // usage is recorded only after a successful save of a NEW entry

  if (type === 'transfer') {
    const fromId = el('transfer-from').value;
    const toId   = el('transfer-to').value;
    const fee    = round2(parseAmount(el('transfer-fee').value));

    if (!fromId || !toId)  { showToast('Please select both accounts', 'error'); return; }
    if (fromId === toId)   { showToast('From and To accounts must be different', 'error'); return; }
    if (fee < 0)           { showToast('Fee cannot be negative', 'error'); return; }

    tx.fromAccountId = fromId;
    tx.toAccountId   = toId;
    tx.fee           = fee;
    delete tx.accountId;
    const momoIdT = el('transaction-momoid')?.value;
    if (momoIdT) tx.momoId = momoIdT;

    // the fee is a separate expense, LINKED to this transfer so edits/deletes stay consistent
    const all = await getAllTransactions();
    const feeTx = all.find(t => t.transferRef === tx.id);
    if (fee > 0) {
      ops.push({ store: 'transactions', put: {
        ...(feeTx || {}),
        id:          feeTx ? feeTx.id : generateId(),
        type:        'expense',
        amount:      fee,
        date,
        accountId:   fromId,
        category:    'charges',
        description: 'Transfer fee',
        note:        `Fee for transfer of ${formatCurrency(amount)}`,
        transferRef: tx.id
      }});
    } else if (feeTx) {
      ops.push({ store: 'transactions', del: feeTx.id });
    }

  } else if (type === 'paylater') {
    tx.category  = selectedCategoryId() || (existing && existing.category) || 'other';
    tx.vendor    = el('transaction-vendor').value.trim().slice(0, 60);
    tx.necessity = parseInt(el('necessity-slider').value, 10) || 3;
    if (!existing) tx.status = 'pending';
    usedVendor = tx.vendor;

  } else if (type === 'expense') {
    const accountId = el('transaction-account').value;
    if (!accountId) { showToast('Please select an account', 'error'); return; }
    tx.accountId = accountId;
    tx.category  = selectedCategoryId() || (existing && existing.category) || 'other';
    tx.vendor    = el('transaction-vendor').value.trim().slice(0, 60);
    tx.necessity = parseInt(el('necessity-slider').value, 10) || 3;
    usedVendor   = tx.vendor;

    // optional fee/charge → its own LINKED expense (edits & deletes stay in step)
    const fee = round2(parseAmount(el('expense-fee')?.value));
    if (fee < 0) { showToast('Fee cannot be negative', 'error'); return; }
    tx.fee = fee;
    const feeTx = (await getAllTransactions()).find(t => t.feeRef === tx.id);
    if (fee > 0) {
      ops.push({ store: 'transactions', put: {
        ...(feeTx || {}), id: feeTx ? feeTx.id : generateId(), type: 'expense', amount: fee, date,
        accountId, category: 'charges', description: 'Transaction fee',
        note: tx.vendor ? `Fee for payment to ${tx.vendor}` : 'Transaction fee', feeRef: tx.id
      }});
    } else if (feeTx) {
      ops.push({ store: 'transactions', del: feeTx.id });
    }
    const momoId = el('transaction-momoid')?.value;
    if (momoId) tx.momoId = momoId;
    rememberAccountChoice('expense', accountId);

  } else if (type === 'income') {
    const accountId = el('transaction-account').value;
    if (!accountId) { showToast('Please select an account', 'error'); return; }
    tx.accountId = accountId;
    tx.category  = selectedCategoryId() || (existing && existing.category) || 'other';
    tx.source    = el('transaction-source').value.trim().slice(0, 60);
    const momoIdIn = el('transaction-momoid')?.value;
    if (momoIdIn) tx.momoId = momoIdIn;
    rememberAccountChoice('income', accountId);
  }

  // No category chosen? File it automatically — only when the on-device model is very sure.
  let autoCat = null;
  if (!existing && (type === 'expense' || type === 'income' || type === 'paylater') &&
      (!tx.category || tx.category === 'other') && !selectedCategoryId() && typeof smartPickForSave === 'function') {
    const pick = await smartPickForSave({ description: tx.description, vendor: tx.vendor, source: tx.source,
                                          note: tx.note, amount, date }, type);
    if (pick) { tx.category = pick.id; autoCat = pick.id; }
  }

  ops.unshift({ store: 'transactions', put: tx });

  // Recurring rule (new entries only) — saved in the SAME atomic commit
  if (!existing && el('transaction-recurring').checked && type !== 'paylater') {
    const freq = el('recurring-frequency').value;
    const anchor = when.getDate();
    ops.push({ store: 'recurring', put: {
      id:          generateId(),
      type,
      amount,
      category:    tx.category || '',
      description: tx.description,
      vendor:      tx.vendor || '',
      source:      tx.source || '',
      accountId:   tx.accountId || '',
      fromAccountId: tx.fromAccountId || '',
      toAccountId:   tx.toAccountId || '',
      fee:         tx.fee || 0,
      frequency:   freq,
      anchorDay:   anchor,
      nextDate:    getNextDate(date, freq, anchor).toISOString(),
      active:      true
    }});
  }

  await applyOps(ops);
  if (!existing) {
    if (usedVendor) recordVendorUsage(usedVendor);
    if (type !== 'transfer' && tx.category) recordCategoryUsage(tx.category);
  }
  if (typeof learnFromTransaction === 'function') learnFromTransaction(tx);

  closeTransactionModal();
  if (autoCat) {
    const c = getCategoryById(autoCat, type === 'income' ? 'income' : 'expense');
    showToast(`Saved ✓ Filed under ${iconText(c.icon)} ${c.label}`.replace('  ', ' '), 'success', 5500, {
      label: 'Undo category',
      onClick: async () => { const fresh = await getTransaction(tx.id); if (fresh) { await saveTransaction({ ...fresh, category: 'other' }); await refreshAll(); showToast('Category cleared', 'default', 1800); } }
    });
  } else {
    showToast(existing ? 'Transaction updated ✓' : 'Saved ✓', 'success');
  }
  haptic('medium');
  await refreshAll();
}

// ============================================
// PAY LATER — PAY NOW (single)
// ============================================

async function openPayNowModal(payLaterId) {
  const tx = await getTransaction(payLaterId);
  if (!tx) return;
  if (tx.status !== 'pending') { showToast('This item is already paid', 'warning'); await refreshAll(); return; }

  el('paynow-paylater-id').value = payLaterId;
  el('paynow-amount').value      = tx.amount;
  el('paynow-date').value        = nowISO();
  if (el('paynow-note')) el('paynow-note').value = '';

  el('paynow-summary').innerHTML = `
    <div class="paynow-summary-label">Paying for</div>
    <div class="paynow-summary-desc">${escapeHTML(tx.description || getCategoryLabel(tx.category, 'expense'))}</div>
    ${tx.vendor ? `<div class="paynow-summary-vendor">📍 ${escapeHTML(tx.vendor)}</div>` : ''}
    <div class="paynow-summary-amount">${formatCurrency(tx.amount)}</div>`;

  await populateAccountSelects();
  const def = getSettings().defaultExpenseAccount || localStorage.getItem('ml_last_acc_expense');
  const sel = el('paynow-account');
  if (def && [...sel.options].some(o => o.value === def)) sel.value = def;

  el('paynow-modal').classList.remove('hidden');
  setTimeout(() => el('paynow-amount').focus(), 250);
}

function closePayNowModal() {
  el('paynow-modal').classList.add('hidden');
}

async function confirmPayNow() {
  const payLaterId = el('paynow-paylater-id').value;
  const accountId  = el('paynow-account').value;
  const amount     = round2(parseAmount(el('paynow-amount').value));
  const dateVal    = el('paynow-date').value;
  const note       = el('paynow-note')?.value?.trim() || '';

  if (!accountId)    { showToast('Please select an account', 'error'); return; }
  if (!(amount > 0)) { showToast('Please enter the amount paid', 'error'); return; }
  const when = dateVal ? new Date(dateVal) : null;
  if (!when || isNaN(when.getTime())) { showToast('Please choose a valid date', 'error'); return; }

  try {
    await settlePayLater(payLaterId, { accountId, amount, date: when.toISOString(), note });
  } catch (e) {
    showToast(e.message === 'Already paid' ? 'This item is already paid' : (e.message || 'Could not record payment'), 'warning');
    closePayNowModal();
    await refreshAll();
    return;
  }
  rememberAccountChoice('expense', accountId);
  closePayNowModal();
  showToast('Payment recorded ✓', 'success');
  haptic('medium');
  await refreshAll();
}

// ============================================
// BULK PAY LATER
// ============================================

let bulkSelectedIds = new Set();
let bulkModeActive  = false;

function initBulkPayLater() {
  const toggleBtn = el('bulk-select-toggle');
  if (!toggleBtn) return;
  toggleBtn.addEventListener('click', () => {
    bulkModeActive = !bulkModeActive;
    bulkSelectedIds.clear();
    toggleBtn.classList.toggle('active', bulkModeActive);
    toggleBtn.textContent = bulkModeActive ? 'Cancel' : 'Select Multiple';
    renderPayLaterPage();
  });
}

async function openBulkPayModal() {
  if (bulkSelectedIds.size === 0) { showToast('Select at least one item', 'warning'); return; }

  const allTx    = await getAllTransactions();
  const selected = allTx.filter(tx => bulkSelectedIds.has(tx.id) && tx.type === 'paylater' && tx.status === 'pending');
  if (!selected.length) { showToast('Nothing left to pay', 'warning'); bulkSelectedIds.clear(); await refreshAll(); return; }
  const total = selected.reduce((s, tx) => s + parseAmount(tx.amount), 0);

  el('bulk-pay-sheet')?.remove();
  const sheet = document.createElement('div');
  sheet.id = 'bulk-pay-sheet';
  sheet.className = 'modal';
  sheet.innerHTML = `
    <div class="modal-backdrop"></div>
    <div class="modal-sheet" style="max-height:85vh">
      <div class="modal-handle"></div>
      <div class="modal-header">
        <button class="modal-close" type="button">✕</button>
        <span class="modal-title">Pay ${selected.length} Items</span>
        <button class="modal-save" id="bulk-pay-confirm" type="button">Pay</button>
      </div>
      <div class="modal-body">
        <div class="paynow-summary" style="margin-bottom:16px">
          <div class="paynow-summary-label">${selected.length} item${selected.length > 1 ? 's' : ''} selected</div>
          <div class="paynow-summary-amount">${formatCurrency(total)}</div>
        </div>
        <div class="bulk-pay-items-list">
          ${selected.map(tx => `
            <div class="bulk-pay-item-row">
              <div class="bulk-pay-item-desc">${escapeHTML(tx.description || getCategoryLabel(tx.category, 'expense'))}
                ${tx.vendor ? `<span style="color:var(--text3)"> · ${escapeHTML(tx.vendor)}</span>` : ''}</div>
              <div class="bulk-pay-item-amount">${formatCurrency(tx.amount)}</div>
            </div>`).join('')}
        </div>
        <div class="form-group"><label for="bulk-pay-account">Pay From Account</label>
          <select id="bulk-pay-account" class="form-select"></select></div>
        <div class="form-group"><label for="bulk-pay-date">Date Paid</label>
          <input type="datetime-local" id="bulk-pay-date" class="form-input" value="${nowISO()}" /></div>
        <div class="form-group"><label for="bulk-pay-note">Note (optional)</label>
          <input type="text" id="bulk-pay-note" class="form-input" placeholder="e.g. Paid all at once" /></div>
        <div class="form-bottom-space"></div>
      </div>
    </div>`;
  document.body.appendChild(sheet);

  const close = () => sheet.remove();
  qs('.modal-backdrop', sheet).addEventListener('click', close);
  qs('.modal-close', sheet).addEventListener('click', close);

  const accSel = el('bulk-pay-account');
  (await getAllAccounts()).filter(a => !a.archived).forEach(acc => {
    const opt = document.createElement('option');
    opt.value = acc.id;
    opt.textContent = `${getAccountIcon(acc.type)} ${acc.name}`;
    accSel.appendChild(opt);
  });
  const def = getSettings().defaultExpenseAccount;
  if (def && [...accSel.options].some(o => o.value === def)) accSel.value = def;

  el('bulk-pay-confirm').addEventListener('click', withBusy('bulk-pay-confirm', async () => {
    const accountId = accSel.value;
    const when = el('bulk-pay-date').value ? new Date(el('bulk-pay-date').value) : null;
    const note = el('bulk-pay-note').value.trim();
    if (!accountId) { showToast('Please select an account', 'error'); return; }
    if (!when || isNaN(when.getTime())) { showToast('Please choose a valid date', 'error'); return; }

    const n = await settlePayLaterMany([...bulkSelectedIds], { accountId, date: when.toISOString(), note });
    close();
    bulkSelectedIds.clear();
    bulkModeActive = false;
    const tb = el('bulk-select-toggle');
    if (tb) { tb.classList.remove('active'); tb.textContent = 'Select Multiple'; }
    if (n > 0) showToast(`${n} payment${n === 1 ? '' : 's'} recorded ✓`, 'success');
    else       showToast('Nothing was paid — those items may already be paid', 'warning');
    haptic('medium');
    await refreshAll();
  }));
}

// ============================================
// RENDER TRANSACTION LIST
// ============================================

async function renderTransactionList(containerId, options = {}) {
  const container = el(containerId);
  if (!container) return;

  const [allTx, accounts, debts] = await Promise.all([getAllTransactions(), getAllAccounts(), getAllDebts()]);
  let transactions = allTx;

  if (options.type && options.type !== 'all') {
    transactions = transactions.filter(tx => tx.type === options.type);
  }
  if (options.accountId && options.accountId !== 'all') {
    transactions = transactions.filter(tx => txEffects(tx).some(([id]) => id === options.accountId));
  }
  if (options.category) {
    transactions = transactions.filter(tx => (tx.category || 'other') === options.category);
  }
  if (options.period) {
    transactions = filterByPeriod(transactions, options.period, options.dateFrom, options.dateTo);
  }
  if (options.plFilter && options.plFilter !== 'all') {
    transactions = transactions.filter(tx => {
      if (options.plFilter === 'pending') return tx.type === 'paylater' && tx.status === 'pending';
      if (options.plFilter === 'paid')    return tx.type === 'paylater' && tx.status === 'paid';
      return true;
    });
  }
  if (options.limit) transactions = transactions.slice(0, options.limit);

  if (transactions.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">📋</div>
        <p>No transactions</p>
        <span>Nothing to show here yet</span>
      </div>`;
    return;
  }

  // progressive rendering (keeps big histories fast)
  const sig = JSON.stringify([options.type, options.accountId, options.category, options.period, options.dateFrom, options.dateTo, options.plFilter]);
  if (container._sig !== sig) { container._sig = sig; container._shown = TX_PAGE_SIZE; }
  const paged = !options.limit;
  const shown = paged ? container._shown : transactions.length;
  const slice = transactions.slice(0, shown);
  const remaining = transactions.length - slice.length;

  let runningBalances = {};
  if (options.accountId && options.accountId !== 'all') {
    runningBalances = await getRunningBalances(options.accountId);
  }
  const debtsById = Object.fromEntries(debts.map(d => [d.id, d]));

  const groups = new Map();
  slice.forEach(tx => {
    const label = formatDate(tx.date);
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(tx);
  });

  container.innerHTML = [...groups.entries()].map(([dateLabel, txs]) => {
    let net = 0;
    txs.forEach(t => {
      if (t.type === 'income') net += parseAmount(t.amount);
      else if (t.type === 'expense') net -= parseAmount(t.amount);
    });
    const totalHTML = net !== 0 && !options.hideDayTotals
      ? `<span class="tx-date-total ${net > 0 ? 'income' : 'expense'}">${net > 0 ? '+' : '-'}${maskMoney(Math.abs(net))}</span>` : '';
    return `
    <div class="tx-date-group">
      <div class="tx-date-label"><span>${escapeHTML(dateLabel)}</span>${totalHTML}</div>
      ${txs.map(tx => renderTxItem(tx, accounts, runningBalances, options.bulkMode, bulkSelectedIds, debtsById)).join('')}
    </div>`;
  }).join('') + (remaining > 0
    ? `<button type="button" class="btn-ghost tx-show-more" data-more="1">Show ${Math.min(remaining, TX_PAGE_SIZE)} more · ${remaining} left</button>` : '');

  if (!container._delegated) {
    container._delegated = true;
    container.addEventListener('click', (e) => onTxListClick(e, container));
    container.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('tx-item')) {
        e.preventDefault(); e.target.click();
      }
    });
  }
  container._bulkMode = !!options.bulkMode;
  container._rerender = () => renderTransactionList(containerId, options);
}

function onTxListClick(e, container) {
  const more = e.target.closest('[data-more]');
  if (more) { container._shown += TX_PAGE_SIZE; container._rerender(); return; }

  const payBtn = e.target.closest('.pay-now-btn');
  if (payBtn) { e.stopPropagation(); haptic('medium'); openPayNowModal(payBtn.dataset.id); return; }

  const check = e.target.closest('.tx-select-check');
  if (check) { e.stopPropagation(); toggleBulkSelect(check); return; }

  const item = e.target.closest('.tx-item');
  if (!item) return;
  if (container._bulkMode && item.dataset.type === 'paylater') {
    const c = qs('.tx-select-check', item);
    if (c) toggleBulkSelect(c);
    return;
  }
  openTxDetailSheet(item.dataset.id);
}

function toggleBulkSelect(check) {
  const id = check.dataset.id;
  const item = check.closest('.tx-item');
  if (bulkSelectedIds.has(id)) {
    bulkSelectedIds.delete(id);
    check.classList.remove('checked'); check.textContent = '';
    item?.classList.remove('selected-for-pay');
  } else {
    bulkSelectedIds.add(id);
    check.classList.add('checked'); check.textContent = '✓';
    item?.classList.add('selected-for-pay');
  }
  haptic('light');
  updateBulkPayBar();
}

// ============================================
// RENDER SINGLE TX ITEM
// ============================================

function renderTxItem(tx, accounts = [], runningBalances = {}, bulkMode = false, selectedIds = new Set(), debtsById = null) {
  const isPayLater = tx.type === 'paylater';
  const isPending  = isPayLater && tx.status === 'pending';
  const isPaid     = isPayLater && tx.status === 'paid';
  const isSelected = selectedIds.has(tx.id);
  const d = describeTx(tx, null, accounts, debtsById);

  let sign = '';
  if (tx.type === 'income') sign = '+';
  else if (tx.type === 'expense' || isPayLater) sign = '-';
  else if (tx.type === 'loan') sign = tx.direction === 'in' ? '+' : '-';

  const runBal = runningBalances[tx.id];
  const runBalStr = runBal !== undefined
    ? `<div class="tx-running-balance">Balance after: ${maskMoney(runBal)}</div>` : '';

  let rightExtra = '';
  if (bulkMode && isPending) {
    rightExtra = `<div class="tx-select-check ${isSelected ? 'checked' : ''}" data-id="${escapeHTML(tx.id)}">${isSelected ? '✓' : ''}</div>`;
  } else if (isPending) {
    rightExtra = `<button class="pay-now-btn" type="button" data-id="${escapeHTML(tx.id)}">PAY NOW</button>`;
  } else if (isPaid) {
    rightExtra = `<span class="paid-badge">PAID ✓</span>`;
  }

  return `
    <div class="tx-item ${isPending ? 'paylater-pending' : ''} ${isSelected ? 'selected-for-pay' : ''}"
         data-id="${escapeHTML(tx.id)}" data-type="${escapeHTML(tx.type)}" role="button" tabindex="0">
      <div class="tx-icon ${d.cls}">${d.iconHTML}</div>
      <div class="tx-details">
        <div class="tx-description">${escapeHTML(d.title)}</div>
        <div class="tx-meta">${escapeHTML(d.sub)}</div>
        ${runBalStr}
      </div>
      <div class="tx-right">
        <div class="tx-amount ${d.cls}">${sign}${maskMoney(tx.amount)}</div>
        <div class="tx-time">${escapeHTML(formatTime(tx.date))}</div>
        ${rightExtra}
      </div>
    </div>`;
}

// ============================================
// BULK PAY BAR
// ============================================

async function updateBulkPayBar() {
  let bar = el('bulk-pay-action-bar');
  if (bulkSelectedIds.size === 0) { bar?.remove(); return; }

  const txs = await getAllTransactions();
  const selected = txs.filter(tx => bulkSelectedIds.has(tx.id));
  const total = selected.reduce((s, tx) => s + parseAmount(tx.amount), 0);

  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'bulk-pay-action-bar';
    bar.className = 'bulk-pay-bar';
    el('page-paylater')?.appendChild(bar);
  }
  bar.innerHTML = `
    <div>
      <div class="bulk-pay-info">${bulkSelectedIds.size} selected</div>
      <div class="bulk-pay-total">${formatCurrency(total)}</div>
    </div>
    <button class="btn-accent-small" id="bulk-pay-now-btn" type="button">Pay All</button>`;
  el('bulk-pay-now-btn')?.addEventListener('click', openBulkPayModal);
}

// ============================================
// TX DETAIL / OPTIONS SHEET
// ============================================

async function openTxDetailSheet(txOrId) {
  const tx = typeof txOrId === 'string' ? await getTransaction(txOrId) : txOrId;
  if (!tx) return;
  showTxOptions(tx, await getAllAccounts());
}

function txLinkNote(tx) {
  if (tx.type === 'expense' && tx.payLaterRef) return 'This is the payment for a Pay Later item. Deleting it moves that item back to “pending”.';
  if (tx.type === 'paylater' && tx.status === 'paid') return 'This item has been paid. Deleting it also removes its payment.';
  if (tx.type === 'expense' && (tx.transferRef || tx.feeRef)) return 'This is a fee that belongs to another entry. Edit that entry to change it.';
  if (tx.type === 'expense' && tx.fee > 0) return 'Deleting this also removes its fee.';
  if (tx.type === 'transfer' && tx.fee > 0) return 'Deleting this transfer also removes its fee.';
  if (tx.type === 'loan') return 'Loan entries are managed from Debts & Loans.';
  return '';
}

function canEditTx(tx) {
  if (tx.type === 'loan') return false;
  if (tx.type === 'paylater' && tx.status !== 'pending') return false;   // paid → would desync its payment
  if (tx.type === 'paylater') return false;                                  // pending uses Pay Now / delete
  if (tx.type === 'expense' && (tx.payLaterRef || tx.transferRef || tx.feeRef)) return false;
  return true;
}

function showTxOptions(tx, accounts) {
  el('tx-options-sheet')?.remove();

  const isPayLaterPending = tx.type === 'paylater' && tx.status === 'pending';
  const d = describeTx(tx, null, accounts);
  const note = txLinkNote(tx);
  const editable = canEditTx(tx) || isPayLaterPending;

  const sheet = document.createElement('div');
  sheet.id = 'tx-options-sheet';
  sheet.className = 'modal';
  sheet.innerHTML = `
    <div class="modal-backdrop"></div>
    <div class="modal-sheet" style="max-height:70vh">
      <div class="modal-handle"></div>
      <div style="padding:16px">
        <div style="font-weight:600;font-size:16px;margin-bottom:4px">${escapeHTML(d.title)}</div>
        <div style="color:var(--text2);font-size:13px;margin-bottom:${note ? '8px' : '20px'}">
          ${escapeHTML(formatDateTime(tx.date))} · ${maskMoney(tx.amount)}</div>
        ${note ? `<div class="tx-link-note">${escapeHTML(note)}</div>` : ''}
        <div style="display:flex;flex-direction:column;gap:2px">
          ${editable ? `
            <button class="more-item" id="tx-opt-edit" type="button">
              <span class="more-item-icon">✏️</span><span class="more-item-label">Edit</span></button>` : ''}
          ${isPayLaterPending ? `
            <button class="more-item" id="tx-opt-paynow" type="button">
              <span class="more-item-icon">💳</span><span class="more-item-label">Pay Now</span></button>` : ''}
          ${tx.type === 'loan' ? `
            <button class="more-item" id="tx-opt-loan" type="button">
              <span class="more-item-icon">🤝</span><span class="more-item-label">Open in Debts & Loans</span></button>` : ''}
          <button class="more-item settings-danger" id="tx-opt-delete" type="button">
            <span class="more-item-icon">🗑️</span><span class="more-item-label">Delete</span></button>
        </div>
      </div>
    </div>`;

  document.body.appendChild(sheet);
  const close = () => sheet.remove();
  qs('.modal-backdrop', sheet).addEventListener('click', close);
  sheet.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });

  el('tx-opt-edit')?.addEventListener('click', () => { close(); openTransactionModal(tx.type, tx); });
  el('tx-opt-paynow')?.addEventListener('click', () => { close(); openPayNowModal(tx.id); });
  el('tx-opt-loan')?.addEventListener('click', () => { close(); navigateTo('debts'); });
  el('tx-opt-delete').addEventListener('click', () => { close(); deleteTransactionWithUndo(tx); });
}

// Delete with an Undo toast; cascades (and says so) when records are linked
function deleteTransactionWithUndo(tx) {
  const note = txLinkNote(tx);
  const isFeeEntry = tx.type === 'expense' && !!(tx.transferRef || tx.feeRef);
  const run = async () => {
    const snap = await deleteTransactionCascade(tx.id);
    if (!snap) { await refreshAll(); return; }
    haptic('medium');
    showToast(snap.count > 1 ? `Deleted ${snap.count} linked entries` : 'Transaction deleted', 'default', 5000, {
      label: 'Undo',
      onClick: async () => { await restoreSnapshot(snap); showToast('Restored ✓', 'success'); await refreshAll(); }
    });
    await refreshAll();
  };
  if (tx.type === 'loan' && tx.loanRole === 'principal') {
    showConfirm('Delete this loan?', 'This removes the loan and all of its repayments, and puts the money back where it was.', run, true, { okLabel: 'Delete loan' });
  } else if (tx.type === 'loan') {
    showConfirm('Delete this repayment?', 'The amount will be owed again and the account balance will go back.', run, true);
  } else if (isFeeEntry) {
    showConfirm('Delete this fee?', 'Only the fee is removed. The entry it belongs to stays, and its fee goes back to 0.', run, true);
  } else if (note) {
    showConfirm('Delete transaction', note, run, true);
  } else {
    run();
  }
}

// ============================================
// INIT TRANSACTION EVENTS
// ============================================

function initTransactionEvents() {
  el('transaction-save-btn').addEventListener('click', withBusy('transaction-save-btn', saveTransactionFromModal));
  qs('#transaction-modal .modal-close').addEventListener('click', closeTransactionModal);
  qs('#transaction-modal .modal-backdrop').addEventListener('click', closeTransactionModal);

  el('transaction-recurring').addEventListener('change', function () {
    toggle('recurring-options', this.checked);
  });

  el('fab-income').addEventListener('click',   () => { closeFabMenu(); openTransactionModal('income');   });
  el('fab-expense').addEventListener('click',  () => { closeFabMenu(); openTransactionModal('expense');  });
  el('fab-transfer').addEventListener('click', () => { closeFabMenu(); openTransactionModal('transfer'); });
  el('fab-paylater').addEventListener('click', () => { closeFabMenu(); openTransactionModal('paylater'); });

  el('qa-expense').addEventListener('click',  () => openTransactionModal('expense'));
  el('qa-income').addEventListener('click',   () => openTransactionModal('income'));
  el('qa-transfer').addEventListener('click', () => openTransactionModal('transfer'));
  el('qa-paylater').addEventListener('click', () => openTransactionModal('paylater'));

  el('paynow-save-btn').addEventListener('click', withBusy('paynow-save-btn', confirmPayNow));
  qs('#paynow-modal .modal-close').addEventListener('click', closePayNowModal);
  qs('#paynow-modal .modal-backdrop').addEventListener('click', closePayNowModal);
}

// ============================================
// TRANSACTION PAGE FILTERS
// ============================================

let txFilters = { type: 'all', accountId: 'all', category: '', period: 'month', dateFrom: '', dateTo: '' };

function initTransactionFilters() {
  qsa('#page-transactions .filter-chip[data-filter]').forEach(chip => {
    chip.addEventListener('click', () => {
      qsa('#page-transactions .filter-chip[data-filter]').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      txFilters.type = chip.dataset.filter;
      renderAllTransactions();
    });
  });

  el('filter-account').addEventListener('change', () => {
    txFilters.accountId = el('filter-account').value;
    renderAllTransactions();
  });

  el('filter-period').addEventListener('change', () => {
    txFilters.period = el('filter-period').value;
    toggle('custom-date-range', txFilters.period === 'custom');
    renderAllTransactions();
  });

  el('apply-date-range').addEventListener('click', () => {
    txFilters.dateFrom = el('date-from').value;
    txFilters.dateTo   = el('date-to').value;
    renderAllTransactions();
  });
}

// Jump to the Transactions page filtered to one account
async function showAccountTransactions(accountId) {
  txFilters = { type: 'all', accountId, category: '', period: 'all', dateFrom: '', dateTo: '' };
  await populateAccountSelects();
  if (el('filter-account')) el('filter-account').value = accountId;
  if (el('filter-period'))  el('filter-period').value  = 'all';
  hide('custom-date-range');
  qsa('#page-transactions .filter-chip[data-filter]').forEach(c => c.classList.toggle('active', c.dataset.filter === 'all'));
  navigateTo('transactions');
}

async function renderAccountBanner() {
  let banner = el('tx-account-banner');
  const list = el('all-transactions');
  if (!list) return;
  if (txFilters.accountId === 'all' && !txFilters.category) { banner?.remove(); return; }

  let html = '';
  if (txFilters.accountId !== 'all') {
    const acc = (await getAllAccountsWithBalances()).find(a => a.id === txFilters.accountId);
    if (!acc) { txFilters.accountId = 'all'; return renderAccountBanner(); }
    html += `<span class="peek-dot" style="background:${safeColor(acc.color)}"></span>
      <div class="tx-account-banner-text"><b>${escapeHTML(acc.name)}</b>
        <span>Balance ${maskBalance(acc.balance, 'acc_' + acc.id)}</span></div>`;
  }
  if (txFilters.category) {
    const c = getCategoryById(txFilters.category, txFilters.type === 'income' ? 'income' : 'expense');
    html += `<div class="tx-account-banner-text"><b>${iconHTML(c.icon, 18)} ${escapeHTML(c.label)}</b>
      <span>Category filter</span></div>`;
  }
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'tx-account-banner';
    banner.className = 'tx-account-banner';
    list.parentNode.insertBefore(banner, list);
  }
  banner.innerHTML = html + `<button type="button" class="btn-ghost" id="tx-account-clear">Clear</button>`;
  el('tx-account-clear').onclick = () => {
    txFilters.accountId = 'all';
    txFilters.category = '';
    el('filter-account').value = 'all';
    renderAllTransactions();
  };
}

async function renderAllTransactions() {
  await renderAccountBanner();
  await renderTransactionList('all-transactions', {
    type:      txFilters.type,
    accountId: txFilters.accountId,
    category:  txFilters.category,
    period:    txFilters.period,
    dateFrom:  txFilters.dateFrom,
    dateTo:    txFilters.dateTo
  });
}

// ============================================
// PAY LATER PAGE
// ============================================

let plFilter = 'pending';

function initPayLaterFilters() {
  qsa('#page-paylater .filter-chip[data-pl-filter]').forEach(chip => {
    chip.addEventListener('click', () => {
      qsa('#page-paylater .filter-chip[data-pl-filter]').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      plFilter = chip.dataset.plFilter;
      renderPayLaterPage();
    });
  });
}

async function renderPayLaterPage() {
  const pending = await getPendingPayLater();
  const total   = pending.reduce((s, tx) => s + parseAmount(tx.amount), 0);

  setText('pl-total', maskMoney(total));
  setText('pl-count', pending.length);
  el('bulk-pay-action-bar')?.remove();

  await renderTransactionList('paylater-list', {
    type: 'paylater', plFilter, bulkMode: bulkModeActive, hideDayTotals: true
  });
  if (bulkModeActive) updateBulkPayBar();
}

// ============================================
// PAY LATER BANNER (home page)
// ============================================

async function updatePayLaterBanner() {
  const pending = await getPendingPayLater();
  const banner  = el('pay-later-banner');
  if (!banner) return;
  if (pending.length === 0) { hide(banner); return; }
  const total = pending.reduce((s, tx) => s + parseAmount(tx.amount), 0);
  setText('pay-later-count', `${pending.length} item${pending.length > 1 ? 's' : ''} · ${maskMoney(total)}`);
  show(banner);
}