/* ============================================
   MY LEDGER — IN-APP GUIDE (+ downloads)
   Content lives in js/help-content.js
   ============================================ */

'use strict';

// Section anchors are prefixed "hs-" so they can never clash with other ids on the page
// (a section called "search" used to collide with the #help-search input).
const helpAnchor = id => 'hs-' + id;

function helpSectionHTML(sec) {
  const li = a => a.map(x => `<li>${escapeHTML(x)}</li>`).join('');
  return `
  <section class="help-sec" id="${escapeHTML(helpAnchor(sec.id))}" data-help="${escapeHTML(sec.id)}">
    <h2>${escapeHTML(sec.icon)} ${escapeHTML(sec.title)}</h2>
    <p class="help-intro">${escapeHTML(sec.intro)}</p>
    ${sec.steps && sec.steps.length ? `<h3>How to</h3><ol>${li(sec.steps)}</ol>` : ''}
    ${sec.examples && sec.examples.length ? `<h3>Examples</h3>${sec.examples.map(e =>
      `<div class="help-example"><b>${escapeHTML(e.t)}</b><span>${escapeHTML(e.d)}</span></div>`).join('')}` : ''}
    ${sec.tips && sec.tips.length ? `<h3>Good to know</h3><ul>${li(sec.tips)}</ul>` : ''}
  </section>`;
}

function helpChangelogHTML() {
  return `<section class="help-sec" id="${helpAnchor('changelog')}" data-help="changelog"><h2>🆕 What’s new</h2>
    ${HELP_CHANGELOG.map(c => `<h3>Version ${escapeHTML(c.version)}${c.date ? ' · ' + escapeHTML(c.date) : ''}</h3>
      <ul>${c.items.map(i => `<li>${escapeHTML(i)}</li>`).join('')}</ul>`).join('')}</section>`;
}

// Show only the sections that match the search box, and only their contents chips.
function applyHelpFilter() {
  const input = el('help-search');
  const q = input ? input.value.trim().toLowerCase() : '';
  let shown = 0;
  const hiddenIds = new Set();
  qsa('#help-body .help-sec').forEach(sec => {
    const hit = !q || sec.textContent.toLowerCase().includes(q);
    sec.classList.toggle('hidden', !hit);
    if (hit) shown++; else hiddenIds.add(sec.dataset.help);
  });
  qsa('#help-toc a[data-help]').forEach(a => {
    a.style.display = hiddenIds.has(a.dataset.help) ? 'none' : '';
  });
  el('help-none')?.classList.toggle('hidden', shown > 0);
}

function renderHelp() {
  const root = el('help-content');
  if (!root) return;
  setText('help-version', `My Ledger v${APP_VERSION}`);

  // Developer reminder (localhost only): the newest "What's new" entry should be the current version
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) &&
      HELP_CHANGELOG[0] && HELP_CHANGELOG[0].version !== APP_VERSION) {
    console.warn(`Guide changelog starts at v${HELP_CHANGELOG[0].version} but the app is v${APP_VERSION}`);
  }

  root.innerHTML = `
    <div class="help-toc" id="help-toc">
      ${HELP_SECTIONS.map(s => `<a href="#${escapeHTML(helpAnchor(s.id))}" data-help="${escapeHTML(s.id)}">${escapeHTML(s.icon)} ${escapeHTML(s.title)}</a>`).join('')}
      <a href="#${helpAnchor('changelog')}" data-help="changelog">🆕 What’s new</a>
    </div>
    <div id="help-body">${HELP_SECTIONS.map(s => helpSectionHTML(s)).join('')}${helpChangelogHTML()}</div>
    <div id="help-none" class="stats-empty hidden">Nothing matches that search.</div>`;

  // jump (the app's pages scroll inside a container, so scroll that element)
  root.querySelector('#help-toc').addEventListener('click', (e) => {
    const a = e.target.closest('a[data-help]');
    if (!a) return;
    e.preventDefault();
    el(helpAnchor(a.dataset.help))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  const input = el('help-search');
  if (input && !input._bound) {
    input._bound = true;
    input.addEventListener('input', debounce(applyHelpFilter, 120));
  }
  applyHelpFilter();     // a search typed earlier still applies to the rebuilt page

  if (!root._dl) {
    root._dl = true;
    el('help-download-html')?.addEventListener('click', downloadHelpHTML);
    el('help-download-md')?.addEventListener('click', downloadHelpMarkdown);
  }
}

// ---------- downloads ----------
function downloadHelpHTML() {
  const date = new Date().toLocaleDateString('en-GH', { day: 'numeric', month: 'long', year: 'numeric' });
  const doc = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>My Ledger — User Guide (v${escapeHTML(APP_VERSION)})</title>
<style>
  :root{color-scheme:light dark}
  body{font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;max-width:760px;margin:0 auto;padding:24px 18px 80px;color:#1b1b22;background:#fff}
  h1{font-size:30px;margin:0 0 4px} .meta{color:#6b6b7a;margin:0 0 24px}
  nav{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 28px} nav a{background:#f3f1e8;border-radius:999px;padding:5px 12px;font-size:14px;text-decoration:none;color:#3a3410}
  .help-sec{margin:0 0 34px;padding-top:6px;border-top:1px solid #e5e5ee} h2{font-size:23px;margin:18px 0 6px} h3{font-size:14px;text-transform:uppercase;letter-spacing:.06em;color:#6b6b7a;margin:16px 0 6px}
  .help-intro{font-size:17px} li{margin:4px 0}
  .help-example{background:#faf7e6;border-left:4px solid #e4b800;border-radius:6px;padding:10px 12px;margin:8px 0} .help-example b{display:block;margin-bottom:2px}
  @media (prefers-color-scheme:dark){body{background:#14141b;color:#ececf3} nav a{background:#26263a;color:#f1d36b} .help-example{background:#23212a} .help-sec{border-color:#2b2b3a}}
  @media print{nav{display:none} .help-sec{break-inside:avoid} body{max-width:none}}
</style></head><body>
<h1>My Ledger — User Guide</h1>
<p class="meta">Version ${escapeHTML(APP_VERSION)} · ${escapeHTML(date)}</p>
<nav>${HELP_SECTIONS.map(s => `<a href="#${escapeHTML(helpAnchor(s.id))}">${escapeHTML(s.icon)} ${escapeHTML(s.title)}</a>`).join('')}<a href="#${helpAnchor('changelog')}">🆕 What’s new</a></nav>
${HELP_SECTIONS.map(s => helpSectionHTML(s)).join('')}
${helpChangelogHTML()}
</body></html>`;
  triggerDownload(new Blob([doc], { type: 'text/html;charset=utf-8' }), `my-ledger-guide-v${APP_VERSION}.html`);
  showToast('Guide downloaded ✓', 'success');
}

function downloadHelpMarkdown() {
  const list = a => (a || []).map((x, i) => `${i + 1}. ${x}`).join('\n');
  const bullets = a => (a || []).map(x => `- ${x}`).join('\n');
  let md = `# My Ledger — User Guide\n\nVersion ${APP_VERSION} · ${todayISO()}\n\n`;
  HELP_SECTIONS.forEach(s => {
    md += `## ${s.icon} ${s.title}\n\n${s.intro}\n\n`;
    if (s.steps && s.steps.length) md += `**How to**\n\n${list(s.steps)}\n\n`;
    if (s.examples && s.examples.length) md += `**Examples**\n\n${s.examples.map(e => `- **${e.t}:** ${e.d}`).join('\n')}\n\n`;
    if (s.tips && s.tips.length) md += `**Good to know**\n\n${bullets(s.tips)}\n\n`;
  });
  md += `## What’s new\n\n` + HELP_CHANGELOG.map(c => `### Version ${c.version}${c.date ? ' · ' + c.date : ''}\n\n${bullets(c.items)}\n`).join('\n');
  triggerDownload(new Blob([md], { type: 'text/markdown;charset=utf-8' }), `my-ledger-guide-v${APP_VERSION}.md`);
  showToast('Guide downloaded ✓', 'success');
}