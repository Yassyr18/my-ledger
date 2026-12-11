/* ============================================
   MY LEDGER — SEARCH
   ============================================ */

'use strict';

let _searchSeq = 0;      // so a slow earlier search can never overwrite a newer one
let _searchView = null;  // results currently on screen (for "Show more")
const SEARCH_PAGE = 40;

function initSearch() {
  const searchToggle  = el('search-toggle');
  const searchBar     = el('search-bar');
  const searchInput   = el('search-input');
  const searchClose   = el('search-close');
  const searchResults = el('search-results');
  if (!searchToggle || !searchBar || !searchInput || !searchClose || !searchResults) return;

  const closeSearch = () => {
    hide(searchBar);
    searchInput.value = '';
    searchResults.innerHTML = '';
    _searchView = null;
    _searchSeq++;
  };

  searchToggle.addEventListener('click', () => {
    toggle(searchBar, searchBar.classList.contains('hidden'));
    if (!searchBar.classList.contains('hidden')) setTimeout(() => searchInput.focus(), 100);
  });
  searchClose.addEventListener('click', closeSearch);

  const runSearch = debounce(() => {
    const query = searchInput.value.trim().toLowerCase();
    if (!query) { searchResults.innerHTML = ''; _searchView = null; _searchSeq++; return; }
    void performSearch(query, searchResults, ++_searchSeq);
  }, 120);

  searchInput.addEventListener('input', runSearch);
  searchInput.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSearch(); });

  // tap or press Enter/Space on a result; "Show more" (delegated once)
  searchResults.addEventListener('click', (e) => {
    if (e.target.closest('.search-more-btn')) { showMoreSearchResults(searchResults); return; }
    const item = e.target.closest('.search-result-item');
    if (item) openTxDetailSheet(item.dataset.id);
  });
  searchResults.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const item = e.target.closest('.search-result-item');
    if (!item) return;
    e.preventDefault();
    openTxDetailSheet(item.dataset.id);
  });
}

// "corner shop 5" → ['corner', 'shop', '5'] (every word must match)
function searchTokens(query) {
  return [...new Set(String(query || '').toLowerCase().split(/\s+/).filter(Boolean))];
}

function searchEscapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function searchCountText(total, shown) {
  return `${total} result${total !== 1 ? 's' : ''}${total > shown ? ` · showing ${shown}` : ''}`;
}

async function performSearch(query, container, seq) {
  try {
    const [transactions, accounts, debts] = await Promise.all([getAllTransactions(), getAllAccounts(), getAllDebts()]);
    if (seq !== _searchSeq) return;

    const debtsById = Object.fromEntries(debts.map(d => [d.id, d]));
    const accById   = Object.fromEntries(accounts.map(a => [a.id, a]));
    const tokens    = searchTokens(query);

    // A paid Pay Later item also has a payment entry. Show the payment entry only,
    // so the same purchase doesn't appear twice. (If no payment entry can be found,
    // the Pay Later row stays visible.)
    const txIds = new Set(transactions.map(t => t.id));
    const settledRefs = new Set(transactions.map(t => t.payLaterRef).filter(Boolean));
    const isSettledPayLater = (tx) =>
      tx.type === 'paylater' && tx.status !== 'pending' &&
      (settledRefs.has(tx.id) || (tx.payLaterRef && txIds.has(tx.payLaterRef)));

    // numbers like "50" or "1,200" match amounts too
    const looksNumeric = (s) => /^[\d.,\s]+$/.test(s);
    const amountMatches = (tx, s) => {
      const n = parseAmount(s);
      if (!(n > 0)) return false;
      const a = parseAmount(tx.amount);
      return String(a).includes(String(n)) || a.toFixed(2).includes(s.replace(/\s/g, ''));
    };

    const results = transactions.filter(tx => {
      if (isSettledPayLater(tx)) return false;
      const cat = tx.type === 'transfer' ? 'transfer'
                : tx.type === 'loan' ? 'loan'
                : getCategoryLabel(tx.category, tx.type === 'income' ? 'income' : 'expense');
      const names = [tx.accountId, tx.fromAccountId, tx.toAccountId].map(id => (accById[id] || {}).name || '').join(' ');
      const person = tx.debtId ? (debtsById[tx.debtId] || {}).person || '' : '';
      const hay = [tx.description, tx.vendor, tx.source, tx.note, tx.momoId, cat, names, person]
        .map(v => String(v || '').toLowerCase()).join('\u0001');

      if (looksNumeric(query) && amountMatches(tx, query)) return true;   // whole query is an amount
      return tokens.every(tok => hay.includes(tok) || (looksNumeric(tok) && amountMatches(tx, tok)));
    });

    if (seq !== _searchSeq) return;

    if (results.length === 0) {
      _searchView = null;
      container.innerHTML = `<div class="search-empty">No results for “${escapeHTML(query)}”</div>`;
      return;
    }

    const view = { results, accounts, debtsById, query, shown: Math.min(results.length, SEARCH_PAGE) };
    _searchView = view;
    container.innerHTML = `
      <div class="search-count">${searchCountText(results.length, view.shown)}</div>
      <div class="search-list">${renderSearchChunk(view, 0, view.shown)}</div>
      ${results.length > view.shown ? searchMoreButtonHTML(results.length - view.shown) : ''}`;
  } catch (err) {
    console.error('Search error:', err);
    if (seq === _searchSeq) container.innerHTML = `<div class="search-empty">Search could not be completed. Please try again.</div>`;
  }
}

function searchMoreButtonHTML(remaining) {
  return `<button type="button" class="btn-accent-small search-more-btn"
            style="width:100%;margin:8px 0;background:var(--bg3);color:var(--text2);border:1px solid var(--border)">
            Show ${Math.min(SEARCH_PAGE, remaining)} more</button>`;
}

function renderSearchChunk(view, from, to) {
  return view.results.slice(from, to)
    .map(tx => renderSearchResult(tx, view.accounts, view.query, view.debtsById)).join('');
}

function showMoreSearchResults(container) {
  const view = _searchView;
  if (!view) return;
  const list  = qs('.search-list', container);
  const count = qs('.search-count', container);
  const btn   = qs('.search-more-btn', container);
  if (!list) return;

  const next = Math.min(view.results.length, view.shown + SEARCH_PAGE);
  list.insertAdjacentHTML('beforeend', renderSearchChunk(view, view.shown, next));
  view.shown = next;
  if (count) count.textContent = searchCountText(view.results.length, view.shown);
  if (btn) {
    if (view.shown >= view.results.length) btn.remove();
    else btn.textContent = `Show ${Math.min(SEARCH_PAGE, view.results.length - view.shown)} more`;
  }
}

function renderSearchResult(tx, accounts, query, debtsById) {
  const d = describeTx(tx, null, accounts, debtsById);
  const isPending = tx.type === 'paylater' && tx.status === 'pending';
  let sign = '';
  if (tx.type === 'income') sign = '+';
  else if (tx.type === 'expense' || tx.type === 'paylater') sign = '-';
  else if (tx.type === 'loan') sign = tx.direction === 'in' ? '+' : '-';

  return `
    <div class="tx-item search-result-item" data-id="${escapeHTML(tx.id)}" role="button" tabindex="0" style="margin-bottom:2px">
      <div class="tx-icon ${d.cls}">${d.iconHTML}</div>
      <div class="tx-details">
        <div class="tx-description">${highlightMatch(d.title, query)}</div>
        <div class="tx-meta">${escapeHTML(formatDate(tx.date))}${d.sub ? ' · ' + escapeHTML(d.sub) : ''}${isPending ? ' · <span style="color:var(--paylater)">Pending</span>' : ''}</div>
      </div>
      <div class="tx-right"><div class="tx-amount ${d.cls}">${sign}${maskMoney(tx.amount)}</div></div>
    </div>`;
}

// Highlight on the RAW text (escape each piece afterwards) so searching
// "amp", "lt" or "&" can never cut an HTML entity in half.
// Every word in the query is highlighted.
function highlightMatch(text, query) {
  const raw = String(text === null || text === undefined ? '' : text);
  const tokens = searchTokens(query).sort((a, b) => b.length - a.length);
  if (!tokens.length) return escapeHTML(raw);
  let re;
  try { re = new RegExp(tokens.map(searchEscapeRe).join('|'), 'gi'); }
  catch (e) { return escapeHTML(raw); }

  let out = '', i = 0, m;
  while ((m = re.exec(raw)) !== null) {
    if (m[0] === '') { re.lastIndex++; continue; }
    out += escapeHTML(raw.slice(i, m.index)) + '<mark class="search-mark">' + escapeHTML(m[0]) + '</mark>';
    i = m.index + m[0].length;
  }
  return out + escapeHTML(raw.slice(i));
}