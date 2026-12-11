/* ============================================
   MY LEDGER — DEBTS & LOANS
   debtType 'owed' = money I LENT (they owe me)
   debtType 'owe'  = money I BORROWED (I owe them)


   Linked to accounts through 'loan' transactions:
     lend  → principal entry, money OUT of the account
     get repaid → repayment entry, money IN
     borrow → principal entry, money IN
     repay → repayment entry, money OUT
   ============================================ */


'use strict';


let activeDebtTab = 'owe';
let _debtsReq = 0;


const dueDay = v => parseDate(String(v).split('T')[0]);   // date-only, local, old ISO records too


// Totals used by Stats / notifications
async function getDebtTotals() {
  const debts = await getAllDebts();
  let owedToMe = 0, iOwe = 0, overdue = 0;
  const now = Date.now();
  debts.forEach(d => {
    if (d.status === 'paid') return;
    const rem = parseAmount(d.remaining);
    if (rem <= 0) return;
    if (d.debtType === 'owed') owedToMe += rem; else iOwe += rem;
    if (d.dueDate && dueDay(d.dueDate).getTime() + 86400000 <= now) overdue++;
  });
  return { owedToMe: round2(owedToMe), iOwe: round2(iOwe), overdue };
}


function loanDirection(debtType, role) {
  // principal: lend = out, borrow = in ; repayment: opposite
  const lend = debtType === 'owed';
  if (role === 'principal') return lend ? 'out' : 'in';
  return lend ? 'in' : 'out';
}


// ============================================
// RENDER DEBTS LIST
// ============================================


async function renderDebts() {
  const container = el('debts-list');
  if (!container) return;


  const req = ++_debtsReq;
  const [allDebts, accounts] = await Promise.all([getAllDebts(), getAllAccounts()]);
  if (req !== _debtsReq) return;                       // a newer render started (tab switched)
  const debts = allDebts.filter(d => d.debtType === activeDebtTab);


  if (debts.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">${activeDebtTab === 'owe' ? '💳' : '💰'}</div>
        <p>${activeDebtTab === 'owe' ? 'No debts recorded' : 'Nobody owes you anything'}</p>
        <span>Tap + to add one</span>
      </div>`;
    return;
  }


  const totalRemaining = debts
    .filter(d => d.status !== 'paid')
    .reduce((s, d) => s + parseAmount(d.remaining), 0);


  container.innerHTML = `
    <div class="debt-summary-box">
      <div class="debt-summary-label">${activeDebtTab === 'owe' ? 'Total You Owe' : 'Total Owed to You'}</div>
      <div class="debt-summary-value" style="color:${activeDebtTab === 'owe' ? 'var(--expense)' : 'var(--income)'}">
        ${maskMoney(totalRemaining)}
      </div>
    </div>
    ${debts.map(debt => renderDebtCard(debt, accounts)).join('')}`;


  bindDebtListEvents(container);
}


function renderDebtCard(debt, accounts) {
  const remaining = parseAmount(debt.remaining);
  const original  = parseAmount(debt.amount);
  const isPaid    = debt.status === 'paid' || remaining <= 0;
  const isOverdue = !!debt.dueDate && !isPaid && (dueDay(debt.dueDate).getTime() + 86400000 <= Date.now());
  const paidSoFar = Math.max(0, original - remaining);
  const pct       = percentage(paidSoFar, original);
  const isOwed    = debt.debtType === 'owed';
  const acc       = debt.accountId ? accounts.find(a => a.id === debt.accountId) : null;
  const id        = escapeHTML(debt.id);


  const dueLabel = debt.dueDate
    ? dueDay(debt.dueDate).toLocaleDateString('en-GH', { day: 'numeric', month: 'short', year: 'numeric' }) : '';


  return `
    <div class="debt-card">
      <div class="debt-header">
        <div>
          <div class="debt-person">${escapeHTML(debt.person)}</div>
          ${dueLabel ? `<div class="debt-due ${isOverdue ? 'overdue' : ''}">📅 Due: ${escapeHTML(dueLabel)}${isOverdue ? ' ⚠️ Overdue' : ''}</div>` : ''}
          ${acc ? `<div class="debt-linked">${isOwed ? 'Lent from' : 'Received into'} ${escapeHTML(acc.name)}${acc.archived ? ' (archived)' : ''}</div>` : ''}
          ${debt.note ? `<div class="debt-note">${escapeHTML(debt.note)}</div>` : ''}
        </div>
        <div style="display:flex;gap:4px">
          <button class="acf-action-btn edit-debt-btn" data-id="${id}" aria-label="Edit">✏️</button>
          <button class="acf-action-btn delete-debt-btn" data-id="${id}" aria-label="Delete">🗑️</button>
        </div>
      </div>


      <div class="debt-amounts">
        <div>
          <div class="debt-original">Original: ${maskMoney(original)}</div>
          ${paidSoFar > 0 ? `<div class="debt-paidsofar">${isOwed ? 'Received back' : 'Paid'}: ${maskMoney(paidSoFar)}</div>` : ''}
        </div>
        <div class="debt-remaining ${isOwed ? 'owed' : ''}"
             style="color:${isPaid ? 'var(--income)' : isOwed ? 'var(--income)' : 'var(--expense)'}">
          ${isPaid ? '✅ Paid' : maskMoney(remaining)}
        </div>
      </div>


      ${!isPaid && original > 0 ? `
        <div class="budget-progress-bar" style="margin-bottom:12px">
          <div class="budget-progress-fill" style="width:${pct}%;background:${isOwed ? 'var(--income)' : 'var(--expense)'}"></div>
        </div>` : ''}


      ${isPaid
        ? `<span class="debt-status paid">✓ Fully ${isOwed ? 'Received' : 'Paid'}</span>`
        : `<div style="display:flex;gap:8px;margin-top:4px">
             <button class="btn-accent-small partial-pay-btn" data-id="${id}"
                     style="flex:1;background:var(--bg3);color:var(--text2);border:1px solid var(--border)">
               ${isOwed ? 'Record Repayment' : 'Record Payment'}
             </button>
             <button class="btn-accent-small mark-paid-debt-btn" data-id="${id}" style="flex:1">
               ${isOwed ? 'Got It All ✓' : 'Mark Paid ✓'}
             </button>
           </div>`}
    </div>`;
}


function bindDebtListEvents(container) {
  if (container._bound) return;
  container._bound = true;
  container.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-id]');
    if (!btn) return;
    e.stopPropagation();
    const id = btn.dataset.id;
    if (btn.classList.contains('edit-debt-btn'))      openDebtModal(id);
    else if (btn.classList.contains('delete-debt-btn')) confirmDeleteDebt(id);
    else if (btn.classList.contains('partial-pay-btn')) openPartialPayment(id, false);
    else if (btn.classList.contains('mark-paid-debt-btn')) openPartialPayment(id, true);
  });
}


// ============================================
// DELETE (reverses its account entries; Undo restores everything)
// ============================================


async function confirmDeleteDebt(debtId) {
  const debt = await dbGet('debts', debtId);
  if (!debt) return;
  const txs = (await getAllTransactions()).filter(t => t.debtId === debtId);


  const run = async () => {
    const ops = [{ store: 'debts', del: debtId }, ...txs.map(t => ({ store: 'transactions', del: t.id }))];
    await applyOps(ops);
    showToast('Removed', 'default', 5000, { label: 'Undo', onClick: async () => {
      await restoreSnapshot({ modified: [], deleted: [{ store: 'debts', item: debt }, ...txs.map(t => ({ store: 'transactions', item: t }))] });
      await refreshAll(); await renderDebts();
    }});
    await refreshAll();
    await renderDebts();
  };


  showConfirm('Delete Entry',
    txs.length
      ? `This removes the record and its ${txs.length} account entr${txs.length > 1 ? 'ies' : 'y'}, putting the money back where it was.`
      : 'Remove this debt record?', run);
}


// ============================================
// RECORD PAYMENT / REPAYMENT
// ============================================


async function openPartialPayment(debtId, payAll = false) {
  const debt = await dbGet('debts', debtId);
  if (!debt) return;
  const remaining = parseAmount(debt.remaining);
  const isOwed = debt.debtType === 'owed';


  el('partial-pay-sheet')?.remove();
  const sheet = document.createElement('div');
  sheet.id = 'partial-pay-sheet';
  sheet.className = 'modal';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.innerHTML = `
    <div class="modal-backdrop"></div>
    <div class="modal-sheet" style="max-height:80vh">
      <div class="modal-handle"></div>
      <div class="modal-header">
        <button class="modal-close" type="button" aria-label="Close">✕</button>
        <span class="modal-title">${isOwed ? 'Record Repayment' : 'Record Payment'}</span>
        <button class="modal-save" id="partial-pay-confirm" type="button">Save</button>
      </div>
      <div class="modal-body">
        <div class="debt-pay-who">${escapeHTML(debt.person)} · ${maskMoney(remaining)} left</div>
        <div class="amount-input-wrap">
          <span class="amount-currency">GH₵</span>
          <input type="number" id="partial-pay-amount" class="amount-input" placeholder="0.00"
                 step="0.01" min="0" inputmode="decimal" value="${payAll ? remaining : ''}" />
        </div>
        <div class="form-group">
          <label for="debt-pay-account">${isOwed ? 'Money goes into' : 'Pay from'}</label>
          <select id="debt-pay-account" class="form-select"></select>
        </div>
        <div class="form-bottom-space"></div>
      </div>
    </div>`;
  document.body.appendChild(sheet);


  const sel = el('debt-pay-account');
  const none = document.createElement('option');
  none.value = ''; none.textContent = "Don't change any account";
  sel.appendChild(none);
  const allAccounts = await getAllAccounts();
  allAccounts.filter(a => !a.archived).forEach(a => {
    const o = document.createElement('option');
    o.value = a.id; o.textContent = `${getAccountIcon(a.type)} ${a.name}`;
    sel.appendChild(o);
  });
  // A debt linked to an archived account keeps its link (shown as "archived")
  const linked = debt.accountId ? allAccounts.find(a => a.id === debt.accountId) : null;
  if (linked && linked.archived) {
    const o = document.createElement('option');
    o.value = linked.id; o.textContent = `${getAccountIcon(linked.type)} ${linked.name} (archived)`;
    sel.appendChild(o);
  }
  // Only a debt that was linked when it was created defaults to an account.
  // Older, unlinked loans default to "Don't change any account".
  if (linked && [...sel.options].some(o => o.value === linked.id)) sel.value = linked.id;
  else sel.value = '';


  const close = () => sheet.remove();
  qs('.modal-backdrop', sheet).addEventListener('click', close);
  qs('.modal-close', sheet).addEventListener('click', close);
  sheet.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  setTimeout(() => el('partial-pay-amount')?.focus(), 250);


  el('partial-pay-confirm').addEventListener('click', withBusy('partial-pay-confirm', async () => {
    const amount = round2(parseAmount(el('partial-pay-amount').value));
    if (!(amount > 0)) { showToast('Enter a valid amount', 'error'); return; }


    const fresh = await dbGet('debts', debtId);
    if (!fresh) { close(); return; }
    const left = parseAmount(fresh.remaining);
    if (amount > left + 0.005) {
      showToast(`That's more than what's left (${formatCurrency(left)})`, 'error');
      return;
    }


    const accountId = sel.value;
    const newRemaining = round2(Math.max(0, left - amount));
    const ops = [{ store: 'debts', put: { ...fresh, remaining: newRemaining, status: newRemaining <= 0 ? 'paid' : 'pending' } }];
    if (accountId) {
      ops.push({ store: 'transactions', put: {
        type: 'loan', loanRole: 'repayment', direction: loanDirection(fresh.debtType, 'repayment'),
        debtId, accountId, amount, date: new Date().toISOString(),
        description: fresh.debtType === 'owed' ? `Repayment from ${fresh.person}` : `Repayment to ${fresh.person}`,
        note: ''
      }});
    }
    await applyOps(ops);
    close();
    showToast('Payment recorded ✓', 'success');
    haptic('medium');
    await refreshAll();
    await renderDebts();
  }));
}


// ============================================
// DEBT MODAL (Add / Edit)
// ============================================


async function openDebtModal(debtId = null, forceType = null) {
  const modal       = el('debt-modal');
  const titleEl     = el('debt-modal-title');
  const idInput     = el('debt-id');
  const typeInput   = el('debt-type');
  const personLabel = el('debt-person-label');
  const personInput = el('debt-person');
  const amtInput    = el('debt-amount');
  const remInput    = el('debt-remaining');
  const dueInput    = el('debt-due');
  const noteInput   = el('debt-note');
  const accGroup    = el('debt-account-group');
  const accLabel    = el('debt-account-label');
  const accSelect   = el('debt-account');
  const lockNote    = el('debt-locked-note');


  idInput.value = ''; personInput.value = ''; amtInput.value = '';
  remInput.value = ''; dueInput.value = ''; noteInput.value = '';
  amtInput.disabled = false; remInput.disabled = false;
  lockNote?.classList.add('hidden');
  accGroup?.classList.remove('hidden');


  const debtType = forceType || activeDebtTab;
  typeInput.value = debtType;


  const setLabels = (t) => {
    if (t === 'owe') {
      titleEl.textContent = debtId ? 'Edit Debt' : 'Add Debt';
      personLabel.textContent = 'Who do you owe?';
      if (accLabel) accLabel.textContent = 'Money received into';
    } else {
      titleEl.textContent = debtId ? 'Edit Loan' : 'Money Owed to Me';
      personLabel.textContent = 'Who owes you?';
      if (accLabel) accLabel.textContent = 'Lent from account';
    }
  };
  setLabels(debtType);


  await populateAccountSelects();
  // account select: first option = don't touch accounts
  if (accSelect) {
    qsa('option[value=""]', accSelect).forEach(o => o.remove());   // never show it twice
    const none = document.createElement('option');
    none.value = ''; none.textContent = "Don't change any account (just a note)";
    accSelect.insertBefore(none, accSelect.firstChild);
    const pref = debtType === 'owe' ? getSetting('defaultIncomeAccount', '') : getSetting('defaultExpenseAccount', '');
    accSelect.value = (!debtId && pref && [...accSelect.options].some(o => o.value === pref)) ? pref : '';
  }


  if (debtId) {
    const debt = await dbGet('debts', debtId);
    if (debt) {
      idInput.value     = debt.id;
      typeInput.value   = debt.debtType;
      setLabels(debt.debtType);
      personInput.value = debt.person;
      amtInput.value    = debt.amount;
      remInput.value    = debt.remaining == null ? debt.amount : debt.remaining;   // blank = nothing paid yet
      dueInput.value    = debt.dueDate ? String(debt.dueDate).split('T')[0] : '';
      noteInput.value   = debt.note || '';
      if (debt.accountId) {
        // amounts are tied to account entries — change them through payments, not by editing
        amtInput.disabled = true; remInput.disabled = true;
        lockNote?.classList.remove('hidden');
      }
      accGroup?.classList.add('hidden');         // account is chosen when the loan is created
    }
  }


  modal.classList.remove('hidden');
  setTimeout(() => personInput.focus(), 200);
}


function closeDebtModal() {
  el('debt-modal')?.classList.add('hidden');
}


async function saveDebtFromModal() {
  const id       = el('debt-id').value;
  const debtType = el('debt-type').value;
  const person   = el('debt-person').value.trim().slice(0, 60);
  const amount   = round2(parseAmount(el('debt-amount').value));
  const remRaw   = el('debt-remaining').value.trim();
  const dueDate  = el('debt-due').value;
  const note     = el('debt-note').value.trim().slice(0, 300);
  const accountId = id ? '' : (el('debt-account')?.value || '');


  if (!person) { showToast('Please enter a name', 'error'); el('debt-person').focus(); return; }


  const existing = id ? await dbGet('debts', id) : null;
  const locked   = !!(existing && existing.accountId);
  const finalAmount = locked ? parseAmount(existing.amount) : amount;
  if (!(finalAmount > 0)) { showToast('Please enter the original amount', 'error'); el('debt-amount').focus(); return; }


  // blank "remaining" means NOTHING has been paid yet → the full amount is still outstanding
  let remaining = locked ? parseAmount(existing.remaining) : (remRaw === '' ? finalAmount : round2(parseAmount(remRaw)));
  if (remaining < 0) remaining = 0;
  if (remaining > finalAmount) { showToast('Remaining can’t be more than the original amount', 'error'); return; }


  const debt = {
    ...(existing || {}),
    id:        existing ? existing.id : generateId(),
    debtType:  existing ? existing.debtType : debtType,
    person, amount: finalAmount, remaining,
    status:    remaining <= 0 ? 'paid' : 'pending',
    dueDate:   dueDate || null,
    note
  };


  const ops = [];
  if (!existing && accountId) {
    debt.accountId = accountId;
    const now = new Date().toISOString();
    const lend = debtType === 'owed';
    ops.push({ store: 'transactions', put: {
      type: 'loan', loanRole: 'principal', direction: loanDirection(debtType, 'principal'),
      debtId: debt.id, accountId, amount: finalAmount, date: now,
      description: lend ? `Loan to ${person}` : `Borrowed from ${person}`, note
    }});
    const alreadyPaid = round2(finalAmount - remaining);
    if (alreadyPaid > 0) {
      ops.push({ store: 'transactions', put: {
        type: 'loan', loanRole: 'repayment', direction: loanDirection(debtType, 'repayment'),
        debtId: debt.id, accountId, amount: alreadyPaid, date: now,
        description: lend ? `Repayment from ${person}` : `Repayment to ${person}`, note: 'Paid before it was recorded'
      }});
    }
  }
  ops.unshift({ store: 'debts', put: debt });


  await applyOps(ops);
  closeDebtModal();
  showToast(id ? 'Updated ✓' : (accountId ? (debtType === 'owed' ? 'Saved — deducted from account ✓' : 'Saved — added to account ✓') : 'Saved ✓'), 'success');
  haptic('medium');
  await refreshAll();
  await renderDebts();
}


// ============================================
// INIT DEBT EVENTS
// ============================================


function initDebtEvents() {
  qsa('.debt-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      if (!tab.dataset.debtTab) return;
      qsa('.debt-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      activeDebtTab = tab.dataset.debtTab;
      renderDebts();
    });
  });


  el('add-debt-btn')?.addEventListener('click', () => openDebtModal());
  el('debt-save-btn')?.addEventListener('click', withBusy('debt-save-btn', saveDebtFromModal));
  qs('#debt-modal .modal-close')?.addEventListener('click', closeDebtModal);
  qs('#debt-modal .modal-backdrop')?.addEventListener('click', closeDebtModal);
}