/* ============================================
   MY LEDGER — SAVINGS GOALS
   ============================================ */


'use strict';


// ============================================
// RENDER GOALS LIST
// ============================================


async function renderGoals() {
  const container = el('goals-list');
  if (!container) return;


  const goals = await getAllGoals();


  if (goals.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">🎯</div>
        <p>No savings goals yet</p>
        <span>Tap + to create your first goal</span>
      </div>`;
    return;
  }


  const accounts = await getAllAccounts();


  container.innerHTML = goals.map(goal => {
    const current    = parseAmount(goal.current || 0);
    const target     = parseAmount(goal.target  || 0);
    const pct        = percentage(current, target);
    const isComplete = pct >= 100;
    const acc        = accounts.find(a => a.id === goal.accountId);


    // Days remaining (whole calendar days)
    let diff = null;
    let daysLeft = '';
    if (goal.targetDate) {
      const today0 = new Date(); today0.setHours(0, 0, 0, 0);
      diff = Math.round((dueDay(goal.targetDate) - today0) / 86400000);
      const n = Math.abs(diff);
      if (diff > 0)        daysLeft = `${n} day${n === 1 ? '' : 's'} left`;
      else if (diff === 0) daysLeft = 'Due today!';
      else                 daysLeft = `${n} day${n === 1 ? '' : 's'} overdue`;
    }


    // Weekly savings needed (only when at least a week is left)
    let weeklyNeeded = '';
    if (diff !== null && diff >= 7 && !isComplete) {
      const remaining = target - current;
      if (remaining > 0) {
        weeklyNeeded = `Save ${formatCurrency(remaining / (diff / 7))}/week to reach goal`;
      }
    }


    return `
      <div class="goal-card" data-id="${escapeHTML(goal.id)}">
        <div class="goal-header">
          <div>
            <div class="goal-name">${escapeHTML(goal.name)}</div>
            <div class="goal-target-date">
              ${acc ? `📱 ${escapeHTML(acc.name)}${acc.archived ? ' (archived)' : ''}` : ''}
              ${acc && daysLeft ? ' · ' : ''}
              ${daysLeft
                ? `<span style="color:${
                    daysLeft.includes('overdue')
                      ? 'var(--expense)'
                      : 'var(--text3)'}">${daysLeft}</span>`
                : ''}
            </div>
          </div>
          <div class="goal-actions">
            <button class="acf-action-btn edit-goal-btn"
                    data-id="${escapeHTML(goal.id)}" aria-label="Edit goal">✏️</button>
            <button class="acf-action-btn delete-goal-btn"
                    data-id="${escapeHTML(goal.id)}" aria-label="Delete goal">🗑️</button>
          </div>
        </div>


        <div class="goal-amounts">
          <div>
            <div class="goal-current" style="color:${isComplete
              ? 'var(--income)' : 'var(--accent)'}">
              ${formatCurrency(current)}
            </div>
            <div class="goal-of">saved so far</div>
          </div>
          <div style="text-align:right">
            <div class="goal-target">${formatCurrency(target)}</div>
            <div class="goal-of">target</div>
          </div>
        </div>


        <div class="goal-progress-bar">
          <div class="goal-progress-fill ${isComplete ? 'complete' : ''}"
               style="width:${Math.min(pct, 100)}%"></div>
        </div>


        <div class="goal-percentage">
          ${isComplete
            ? '🎉 Goal reached!'
            : `${pct.toFixed(1)}% · ${formatCurrency(target - current)} to go`}
          ${weeklyNeeded
            ? `<br><span style="font-size:11px;color:var(--text3)">
                ${weeklyNeeded}</span>`
            : ''}
        </div>


        ${!isComplete ? `
          <button class="goal-add-money-btn" data-id="${escapeHTML(goal.id)}">
            + Add Money
          </button>` : `
          <div style="text-align:center;color:var(--income);
                      font-weight:600;font-size:13px;padding:6px">
            ✅ Complete!
          </div>
          <button class="goal-add-money-btn" data-id="${escapeHTML(goal.id)}">
            Add or take out money
          </button>`}
      </div>
    `;
  }).join('');


  if (!container._bound) {
    container._bound = true;
    container.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-id]');
      if (!btn) return;
      e.stopPropagation();
      const id = btn.dataset.id;
      if (btn.classList.contains('edit-goal-btn')) return openGoalModal(id);
      if (btn.classList.contains('goal-add-money-btn')) return openAddMoneyToGoal(id);
      if (btn.classList.contains('delete-goal-btn')) {
        const goal = await dbGet('goals', id);
        if (!goal) return;
        showConfirm('Delete Goal', `Delete “${goal.name}”? Money already moved into its account stays where it is.`, async () => {
          await deleteGoal(id);
          showToast('Goal deleted', 'default', 5000, { label: 'Undo', onClick: async () => { await saveGoal(goal); await renderGoals(); } });
          await renderGoals();
        });
      }
    });
  }
}


// ============================================
// GOAL MODAL (Add / Edit)
// ============================================


async function openGoalModal(goalId = null) {
  const modal     = el('goal-modal');
  const titleEl   = el('goal-modal-title');
  const idInput   = el('goal-id');
  const nameInput = el('goal-name');
  const targetInput = el('goal-target');
  const currentInput = el('goal-current');
  const dateInput = el('goal-date');
  const accSelect = el('goal-account');


  // Reset
  idInput.value      = '';
  nameInput.value    = '';
  targetInput.value  = '';
  currentInput.value = '';
  dateInput.value    = '';


  // Populate account select (keeps an earlier choice, so clear it for a new goal)
  await populateAccountSelects();
  accSelect.value = '';


  if (goalId) {
    titleEl.textContent = 'Edit Goal';
    const goal = await dbGet('goals', goalId);
    if (goal) {
      idInput.value      = goal.id;
      nameInput.value    = goal.name;
      targetInput.value  = goal.target;
      currentInput.value = goal.current || 0;
      dateInput.value    = goal.targetDate ? String(goal.targetDate).split('T')[0] : '';
      if (goal.accountId) {
        // an archived account isn't in the list; add it so editing doesn't unlink the goal
        if (![...accSelect.options].some(o => o.value === goal.accountId)) {
          const linked = await getAccount(goal.accountId);
          if (linked) {
            const opt = document.createElement('option');
            opt.value = linked.id;
            opt.textContent = `${getAccountIcon(linked.type)} ${linked.name}${linked.archived ? ' (archived)' : ''}`;
            accSelect.appendChild(opt);
          }
        }
        accSelect.value = goal.accountId;
      }
    }
  } else {
    titleEl.textContent = 'New Goal';
  }


  modal.classList.remove('hidden');
  setTimeout(() => nameInput.focus(), 200);
}


function closeGoalModal() {
  el('goal-modal').classList.add('hidden');
}


async function saveGoalFromModal() {
  const id      = el('goal-id').value;
  const name    = el('goal-name').value.trim();
  const target  = round2(parseAmount(el('goal-target').value));
  const current = Math.max(0, round2(parseAmount(el('goal-current').value)));
  const dateVal = el('goal-date').value;
  const accId   = el('goal-account').value;


  if (!name) {
    showToast('Please enter a goal name', 'error');
    el('goal-name').focus();
    return;
  }
  if (!target || target <= 0) {
    showToast('Please enter a target amount', 'error');
    el('goal-target').focus();
    return;
  }


  const goal = {
    id:         id || generateId(),
    name,
    target,
    current:    current || 0,
    targetDate: dateVal || null,
    accountId:  accId || null
  };


  if (id) {
    const existing = await dbGet('goals', id);
    if (existing) Object.assign(goal, { ...existing, ...goal });
  }


  await saveGoal(goal);
  closeGoalModal();
  showToast(id ? 'Goal updated ✓' : 'Goal created ✓', 'success');
  haptic('medium');
  await renderGoals();
}


// ============================================
// ADD MONEY TO GOAL
// ============================================


async function openAddMoneyToGoal(goalId) {
  el('add-money-sheet')?.remove();
  const goal = await dbGet('goals', goalId);
  if (!goal) return;
  const allAccounts = await getAllAccounts();
  const accounts = allAccounts.filter(a => !a.archived);
  const goalAcc = goal.accountId ? accounts.find(a => a.id === goal.accountId) : null;
  const goalAccArchived = !!goal.accountId && !goalAcc && allAccounts.some(a => a.id === goal.accountId);
  let mode = 'add';


  const sheet = document.createElement('div');
  sheet.id = 'add-money-sheet';
  sheet.className = 'modal';
  sheet.innerHTML = `
    <div class="modal-backdrop"></div>
    <div class="modal-sheet" style="max-height:80vh">
      <div class="modal-handle"></div>
      <div class="modal-header">
        <button class="modal-close" type="button" aria-label="Close">✕</button>
        <span class="modal-title">${escapeHTML(goal.name)}</span>
        <button class="modal-save" id="add-money-confirm" type="button">Save</button>
      </div>
      <div class="modal-body">
        <div class="debt-tabs" style="margin-bottom:14px">
          <button class="debt-tab active" type="button" data-gm="add">Add money</button>
          <button class="debt-tab" type="button" data-gm="take">Take out</button>
        </div>
        <div class="amount-input-wrap">
          <span class="amount-currency">GH₵</span>
          <input type="number" id="add-money-amount" class="amount-input" placeholder="0.00" step="0.01" min="0" inputmode="decimal" />
        </div>
        ${goalAcc ? `
        <div class="form-group">
          <label for="add-money-from" id="add-money-from-label">Move it from</label>
          <select id="add-money-from" class="form-select"></select>
          <div class="field-hint">Optional. Records a real transfer to/from <b>${escapeHTML(goalAcc.name)}</b> so your balances stay right.</div>
        </div>` : goalAccArchived
          ? `<div class="field-hint" style="margin-bottom:12px">This goal's account is archived, so no real money can be moved. Restore it on the Accounts page, or just change the saved amount here.</div>`
          : `<div class="field-hint" style="margin-bottom:12px">Tip: link this goal to a savings account (Edit goal) to move real money when you add to it.</div>`}
        <div class="form-group">
          <label for="add-money-note">Note (optional)</label>
          <input type="text" id="add-money-note" class="form-input" placeholder="e.g. Monthly contribution" maxlength="100" />
        </div>
        <div class="form-bottom-space"></div>
      </div>
    </div>`;
  document.body.appendChild(sheet);


  const close = () => sheet.remove();
  qs('.modal-backdrop', sheet).addEventListener('click', close);
  qs('.modal-close', sheet).addEventListener('click', close);
  sheet.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });


  if (goalAcc) {
    const sel = el('add-money-from');
    sel.innerHTML = `<option value="">Don’t move any money</option>` +
      accounts.filter(a => a.id !== goalAcc.id).map(a => `<option value="${escapeHTML(a.id)}">${escapeHTML(a.name)}</option>`).join('');
  }
  qsa('[data-gm]', sheet).forEach(b => b.addEventListener('click', () => {
    mode = b.dataset.gm;
    qsa('[data-gm]', sheet).forEach(x => x.classList.toggle('active', x === b));
    const lab = el('add-money-from-label'); if (lab) lab.textContent = mode === 'add' ? 'Move it from' : 'Send it to';
  }));
  setTimeout(() => el('add-money-amount')?.focus(), 300);


  el('add-money-confirm').addEventListener('click', withBusy('add-money-confirm', async () => {
    const amount = round2(parseAmount(el('add-money-amount').value));
    if (!(amount > 0)) { showToast('Enter a valid amount', 'error'); return; }


    const fresh = await dbGet('goals', goalId);
    if (!fresh) { close(); return; }
    if (mode === 'take' && amount > (fresh.current || 0) + 0.005) {
      showToast(`Only ${formatCurrency(fresh.current || 0)} is in this goal`, 'error'); return;
    }


    const other = goalAcc ? el('add-money-from').value : '';
    const before = fresh.current || 0;
    const next = round2(Math.max(0, before + (mode === 'add' ? amount : -amount)));
    const ops = [{ store: 'goals', put: { ...fresh, current: next } }];
    if (other && goalAcc) {
      ops.push({ store: 'transactions', put: {
        type: 'transfer', amount, date: new Date().toISOString(), fee: 0,
        fromAccountId: mode === 'add' ? other : goalAcc.id,
        toAccountId:   mode === 'add' ? goalAcc.id : other,
        description: `Goal: ${fresh.name}`, note: el('add-money-note').value.trim()
      }});
    }
    await applyOps(ops);


    close();
    showToast(mode === 'add' ? `${formatCurrency(amount)} added ✓` : `${formatCurrency(amount)} taken out`, 'success');
    haptic('medium');
    // celebrate only when this add is the one that crosses the target
    if (mode === 'add' && before < fresh.target && next >= fresh.target) {
      setTimeout(() => showToast('🎉 Goal reached! Congratulations!', 'success', 4000), 500);
    }
    await refreshAll();
  }));
}


// ============================================
// INIT GOAL EVENTS
// ============================================


function initGoalEvents() {
  el('add-goal-btn')?.addEventListener('click', () => openGoalModal());
  el('goal-save-btn')?.addEventListener('click', withBusy('goal-save-btn', saveGoalFromModal));
  qs('#goal-modal .modal-close')?.addEventListener('click', closeGoalModal);
  qs('#goal-modal .modal-backdrop')?.addEventListener('click', closeGoalModal);
}