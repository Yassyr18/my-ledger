/* ============================================
   MY LEDGER — SMS IMPORT (MoMo + bank)
   Paste a MoMo, GTBank or CalBank message. The AMOUNT, FEE, DATE,
   REFERENCE and ACCOUNT are filled in for you. Names are never read:
   you type the description / vendor / source yourself.
   (Exceptions by keyword: MTN BUNDLE → Data, MTN AIRTIME → Airtime,
   interest → Momo Interest / Bank Interest, if those categories exist.)
   Where you paste from (Expense / Income / Transfer) decides how it
   is recorded; a one-tap switch is offered when the message looks
   like something else. Everything happens on your device.
   ============================================ */


'use strict';


const _mNum = s => parseAmount(String(s || '').replace(/\s/g, ''));


// (kept for other files that may still call it; the parser no longer reads names)
function titleCaseName(s) {
  const t = String(s || '').trim().replace(/\s+/g, ' ');
  if (!t) return '';
  if (t === t.toUpperCase() && /[A-Z]/.test(t)) {
    return t.toLowerCase().replace(/(^|[\s'\-.])([a-z])/g, (_, a, b) => a + b.toUpperCase());
  }
  return t;
}


// ---------- parsing ----------
const SMS_CUR = 'GH[S₵C]';
const SMS_NUM = '([\\d,]+(?:\\.\\d+)?)';
const SMS_MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const SMS_NATURAL = { payment: 'expense', received: 'income', cashin: 'transfer', cashout: 'transfer',
                      interest: 'income', fee: 'expense', bankin: 'income', bankout: 'expense' };
const SMS_LABEL = { payment: 'Payment made', received: 'Money received', cashin: 'Cash In', cashout: 'Cash Out',
                    interest: 'Interest', fee: 'Bank fee', bankin: 'Credit', bankout: 'Debit' };
const SMS_TYPE_LABEL = { expense: 'Expense', income: 'Income', transfer: 'Transfer' };
const SMS_TYPE_WORD = { expense: 'an expense', income: 'income', transfer: 'a transfer' };
const SMS_BRAND_NAME = { mtn: 'MoMo', gtbank: 'GTBank', calbank: 'CalBank' };


function cleanSmsText(raw) {
  let t = String(raw || '').replace(/\s+/g, ' ').trim();
  // chat-export prefixes, e.g. "[11-Dec-26 2:00 AM] Name: " or "11/12/2026, 14:03 - Name: "
  t = t.replace(/^\[[^\]]{4,40}\]\s*[^:]{1,40}:\s+/, '');
  t = t.replace(/^\d{1,2}\/\d{1,2}\/\d{2,4},?\s+\d{1,2}:\d{2}(?::\d{2})?\s*(?:[AaPp][Mm])?\s*-\s*[^:]{1,40}:\s+/, '');
  return t;
}


function smsMakeDate(y, m, d) {                      // m is 0-based
  if (y < 100) y += 2000;
  if (y < 2015) return null;
  const dt = new Date(y, m, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m || dt.getDate() !== d) return null;
  if (dt.getTime() > Date.now() + 36 * 3600000) return null;       // not in the future
  return dt;
}


function parseSmsDate(text) {
  let m = text.match(/\b(20\d{2})[-\/](\d{1,2})[-\/](\d{1,2})\b/);                       // 2026-12-10
  if (m) { const d = smsMakeDate(+m[1], +m[2] - 1, +m[3]); if (d) return d; }
  m = text.match(/\b(\d{1,2})[-\s]([A-Za-z]{3})[a-z]*[-\s,]*(\d{4}|\d{2})\b/);           // 11-Dec-26, 11 Dec 2026
  if (m) {
    const mo = SMS_MONTHS[m[2].toLowerCase()];
    if (mo !== undefined) { const d = smsMakeDate(+m[3], mo, +m[1]); if (d) return d; }
  }
  m = text.match(/\b(\d{1,2})[-\/](\d{1,2})[-\/](\d{4}|\d{2})\b/);                       // 11/12/2026 (day first)
  if (m) {
    let a = +m[1], b = +m[2];
    if (b > 12 && a <= 12) { const t = a; a = b; b = t; }
    const d = smsMakeDate(+m[3], b - 1, a);
    if (d) return d;
  }
  return null;
}


function smsDateStr(d) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}


/**
 * Parse a MoMo / GTBank / CalBank SMS. Returns null if it doesn't look like one.
 * {amount, dir:'in'|'out', what, label, brand:'mtn'|'gtbank'|'calbank'|null, fee, tax, feeTotal,
 *  balance, date:Date|null, txnId, keyCat, otherBrand, kind, party:''}
 * Names (party / recipient / sender) are deliberately NOT read.
 */
function parseMomoSms(raw) {
  const text = cleanSmsText(raw);
  if (text.length < 10) return null;


  const amtM =
    text.match(new RegExp('\\bAmt\\s*:?\\s*(?:' + SMS_CUR + '\\s?)?' + SMS_NUM, 'i')) ||
    text.match(new RegExp('\\b(?:for|of|with)\\s+' + SMS_CUR + '\\s?' + SMS_NUM, 'i')) ||
    text.match(new RegExp(SMS_CUR + '\\s?' + SMS_NUM, 'i'));
  if (!amtM) return null;
  const amount = _mNum(amtM[1]);
  if (!(amount > 0)) return null;


  // which institution wrote it
  let brand = null;
  if (/\bAcct\s*:/i.test(text) && /\bAmt\s*:/i.test(text)) brand = 'calbank';
  else if (/A\/C\s*No|\bGT\s?Bank\b|\bGTB\b/i.test(text)) brand = 'gtbank';
  else if (/Transaction\s*I[Dd]\b|Financial Transaction|Payment (?:made|received)|Cash[\s-]?(?:In|Out)\b|Mobile Money|\bMoMo\b|Your payment of/i.test(text)) brand = 'mtn';
  else if (/has been (?:credited|debited)/i.test(text)) brand = 'gtbank';
  else if (/\bMTN\b|Payment for/i.test(text)) brand = 'mtn';
  const bank = brand === 'gtbank' || brand === 'calbank';


  // direction: does money leave (out) or arrive (in) the account the message is about?
  const cashOut = !bank && /cash[\s-]?out/i.test(text);
  const cashIn  = !bank && /cash[\s-]?in\b/i.test(text);
  const crdr = text.match(/\b(CR|DR)\b/);                      // CalBank (upper-case only)
  let dir;
  if (brand === 'calbank' && crdr)               dir = crdr[1] === 'CR' ? 'in' : 'out';
  else if (cashOut)                              dir = 'out';
  else if (cashIn)                               dir = 'in';
  else if (/payment made/i.test(text))           dir = 'out';
  else if (/payment received|you have received/i.test(text)) dir = 'in';
  else {
    const iIn  = text.search(/\b(?:credited|received|deposit(?:ed)?|incoming)\b/i);
    const iOut = text.search(/\b(?:debited|sent|paid|payment|purchase|withdraw\w*|transfer(?:red)?|airtime|bill)\b/i);
    dir = (iIn >= 0 && (iOut < 0 || iIn < iOut)) ? 'in' : 'out';
  }


  // numbers
  const fee  = _mNum((text.match(new RegExp('\\bFees?(?:\\s+charged)?(?:\\s+was)?\\s*:?\\s*(?:' + SMS_CUR + '\\s?)?' + SMS_NUM, 'i')) || [])[1]);
  const tax  = _mNum((text.match(new RegExp('(?:E-?levy|Tax)(?:\\s+charged)?\\s*:?\\s*(?:' + SMS_CUR + '\\s?)?' + SMS_NUM, 'i')) || [])[1]);
  const balM =
    text.match(new RegExp('(?:current|available|avail\\.?|new|ledger)\\s+bal(?:ance)?\\.?\\s*(?:is\\s*)?:?\\s*(?:' + SMS_CUR + '\\s?)?' + SMS_NUM, 'i')) ||
    text.match(new RegExp('\\bbalance\\s*(?:is\\s*)?:?\\s*' + SMS_CUR + '\\s?' + SMS_NUM, 'i'));
  let txnId = (text.match(/(?:Financial\s+)?Trans(?:action)?\s*(?:ID\b|Number\b|No\b\.?)\s*:?\s*([A-Za-z0-9]+)/i) || [])[1] || '';
  if (!txnId) txnId = (text.match(/\bRef(?:erence)?(?:\s*(?:No\b\.?|Number\b|ID\b))?\s*:\s*([A-Za-z]*\d[A-Za-z0-9]{4,})/i) || [])[1] || '';
  const date = parseSmsDate(text);


  // what kind of message
  const isFeeMsg  = bank && /\bFEES?\s*:\s*(?!\d|GH[S₵C])/i.test(text);          // "FEES: INSTANT TRANSFER"
  const isInterest = dir === 'in' && /\binterest\b|\bInt\.?\s?Pd\b/i.test(text);
  let what;
  if (isFeeMsg)         what = 'fee';
  else if (cashOut)     what = 'cashout';
  else if (cashIn)      what = 'cashin';
  else if (isInterest)  what = 'interest';
  else if (dir === 'in') what = bank ? 'bankin' : 'received';
  else                  what = bank ? 'bankout' : 'payment';


  // keyword categories (never names)
  let keyCat = null;
  if (what === 'interest') keyCat = { type: 'income', label: brand === 'mtn' ? 'Momo Interest' : 'Bank Interest' };
  else if (what === 'fee') keyCat = { type: 'expense', id: 'charges' };
  else if (dir === 'out' && /MTN\s*BUNDLE/i.test(text)) keyCat = { type: 'expense', label: 'Data' };
  else if (dir === 'out' && /MTN\s*AIRTIME/i.test(text)) keyCat = { type: 'expense', label: 'Airtime' };


  // the other bank in a bank-to-bank move, when the message says so
  let otherBrand = '';
  if (brand === 'calbank' && dir === 'out' && /GTWORLD|GT\s?BANK/i.test(text)) otherBrand = 'gtbank';
  else if (brand === 'gtbank' && /cal\s?bank/i.test(text)) otherBrand = 'calbank';


  return {
    amount, dir, what, label: SMS_LABEL[what], brand,
    fee, tax, feeTotal: round2(fee + tax),
    balance: balM ? _mNum(balM[1]) : null,
    date, txnId, keyCat, otherBrand,
    kind: dir === 'in' ? 'income' : 'expense',     // kept for older callers
    party: ''                                      // names are never read
  };
}


// ---------- accounts ----------
function smsBrandOf(acc) {
  const t = ((acc.name || '') + ' ' + (acc.bankName || '')).toLowerCase();
  if (/cal\s?bank/.test(t)) return 'calbank';
  if (/\bgt\s?bank|\bgtb\b|guaranty/.test(t)) return 'gtbank';
  if (acc.type === 'momo' || /\bmtn\b|momo/.test(t)) return 'mtn';
  return '';
}


function smsCandidates(p, live) {
  if (p.brand) return live.filter(a => smsBrandOf(a) === p.brand);
  return live.filter(a => a.type === 'momo');                  // unrecognised message: nearest guess
}


async function smsExpected(p, acc) {
  const bal = await calculateAccountBalance(acc.id);
  return round2(p.dir === 'in' ? bal + p.amount : bal - p.amount - p.feeTotal);
}


// Prefer the account whose balance AFTER this message equals the balance in the message.
// Otherwise your default account, otherwise the first one.
async function smsPickAccount(p, cands, defaultIds) {
  if (!cands.length) return { acc: null, matched: false, expected: null };
  const expectedBy = {};
  if (p.balance !== null) {
    for (const a of cands) {
      try {
        const e = await smsExpected(p, a);
        expectedBy[a.id] = e;
        if (Math.abs(e - p.balance) < 0.01) return { acc: a, matched: true, expected: e };
      } catch (e) { /* skip this account */ }
    }
  }
  let acc = cands[0];
  for (const id of defaultIds) { const hit = cands.find(a => a.id === id); if (hit) { acc = hit; break; } }
  let expected = null;
  if (p.balance !== null) {
    expected = expectedBy[acc.id];
    if (expected === undefined) { try { expected = await smsExpected(p, acc); } catch (e) { expected = null; } }
  }
  return { acc, matched: false, expected };
}


// The cash side of a Cash In / Cash Out: the account called "Cash", else a normal (counted, non-savings) cash account.
function smsCashAccount(live) {
  const cash = live.filter(a => a.type === 'cash');
  const excl = (typeof getExcludedAccountIds === 'function') ? getExcludedAccountIds() : [];
  const sav  = (typeof getSavingsAccountIds === 'function') ? getSavingsAccountIds() : [];
  return cash.find(a => /^cash$/i.test(String(a.name || '').trim()))
      || cash.find(a => !excl.includes(a.id) && !sav.includes(a.id))
      || null;
}


function smsCategoryId(type, spec) {
  if (!spec || spec.type !== type) return '';
  const list = type === 'income' ? getIncomeCategories() : getExpenseCategories();
  if (spec.id) { const c = list.find(x => x.id === spec.id); return c ? c.id : ''; }
  const want = String(spec.label || '').trim().toLowerCase();
  const c = list.find(x => String(x.label || '').trim().toLowerCase() === want);
  return c ? c.id : '';
}


function smsFits(p, type) {
  if (p.what === 'fee') return type === 'expense';
  if (p.what === 'interest') return type === 'income';
  return p.dir === 'in' ? type !== 'expense' : type !== 'income';
}


// ---------- the plan: what will be handed to the transaction form ----------
async function buildSmsPlan(p, type, accounts, txs) {
  const live = accounts.filter(a => !a.archived);
  const byId = id => accounts.find(a => a.id === id);
  const nameOf = a => a ? escapeHTML(a.name) : '—';
  const defs = p.dir === 'in'
    ? [getSetting('defaultIncomeAccount', ''), getSetting('defaultExpenseAccount', '')]
    : [getSetting('defaultExpenseAccount', ''), getSetting('defaultIncomeAccount', '')];
  const cands = smsCandidates(p, live);
  const pick = await smsPickAccount(p, cands, defs);
  const acc = pick.acc;
  const dateStr = p.date ? smsDateStr(p.date) : '';
  const idNote = p.txnId ? `${p.brand === 'mtn' ? 'MoMo ID' : 'Ref'} ${p.txnId}` : '';


  const prefill = { amount: p.amount, _focus: 'description' };
  if (dateStr) prefill.date = dateStr;
  if (p.txnId) prefill.momoId = p.txnId;
  if (idNote) prefill.note = idNote;


  const rows = [];
  const dirCls = p.dir === 'in' ? 'income-val' : 'expense-val';
  rows.push([`${p.dir === 'in' ? '↓' : '↑'} ${escapeHTML(p.label)}`, `<b class="${dirCls}">${formatCurrency(p.amount)}</b>`]);


  const catId = smsCategoryId(type, p.keyCat);
  if (catId) {
    const list = type === 'income' ? getIncomeCategories() : getExpenseCategories();
    const c = list.find(x => x.id === catId);
    prefill.category = catId;
    if (c) rows.push(['Category', `<b>${escapeHTML(c.label)}</b>`]);
  }


  if (type === 'transfer') {
    let other = null;
    if (p.what === 'cashin' || p.what === 'cashout') other = smsCashAccount(live);
    else if (p.otherBrand) other = live.find(a => smsBrandOf(a) === p.otherBrand && (!acc || a.id !== acc.id)) || null;
    const fromAcc = p.dir === 'in' ? other : acc;
    const toAcc   = p.dir === 'in' ? acc : other;
    if (fromAcc) { prefill.from = fromAcc.id; prefill.fromAccountId = fromAcc.id; }
    if (toAcc)   { prefill.to = toAcc.id;     prefill.toAccountId = toAcc.id; }
    prefill.fee = p.dir === 'out' ? p.feeTotal : 0;
    rows.push(['From', `<b>${fromAcc ? nameOf(fromAcc) : 'Choose in next step'}</b>`]);
    rows.push(['To',   `<b>${toAcc ? nameOf(toAcc) : 'Choose in next step'}</b>`]);
    if (prefill.fee > 0) rows.push([`Fee${p.tax > 0 ? ' + tax' : ''}`, `<b>${formatCurrency(prefill.fee)}</b>`]);
  } else {
    if (acc) prefill.accountId = acc.id;
    if (type === 'expense' && p.dir === 'out' && p.feeTotal > 0) {
      prefill.fee = p.feeTotal;
      rows.push([`Fee${p.tax > 0 ? ' + tax' : ''}`, `<b>${formatCurrency(p.feeTotal)}</b>`]);
    }
    rows.push(['Account', `<b>${acc ? nameOf(acc) : 'Choose in next step'}</b>`]);
  }


  rows.push(['Date', `<b>${dateStr ? escapeHTML(formatDate(dateStr)) + ' (from the message)' : 'Today (no date in the message)'}</b>`]);
  if (p.balance !== null) rows.push([`${p.brand === 'mtn' ? 'MoMo' : 'Account'} balance after`, `<b>${formatCurrency(p.balance)}</b>`]);
  if (p.txnId) rows.push([p.brand === 'mtn' ? 'Transaction ID' : 'Reference', `<b>${escapeHTML(p.txnId)}</b>`]);


  // does the app agree with the balance in the message?
  let check = '';
  const who = p.brand === 'mtn' ? 'MoMo' : 'your bank';
  if (acc && p.balance !== null && pick.expected !== null) {
    const diff = round2(p.balance - pick.expected);
    check = Math.abs(diff) < 0.01
      ? `<div class="momo-check ok">✓ After saving, <b>${nameOf(acc)}</b> will show ${formatCurrency(pick.expected)}, same as ${who}.</div>`
      : `<div class="momo-check diff">After saving, <b>${nameOf(acc)}</b> will show ${formatCurrency(pick.expected)} but ${who} says ${formatCurrency(p.balance)} (${diff > 0 ? '+' : '−'}${formatCurrency(Math.abs(diff))}). Some earlier transactions may not be recorded yet${cands.length > 1 ? ', or this is the other account' : ''}.</div>`;
  } else if (!acc && p.brand) {
    check = `<div class="momo-check diff">You have no ${escapeHTML(SMS_BRAND_NAME[p.brand] || 'matching')} account yet. You can choose another one in the next step.</div>`;
  }


  // duplicates and look-alikes
  let dup = null;
  const info = [];
  if (p.txnId) {
    for (const t of txs.filter(x => x.momoId === p.txnId)) {
      const isFeeEntry = t.type === 'expense' && t.category === 'charges';
      if (p.what === 'fee' && t.type === 'transfer') {
        info.push(`This looks like the fee for the transfer you recorded on ${escapeHTML(formatDate(t.date))} (fee on it: ${formatCurrency(t.fee || 0)}). Put it in that transfer’s Fee box by editing it, or add it here as a separate expense.`);
      } else if (p.what !== 'fee' && isFeeEntry) {
        info.push(`A bank fee with this same reference is already recorded. That is this transfer’s fee, so you don’t need to put it in the Fee box too.`);
      } else if (!dup) dup = t;
    }
  }
  if (!['payment', 'fee', 'interest'].includes(p.what)) {
    const when = p.date ? new Date(p.date.getFullYear(), p.date.getMonth(), p.date.getDate(), 12).getTime() : Date.now();
    const twin = txs.find(t => t.type === 'transfer' && Math.abs(round2(t.amount) - p.amount) < 0.005 &&
      (!p.txnId || t.momoId !== p.txnId) && Math.abs(toTime(t.date) - when) <= 36 * 3600000);
    if (twin) {
      const a = byId(twin.fromAccountId), b = byId(twin.toAccountId);
      info.push(`You already recorded a transfer of ${formatCurrency(twin.amount)} on ${escapeHTML(formatDate(twin.date))}${a && b ? ` (${escapeHTML(a.name)} → ${escapeHTML(b.name)})` : ''}. This message may be the other side of it. Adding it would count the money twice.`);
    }
  }
  let warn = '';
  if (dup) {
    warn = `⚠️ This ${p.brand === 'mtn' ? 'transaction ID' : 'reference'} was already recorded on ${escapeHTML(formatDate(dup.date))}${dup.description ? ' (“' + escapeHTML(dup.description) + '”)' : ''}. Adding it again would double-count it.`;
  }


  return { type, prefill, rows, check, warn, info, hasWarning: !!(dup || info.length) };
}


function smsPreviewHTML(p, plan, type, switchedNote) {
  const nat = SMS_NATURAL[p.what];
  let hint = '';
  if (nat !== type) {
    const why = (p.what === 'cashin' || p.what === 'cashout')
      ? 'Cash In and Cash Out usually move money between your own accounts.'
      : `This message looks like ${SMS_TYPE_WORD[nat]}.`;
    hint = `<div class="momo-card"><div>${why}</div>
      <button type="button" class="btn-ghost" data-switch="${nat}" style="margin-top:8px">Switch to ${SMS_TYPE_LABEL[nat]}</button></div>`;
  }
  return `
    ${switchedNote ? `<p class="momo-intro">${escapeHTML(switchedNote)}</p>` : ''}
    <div class="momo-card">
      ${plan.rows.map(r => `<div class="momo-row"><span>${r[0]}</span>${r[1]}</div>`).join('')}
    </div>
    ${plan.check}
    ${hint}
    ${plan.warn ? `<div class="momo-card warn">${plan.warn}</div>` : ''}
    ${plan.info.map(t => `<div class="momo-card warn">⚠️ ${t}</div>`).join('')}
    <button type="button" class="btn-primary" id="momo-continue" style="margin-top:12px">${plan.hasWarning ? 'Add anyway' : 'Continue'} — add the name and category</button>`;
}


async function findMomoAccount() {
  const accounts = (await getAllAccounts()).filter(a => !a.archived && a.type === 'momo');
  if (!accounts.length) return null;
  const def = getSetting('defaultExpenseAccount', '');
  return accounts.find(a => a.id === def) || accounts[0];
}


// ---------- the paste sheet ----------
async function openMomoPaste(context) {
  el('momo-sheet')?.remove();
  let type = (context === 'income' || context === 'transfer') ? context : 'expense';
  let userPicked = false, reqId = 0, plan = null;


  const sheet = document.createElement('div');
  sheet.id = 'momo-sheet';
  sheet.className = 'modal';
  sheet.innerHTML = `
    <div class="modal-backdrop"></div>
    <div class="modal-sheet" style="max-height:92vh">
      <div class="modal-handle"></div>
      <div class="modal-header">
        <button class="modal-close" type="button" aria-label="Close">✕</button>
        <span class="modal-title">Paste SMS</span>
        <span></span>
      </div>
      <div class="modal-body">
        <p class="momo-intro">Copy a MoMo or bank message and paste it here. I’ll fill in the amount, fee, date, reference and account. You add the name and category.</p>
        <div style="font-size:12px;color:var(--text2);margin-bottom:6px">Record as</div>
        <div class="export-actions" id="momo-seg" role="group" aria-label="Record as" style="margin:0 0 10px">
          <button type="button" class="btn-ghost" data-type="expense">Expense</button>
          <button type="button" class="btn-ghost" data-type="income">Income</button>
          <button type="button" class="btn-ghost" data-type="transfer">Transfer</button>
        </div>
        <textarea id="momo-text" class="form-input momo-text" rows="5" placeholder="Paste the message here…" aria-label="SMS message"></textarea>
        <div class="export-actions" style="margin:8px 0 12px">
          <button type="button" class="btn-ghost" id="momo-clipboard">📋 Paste from clipboard</button>
          <button type="button" class="btn-ghost" id="momo-clear">Clear</button>
        </div>
        <div id="momo-preview"></div>
        <div class="form-bottom-space"></div>
      </div>
    </div>`;
  document.body.appendChild(sheet);


  const close = () => sheet.remove();                  // Esc is handled by the app-wide handler
  qs('.modal-backdrop', sheet).addEventListener('click', close);
  qs('.modal-close', sheet).addEventListener('click', close);


  const box = el('momo-text'), prev = el('momo-preview'), seg = el('momo-seg');


  const syncSeg = () => {
    seg.querySelectorAll('button[data-type]').forEach(b => {
      const on = b.dataset.type === type;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.style.fontWeight = on ? '700' : '';
      b.style.borderColor = on ? 'var(--accent)' : '';
      b.style.color = on ? 'var(--accent)' : '';
    });
  };
  syncSeg();


  const render = async () => {
    const my = ++reqId;
    plan = null;
    const text = box.value;
    if (!text.trim()) { prev.innerHTML = ''; return; }
    try {
      const p = parseMomoSms(text);
      if (!p) {
        prev.innerHTML = `<div class="momo-card warn">I couldn’t find an amount in that. Make sure the whole message is pasted (it should contain something like “GHS 15.50”).</div>`;
        return;
      }
      let switched = '';
      if (!userPicked && !smsFits(p, type)) {
        type = SMS_NATURAL[p.what];
        switched = `Switched to ${SMS_TYPE_LABEL[type]} because that fits this message better.`;
        syncSeg();
      }
      const [accounts, txs] = await Promise.all([getAllAccounts(), getAllTransactions()]);
      const built = await buildSmsPlan(p, type, accounts, txs);
      if (my !== reqId) return;                          // a newer paste/tap replaced this one
      plan = built;
      prev.innerHTML = smsPreviewHTML(p, built, type, switched);
      el('momo-continue').onclick = () => {
        const t = plan.type, data = plan.prefill;
        close();
        openTransactionModal(t, data);
      };
    } catch (err) {
      console.error('SMS preview failed:', err);
      if (my === reqId) prev.innerHTML = `<div class="momo-card warn">Something went wrong reading that message. You can still add the transaction by hand.</div>`;
    }
  };


  seg.addEventListener('click', e => {
    const b = e.target.closest('button[data-type]');
    if (!b) return;
    type = b.dataset.type; userPicked = true; syncSeg(); render();
  });
  prev.addEventListener('click', e => {
    const b = e.target.closest('button[data-switch]');
    if (!b) return;
    type = b.dataset.switch; userPicked = true; syncSeg(); render();
  });


  const run = debounce(render, 150);
  box.addEventListener('input', run);
  el('momo-clear').addEventListener('click', () => { box.value = ''; render(); box.focus(); });
  el('momo-clipboard').addEventListener('click', async () => {
    try {
      const t = await navigator.clipboard.readText();
      if (!t) { showToast('Clipboard is empty', 'warning'); return; }
      box.value = t; render();
    } catch {
      showToast('Your browser blocked clipboard access — long-press in the box and choose Paste', 'warning', 4500);
      box.focus();
    }
  });
  setTimeout(() => box.focus(), 250);
}


// Which tab of the transaction form is open (so the paste sheet starts on the same one).
function smsCurrentTxType() {
  const ok = v => (v === 'expense' || v === 'income' || v === 'transfer') ? v : '';
  const hidden = el('transaction-type') || el('tx-type');
  const fromHidden = hidden ? ok(hidden.value) : '';
  if (fromHidden) return fromHidden;
  const active = qs('#transaction-modal [data-type].active');
  return ok(active && active.dataset.type) || 'expense';
}


function initMomoButton() {
  el('momo-paste-btn')?.addEventListener('click', () => {
    const ctx = smsCurrentTxType();
    closeTransactionModal();
    openMomoPaste(ctx);
  });
}