/* ============================================
   MY LEDGER — STATISTICS & INSIGHTS
   ============================================ */


'use strict';


let statsPeriod = 'month';
let statsFrom   = '';
let statsTo     = '';
const _charts   = {};
let _statsReq   = 0;          // newest render wins


const DAY_MS = 86400000;


function cssVar(name, fallback = '#9999BB') {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}
function destroyChart(key) { if (_charts[key]) { _charts[key].destroy(); delete _charts[key]; } }
function chartsAvailable() { return typeof window.Chart === 'function'; }


// Runs one section on its own so a failure there can't blank the rest of the page
function statsTry(label, fn) {
  try { fn(); } catch (err) { console.error('Stats section failed: ' + label, err); }
}


// ---------- resolve the period into a concrete range ----------
function resolveStatsRange(transactions) {
  let hint = '';
  let range = getPeriodRange(statsPeriod, statsFrom, statsTo);
  if (statsPeriod === 'custom' && !range) {
    hint = 'Pick a start and end date, then tap Apply.';
    range = getPeriodRange('month');
  }
  if (!range) {                                     // all time
    const times = transactions.map(t => toTime(t.date)).filter(t => !isNaN(t));
    const from = times.length ? new Date(Math.min(...times)) : new Date();
    from.setHours(0, 0, 0, 0);
    range = { from, to: new Date(), label: 'All time', isAll: true };
  }
  return { range, hint };
}


function fmtRangeLabel(r) {
  const f = d => d.toLocaleDateString('en-GH', { day: 'numeric', month: 'short', year: 'numeric' });
  return `${f(r.from)} – ${f(r.to)}`;
}


// ---------- one pass summary of a set of transactions ----------
// "Mismatch Fix" corrections are skipped: they fix a balance, they are not income or spending.
function summarizeTx(txs) {
  const s = { income: 0, expense: 0, expenseCount: 0, byCat: {}, byVendor: {}, byWeekday: Array(7).fill(0),
              byDay: {}, needs: 0, flex: 0, wants: 0, unrated: 0, expenses: [], incomeByCat: {} };
  txs.forEach(tx => {
    if (isAdjustment(tx)) return;
    const amt = parseAmount(tx.amount);
    if (tx.type === 'income') {
      s.income += amt;
      const k = tx.category || 'other';
      s.incomeByCat[k] = (s.incomeByCat[k] || 0) + amt;
    } else if (tx.type === 'expense') {
      s.expense += amt; s.expenseCount++;
      const cat = tx.category || 'other';
      s.byCat[cat] = (s.byCat[cat] || 0) + amt;
      const v = (tx.vendor || '').trim();
      if (v) {
        const k = v.toLowerCase();
        const e = s.byVendor[k] || (s.byVendor[k] = { name: v, total: 0, count: 0 });
        e.total += amt; e.count++;
      }
      const d = parseDate(tx.date);
      s.byWeekday[d.getDay()] += amt;
      const dk = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      s.byDay[dk] = (s.byDay[dk] || 0) + amt;
      const n = parseInt(tx.necessity, 10);
      if (n >= 1 && n <= 2) s.needs += amt; else if (n === 3) s.flex += amt; else if (n >= 4) s.wants += amt; else s.unrated += amt;   // slider: 1 = Need … 5 = Want
      s.expenses.push(tx);
    }
  });
  s.net = s.income - s.expense;
  return s;
}


const pctChange = (cur, prev) => prev > 0 ? ((cur - prev) / prev) * 100 : (cur > 0 ? 100 : 0);
// Same, but null when there was nothing before (so we never claim "+100%" from zero)
const pctVs = (cur, prev) => prev > 0 ? ((cur - prev) / prev) * 100 : null;
const fmtPct = p => `${p >= 0 ? '+' : '−'}${Math.abs(p).toFixed(0)}%`;


// Plain-words name for what we are comparing against
function compareWords(prevRange) {
  if (!prevRange) return '';
  const unit = { week: 'week', month: 'month', year: 'year' }[statsPeriod];
  if (prevRange.partial && prevRange.days) {
    const n = prevRange.days;
    return unit
      ? `the first ${n} day${n === 1 ? '' : 's'} of last ${unit}`
      : `the same ${n} day${n === 1 ? '' : 's'} before`;
  }
  return unit ? `last ${unit}` : 'the previous period';
}


// Cut a range to its first N days (used so earlier periods match a still-running one)
function cutRangeToDays(r, days) {
  if (!days || !r) return r;
  const end = new Date(r.from.getFullYear(), r.from.getMonth(), r.from.getDate() + days, 0, 0, 0, 0).getTime() - 1;
  return end < r.to.getTime() ? { ...r, to: new Date(end) } : r;
}


// ============================================
// MAIN RENDER
// ============================================


async function renderStats() {
  const req = ++_statsReq;
  try {
    const [transactions, accounts, debtTotals, pending] = await Promise.all([
      getAllTransactions(), getAllAccountsWithBalances(), getDebtTotals(), getPendingPayLater()
    ]);
    if (req !== _statsReq) return;


    const { range, hint } = resolveStatsRange(transactions);
    setText('stats-range-label', hint || (statsPeriod === 'all' ? 'All time' : fmtRangeLabel(range)));


    const inRange = filterByRange(transactions, range);
    const cur = summarizeTx(inRange);


    // previous comparable range (same number of elapsed days while the period is still running)
    const prevRange = statsPeriod === 'all' ? null : getPreviousRange(range, statsPeriod);
    const prev = prevRange ? summarizeTx(filterByRange(transactions, prevRange)) : null;
    const cmp = { words: compareWords(prevRange), days: prevRange && prevRange.partial ? (prevRange.days || 0) : 0 };


    const pendingTotal = pending.reduce((s, t) => s + parseAmount(t.amount), 0);


    setText('stat-income',   maskMoney(cur.income));
    setText('stat-expense',  maskMoney(cur.expense));
    setText('stat-savings',  maskMoney(cur.net));
    setText('stat-paylater', maskMoney(pendingTotal));
    const savingsEl = el('stat-savings');
    if (savingsEl) savingsEl.style.color = cur.net >= 0 ? 'var(--income)' : 'var(--expense)';


    statsTry('highlights', () => renderHighlights(range, cur, prev, cmp));


    try {
      await renderInsights(range, cur, prev, transactions, debtTotals, pendingTotal, cmp);
    } catch (err) {
      console.error('Stats section failed: insights', err);
    }
    if (req !== _statsReq) return;          // a newer render took over while we waited


    statsTry('category chart',    () => renderCategoryChart(cur.byCat));
    statsTry('trend charts',      () => renderTrendCharts(transactions, accounts, range));
    statsTry('weekday bars',      () => renderWeekdayBars(cur));
    statsTry('needs and wants',   () => renderNeedsWants(cur));
    statsTry('top vendors',       () => renderTopVendors(cur));
    statsTry('biggest expenses',  () => renderBiggestExpenses(cur));
    statsTry('exposure',          () => renderExposure(debtTotals, pendingTotal, accounts));
    statsTry('account breakdown', () => renderAccountBreakdown(accounts));
    statsTry('top categories',    () => renderTopCategories(cur.byCat));


  } catch (err) {
    console.error('Stats render error:', err);
  }
}


// ============================================
// HIGHLIGHTS (4 small cards)
// ============================================


function renderHighlights(range, cur, prev, cmp) {
  const box = el('stats-highlights');
  if (!box) return;
  cmp = cmp || { words: '', days: 0 };


  const now = new Date();
  const live = now >= range.from && now <= range.to;
  const end  = live ? now : range.to;
  const elapsedDays = Math.max(1, Math.ceil((end - range.from) / DAY_MS));
  const totalDays   = Math.max(1, Math.ceil((range.to - range.from) / DAY_MS));
  const avg = cur.expense / elapsedDays;
  const noSpend = Math.max(0, elapsedDays - Object.keys(cur.byDay).length);


  const chg = prev ? pctVs(cur.expense, prev.expense) : null;
  const chgText = chg !== null ? fmtPct(chg) : (prev && cur.expense > 0 ? 'New' : '—');
  const chgCls = chg === null ? '' : (chg > 0 ? 'bad' : 'good');
  const unit = { week: 'week', month: 'month', year: 'year' }[statsPeriod];
  const chgLabel = `Spending vs ${unit ? 'last ' + unit : 'last period'}`;
  const rate = cur.income > 0 ? (cur.net / cur.income) * 100 : null;
  // a pace guess is meaningless in the first couple of days
  const showProj = live && !range.isAll && totalDays > elapsedDays && elapsedDays >= 3;


  let biggestDay = null;
  Object.entries(cur.byDay).forEach(([k, v]) => { if (!biggestDay || v > biggestDay.v) biggestDay = { k, v }; });
  const bdLabel = biggestDay ? (() => { const [y, m, d] = biggestDay.k.split('-').map(Number); return new Date(y, m, d).toLocaleDateString('en-GH', { day: 'numeric', month: 'short' }); })() : '';


  box.innerHTML = `
    <div class="hl-card">
      <div class="hl-label">${escapeHTML(chgLabel)}</div>
      <div class="hl-value ${chgCls}">${chgText}</div>
      <div class="hl-sub">${prev
        ? `${maskMoney(cur.expense)} vs ${maskMoney(prev.expense)}${cmp.words ? '<br>' + escapeHTML(cmp.words) : ''}`
        : 'No earlier period to compare'}</div>
    </div>
    <div class="hl-card">
      <div class="hl-label">Daily average</div>
      <div class="hl-value">${maskMoney(avg)}</div>
      <div class="hl-sub">${noSpend} no-spend day${noSpend === 1 ? '' : 's'}</div>
    </div>
    <div class="hl-card">
      <div class="hl-label">Savings rate</div>
      <div class="hl-value ${rate === null ? '' : rate >= 0 ? 'good' : 'bad'}">${rate === null ? '—' : rate.toFixed(0) + '%'}</div>
      <div class="hl-sub">${rate === null ? 'No income in this period' : (cur.net >= 0 ? 'Kept ' : 'Overspent ') + maskMoney(Math.abs(cur.net))}</div>
    </div>
    <div class="hl-card">
      <div class="hl-label">${showProj ? 'On track to spend (rough)' : 'Biggest spending day'}</div>
      <div class="hl-value">${showProj ? maskMoney(avg * totalDays) : (biggestDay ? maskMoney(biggestDay.v) : '—')}</div>
      <div class="hl-sub">${showProj ? `by ${range.to.toLocaleDateString('en-GH', { day: 'numeric', month: 'short' })}, if you keep this pace` : (bdLabel || 'No spending yet')}</div>
    </div>`;
}


// ============================================
// "WHAT STANDS OUT" — generated, plain-language
// ============================================


async function buildInsightItems(range, cur, prev, allTx, debtTotals, pendingTotal, m = maskMoney,
                                 cmp = { words: 'the previous period', days: 0 }) {
  const items = [];
  const catName = id => { const c = getCategoryById(id, 'expense'); return `${iconText(c.icon)} ${c.label}`.trim(); };


  if (cur.expenseCount === 0 && cur.income === 0) return [];


  if (prev && prev.expense > 0 && cur.expense > 0) {
    const p = pctChange(cur.expense, prev.expense);
    if (Math.abs(p) >= 5) {
      items.push({ icon: p > 0 ? '📈' : '📉', cls: p > 0 ? 'bad' : 'good',
        text: `You spent ${Math.abs(p).toFixed(0)}% ${p > 0 ? 'more' : 'less'} than ${cmp.words || 'the previous period'} (${m(Math.abs(cur.expense - prev.expense))} ${p > 0 ? 'higher' : 'lower'}).` });
    }
  }
  if (cur.income > 0) {
    const rate = (cur.net / cur.income) * 100;
    items.push(rate >= 0
      ? { icon: '💰', cls: 'good', text: `You kept ${rate.toFixed(0)}% of what you earned (${m(cur.net)}).` }
      : { icon: '⚠️', cls: 'bad', text: `You spent ${m(Math.abs(cur.net))} more than you earned in this period.` });
  }


  const cats = Object.entries(cur.byCat).sort((a, b) => b[1] - a[1]);
  if (cats.length && cur.expense > 0) {
    const [id, amt] = cats[0];
    items.push({ icon: '🏷️', text: `${catName(id)} is your biggest category: ${((amt / cur.expense) * 100).toFixed(0)}% of spending (${m(amt)}).` });
  }


  // unusual categories vs the average of the 3 previous equal ranges
  // (each one cut to the same number of days while the current period is still running)
  if (statsPeriod !== 'all') {
    let r = range;
    const hist = [];
    for (let i = 0; i < 3; i++) {
      r = getPreviousRange(r, statsPeriod);
      hist.push(summarizeTx(filterByRange(allTx, cutRangeToDays(r, cmp.days))));
    }
    const flagged = [];
    cats.forEach(([id, amt]) => {
      const past = hist.map(h => h.byCat[id] || 0);
      const avg = past.reduce((a, b) => a + b, 0) / past.length;
      if (avg > 0 && amt > avg * 1.5 && amt - avg >= 50) flagged.push({ id, amt, avg, x: amt / avg });
    });
    flagged.sort((a, b) => b.x - a.x).slice(0, 2).forEach(f => {
      items.push({ icon: '🔎', cls: 'bad', text: `${catName(f.id)} is running ${f.x.toFixed(1)}× your usual (${m(f.amt)} vs about ${m(f.avg)}).` });
    });
  }


  // weekday
  const totalWk = cur.byWeekday.reduce((a, b) => a + b, 0);
  if (totalWk > 0 && cur.expenseCount >= 5) {
    const top = cur.byWeekday.indexOf(Math.max(...cur.byWeekday));
    const names = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
    items.push({ icon: '📅', text: `${names[top]} are your heaviest spending day (${((cur.byWeekday[top] / totalWk) * 100).toFixed(0)}% of the total).` });
  }


  // needs vs wants
  const rated = cur.needs + cur.flex + cur.wants;
  if (rated > 0) {
    items.push({ icon: '⚖️', text: `${((cur.needs / rated) * 100).toFixed(0)}% of your rated spending was essential; ${((cur.wants / rated) * 100).toFixed(0)}% was nice-to-have.` });
  }


  const vendors = Object.values(cur.byVendor).sort((a, b) => b.total - a.total);
  if (vendors.length) {
    items.push({ icon: '📍', text: `Most spent at ${vendors[0].name}: ${m(vendors[0].total)} over ${vendors[0].count} purchase${vendors[0].count > 1 ? 's' : ''}.` });
  }


  // budget (current month / cycle only; a cycle is named by the month it starts in)
  if (statsPeriod === 'month') {
    const now = new Date();
    const budgets = await getCurrentMonthBudgets(range.from.getFullYear(), range.from.getMonth());
    const overall = budgets.find(b => b.category === '__overall__');
    if (overall && overall.amount > 0) {
      const used = (cur.expense / overall.amount) * 100;
      const left = Math.max(0, Math.ceil((range.to - now) / DAY_MS));
      items.push({ icon: '🎯', cls: used >= 100 ? 'bad' : '', text: used >= 100
        ? `You're ${m(cur.expense - overall.amount)} over your monthly budget.`
        : `You've used ${used.toFixed(0)}% of your monthly budget with ${left} day${left === 1 ? '' : 's'} to go.` });
    }
    const over = budgets.filter(b => b.category !== '__overall__' && (cur.byCat[b.category] || 0) > b.amount).map(b => catName(b.category));
    if (over.length) items.push({ icon: '🚧', cls: 'bad', text: `Over budget in: ${over.join(', ')}.` });
  }


  // keep the analysis short, then always add what you owe / are owed
  const out = items.slice(0, 9);
  if (pendingTotal > 0) out.push({ icon: '⏰', text: `You still owe ${m(pendingTotal)} on Pay Later.` });
  if (debtTotals.owedToMe > 0) out.push({ icon: '🤝', text: `People owe you ${m(debtTotals.owedToMe)}${debtTotals.overdue ? ` (${debtTotals.overdue} overdue)` : ''}.` });
  return out;
}


async function renderInsights(range, cur, prev, allTx, debtTotals, pendingTotal, cmp) {
  const box = el('stats-insights');
  if (!box) return;
  const items = await buildInsightItems(range, cur, prev, allTx, debtTotals, pendingTotal, maskMoney, cmp);
  if (cur.expenseCount === 0 && cur.income === 0) { box.innerHTML = `<div class="stats-empty">Nothing recorded in this period yet.</div>`; return; }
  box.innerHTML = items.map(i => `
    <div class="insight-row ${i.cls || ''}"><span class="insight-icon">${i.icon}</span><span>${escapeHTML(i.text)}</span></div>`).join('')
    || `<div class="stats-empty">Add a few more transactions to see insights.</div>`;
}


// ============================================
// CATEGORY DOUGHNUT
// ============================================


function renderCategoryChart(byCat) {
  const canvas = el('chart-category');
  const legend = el('chart-category-legend');
  if (!canvas || !legend) return;


  destroyChart('category');


  const all = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  if (all.length === 0) {
    canvas.style.display = 'none';
    legend.innerHTML = `<div class="stats-empty">No expense data yet</div>`;
    return;
  }


  // top 8, or top 7 + "Everything else" so the percentages add up to your whole spending
  const total = all.reduce((s, [, v]) => s + v, 0);
  let entries;
  if (all.length > 8) {
    entries = all.slice(0, 7).map(([id, amt]) => ({ id, amt }));
    entries.push({ id: null, amt: all.slice(7).reduce((s, [, v]) => s + v, 0), other: true });
  } else {
    entries = all.map(([id, amt]) => ({ id, amt }));
  }
  const colors = entries.map((e, i) => e.other ? cssVar('--text3', '#7A7A99') : getChartColor(i));


  if (chartsAvailable()) {
    canvas.style.display = 'block';
    _charts.category = new Chart(canvas.getContext('2d'), {
      type: 'doughnut',
      data: {
        labels: entries.map(e => e.other ? 'Everything else' : getCategoryById(e.id, 'expense').label),
        datasets: [{ data: entries.map(e => e.amt), backgroundColor: colors,
                     borderColor: cssVar('--bg2', '#12121A'), borderWidth: 3, hoverOffset: 6 }]
      },
      options: {
        responsive: true, maintainAspectRatio: true, cutout: '65%',
        plugins: { legend: { display: false },
          tooltip: { callbacks: { label: c => ` ${formatCurrency(c.parsed)}` } } },
        onClick: (_, els) => {
          if (!els.length) return;
          const e = entries[els[0].index];
          if (e && !e.other) showCategoryTransactions(e.id);
        }
      }
    });
  } else {
    canvas.style.display = 'none';
  }


  legend.innerHTML = entries.map((e, i) => {
    const pct = total ? ((e.amt / total) * 100).toFixed(1) : 0;
    if (e.other) {
      return `
      <div class="legend-item">
        <div class="legend-dot" style="background:${colors[i]}"></div>
        <span>Everything else</span>
        <span style="margin-left:auto;font-weight:600">${pct}%</span>
      </div>`;
    }
    const cat = getCategoryById(e.id, 'expense');
    return `
      <button type="button" class="legend-item legend-click" data-cat="${escapeHTML(e.id)}">
        <div class="legend-dot" style="background:${colors[i]}"></div>
        <span>${iconHTML(cat.icon, 16)} ${escapeHTML(cat.label)}</span>
        <span style="margin-left:auto;font-weight:600">${pct}%</span>
      </button>`;
  }).join('');
}


// ============================================
// TREND CHARTS (adapt to the chosen range)
// ============================================


function buildBuckets(range) {
  const spanDays = Math.ceil((range.to - range.from) / DAY_MS);
  const out = [];
  if (spanDays <= 35) {
    for (let d = new Date(range.from); d <= range.to; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
      const from = new Date(d), to = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
      out.push({ from, to, label: String(d.getDate()) });
    }
    return { buckets: out, unit: 'day' };
  }
  if (spanDays <= 140) {
    let d = getStartOfWeek(range.from);
    while (d <= range.to) {
      const from = new Date(d), to = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 6, 23, 59, 59, 999);
      out.push({ from, to, label: from.toLocaleDateString('en-GH', { day: 'numeric', month: 'short' }) });
      d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7);
    }
    return { buckets: out, unit: 'week' };
  }
  let d = new Date(range.from.getFullYear(), range.from.getMonth(), 1);
  while (d <= range.to) {
    const from = new Date(d), to = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999);
    out.push({ from, to, label: from.toLocaleDateString('en-GH', { month: 'short', year: out.length === 0 || from.getMonth() === 0 ? '2-digit' : undefined }) });
    d = new Date(d.getFullYear(), d.getMonth() + 1, 1);
  }
  return { buckets: out.slice(-24), unit: 'month' };
}


function renderTrendCharts(transactions, accounts, range) {
  const canvasM = el('chart-monthly');
  const canvasN = el('chart-networth');
  destroyChart('monthly'); destroyChart('networth');
  if (!chartsAvailable()) {
    if (canvasM) canvasM.style.display = 'none';
    if (canvasN) canvasN.style.display = 'none';
    return;
  }
  const { buckets, unit } = buildBuckets(range);
  const txAsc = [...transactions].sort((a, b) => toTime(a.date) - toTime(b.date));


  // income / expense / net per bucket (corrections are not income or spending)
  const inc = buckets.map(() => 0), exp = buckets.map(() => 0);
  txAsc.forEach(tx => {
    if (tx.type !== 'income' && tx.type !== 'expense') return;
    if (isAdjustment(tx)) return;
    const t = toTime(tx.date);
    const i = buckets.findIndex(b => t >= b.from.getTime() && t <= b.to.getTime());
    if (i < 0) return;
    if (tx.type === 'income') inc[i] += parseAmount(tx.amount); else exp[i] += parseAmount(tx.amount);
  });


  const txt = cssVar('--text2'), grid = 'rgba(128,128,150,0.15)';
  const moneyTick = v => 'GH₵' + (Math.abs(v) >= 1000 ? (v / 1000).toFixed(1) + 'k' : v);
  const tip = { callbacks: { label: c => ` ${c.dataset.label}: ${formatCurrency(c.parsed.y)}` } };


  if (canvasM) {
    canvasM.style.display = 'block';
    _charts.monthly = new Chart(canvasM.getContext('2d'), {
      type: 'bar',
      data: { labels: buckets.map(b => b.label), datasets: [
        { label: 'Income',   data: inc, backgroundColor: 'rgba(34,197,94,0.7)',  borderRadius: 4 },
        { label: 'Expenses', data: exp, backgroundColor: 'rgba(239,68,68,0.7)',  borderRadius: 4 },
        { type: 'line', label: 'Net', data: inc.map((v, i) => v - exp[i]), borderColor: cssVar('--accent', '#F5C518'),
          backgroundColor: 'transparent', tension: 0.3, pointRadius: buckets.length > 40 ? 0 : 2, borderWidth: 2 }
      ]},
      options: { responsive: true, maintainAspectRatio: true,
        plugins: { legend: { labels: { color: txt, boxWidth: 12, font: { size: 11 } } }, tooltip: tip },
        scales: { x: { grid: { color: grid }, ticks: { color: txt, font: { size: 11 }, maxRotation: 0, autoSkip: true } },
                  y: { grid: { color: grid }, ticks: { color: txt, font: { size: 11 }, callback: moneyTick } } } }
    });
  }


  // balance trend (main accounts: not savings / excluded / archived). Includes corrections,
  // so the line ends at your real balance.
  if (canvasN) {
    const savings = getSavingsAccountIds(), excluded = getExcludedAccountIds();
    const include = new Set(accounts.filter(a => !a.archived && !savings.includes(a.id) && !excluded.includes(a.id)).map(a => a.id));
    let running = accounts.filter(a => include.has(a.id)).reduce((s, a) => s + parseAmount(a.startingBalance), 0);
    let p = 0;
    const points = buckets.map(b => {
      while (p < txAsc.length && toTime(txAsc[p].date) <= b.to.getTime()) {
        txEffects(txAsc[p]).forEach(([id, d]) => { if (include.has(id)) running += d; });
        p++;
      }
      return round2(running);
    });
    canvasN.style.display = 'block';
    _charts.networth = new Chart(canvasN.getContext('2d'), {
      type: 'line',
      data: { labels: buckets.map(b => b.label), datasets: [{ label: 'Balance', data: points, borderColor: cssVar('--accent', '#F5C518'),
        backgroundColor: 'rgba(245,197,24,0.12)', fill: true, tension: 0.3, pointRadius: buckets.length > 40 ? 0 : 2, borderWidth: 2 }] },
      options: { responsive: true, maintainAspectRatio: true,
        plugins: { legend: { display: false }, tooltip: tip },
        scales: { x: { grid: { color: grid }, ticks: { color: txt, font: { size: 11 }, maxRotation: 0, autoSkip: true } },
                  y: { grid: { color: grid }, ticks: { color: txt, font: { size: 11 }, callback: moneyTick } } } }
    });
  }
}


// ============================================
// WEEKDAY BARS, NEEDS/WANTS, VENDORS, BIGGEST
// ============================================


function renderWeekdayBars(cur) {
  const box = el('weekday-bars');
  if (!box) return;
  const order = getSetting('weekStart', 'mon') === 'sun' ? [0,1,2,3,4,5,6] : [1,2,3,4,5,6,0];
  const names = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const max = Math.max(...cur.byWeekday, 0);
  if (max <= 0) { box.innerHTML = `<div class="stats-empty">No expense data yet</div>`; return; }
  box.innerHTML = order.map(d => {
    const v = cur.byWeekday[d];
    return `<div class="wk-col${v === max ? ' top' : ''}" title="${names[d]}: ${escapeHTML(formatCurrency(v))}">
      <div class="wk-bar-wrap"><div class="wk-bar" style="height:${Math.max(3, (v / max) * 100)}%"></div></div>
      <div class="wk-name">${names[d]}</div></div>`;
  }).join('');
}


function renderNeedsWants(cur) {
  const box = el('needs-wants');
  if (!box) return;
  const rated = cur.needs + cur.flex + cur.wants;
  if (rated <= 0) {
    box.innerHTML = `<div class="stats-empty">Use the “Need or Want?” slider when adding expenses to see this.</div>`;
    return;
  }
  const seg = (v, cls) => `<div class="nw-seg ${cls}" style="width:${(v / rated) * 100}%"></div>`;
  const row = (label, v, cls) => `<div class="nw-row"><span class="nw-dot ${cls}"></span><span>${label}</span>
      <span class="nw-amt">${maskMoney(v)} · ${((v / rated) * 100).toFixed(0)}%</span></div>`;
  box.innerHTML = `
    <div class="nw-bar">${seg(cur.needs, 'needs')}${seg(cur.flex, 'flex')}${seg(cur.wants, 'wants')}</div>
    ${row('Needs (1–2)', cur.needs, 'needs')}
    ${row('In between (3)', cur.flex, 'flex')}
    ${row('Wants (4–5)', cur.wants, 'wants')}
    ${cur.unrated > 0 ? `<div class="nw-foot">${maskMoney(cur.unrated)} not rated (e.g. fees) is left out.</div>` : ''}`;
}


function renderTopVendors(cur) {
  const box = el('top-vendors');
  if (!box) return;
  const list = Object.values(cur.byVendor).sort((a, b) => b.total - a.total).slice(0, 5);
  if (!list.length) { box.innerHTML = `<div class="stats-empty">Add a vendor to expenses to see where your money goes.</div>`; return; }
  const max = list[0].total;
  box.innerHTML = list.map(v => `
    <div class="top-cat-item">
      <div class="top-cat-header"><span class="top-cat-name">${escapeHTML(v.name)} <span class="rank-count">· ${v.count}×</span></span>
        <span class="top-cat-amount">${maskMoney(v.total)}</span></div>
      <div class="top-cat-bar"><div class="top-cat-fill" style="width:${(v.total / max) * 100}%"></div></div>
    </div>`).join('');
}


function renderBiggestExpenses(cur) {
  const box = el('biggest-expenses');
  if (!box) return;
  const list = [...cur.expenses].sort((a, b) => parseAmount(b.amount) - parseAmount(a.amount)).slice(0, 5);
  if (!list.length) { box.innerHTML = `<div class="stats-empty">No expenses yet</div>`; return; }
  box.innerHTML = list.map(tx => {
    const cat = getCategoryById(tx.category, 'expense');
    return `<button type="button" class="rank-row" data-tx="${escapeHTML(tx.id)}">
      <span class="rank-icon">${iconHTML(cat.icon, 20)}</span>
      <span class="rank-main"><b>${escapeHTML(tx.description || cat.label)}</b>
        <small>${escapeHTML(formatDate(tx.date))}${tx.vendor ? ' · ' + escapeHTML(tx.vendor) : ''}</small></span>
      <span class="rank-amt">${maskMoney(tx.amount)}</span></button>`;
  }).join('');
}


function renderExposure(debtTotals, pendingTotal, accounts) {
  const box = el('stats-exposure');
  if (!box) return;
  const net = debtTotals.owedToMe - debtTotals.iOwe - pendingTotal;
  const row = (label, v, cls) => `<div class="exp-row"><span>${label}</span><b class="${cls || ''}">${maskMoney(v)}</b></div>`;
  box.innerHTML = `
    ${row('Owed to you', debtTotals.owedToMe, 'income-val')}
    ${row('You owe (debts)', debtTotals.iOwe, 'expense-val')}
    ${row('Pay Later pending', pendingTotal, 'expense-val')}
    <div class="exp-row exp-total"><span>Net after settling everything</span><b class="${net >= 0 ? 'income-val' : 'expense-val'}">${net < 0 ? '-' : ''}${maskMoney(Math.abs(net))}</b></div>`;
}


// ============================================
// ACCOUNT BREAKDOWN + TOP CATEGORIES
// ============================================


function renderAccountBreakdown(accounts) {
  const container = el('account-breakdown');
  if (!container) return;
  const list = accounts.filter(a => !a.archived);
  const savingsIds = getSavingsAccountIds();
  const excludedIds = getExcludedAccountIds();
  if (list.length === 0) { container.innerHTML = `<div class="stats-empty">No accounts yet</div>`; return; }


  const total = list.reduce((s, a) => s + Math.max(a.balance, 0), 0);
  container.innerHTML = list.map(acc => {
    const pct = total > 0 ? ((Math.max(acc.balance, 0) / total) * 100).toFixed(1) : 0;
    const color = safeColor(acc.color);
    const isSav = savingsIds.includes(acc.id);
    const isExc = excludedIds.includes(acc.id);
    return `
      <div class="account-breakdown-item">
        <div class="ab-color" style="background:${color}"></div>
        <div class="ab-name">${accountIconHTML(acc, 18)} ${escapeHTML(acc.name)}
          ${isSav ? '<span style="font-size:10px;color:var(--savings)"> · Savings</span>' : ''}
          ${isExc && !isSav ? '<span style="font-size:10px;color:var(--text3)"> · Excluded</span>' : ''}</div>
        <div class="ab-balance" style="color:${color}">${maskBalance(acc.balance, `acc_${acc.id}`)}</div>
      </div>
      <div class="ab-track"><div class="ab-fill" style="width:${pct}%;background:${color}"></div></div>`;
  }).join('');
}


function renderTopCategories(byCat) {
  const container = el('top-categories');
  if (!container) return;
  const sorted = Object.entries(byCat).sort((a, b) => b[1] - a[1]).slice(0, 6);
  if (sorted.length === 0) { container.innerHTML = `<div class="stats-empty">No expense data yet</div>`; return; }
  const max = sorted[0][1];
  container.innerHTML = sorted.map(([id, amt]) => {
    const cat = getCategoryById(id, 'expense');
    return `
      <button type="button" class="top-cat-item top-cat-click" data-cat="${escapeHTML(id)}">
        <div class="top-cat-header">
          <span class="top-cat-name">${iconHTML(cat.icon, 18)} ${escapeHTML(cat.label)}</span>
          <span class="top-cat-amount">${maskMoney(amt)}</span>
        </div>
        <div class="top-cat-bar"><div class="top-cat-fill" style="width:${max > 0 ? (amt / max) * 100 : 0}%"></div></div>
      </button>`;
  }).join('');
}


// Tap a category anywhere in Stats → its transactions for the same period
function showCategoryTransactions(catId) {
  txFilters = { type: 'expense', accountId: 'all', category: catId,
                period: statsPeriod === 'custom' && (!statsFrom || !statsTo) ? 'month' : statsPeriod,
                dateFrom: statsFrom, dateTo: statsTo };
  if (el('filter-account')) el('filter-account').value = 'all';
  if (el('filter-period'))  el('filter-period').value  = txFilters.period;
  toggle('custom-date-range', txFilters.period === 'custom');
  if (el('date-from')) el('date-from').value = statsFrom;
  if (el('date-to'))   el('date-to').value   = statsTo;
  qsa('#page-transactions .filter-chip[data-filter]').forEach(c => c.classList.toggle('active', c.dataset.filter === 'expense'));
  navigateTo('transactions');
}


// ============================================
// INIT STATS EVENTS
// ============================================


function initStatsEvents() {
  const setActive = (p) => qsa('#page-stats .period-btn').forEach(b => b.classList.toggle('active', b.dataset.period === p));


  qsa('#page-stats .period-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      statsPeriod = btn.dataset.period;
      setActive(statsPeriod);
      toggle('stats-custom-range', statsPeriod === 'custom');
      renderStats();
    });
  });


  el('stats-apply-range')?.addEventListener('click', () => {
    const f = el('stats-date-from').value, t = el('stats-date-to').value;
    if (!f || !t) { showToast('Choose both dates', 'warning'); return; }
    if (f > t)    { showToast('The start date must be on or before the end date', 'warning'); return; }
    statsFrom = f; statsTo = t;
    renderStats();
  });


  const page = el('page-stats');
  page?.addEventListener('click', (e) => {
    const cat = e.target.closest('[data-cat]');
    if (cat) { showCategoryTransactions(cat.dataset.cat); return; }
    const tx = e.target.closest('[data-tx]');
    if (tx) openTxDetailSheet(tx.dataset.tx);
  });
}