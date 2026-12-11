/* ============================================
   MY LEDGER — ERROR LOG
   Keeps the last 200 problems on this device so you can download them.
   Only technical details are stored (message, file/line, stack, version).
   The app never writes your amounts or names into this log.
   (Objects passed to console.warn/error are recorded as their key names only.)
   ============================================ */
(function (g) {
  'use strict';
  const KEY = 'ml_error_log', MAX = 200;

  // Known harmless messages: still shown in DevTools, just not kept in the log.
  const IGNORE = [
    /enableMultiTabIndexedDbPersistence\(\) will be deprecated/i
  ];

  // Safety net against a loop of different errors hammering localStorage.
  const RATE_WINDOW = 10000, RATE_MAX = 30;
  const recent = [];
  function throttled() {
    const now = Date.now();
    while (recent.length && now - recent[0] > RATE_WINDOW) recent.shift();
    if (recent.length >= RATE_MAX) return true;
    recent.push(now);
    return false;
  }

  function read() {
    try { return JSON.parse(localStorage.getItem(KEY) || '[]') || []; } catch { return []; }
  }
  function write(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX))); }
    catch { try { localStorage.setItem(KEY, JSON.stringify(list.slice(-40))); } catch {} }
  }
  const str = (v, n) => { try { return String(v === undefined ? '' : (v && v.stack) || (typeof v === 'object' ? JSON.stringify(v) : v)).slice(0, n); } catch { return '[unprintable]'; } };

  // Console arguments: text and Errors are kept; any other object is reduced to its key names,
  // so a stray console.warn('x', someTransaction) can never put amounts or names in the log.
  function safeArg(a) {
    if (a && typeof a === 'object' && !(a instanceof Error)) {
      try { return '[object: ' + Object.keys(a).slice(0, 8).join(',') + ']'; } catch { return '[object]'; }
    }
    return str(a, 300);
  }

  let busy = false;
  function add(kind, msg, extra) {
    if (busy) return; busy = true;
    try {
      const text = str(msg, 500);
      if (IGNORE.some(re => re.test(text))) return;
      if (throttled()) return;
      const list = read();
      const entry = { t: new Date().toISOString(), kind, msg: text, v: g.APP_VERSION || '?', page: (g.currentPage || '') };
      if (extra) Object.assign(entry, extra);
      const last = list[list.length - 1];
      if (last && last.msg === entry.msg && last.kind === kind) { last.n = (last.n || 1) + 1; last.t = entry.t; }   // collapse repeats
      else list.push(entry);
      write(list);
    } finally { busy = false; }
  }

  g.addEventListener('error', e => add('error', e.message, { at: `${(e.filename || '').split('/').pop()}:${e.lineno}:${e.colno}`, stack: str(e.error, 1500) }));
  g.addEventListener('unhandledrejection', e => add('promise', e.reason && e.reason.message || e.reason, { stack: str(e.reason, 1500) }));

  ['error', 'warn'].forEach(level => {
    const orig = console[level];
    console[level] = function (...args) {
      try { add('console.' + level, args.map(safeArg).join(' ')); } catch {}
      return orig.apply(console, args);
    };
  });

  async function environment() {
    const lines = [];
    lines.push(`App version : ${g.APP_VERSION || '?'}`);
    lines.push(`Time        : ${new Date().toString()}`);
    lines.push(`Online      : ${navigator.onLine}`);
    lines.push(`Standalone  : ${(g.matchMedia && g.matchMedia('(display-mode: standalone)').matches) || navigator.standalone || false}`);
    lines.push(`Browser     : ${navigator.userAgent}`);
    lines.push(`Screen      : ${screen.width}x${screen.height} @${g.devicePixelRatio || 1}`);
    lines.push(`Language    : ${navigator.language}`);
    lines.push(`Timezone    : ${Intl.DateTimeFormat().resolvedOptions().timeZone}`);
    try {
      if ('serviceWorker' in navigator) {
        const r = await navigator.serviceWorker.getRegistration();
        lines.push(`ServiceWkr  : ${r ? (r.active ? 'active' : 'installing') : 'none'}`);
      }
      if (g.caches) lines.push(`Caches      : ${(await caches.keys()).join(', ') || 'none'}`);
    } catch {}
    try {
      if (typeof getAllTransactions === 'function') {
        const [a, t] = await Promise.all([getAllAccounts(), getAllTransactions()]);
        lines.push(`Data counts : ${a.length} accounts, ${t.length} transactions`);
      }
      const s = typeof getSettings === 'function' ? getSettings() : {};
      let signedIn = false;
      try { signedIn = typeof _currentUser !== 'undefined' && !!_currentUser; } catch {}
      lines.push(`Flags       : sync=${signedIn ? 'signed-in' : (s.syncSkipped ? 'skipped' : 'signed-out')} pin=${!!s.pinEnabled} theme=${s.theme || 'dark'} weekStart=${s.weekStart || 'mon'} monthStart=${s.monthStartDay || 1}`);
    } catch {}
    return lines.join('\n');
  }

  async function buildText() {
    const list = read();
    let out = 'MY LEDGER — ERROR LOG\n' + '='.repeat(40) + '\n' + await environment() + '\n' + '='.repeat(40) + '\n';
    out += list.length ? `${list.length} entr${list.length > 1 ? 'ies' : 'y'} (oldest first)\n\n` : 'No errors recorded. 🎉\n';
    list.forEach((e, i) => {
      out += `[${i + 1}] ${e.t}  ${e.kind}${e.n > 1 ? `  (×${e.n})` : ''}  v${e.v}${e.page ? '  page:' + e.page : ''}\n    ${e.msg}\n`;
      if (e.at) out += `    at ${e.at}\n`;
      if (e.stack && e.stack !== e.msg) out += e.stack.split('\n').slice(0, 8).map(l => '      ' + l).join('\n') + '\n';
      out += '\n';
    });
    return out;
  }

  g.MLLog = {
    read, add,
    count: () => read().length,
    clear: () => { try { localStorage.removeItem(KEY); } catch {} },
    text: buildText
  };
})(window);