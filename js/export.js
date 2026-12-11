/* ============================================
   MY LEDGER — EXPORT
   ============================================ */

'use strict';

function initExport() {
  el('go-export')?.addEventListener('click', openExportSheet);
}

// ---------- reliable copy-to-clipboard ----------
// Must be called straight from a tap (no awaiting before it) — Safari/iOS refuse otherwise.
// Returns a Promise<boolean> that reflects whether the text REALLY got copied.
function copyTextToClipboard(text) {
  const legacy = () => {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;user-select:text;-webkit-user-select:text';
      document.body.appendChild(ta);
      ta.focus(); ta.select(); ta.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      ta.remove();
      return ok === true;
    } catch { return false; }
  };
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard.writeText(text).then(() => true).catch(() => legacy());
  }
  return Promise.resolve(legacy());
}

// ---------- date range (shared by the summary and the CSV) ----------

// '' when the range is fine, otherwise a message for the user
function exportRangeError(period, from, to) {
  if (period !== 'custom') return '';
  if (!from || !to) return 'Choose a start and end date.';
  if (from > to) return 'The start date must be on or before the end date.';   // YYYY-MM-DD compares correctly
  return '';
}

// Same rules as the Stats page. "All time" runs from the oldest entry to now.
function resolveExportRange(period, dateFrom, dateTo, all) {
  let range = getPeriodRange(period, dateFrom, dateTo);
  if (!range) {
    const times = all.map(t => toTime(t.date)).filter(t => !isNaN(t));
    const from = times.length ? new Date(Math.min(...times)) : new Date();
    from.setHours(0, 0, 0, 0);
    range = { from, to: new Date(), label: 'All time', isAll: true };
  }
  return range;
}

// "All time" takes everything (even future-dated entries)
function exportTxInRange(all, range) {
  return range.isAll ? all : filterByRange(all, range);
}

// A paid Pay Later item also has a payment entry. Lists show the payment entry only.
// If no payment entry can be found, the Pay Later row stays visible.
function exportSettledPayLaterFilter(all) {
  const ids = new Set(all.map(t => t.id));
  const refs = new Set(all.map(t => t.payLaterRef).filter(Boolean));
  return (tx) => tx.type === 'paylater' && tx.status !== 'pending' &&
                 (refs.has(tx.id) || !!(tx.payLaterRef && ids.has(tx.payLaterRef)));
}

function openExportSheet() {
  el('export-sheet')?.remove();

  const sheet = document.createElement('div');
  sheet.id = 'export-sheet';
  sheet.className = 'modal';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.innerHTML = `
    <div class="modal-backdrop"></div>
    <div class="modal-sheet" style="max-height:92vh">
      <div class="modal-handle"></div>
      <div class="modal-header">
        <button class="modal-close" type="button" aria-label="Close">✕</button>
        <span class="modal-title">Export Data</span>
        <span></span>
      </div>
      <div class="modal-body">
        <div class="settings-section-title" style="margin-top:0">Date range</div>
        <div class="stats-period-bar" style="margin-bottom:10px">
          <button class="period-btn active" type="button" data-export-period="month">This Month</button>
          <button class="period-btn" type="button" data-export-period="year">This Year</button>
          <button class="period-btn" type="button" data-export-period="all">All Time</button>
          <button class="period-btn" type="button" data-export-period="custom">Custom</button>
        </div>
        <div id="export-custom-range" class="hidden" style="margin-bottom:10px">
          <div style="display:flex;gap:8px;align-items:center;font-size:13px;color:var(--text2)">
            <input type="date" id="export-date-from" class="date-input" style="flex:1" aria-label="From" />
            <span>to</span>
            <input type="date" id="export-date-to" class="date-input" style="flex:1" aria-label="To" />
          </div>
        </div>

        <div class="settings-section-title">Readable summary</div>
        <div class="export-actions">
          <button class="btn-primary" type="button" id="export-summary-download">⬇️ Download summary (.txt)</button>
          <button class="btn-ghost" type="button" id="export-summary-copy">📋 Copy</button>
        </div>
        <label class="export-check"><input type="checkbox" id="export-include-list" checked> Include the transaction list</label>
        <pre id="export-preview" class="export-preview" tabindex="0" aria-label="Summary preview">Building your summary…</pre>
        <p class="export-note">Written on your device from your own numbers. Nothing is sent anywhere.</p>

        <div class="settings-section-title">Other formats</div>
        <div class="more-menu">
          <button class="more-item" type="button" id="export-csv-btn">
            <span class="more-item-icon">📊</span>
            <div style="flex:1"><div style="font-weight:500">Spreadsheet (CSV)</div>
              <div style="font-size:12px;color:var(--text3)">Opens correctly in Excel & Google Sheets</div></div>
            <span class="more-item-arrow">›</span>
          </button>
          <button class="more-item" type="button" id="export-json-btn">
            <span class="more-item-icon">💾</span>
            <div style="flex:1"><div style="font-weight:500">Full backup (JSON)</div>
              <div style="font-size:12px;color:var(--text3)">Everything, restorable later</div></div>
            <span class="more-item-arrow">›</span>
          </button>
        </div>
        <div class="form-bottom-space"></div>
      </div>
    </div>`;
  document.body.appendChild(sheet);

  const close = () => sheet.remove();
  qs('.modal-backdrop', sheet)?.addEventListener('click', close);
  qs('.modal-close', sheet)?.addEventListener('click', close);

  let period = 'month';
  let current = '';                                   // the summary text, always pre-built
  let building = false;                               // a rebuild is pending or running
  let reqId = 0;                                      // so a slow older build can't overwrite a newer one
  const range = () => ({ from: el('export-date-from')?.value || '', to: el('export-date-to')?.value || '' });

  // Pre-build so Copy can run synchronously inside the tap
  const refresh = debounce(async () => {
    const pre = el('export-preview');
    if (!pre || !pre.isConnected) return;             // sheet was closed during the debounce
    const my = ++reqId;
    const r = range();
    const err = exportRangeError(period, r.from, r.to);
    if (err) { current = ''; building = false; pre.textContent = err; return; }
    pre.textContent = 'Building your summary…';
    try {
      const text = await buildSummaryText(period, r.from, r.to, !!el('export-include-list')?.checked);
      if (my !== reqId || !pre.isConnected) return;
      current = text;
      pre.textContent = text;
    } catch (e) {
      console.error('Summary build failed:', e);
      if (my !== reqId || !pre.isConnected) return;
      current = '';
      pre.textContent = 'Couldn’t build the summary. Please try again.';
    } finally {
      if (my === reqId) building = false;
    }
  }, 150);

  const scheduleRefresh = () => { current = ''; building = true; refresh(); };

  const notReady = () => showToast(building ? 'Still building your summary — try again in a moment' : 'Pick a valid date range first', 'warning');

  qsa('[data-export-period]', sheet).forEach(btn => btn.addEventListener('click', () => {
    qsa('[data-export-period]', sheet).forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    period = btn.dataset.exportPeriod;
    toggle(el('export-custom-range'), period === 'custom');
    scheduleRefresh();
  }));
  ['export-date-from', 'export-date-to', 'export-include-list'].forEach(id => el(id)?.addEventListener('change', scheduleRefresh));
  scheduleRefresh();

  el('export-summary-download')?.addEventListener('click', () => {
    if (!current) { notReady(); return; }
    triggerDownload(new Blob([current], { type: 'text/plain;charset=utf-8' }), `my-ledger-summary-${period}-${todayISO()}.txt`);
    showToast('Summary downloaded ✓', 'success');
  });

  el('export-summary-copy')?.addEventListener('click', () => {
    if (!current) { notReady(); return; }
    copyTextToClipboard(current).then(ok => {
      if (ok) { showToast('Summary copied ✓', 'success'); return; }
      // genuinely blocked: select the preview so a long-press → Copy works, and say so honestly
      const pre = el('export-preview');
      if (pre) {
        const r = document.createRange(); r.selectNodeContents(pre);
        const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
      }
      showToast('Your browser blocked copying. The text is selected — long-press to copy, or use Download.', 'warning', 5500);
    });
  });

  el('export-csv-btn')?.addEventListener('click', async () => {
    const r = range();
    const err = exportRangeError(period, r.from, r.to);
    if (err) { showToast(err, 'warning'); return; }
    try {
      await exportCSV(period, r.from, r.to);
    } catch (e) {
      console.error('CSV export failed:', e);
      showToast('Couldn’t create the spreadsheet. Please try again.', 'error');
    }
  });

  el('export-json-btn')?.addEventListener('click', async () => {
    try {
      downloadJSON(await exportAllData(), `my-ledger-backup-${todayISO()}.json`);
      showToast('Backup downloaded ✓', 'success');
    } catch (e) {
      console.error('Backup export failed:', e);
      showToast('Couldn’t create the backup. Please try again.', 'error');
    }
  });
}

// ============================================
// CSV EXPORT
// ============================================

async function exportCSV(period, dateFrom, dateTo) {
  const err = exportRangeError(period, dateFrom, dateTo);
  if (err) { showToast(err, 'warning'); return; }

  const [all, accounts, debts] = await Promise.all([getAllTransactions(), getAllAccounts(), getAllDebts()]);
  const range = resolveExportRange(period, dateFrom, dateTo, all);   // same rule as the summary
  const transactions = exportTxInRange(all, range);

  if (transactions.length === 0) { showToast('No transactions in this period', 'warning'); return; }
  const accName = id => (accounts.find(a => a.id === id) || {}).name || '';
  const debtName = id => (debts.find(d => d.id === id) || {}).person || '';
  const pad = n => String(n).padStart(2, '0');

  const headers = ['Date', 'Time', 'Type', 'Description', 'Category', 'Amount (GH₵)', 'Money effect (GH₵)',
                   'Account', 'Vendor / Person', 'Note', 'Status', 'Counts in spending/income'];
  const typeLabel = { income: 'Income', expense: 'Expense', transfer: 'Transfer', paylater: 'Pay Later', loan: 'Loan' };

  const rows = [...transactions].sort((a, b) => toTime(a.date) - toTime(b.date)).map(tx => {
    const d = parseDate(tx.date);
    const validDate = !isNaN(d.getTime());
    const amt = parseAmount(tx.amount);
    const isTransfer = tx.type === 'transfer', isLoan = tx.type === 'loan';
    const cat = isTransfer ? 'Transfer' : isLoan ? 'Loan' : getCategoryLabel(tx.category, tx.type === 'income' ? 'income' : 'expense');
    const account = isTransfer ? `${accName(tx.fromAccountId) || '?'} → ${accName(tx.toAccountId) || '?'}` : accName(tx.accountId);
    let effect = '';
    if (tx.type === 'income') effect = amt;
    else if (tx.type === 'expense') effect = -amt;
    else if (isLoan) effect = tx.direction === 'in' ? amt : -amt;
    const status = tx.type === 'paylater' ? (tx.status === 'paid' ? 'Paid' : 'Pending')
                 : isLoan ? (tx.loanRole === 'principal' ? 'Principal' : 'Repayment') : '';
    let counts = tx.type === 'income' ? 'Income' : tx.type === 'expense' ? 'Spending' : 'No';
    if ((tx.type === 'income' || tx.type === 'expense') && isAdjustment(tx)) counts = 'No (adjustment)';

    return [
      validDate ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : '',
      validDate ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : '',
      typeLabel[tx.type] || tx.type, tx.description || cat, cat,
      amt.toFixed(2), effect === '' ? '' : effect.toFixed(2),
      account, tx.vendor || tx.source || (isLoan ? debtName(tx.debtId) : ''), tx.note || '', status, counts
    ];
  });

  downloadCSV([headers, ...rows], `my-ledger-${period}-${todayISO()}.csv`);
  showToast('CSV downloaded ✓', 'success');
}

// ============================================
// READABLE SUMMARY  (plain-language, written on-device)
// ============================================

async function buildSummaryText(period, dateFrom, dateTo, includeList = true) {
  const bad = exportRangeError(period, dateFrom, dateTo);
  if (bad) return bad;

  const m = formatCurrency;
  const [all, accounts, debtTotals, pending, debts] = await Promise.all([
    getAllTransactions(), getAllAccountsWithBalances(), getDebtTotals(), getPendingPayLater(), getAllDebts()
  ]);
  const debtsById = Object.fromEntries(debts.map(d => [d.id, d]));

  // resolve the range (same rules as the Stats page and the CSV)
  const range = resolveExportRange(period, dateFrom, dateTo, all);
  const txs  = exportTxInRange(all, range);
  const cur  = summarizeTx(txs);
  const prevRange = period === 'all' ? null : getPreviousRange(range, period);
  const prev = prevRange ? summarizeTx(filterByRange(all, prevRange)) : null;
  const pendingTotal = pending.reduce((s, t) => s + parseAmount(t.amount), 0);
  const items = await buildInsightItems(range, cur, prev, all, debtTotals, pendingTotal, m);

  const day = d => d.toLocaleDateString('en-GH', { day: 'numeric', month: 'short', year: 'numeric' });
  const line = (c = '─', n = 44) => c.repeat(n);
  const rule = (title) => `\n${title}\n${line()}\n`;
  const pad = (s, n) => String(s).padEnd(n);
  const money = v => ('GH₵ ' + formatAmount(v)).padStart(16);
  const catName = (id, kind) => { const c = getCategoryById(id, kind); return `${iconText(c.icon)} ${c.label}`.trim(); };

  const days = Math.max(1, Math.ceil((Math.min(range.to, new Date()) - range.from) / 86400000));
  const rate = cur.income > 0 ? (cur.net / cur.income) * 100 : null;

  let t = '';
  t += `MY LEDGER — YOUR MONEY IN PLAIN WORDS\n${line('═')}\n`;
  t += `Period    : ${day(range.from)} – ${day(range.to)}\n`;
  t += `Created   : ${day(new Date())}   ·   My Ledger v${APP_VERSION}\n`;

  // --- the short version, in sentences
  t += rule('THE SHORT VERSION');
  if (cur.income === 0 && cur.expense === 0) {
    t += 'Nothing was recorded in this period.\n';
  } else {
    const s = [];
    s.push(`You earned ${m(cur.income)} and spent ${m(cur.expense)}` +
           (cur.income > 0 ? (cur.net >= 0 ? `, so you kept ${m(cur.net)} (${rate.toFixed(0)}% of your income).` : `, so you spent ${m(Math.abs(cur.net))} more than you earned.`) : '.'));
    if (cur.expenseCount) s.push(`That’s about ${m(cur.expense / days)} a day across ${cur.expenseCount} purchase${cur.expenseCount > 1 ? 's' : ''}.`);
    t += s.join(' ') + '\n';
    if (items.length) {
      t += '\nWhat stands out:\n';
      items.forEach(i => { t += `  • ${i.text}\n`; });
    }
  }

  // --- where money went / came from
  const topCats = Object.entries(cur.byCat).sort((a, b) => b[1] - a[1]).slice(0, 8);
  if (topCats.length) {
    t += rule('WHERE YOUR MONEY WENT');
    topCats.forEach(([id, v]) => { t += `${pad(catName(id, 'expense'), 26)}${money(v)}  ${((v / cur.expense) * 100).toFixed(0).padStart(3)}%\n`; });
  }
  const inc = Object.entries(cur.incomeByCat).sort((a, b) => b[1] - a[1]).slice(0, 6);
  if (inc.length) {
    t += rule('WHERE IT CAME FROM');
    inc.forEach(([id, v]) => { t += `${pad(catName(id, 'income'), 26)}${money(v)}\n`; });
  }
  const vendors = Object.values(cur.byVendor).sort((a, b) => b.total - a.total).slice(0, 5);
  if (vendors.length) {
    t += rule('TOP PLACES YOU SPENT');
    vendors.forEach(v => { t += `${pad(v.name.slice(0, 24), 26)}${money(v.total)}  ${v.count}×\n`; });
  }

  // --- balances & obligations (as they are today)
  const savingsIds = getSavingsAccountIds(), excluded = getExcludedAccountIds();
  const live = accounts.filter(a => !a.archived);
  t += rule('YOUR ACCOUNTS TODAY');
  live.filter(a => !savingsIds.includes(a.id)).forEach(a => { t += `${pad(a.name.slice(0, 24), 26)}${money(a.balance)}${excluded.includes(a.id) ? '  (excluded)' : ''}\n`; });
  const sav = live.filter(a => savingsIds.includes(a.id));
  if (sav.length) { t += '\nSavings\n'; sav.forEach(a => { t += `${pad(a.name.slice(0, 24), 26)}${money(a.balance)}\n`; }); }
  const main = live.filter(a => !savingsIds.includes(a.id) && !excluded.includes(a.id)).reduce((s, a) => s + a.balance, 0);
  t += `${line('·')}\n${pad('Total (main accounts)', 26)}${money(main)}\n`;

  if (pendingTotal > 0 || debtTotals.owedToMe > 0 || debtTotals.iOwe > 0) {
    t += rule('WHAT’S OWED');
    if (pendingTotal > 0)         t += `${pad('You owe on Pay Later', 26)}${money(pendingTotal)}\n`;
    if (debtTotals.iOwe > 0)      t += `${pad('You owe (debts)', 26)}${money(debtTotals.iOwe)}\n`;
    if (debtTotals.owedToMe > 0)  t += `${pad('People owe you', 26)}${money(debtTotals.owedToMe)}\n`;
  }

  // --- the list (paid Pay Later items appear once, as their payment entry)
  if (includeList && txs.length) {
    const isSettled = exportSettledPayLaterFilter(all);
    const listTxs = txs.filter(tx => !isSettled(tx));
    if (listTxs.length) {
      const accName = id => (accounts.find(a => a.id === id) || {}).name || '?';
      const LIMIT = 150;
      t += rule(`TRANSACTIONS (${listTxs.length})`);
      [...listTxs].sort((a, b) => toTime(b.date) - toTime(a.date)).slice(0, LIMIT).forEach(tx => {
        const d = describeTx(tx, null, accounts, debtsById);
        const dt = parseDate(tx.date).toLocaleDateString('en-GH', { day: '2-digit', month: 'short' });
        const pendingPL = tx.type === 'paylater';          // still unpaid: the money hasn't left yet
        const sign = tx.type === 'income' ? '+'
                   : tx.type === 'expense' ? '-'
                   : pendingPL ? '…'
                   : tx.type === 'loan' ? (tx.direction === 'in' ? '+' : '-') : '⇄';
        const tag = pendingPL ? ' [pending]'
                  : ((tx.type === 'income' || tx.type === 'expense') && isAdjustment(tx)) ? ' [adjustment]' : '';
        const label = String(d.title || '').slice(0, Math.max(6, 26 - tag.length)) + tag;
        const acct = (tx.type === 'transfer' || !tx.accountId) ? '' : accName(tx.accountId);
        t += `${dt}  ${sign}${formatAmount(parseAmount(tx.amount)).padStart(11)}  ${pad(label, 27)}${acct}\n`;
      });
      if (listTxs.length > LIMIT) t += `… and ${listTxs.length - LIMIT} more (use the CSV export for everything)\n`;
    }
  }

  t += `\n${line('═')}\nGenerated on your device. Nothing was sent anywhere.\n`;
  return t;
}