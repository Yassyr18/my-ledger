/* ============================================
   MY LEDGER — DASHBOARD
   ============================================ */


'use strict';


// Runs one section on its own so a failure there can't blank the rest of the page
async function safely(label, fn) {
  try {
    return await fn();
  } catch (err) {
    console.error('Dashboard section failed: ' + label, err);
  }
}


async function renderDashboard() {
  try {
    setText('greeting', getGreeting());


    const [accounts, transactions] = await Promise.all([
      getAllAccountsWithBalances(),
      getAllTransactions()
    ]);


    const savingsIds = getSavingsAccountIds();
    const excluded   = getExcludedAccountIds();


    // Total balance — excludes savings, excluded and archived accounts
    const totalBal = accounts
      .filter(a => !a.archived && !savingsIds.includes(a.id) && !excluded.includes(a.id))
      .reduce((s, a) => s + a.balance, 0);


    const balVisKey  = 'hero_total';
    const balVisible = isBalanceVisible(balVisKey);
    const balEl      = el('total-balance');
    const balEyeBtn  = el('hero-eye-btn');


    if (balEl) balEl.textContent = maskBalance(totalBal, balVisKey);


    if (balEyeBtn) {
      balEyeBtn.innerHTML       = eyeIcon(balVisible);
      balEyeBtn.dataset.visible = balVisible;
      balEyeBtn.onclick = () => {
        const next = !(balEyeBtn.dataset.visible === 'true');
        setBalanceVisibility(balVisKey, next);
        balEyeBtn.dataset.visible = next;
        balEyeBtn.innerHTML       = eyeIcon(next);
        if (balEl) balEl.textContent = maskBalance(totalBal, balVisKey);
        haptic('light');
      };
    }


    // This month (or salary cycle) income & expense.
    // Loans, transfers and "Mismatch Fix" corrections are not income or spending.
    const monthTx = filterByPeriod(transactions, 'month');
    let monthIncome = 0, monthExpense = 0;
    monthTx.forEach(tx => {
      if (isAdjustment(tx)) return;
      if (tx.type === 'income')  monthIncome  += parseAmount(tx.amount);
      if (tx.type === 'expense') monthExpense += parseAmount(tx.amount);
    });


    setText('hero-income',  '↑ ' + maskMoney(monthIncome));
    setText('hero-expense', '↓ ' + maskMoney(monthExpense));


    await Promise.all([
      safely('accounts',    () => renderAccountCards()),
      safely('pay later',   () => updatePayLaterBanner()),
      safely('recent list', () => renderTransactionList('recent-transactions', { limit: 10, period: 'all', hideDayTotals: true }))
    ]);


    await safely('insight', async () => {
      const insight     = generateInsight(transactions, accounts);
      const insightCard = el('insight-card');
      const insightText = el('insight-text');
      if (insight && insightCard && insightText) {
        insightText.textContent = insight;
        show(insightCard);
      } else if (insightCard) {
        hide(insightCard);
      }
    });


  } catch (err) {
    console.error('Dashboard render error:', err);
  }
}