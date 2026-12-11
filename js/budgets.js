/* ============================================
   MY LEDGER — BUDGETS
   ============================================ */


'use strict';


let budgetViewMonth = new Date().getMonth();
let budgetViewYear  = new Date().getFullYear();
let editingOverallBudget = false;
let _budgetViewDay   = null;      // the month-start day the current view was set for
let _budgetsForModal = [];        // budgets of the viewed month, while the modal is open


const budgetStartDay = () => clamp(parseInt(getSetting('monthStartDay', 1), 10) || 1, 1, 28);


// Budget month → date range (honours "month starts on day N")
function budgetRange(year, month) {
  const day = budgetStartDay();
  return {
    from: new Date(year, month, day),
    to:   new Date(year, month + 1, day - 1, 23, 59, 59, 999)
  };
}


// A budget month is named by the month it STARTS in. Open on the one that contains today.
function setBudgetViewToToday() {
  const now = new Date();
  const day = budgetStartDay();
  let y = now.getFullYear(), m = now.getMonth();
  if (now.getDate() < day) { m--; if (m < 0) { m = 11; y--; } }
  budgetViewMonth = m;
  budgetViewYear  = y;
  _budgetViewDay  = day;
}


// Real percentage (percentage() caps at 100, which hid how far over a budget was)
const budgetUsedPct = (spent, limit) => limit > 0 ? (spent / limit) * 100 : 0;


// ============================================
// RENDER BUDGETS PAGE
// ============================================


async function renderBudgets() {
  try {
    if (_budgetViewDay !== budgetStartDay()) setBudgetViewToToday();
    updateBudgetMonthLabel();


    const [transactions, budgets] = await Promise.all([
      getAllTransactions(),
      getCurrentMonthBudgets(budgetViewYear, budgetViewMonth)
    ]);


    // Only real expenses count. A paid Pay Later item is represented by its
    // settlement expense (on the day it was paid) — counting both double-counted it.
    // "Mismatch Fix" corrections fix a balance; they are not spending.
    const monthExpenses = filterByRange(transactions, budgetRange(budgetViewYear, budgetViewMonth))
      .filter(tx => tx.type === 'expense' && !isAdjustment(tx));


    const totalSpent = monthExpenses.reduce((s, tx) => s + parseAmount(tx.amount), 0);


    renderOverallBudget(budgets.find(b => b.category === '__overall__'), totalSpent);
    await renderCategoryBudgets(budgets.filter(b => b.category !== '__overall__'), monthExpenses, budgets);


  } catch (err) {
    console.error('Budget render error:', err);
  }
}


function updateBudgetMonthLabel() {
  const day = budgetStartDay();
  if (day === 1) {
    setText('budget-month-label', formatMonthYear(new Date(budgetViewYear, budgetViewMonth, 1)));
    return;
  }
  // salary-style cycle: show the real dates, e.g. "25 Nov – 24 Dec 2025"
  const r = budgetRange(budgetViewYear, budgetViewMonth);
  const f = (d, withYear) => d.toLocaleDateString('en-GH',
    withYear ? { day: 'numeric', month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' });
  const sameYear = r.from.getFullYear() === r.to.getFullYear();
  setText('budget-month-label', `${f(r.from, !sameYear)} – ${f(r.to, true)}`);
}


// ============================================
// OVERALL BUDGET
// ============================================


function renderOverallBudget(budget, totalSpent) {
  const valueEl      = el('budget-overall-value');
  const progressWrap = el('budget-progress-wrap');
  const fillEl       = el('budget-overall-fill');
  const spentLabel   = el('budget-spent-label');
  const leftLabel    = el('budget-left-label');


  let pace = el('budget-pace');
  if (!pace && progressWrap) {
    pace = document.createElement('div');
    pace.id = 'budget-pace';
    pace.className = 'budget-pace';
    progressWrap.appendChild(pace);
  }


  if (!budget) {
    if (valueEl) valueEl.textContent = 'Not set';
    if (progressWrap) hide(progressWrap);
    return;
  }


  const limit     = parseAmount(budget.amount);
  const pct       = percentage(totalSpent, limit);          // bar only, capped at 100
  const remaining = limit - totalSpent;


  if (valueEl) valueEl.textContent = maskMoney(limit);
  if (progressWrap) show(progressWrap);


  if (fillEl) {
    fillEl.style.width = pct + '%';
    fillEl.className = 'budget-progress-fill' + (pct >= 100 ? ' danger' : pct >= 75 ? ' warning' : '');
  }
  if (spentLabel) spentLabel.textContent = maskMoney(totalSpent) + ' spent';
  if (leftLabel) {
    leftLabel.textContent = remaining >= 0 ? maskMoney(remaining) + ' left' : maskMoney(Math.abs(remaining)) + ' over!';
    leftLabel.style.color = remaining < 0 ? 'var(--expense)' : 'var(--text2)';
  }


  // daily allowance for the rest of the current budget month
  if (pace) {
    const r = budgetRange(budgetViewYear, budgetViewMonth);
    const now = new Date();
    if (now >= r.from && now <= r.to && remaining > 0) {
      const daysLeft = Math.max(1, Math.ceil((r.to - now) / 86400000));
      pace.textContent = `About ${maskMoney(remaining / daysLeft)} a day for the next ${daysLeft} day${daysLeft > 1 ? 's' : ''}`;
    } else {
      pace.textContent = '';
    }
  }
}


// ============================================
// CATEGORY BUDGETS
// ============================================


async function renderCategoryBudgets(catBudgets, monthExpenses, allBudgets) {
  const container = el('category-budgets-list');
  if (!container) return;
  const haveNow = allBudgets || catBudgets;


  if (catBudgets.length === 0) {
    // offer to carry last month's budgets forward (only ones this month doesn't have yet)
    const prevM = budgetViewMonth === 0 ? 11 : budgetViewMonth - 1;
    const prevY = budgetViewMonth === 0 ? budgetViewYear - 1 : budgetViewYear;
    const prevAll = await getCurrentMonthBudgets(prevY, prevM);
    const seen = new Set(haveNow.map(b => b.category));
    const toCopy = [];
    prevAll.forEach(b => { if (!seen.has(b.category)) { seen.add(b.category); toCopy.push(b); } });


    container.innerHTML = `
      <div class="empty-state" style="padding:32px 24px">
        <div class="empty-icon">🎯</div>
        <p>No category budgets</p>
        <span>Tap "+ Add" to set one</span>
        ${toCopy.length ? `<button type="button" class="btn-ghost" id="copy-last-budgets" style="margin-top:12px">
          Copy ${toCopy.length} budget${toCopy.length > 1 ? 's' : ''} from last month</button>` : ''}
      </div>`;
    el('copy-last-budgets')?.addEventListener('click', withBusy('copy-last-budgets', async () => {
      // look again at tap time, so nothing is copied twice
      const nowHave = new Set((await getCurrentMonthBudgets(budgetViewYear, budgetViewMonth)).map(b => b.category));
      const fresh = toCopy.filter(b => !nowHave.has(b.category));
      if (!fresh.length) { showToast('Nothing new to copy', 'default'); await renderBudgets(); return; }
      await applyOps(fresh.map(b => ({ store: 'budgets', put: {
        category: b.category, amount: b.amount, month: budgetViewMonth, year: budgetViewYear } })));
      showToast(`${fresh.length} budget${fresh.length > 1 ? 's' : ''} copied ✓`, 'success');
      await renderBudgets();
    }));
    return;
  }


  container.innerHTML = catBudgets.map(budget => {
    const cat   = getCategoryById(budget.category, 'expense');
    const spent = monthExpenses.filter(tx => tx.category === budget.category)
                               .reduce((s, tx) => s + parseAmount(tx.amount), 0);
    const limit = parseAmount(budget.amount);
    const used      = budgetUsedPct(spent, limit);          // real figure, can pass 100
    const barPct    = Math.min(100, used);
    const remaining = limit - spent;
    const fillClass = used >= 100 ? ' danger' : used >= 75 ? ' warning' : '';


    return `
      <div class="category-budget-item">
        <div class="cat-budget-header">
          <div class="cat-budget-name">${iconHTML(cat.icon, 18)} ${escapeHTML(cat.label)}</div>
          <div style="display:flex;align-items:center;gap:8px">
            <div class="cat-budget-amounts">${maskMoney(spent)} / ${maskMoney(limit)}</div>
            <button class="cat-budget-delete" data-id="${escapeHTML(budget.id)}" aria-label="Remove budget">✕</button>
          </div>
        </div>
        <div class="budget-progress-bar">
          <div class="budget-progress-fill${fillClass}" style="width:${barPct}%"></div>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--text3);margin-top:4px">
          <span>${used.toFixed(0)}% used</span>
          <span style="color:${remaining < 0 ? 'var(--expense)' : 'var(--text3)'}">
            ${remaining >= 0 ? maskMoney(remaining) + ' left' : maskMoney(Math.abs(remaining)) + ' over!'}
          </span>
        </div>
      </div>`;
  }).join('');


  qsa('.cat-budget-delete', container).forEach(btn => {
    btn.addEventListener('click', async () => {
      const b = catBudgets.find(x => x.id === btn.dataset.id);
      if (!b) return;
      await deleteBudget(b.id);
      showToast('Budget removed', 'default', 5000, { label: 'Undo', onClick: async () => { await saveBudget(b); await renderBudgets(); } });
      await renderBudgets();
    });
  });
}


// ============================================
// BUDGET MODAL
// ============================================


// small grey note under a field (created on first use)
function setBudgetHint(id, anchorEl, text) {
  let hint = el(id);
  if (!hint) {
    if (!anchorEl) return;
    hint = document.createElement('div');
    hint.id = id;
    hint.style.cssText = 'font-size:12px;color:var(--text3);margin-top:6px';
    anchorEl.insertAdjacentElement('afterend', hint);
  }
  hint.textContent = text || '';
}


function updateBudgetCategoryHint() {
  const sel = el('budget-category');
  if (!sel) return;
  const b = editingOverallBudget ? null : _budgetsForModal.find(x => x.category === sel.value);
  setBudgetHint('budget-category-hint', sel,
    b ? `This category already has a budget of ${maskMoney(parseAmount(b.amount))}. Saving will replace it.` : '');
}


async function openBudgetModal(isOverall = false, existingBudget = null) {
  editingOverallBudget = isOverall;


  const modal     = el('budget-modal');
  const titleEl   = el('budget-modal-title');
  const catGroup  = el('budget-category-group');
  const catSelect = el('budget-category');
  const amtInput  = el('budget-amount');
  const idInput   = el('budget-id');


  idInput.value  = existingBudget?.id || '';
  amtInput.value = existingBudget?.amount || '';


  _budgetsForModal = await getCurrentMonthBudgets(budgetViewYear, budgetViewMonth);


  if (isOverall) {
    titleEl.textContent = 'Set Monthly Budget';
    hide(catGroup);
    const existing = _budgetsForModal.find(b => b.category === '__overall__');
    if (existing) { idInput.value = existing.id; amtInput.value = existing.amount; }
    setBudgetHint('budget-amount-hint', amtInput,
      existing ? 'To remove this budget, clear the amount and tap Save.' : '');
    setBudgetHint('budget-category-hint', catSelect, '');
  } else {
    titleEl.textContent = 'Add Category Budget';
    show(catGroup);
    setBudgetHint('budget-amount-hint', amtInput, '');
    // YOUR categories (custom ones included), plus any already-budgeted leftovers
    const cats = [...getExpenseCategories()];
    _budgetsForModal.forEach(b => {
      if (b.category !== '__overall__' && !cats.some(c => c.id === b.category)) cats.push(getCategoryById(b.category, 'expense'));
    });
    catSelect.innerHTML = cats.map(cat =>
      `<option value="${escapeHTML(cat.id)}">${escapeHTML(iconText(cat.icon))} ${escapeHTML(cat.label)}</option>`).join('');
    if (existingBudget?.category) catSelect.value = existingBudget.category;
    updateBudgetCategoryHint();
  }


  modal.classList.remove('hidden');
  setTimeout(() => amtInput.focus(), 200);
}


function closeBudgetModal() {
  el('budget-modal').classList.add('hidden');
}


async function saveBudgetFromModal() {
  const id  = el('budget-id').value;
  const raw = el('budget-amount').value.trim();


  // overall budget: empty amount = remove it (and any duplicate overall budgets)
  if (editingOverallBudget && raw === '') {
    const overalls = (await getCurrentMonthBudgets(budgetViewYear, budgetViewMonth)).filter(b => b.category === '__overall__');
    if (overalls.length) {
      for (const b of overalls) await deleteBudget(b.id);
      closeBudgetModal();
      showToast('Monthly budget removed', 'default', 5000, { label: 'Undo', onClick: async () => {
        await saveBudget(overalls[0]); await renderBudgets();
      }});
      haptic('medium');
      await renderBudgets();
      return;
    }
  }


  const amount = round2(parseAmount(raw));
  if (!(amount > 0)) { showToast('Please enter a valid amount', 'error'); return; }


  const category = editingOverallBudget ? '__overall__' : el('budget-category').value;
  const existing  = await getCurrentMonthBudgets(budgetViewYear, budgetViewMonth);
  const duplicate = existing.find(b => b.category === category && b.id !== id);


  if (duplicate) {
    await saveBudget({ ...duplicate, amount });
  } else {
    const orig = id ? await dbGet('budgets', id) : null;
    await saveBudget({ ...(orig || {}), id: id || generateId(), category, amount,
                       month: budgetViewMonth, year: budgetViewYear });
  }


  closeBudgetModal();
  showToast('Budget saved ✓', 'success');
  haptic('medium');
  await renderBudgets();
}


// ============================================
// INIT BUDGET EVENTS
// ============================================


function initBudgetEvents() {
  el('budget-prev-month')?.addEventListener('click', () => {
    budgetViewMonth--;
    if (budgetViewMonth < 0) { budgetViewMonth = 11; budgetViewYear--; }
    renderBudgets();
  });
  el('budget-next-month')?.addEventListener('click', () => {
    budgetViewMonth++;
    if (budgetViewMonth > 11) { budgetViewMonth = 0; budgetViewYear++; }
    renderBudgets();
  });
  el('set-overall-budget')?.addEventListener('click', () => openBudgetModal(true));
  el('add-category-budget')?.addEventListener('click', () => openBudgetModal(false));
  el('budget-save-btn')?.addEventListener('click', withBusy('budget-save-btn', saveBudgetFromModal));
  el('budget-category')?.addEventListener('change', updateBudgetCategoryHint);
  qs('#budget-modal .modal-close')?.addEventListener('click', closeBudgetModal);
  qs('#budget-modal .modal-backdrop')?.addEventListener('click', closeBudgetModal);
}