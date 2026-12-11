/* ============================================
   MY LEDGER — SETTINGS
   ============================================ */


'use strict';


// categories the app itself relies on (fees are filed under `charges`, fallbacks use `other`)
const PROTECTED_CATEGORY_IDS = ['other', 'charges'];


function initSettings() {
  loadSettingsIntoPage();
  bindSettingsEvents();
}


function loadSettingsIntoPage() {
  const settings = getSettings();


  setText('settings-name-display', settings.userName || 'Set your name');
  setText('app-version-label', 'v' + APP_VERSION);
  const lc = el('log-count-label'); if (lc && window.MLLog) lc.textContent = MLLog.count() ? MLLog.count() + ' entries' : 'No errors';


  const pinToggle = el('pin-toggle');
  if (pinToggle) {
    pinToggle.checked = !!settings.pinEnabled && hasPin();
    toggle('change-pin-row', pinToggle.checked);
    toggle('autolock-row', pinToggle.checked);
  }
  const setChk = (id, v) => { const e = el(id); if (e) e.checked = v; };
  setChk('show-pesewas', settings.showPesewas !== false);
  setChk('hide-balances', !!settings.hideBalances);
  setChk('theme-toggle', getSetting('theme', 'dark') === 'light');
  setChk('haptics-toggle', settings.haptics !== false);
  setChk('smart-toggle', settings.smartSuggest !== false);


  const setVal = (id, v) => { const e = el(id); if (e) e.value = String(v); };
  setVal('week-start', settings.weekStart || 'mon');
  setVal('month-start-day', settings.monthStartDay || 1);
  setVal('auto-lock-select', settings.autoLockMinutes === undefined ? 1 : settings.autoLockMinutes);


  updateLastSyncedLabel();
  if (typeof updateSyncAccountUI === 'function') updateSyncAccountUI();
}


function bindSettingsEvents() {
  el('edit-name-btn')?.addEventListener('click', openEditNameSheet);


  // ----- PIN -----
  el('pin-toggle')?.addEventListener('change', function () {
    const box = this;
    if (box.checked) {
      openSetPinSheet(() => {
        setSetting('pinEnabled', true);
        loadSettingsIntoPage();
        showToast('PIN enabled ✓', 'success');
      }, () => { box.checked = false; });
    } else {
      // turning the lock OFF needs the current PIN
      openSetPinSheet(() => {
        savePinRecord(null);
        const s = getSettings(); delete s.pin; saveSettings(s);
        setSetting('pinEnabled', false);
        loadSettingsIntoPage();
        showToast('PIN disabled', 'default');
      }, () => { box.checked = true; }, { mode: 'verify', title: 'Enter your PIN to turn it off' });
    }
  });


  el('change-pin-btn')?.addEventListener('click', () => {
    openSetPinSheet(() => {
      openSetPinSheet(() => showToast('PIN updated ✓', 'success'), null);
    }, null, { mode: 'verify', title: 'Enter your current PIN' });
  });


  el('auto-lock-select')?.addEventListener('change', function () {
    setSetting('autoLockMinutes', parseInt(this.value, 10));
    showToast('Auto-lock saved ✓', 'success', 1500);
  });


  // ----- display & behaviour -----
  el('show-pesewas')?.addEventListener('change', function () {
    setSetting('showPesewas', this.checked);
    showToast(this.checked ? 'Pesewas shown' : 'Pesewas hidden', 'default', 1500);
    refreshAll();
  });
  el('hide-balances')?.addEventListener('change', function () {
    setSetting('hideBalances', this.checked);
    showToast(this.checked ? 'Privacy mode on: balances hidden' : 'Balances visible', 'default', 1800);
    refreshAll();
  });
  el('theme-toggle')?.addEventListener('change', function () {
    const theme = this.checked ? 'light' : 'dark';
    applyTheme(theme);
    if (window.Chart) Chart.defaults.color = cssVar('--text2');
    showToast(theme === 'light' ? '☀️ Light mode' : '🌙 Dark mode', 'default', 1500);
  });
  el('haptics-toggle')?.addEventListener('change', function () {
    setSetting('haptics', this.checked);
    if (this.checked) haptic('medium');
  });
  el('smart-toggle')?.addEventListener('change', function () {
    setSetting('smartSuggest', this.checked);
    showToast(this.checked ? 'Smart suggestions on' : 'Smart suggestions off', 'default', 1500);
  });
  el('week-start')?.addEventListener('change', function () {
    setSetting('weekStart', this.value); showToast('Saved ✓', 'success', 1200); refreshAll();
  });
  el('month-start-day')?.addEventListener('change', function () {
    setSetting('monthStartDay', parseInt(this.value, 10)); showToast('Saved ✓', 'success', 1200); refreshAll();
  });


  el('default-expense-account')?.addEventListener('change', function () {
    setSetting('defaultExpenseAccount', this.value);
    showToast('Default account saved ✓', 'success', 1500);
  });
  el('default-income-account')?.addEventListener('change', function () {
    setSetting('defaultIncomeAccount', this.value);
    showToast('Default account saved ✓', 'success', 1500);
  });


  el('manage-categories-btn')?.addEventListener('click', openCategoryManager);
  el('manage-vendors-btn')?.addEventListener('click', openVendorManager);
  el('manage-account-inclusion-btn')?.addEventListener('click', openAccountInclusionManager);
  el('smart-cleanup-btn')?.addEventListener('click', () => { if (typeof openSmartCleanup === 'function') openSmartCleanup(); });
  el('smart-reset-btn')?.addEventListener('click', () => {
    showConfirm('Reset learned suggestions?', 'The app will forget what it learned and start learning again from your entries.',
      () => { if (typeof resetSmartModel === 'function') resetSmartModel(); showToast('Suggestions reset', 'default'); }, false, { okLabel: 'Reset' });
  });
  el('health-check-btn')?.addEventListener('click', runDataHealthCheck);
  el('download-logs-btn')?.addEventListener('click', async () => {
    if (!window.MLLog) { showToast('The error log isn’t available', 'warning'); return; }
    const text = await MLLog.text();
    triggerDownload(new Blob([text], { type: 'text/plain;charset=utf-8' }), `my-ledger-error-log-${todayISO()}.txt`);
    showToast('Error log downloaded ✓', 'success');
  });
  el('clear-logs-btn')?.addEventListener('click', () => {
    if (!window.MLLog) { showToast('The error log isn’t available', 'warning'); return; }
    MLLog.clear(); loadSettingsIntoPage(); showToast('Error log cleared', 'default');
  });
  ['go-help', 'go-help-s'].forEach(id => el(id)?.addEventListener('click', () => navigateTo('help')));


  // ----- danger zone -----
  el('clear-data-btn')?.addEventListener('click', () => {
    showConfirm('⚠️ Clear All Data',
      'This permanently deletes ALL your data on this device — and, if you use sync, from the cloud and your other devices too. A backup file is downloaded first so you can restore it afterwards.',
      async () => {
        // safety copy first; if it can't be made, nothing is deleted
        try {
          downloadJSON(await exportAllData(), `my-ledger-before-clear-${todayISO()}.json`);
        } catch (err) {
          console.error(err);
          showToast('Couldn’t save a backup first, so nothing was deleted', 'error', 4500);
          return;
        }
        await new Promise(r => setTimeout(r, 400));   // let the browser start the download
        await clearAllData();
        savePinRecord(null);
        showToast('All data cleared', 'default');
        setTimeout(() => location.reload(), 1200);
      }, true, { okLabel: 'Delete everything' });
  });


  el('hard-refresh-btn')?.addEventListener('click', () => {
    if (!navigator.onLine) {
      showToast('Full refresh needs internet: it clears the saved copy of the app, which would then have to be downloaded again. Connect and try again.', 'warning', 6000);
      return;
    }
    showConfirm('Full Refresh', 'Clears the app cache and reloads. Your data is safe.', async () => {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        for (const reg of regs) await reg.unregister();
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        for (const key of keys) await caches.delete(key);
      }
      showToast('Cache cleared. Reloading...', 'default', 1500);
      setTimeout(() => location.reload(), 1200);
    }, false, { okLabel: 'Refresh' });
  });


  el('check-update-btn')?.addEventListener('click', async () => {
    if (!('serviceWorker' in navigator)) { showToast('Updates are automatic in this browser', 'default'); return; }
    if (!navigator.onLine) { showToast('You’re offline, so I can’t check for updates', 'warning'); return; }
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) { showToast('Updates are automatic in this browser', 'default'); return; }
      await reg.update();
      if (reg.installing || reg.waiting) showToast('Update found. You’ll be asked to reload.', 'success', 3500);
      else showToast('You’re up to date ✓', 'success', 2500);
    } catch { showToast('Couldn’t check right now', 'warning'); }
  });
}


// ============================================
// EDIT NAME
// ============================================


function openEditNameSheet() {
  const existing = el('edit-name-sheet');
  if (existing) existing.remove();


  const current = getSetting('userName', '');
  const sheet   = document.createElement('div');
  sheet.id      = 'edit-name-sheet';
  sheet.className = 'modal';
  sheet.innerHTML = `
    <div class="modal-backdrop"></div>
    <div class="modal-sheet" style="max-height:45vh">
      <div class="modal-handle"></div>
      <div class="modal-header">
        <button class="modal-close" type="button" aria-label="Close">✕</button>
        <span class="modal-title">Edit Name</span>
        <button class="modal-save" id="edit-name-save">Save</button>
      </div>
      <div class="modal-body">
        <div class="form-group">
          <label for="edit-name-input">Your Name</label>
          <input type="text" id="edit-name-input"
                 class="form-input" maxlength="40"
                 value="${escapeHTML(current)}"
                 placeholder="Enter your name" />
        </div>
        <div class="form-bottom-space"></div>
      </div>
    </div>`;


  document.body.appendChild(sheet);
  const close = () => sheet.remove();
  qs('.modal-backdrop', sheet).addEventListener('click', close);
  qs('.modal-close', sheet).addEventListener('click', close);


  const input = el('edit-name-input');
  setTimeout(() => { input.focus(); input.select(); }, 300);


  el('edit-name-save').addEventListener('click', () => {
    const name = input.value.trim().slice(0, 40);
    if (!name) { showToast('Please enter your name', 'error'); return; }
    setSetting('userName', name);
    setText('settings-name-display', name);
    close();
    showToast('Name updated ✓', 'success');
    setText('greeting', getGreeting());
  });
}


// ============================================
// CATEGORY MANAGER
// ============================================


function openCategoryManager() {
  el('cat-manager-sheet')?.remove();


  const sheet = document.createElement('div');
  sheet.id = 'cat-manager-sheet';
  sheet.className = 'modal';
  sheet.innerHTML = `
    <div class="modal-backdrop"></div>
    <div class="modal-sheet" style="max-height:90vh">
      <div class="modal-handle"></div>
      <div class="modal-header">
        <button class="modal-close" type="button" aria-label="Close">✕</button>
        <span class="modal-title">Categories</span>
        <button class="modal-save" id="add-cat-btn" type="button">+ Add</button>
      </div>
      <div class="modal-body" style="padding:0">
        <div class="debt-tabs" style="margin:12px 16px">
          <button class="debt-tab active" data-cat-tab="expense" type="button">Expense</button>
          <button class="debt-tab" data-cat-tab="income" type="button">Income</button>
        </div>
        <div id="cat-list"></div>
        <div class="form-bottom-space"></div>
      </div>
    </div>`;
  document.body.appendChild(sheet);


  let activeTab = 'expense';
  const close = () => sheet.remove();
  const getList = () => activeTab === 'expense' ? getExpenseCategories() : getIncomeCategories();
  const saveList = (l) => activeTab === 'expense' ? saveExpenseCategories(l) : saveIncomeCategories(l);


  const renderList = () => {
    const cats = getList();
    const container = el('cat-list');
    if (!container) return;
    container.innerHTML = cats.map((cat, i) => {
      const locked = PROTECTED_CATEGORY_IDS.includes(cat.id);
      return `
      <div class="cat-manage-item" data-id="${escapeHTML(cat.id)}">
        <div class="cat-manage-icon">${iconHTML(cat.icon, 24)}</div>
        <div class="cat-manage-name">${escapeHTML(cat.label)}</div>
        <div class="cat-manage-actions">
          <button class="acf-action-btn move-cat-btn" data-dir="up" data-id="${escapeHTML(cat.id)}" ${i === 0 ? 'disabled' : ''} aria-label="Move up">▲</button>
          <button class="acf-action-btn move-cat-btn" data-dir="down" data-id="${escapeHTML(cat.id)}" ${i === cats.length - 1 ? 'disabled' : ''} aria-label="Move down">▼</button>
          <button class="acf-action-btn edit-cat-btn" data-id="${escapeHTML(cat.id)}" aria-label="Edit">✏️</button>
          ${locked
            ? '<button class="acf-action-btn" type="button" disabled title="The app needs this category" aria-label="Can’t be deleted: the app needs this category">🔒</button>'
            : `<button class="acf-action-btn delete-cat-btn" data-id="${escapeHTML(cat.id)}" aria-label="Delete">🗑️</button>`}
        </div>
      </div>`;
    }).join('');
  };


  sheet.querySelector('#cat-list').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-id]');
    if (!btn || btn.disabled) return;
    const cats = getList();
    const idx = cats.findIndex(c => c.id === btn.dataset.id);
    if (idx < 0) return;


    if (btn.classList.contains('edit-cat-btn')) {
      openCategoryEditSheet(cats[idx], activeTab, renderList);
    } else if (btn.classList.contains('move-cat-btn')) {
      const j = btn.dataset.dir === 'up' ? idx - 1 : idx + 1;
      [cats[idx], cats[j]] = [cats[j], cats[idx]];
      saveList(cats); triggerSettingsSync(); renderList();
    } else if (btn.classList.contains('delete-cat-btn')) {
      if (PROTECTED_CATEGORY_IDS.includes(cats[idx].id)) { showToast('The app needs this category, so it can’t be deleted', 'warning'); return; }
      if (cats.length <= 1) { showToast('Keep at least one category', 'warning'); return; }
      const used = (await getAllTransactions()).filter(t => (t.category || 'other') === cats[idx].id && (t.type === 'income') === (activeTab === 'income')).length;
      const removed = cats[idx];
      showConfirm('Delete Category',
        used ? `${used} transaction${used > 1 ? 's use' : ' uses'} “${removed.label}”. They keep their data but will show “Unknown category” until you re-categorise them.`
             : `Remove “${removed.label}”?`,
        () => {
          const next = getList().filter(c => c.id !== removed.id);
          saveList(next); triggerSettingsSync(); renderList();
          showToast('Category removed', 'default', 5000, { label: 'Undo', onClick: () => {
            const l = getList(); l.splice(Math.min(idx, l.length), 0, removed); saveList(l); triggerSettingsSync(); renderList();
          }});
        });
    }
  });


  qsa('.debt-tab', sheet).forEach(tab => {
    tab.addEventListener('click', () => {
      qsa('.debt-tab', sheet).forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      activeTab = tab.dataset.catTab;
      renderList();
    });
  });


  qs('.modal-backdrop', sheet).addEventListener('click', close);
  qs('.modal-close', sheet).addEventListener('click', close);
  el('add-cat-btn').addEventListener('click', () => openCategoryEditSheet(null, activeTab, renderList));
  renderList();
}


function openCategoryEditSheet(cat, type, onSave) {
  el('cat-edit-sheet')?.remove();


  const isNew = !cat;
  let chosenIcon = cat ? cat.icon : '📦';


  const sheet = document.createElement('div');
  sheet.id = 'cat-edit-sheet';
  sheet.className = 'modal';
  sheet.innerHTML = `
    <div class="modal-backdrop"></div>
    <div class="modal-sheet" style="max-height:60vh">
      <div class="modal-handle"></div>
      <div class="modal-header">
        <button class="modal-close" type="button" aria-label="Close">✕</button>
        <span class="modal-title">${isNew ? 'Add Category' : 'Edit Category'}</span>
        <button class="modal-save" id="cat-edit-save" type="button">Save</button>
      </div>
      <div class="modal-body">
        <div class="form-group">
          <label>Icon</label>
          <button type="button" class="icon-pick-btn" id="cat-edit-icon-btn" aria-label="Choose icon">
            <span id="cat-edit-icon-preview"></span><span class="icon-pick-text">Change icon</span>
          </button>
        </div>
        <div class="form-group">
          <label for="cat-edit-name">Name</label>
          <input type="text" id="cat-edit-name" class="form-input" maxlength="30" placeholder="Category name" />
        </div>
        <div class="form-bottom-space"></div>
      </div>
    </div>`;
  document.body.appendChild(sheet);


  const nameInput = el('cat-edit-name');
  nameInput.value = cat ? cat.label : '';          // set as a value → no HTML injection
  const preview = () => { el('cat-edit-icon-preview').innerHTML = iconHTML(chosenIcon, 28); };
  preview();


  const close = () => sheet.remove();
  qs('.modal-backdrop', sheet).addEventListener('click', close);
  qs('.modal-close', sheet).addEventListener('click', close);
  el('cat-edit-icon-btn').addEventListener('click', () => openIconPicker(chosenIcon, (ic) => { chosenIcon = ic; preview(); }));
  setTimeout(() => nameInput.focus(), 250);


  el('cat-edit-save').addEventListener('click', () => {
    const label = nameInput.value.trim().slice(0, 30);
    if (!label) { showToast('Enter a category name', 'error'); return; }
    const icon = (isSvgIcon(chosenIcon) || (typeof chosenIcon === 'string' && chosenIcon.length <= 8)) ? chosenIcon : '📦';


    const cats = type === 'expense' ? getExpenseCategories() : getIncomeCategories();
    if (cats.some(c => c.label.toLowerCase() === label.toLowerCase() && (!cat || c.id !== cat.id))) {
      showToast('You already have a category with that name', 'warning'); return;
    }
    if (isNew) cats.push({ id: generateId(), label, icon });
    else { const f = cats.find(c => c.id === cat.id); if (f) { f.label = label; f.icon = icon; } }


    if (type === 'expense') saveExpenseCategories(cats); else saveIncomeCategories(cats);
    triggerSettingsSync();
    close(); onSave();
    showToast(isNew ? 'Category added ✓' : 'Category updated ✓', 'success');
    haptic('medium');
  });
}


// ============================================
// VENDOR MANAGER
// ============================================


function openVendorManager() {
  const existing = el('vendor-manager-sheet');
  if (existing) existing.remove();


  const sheet = document.createElement('div');
  sheet.id    = 'vendor-manager-sheet';
  sheet.className = 'modal';
  sheet.innerHTML = `
    <div class="modal-backdrop"></div>
    <div class="modal-sheet" style="max-height:90vh">
      <div class="modal-handle"></div>
      <div class="modal-header">
        <button class="modal-close" type="button" aria-label="Close">✕</button>
        <span class="modal-title">Vendors / People</span>
        <button class="modal-save" id="add-vendor-btn">+ Add</button>
      </div>
      <div class="modal-body" style="padding:0">
        <div id="vendor-list"></div>
        <div class="form-bottom-space"></div>
      </div>
    </div>`;


  document.body.appendChild(sheet);


  const close = () => sheet.remove();


  const renderList = () => {
    const vendors   = getSortedVendors();
    const container = el('vendor-list');
    if (!container) return;


    if (vendors.length === 0) {
      container.innerHTML = `
        <div class="empty-state" style="padding:32px 24px">
          <div class="empty-icon">👤</div>
          <p>No vendors yet</p>
          <span>Tap + Add to create one</span>
        </div>`;
      return;
    }


    container.innerHTML = vendors.map(v => `
      <div class="vendor-manage-item" data-id="${escapeHTML(v.id)}">
        <div class="vendor-manage-name">${escapeHTML(v.label)}</div>
        <div class="vendor-manage-count">Used ${v.useCount || 0}×</div>
        <div class="cat-manage-actions">
          <button class="acf-action-btn edit-vendor-btn"
                  data-id="${escapeHTML(v.id)}" aria-label="Edit">✏️</button>
          <button class="acf-action-btn delete-vendor-btn"
                  data-id="${escapeHTML(v.id)}" aria-label="Delete">🗑️</button>
        </div>
      </div>`).join('');


    qsa('.edit-vendor-btn', container).forEach(btn => {
      btn.addEventListener('click', () => {
        const vendor = vendors.find(v => v.id === btn.dataset.id);
        if (vendor) openVendorEditSheet(vendor, renderList);
      });
    });


    qsa('.delete-vendor-btn', container).forEach(btn => {
      btn.addEventListener('click', () => {
        showConfirm(
          'Delete Vendor',
          'Remove this vendor from presets?',
          () => {
            deleteVendorPreset(btn.dataset.id);
            // triggerSettingsSync already called inside deleteVendorPreset
            renderList();
            showToast('Vendor removed', 'default');
          }
        );
      });
    });
  };


  qs('.modal-backdrop', sheet).addEventListener('click', close);
  qs('.modal-close', sheet).addEventListener('click', close);


  el('add-vendor-btn').addEventListener('click', () => {
    openVendorEditSheet(null, renderList);
  });


  renderList();
}


function openVendorEditSheet(vendor, onSave) {
  const existing = el('vendor-edit-sheet');
  if (existing) existing.remove();


  const isNew = !vendor;
  const sheet = document.createElement('div');
  sheet.id    = 'vendor-edit-sheet';
  sheet.className = 'modal';
  sheet.innerHTML = `
    <div class="modal-backdrop"></div>
    <div class="modal-sheet" style="max-height:45vh">
      <div class="modal-handle"></div>
      <div class="modal-header">
        <button class="modal-close" type="button" aria-label="Close">✕</button>
        <span class="modal-title">
          ${isNew ? 'Add Vendor' : 'Edit Vendor'}
        </span>
        <button class="modal-save" id="vendor-edit-save">Save</button>
      </div>
      <div class="modal-body">
        <div class="form-group">
          <label for="vendor-edit-name">Name</label>
          <input type="text" id="vendor-edit-name"
                 class="form-input"
                 value="${vendor ? escapeHTML(vendor.label) : ''}"
                 placeholder="e.g. Auntie Mary" />
        </div>
        <div class="form-bottom-space"></div>
      </div>
    </div>`;


  document.body.appendChild(sheet);


  const close = () => sheet.remove();
  qs('.modal-backdrop', sheet).addEventListener('click', close);
  qs('.modal-close', sheet).addEventListener('click', close);


  setTimeout(() => el('vendor-edit-name')?.focus(), 300);


  el('vendor-edit-save').addEventListener('click', withBusy('vendor-edit-save', async () => {
    const label = el('vendor-edit-name').value.trim().slice(0, 40);
    if (!label) { showToast('Enter a name', 'error'); return; }


    // another vendor already uses this name (ignoring upper/lower case)
    const clash = getSortedVendors().some(v =>
      (v.label || '').toLowerCase() === label.toLowerCase() && (!vendor || v.id !== vendor.id));
    if (clash) { showToast('Vendor already exists', 'warning'); return; }


    if (isNew) {
      const added = addVendorPreset(label);
      // triggerSettingsSync called inside addVendorPreset
      if (!added) {
        showToast('Vendor already exists', 'warning');
        return;
      }
    } else {
      const oldLabel = vendor.label;
      if (label !== oldLabel) {
        if (!updateVendorPreset(vendor.id, label)) {
          showToast('Couldn’t rename that vendor', 'warning');
          return;
        }
        // keep existing entries pointing at the renamed vendor (also for case-only renames)
        try {
          const txs = await getAllTransactions();
          const ops = txs
            .filter(t => (t.vendor || '').toLowerCase() === oldLabel.toLowerCase() && t.vendor !== label)
            .map(t => ({ store: 'transactions', put: { ...t, vendor: label } }));
          if (ops.length) { await applyOps(ops); await refreshAll(); }
        } catch (err) {
          console.error(err);
          showToast('Renamed, but some entries couldn’t be updated', 'warning', 4500);
        }
      }
    }


    close();
    onSave();
    showToast(isNew ? 'Vendor added ✓' : 'Vendor updated ✓', 'success');
    haptic('medium');
  }));
}


// ============================================
// ACCOUNT INCLUSION MANAGER
// ============================================


async function openAccountInclusionManager() {
  const existing = el('acc-inclusion-sheet');
  if (existing) existing.remove();


  const accounts   = (await getAllAccounts()).filter(a => !a.archived);
  const savingsIds = getSavingsAccountIds();
  const excluded   = getExcludedAccountIds();


  const sheet = document.createElement('div');
  sheet.id    = 'acc-inclusion-sheet';
  sheet.className = 'modal';
  sheet.innerHTML = `
    <div class="modal-backdrop"></div>
    <div class="modal-sheet" style="max-height:85vh">
      <div class="modal-handle"></div>
      <div class="modal-header">
        <button class="modal-close" type="button" aria-label="Close">✕</button>
        <span class="modal-title">Total Balance Settings</span>
        <span></span>
      </div>
      <div class="modal-body">
        <p style="font-size:13px;color:var(--text2);
                  margin-bottom:16px;line-height:1.6">
          Choose which accounts count toward your
          total balance. Savings accounts are always
          shown separately.
        </p>
        <div style="font-size:11px;color:var(--text3);
                    text-transform:uppercase;letter-spacing:0.5px;
                    font-weight:600;margin-bottom:8px">
          Accounts
        </div>
        <div class="settings-group">
          ${accounts.map(acc => {
            const isSavings  = savingsIds.includes(acc.id);
            const isExcluded = excluded.includes(acc.id);
            return `
              <div class="settings-item">
                <span>
                  ${getAccountIcon(acc.type)} ${escapeHTML(acc.name)}
                  ${isSavings
                    ? '<span class="savings-badge">SAVINGS</span>'
                    : ''}
                </span>
                <label class="toggle">
                  <input type="checkbox"
                         class="acc-include-toggle"
                         data-id="${escapeHTML(acc.id)}"
                         ${isSavings ? 'disabled' : ''}
                         ${!isExcluded && !isSavings ? 'checked' : ''} />
                  <span class="toggle-slider"></span>
                </label>
              </div>`;
          }).join('')}
        </div>
        <p style="font-size:12px;color:var(--text3);
                  margin-top:12px;line-height:1.5">
          Savings accounts are always excluded from
          the main total and shown separately.
        </p>
        <div class="form-bottom-space"></div>
      </div>
    </div>`;


  document.body.appendChild(sheet);


  const close = () => sheet.remove();
  qs('.modal-backdrop', sheet).addEventListener('click', close);
  qs('.modal-close', sheet).addEventListener('click', close);


  qsa('.acc-include-toggle', sheet).forEach(toggleEl => {
    toggleEl.addEventListener('change', function () {
      const id  = this.dataset.id;
      const exc = getExcludedAccountIds();


      if (this.checked) {
        setExcludedAccountIds(exc.filter(i => i !== id));
      } else {
        if (!exc.includes(id)) {
          exc.push(id);
          setExcludedAccountIds(exc);
        }
      }
      // setExcludedAccountIds triggers sync automatically
      haptic('light');
      refreshAll();            // totals show on Home, Accounts and Stats
    });
  });
}


// ============================================
// PIN  (hashed with PBKDF2, lock-out after repeated mistakes,
//       auto-lock, verified disable. It is a privacy lock for the
//       app screen — it does not encrypt the data on the device.)
// ============================================


const PIN_KEY = 'ml_pin';
let _hiddenAt = 0;
let _pinBound = false;
let _pinEntered = '';
let _pinBusy = false;


function getPinRecord() {
  try { return JSON.parse(localStorage.getItem(PIN_KEY) || 'null'); } catch { return null; }
}
function savePinRecord(rec) {
  if (rec) localStorage.setItem(PIN_KEY, JSON.stringify(rec)); else localStorage.removeItem(PIN_KEY);
}
function hasPin() { return !!(getPinRecord() || getSetting('pin', null)); }


const _b64 = {
  enc: bytes => btoa(String.fromCharCode(...bytes)),
  dec: str => Uint8Array.from(atob(str), c => c.charCodeAt(0))
};


async function pinHash(pin, saltB64, iter) {
  if (window.crypto && crypto.subtle && iter > 0) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: _b64.dec(saltB64), iterations: iter, hash: 'SHA-256' }, key, 256);
    return _b64.enc(new Uint8Array(bits));
  }
  // very old / insecure-context fallback (still salted, still not plain text)
  let h = 5381; const str = saltB64 + ':' + pin;
  for (let r = 0; r < 20000; r++) for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i) + r) | 0;
  return 'f' + (h >>> 0).toString(36);
}


function sameString(a, b) {
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}


async function setPin(pin) {
  const salt = _b64.enc(crypto.getRandomValues(new Uint8Array(16)));
  const iter = (window.crypto && crypto.subtle) ? 150000 : 0;
  savePinRecord({ salt, iter, hash: await pinHash(pin, salt, iter), fails: 0, lockUntil: 0 });
  const s = getSettings(); delete s.pin; saveSettings(s);        // legacy plain-text PIN is gone
}


function pinLockRemaining() {
  const rec = getPinRecord();
  return rec && rec.lockUntil > Date.now() ? Math.ceil((rec.lockUntil - Date.now()) / 1000) : 0;
}


// resolves true/false; applies the lock-out policy
async function verifyPin(pin) {
  if (pinLockRemaining() > 0) return false;
  const rec = getPinRecord();
  let ok = false;
  if (rec) {
    ok = sameString(await pinHash(pin, rec.salt, rec.iter), rec.hash);
  } else {
    const legacy = getSetting('pin', null);
    if (legacy && sameString(String(legacy), pin)) { await setPin(pin); ok = true; }
  }
  const cur = getPinRecord();
  if (cur) {
    if (ok) { cur.fails = 0; cur.lockUntil = 0; }
    else {
      cur.fails = (cur.fails || 0) + 1;
      if (cur.fails % 5 === 0) {
        const tier = Math.floor(cur.fails / 5) - 1;
        cur.lockUntil = Date.now() + Math.min(30000 * Math.pow(2, tier), 15 * 60000);
      }
    }
    savePinRecord(cur);
  }
  return ok;
}


// ---- keypad sheet used for: set / confirm / verify ----
function openSetPinSheet(onSuccess, onCancel, opts = {}) {
  el('set-pin-sheet')?.remove();
  const mode = opts.mode || 'set';
  let firstPin = '', stage = mode === 'verify' ? 'verify' : 'enter', currentPin = '';


  const sheet = document.createElement('div');
  sheet.id = 'set-pin-sheet';
  sheet.className = 'modal';
  sheet.innerHTML = `
    <div class="modal-backdrop"></div>
    <div class="modal-sheet" style="max-height:85vh">
      <div class="modal-handle"></div>
      <div class="pin-content" style="padding:32px 32px calc(32px + var(--safe-bottom))">
        <div class="pin-logo">₵</div>
        <h2 id="set-pin-title">${escapeHTML(opts.title || (mode === 'verify' ? 'Enter your PIN' : 'Set a PIN'))}</h2>
        <p style="color:var(--text3);font-size:13px;margin-top:-20px;text-align:center">${mode === 'verify' ? '4 digits' : 'Choose 4 digits'}</p>
        <div class="pin-dots" id="set-pin-dots">
          <span class="pin-dot"></span><span class="pin-dot"></span><span class="pin-dot"></span><span class="pin-dot"></span>
        </div>
        <div class="pin-error hidden" id="set-pin-error" role="alert"></div>
        <div class="pin-pad">
          ${[1,2,3,4,5,6,7,8,9,'',0,'del'].map(k => `
            <button class="pin-key ${k === '' ? 'pin-key-empty' : ''} ${k === 'del' ? 'pin-key-del' : ''}"
                    data-key="${k}" type="button" ${k === '' ? 'disabled' : ''} ${k === 'del' ? 'aria-label="Delete"' : ''}>${k === 'del' ? '⌫' : k}</button>`).join('')}
        </div>
        <button class="btn-ghost-small" id="set-pin-cancel" type="button">Cancel</button>
      </div>
    </div>`;
  document.body.appendChild(sheet);


  const dots = qsa('#set-pin-dots .pin-dot', sheet);
  const errorEl = el('set-pin-error');
  const titleEl = el('set-pin-title');
  const draw = () => dots.forEach((d, i) => d.classList.toggle('filled', i < currentPin.length));
  const showErr = (msg) => { errorEl.textContent = msg; show(errorEl); };
  const reset = () => { currentPin = ''; draw(); };
  const close = () => sheet.remove();
  const cancel = () => { close(); if (onCancel) onCancel(); };


  el('set-pin-cancel').addEventListener('click', cancel);
  qs('.modal-backdrop', sheet).addEventListener('click', cancel);


  const press = async (val) => {
    if (_pinBusy) return;
    if (val === 'del') { currentPin = currentPin.slice(0, -1); draw(); hide(errorEl); return; }
    if (currentPin.length >= 4) return;
    currentPin += val; draw(); haptic('light');
    if (currentPin.length < 4) return;


    _pinBusy = true;
    try {
      if (stage === 'verify') {
        if (pinLockRemaining() > 0) { showErr(`Too many attempts. Try again in ${pinLockRemaining()}s.`); reset(); return; }
        if (await verifyPin(currentPin)) { close(); onSuccess && onSuccess(); }
        else { haptic('heavy'); showErr(pinLockRemaining() > 0 ? `Too many attempts. Try again in ${pinLockRemaining()}s.` : 'Wrong PIN'); setTimeout(() => { reset(); hide(errorEl); }, 900); }
      } else if (stage === 'enter') {
        firstPin = currentPin; stage = 'confirm'; titleEl.textContent = 'Confirm PIN'; reset();
      } else {
        if (currentPin === firstPin) { await setPin(currentPin); close(); onSuccess && onSuccess(); }
        else {
          haptic('heavy'); showErr("PINs don't match. Try again.");
          setTimeout(() => { stage = 'enter'; firstPin = ''; titleEl.textContent = 'Set a PIN'; reset(); hide(errorEl); }, 1100);
        }
      }
    } finally { _pinBusy = false; }
  };


  sheet.addEventListener('click', (e) => { const k = e.target.closest('.pin-key:not(.pin-key-empty)'); if (k) press(k.dataset.key); });
  sheet.addEventListener('keydown', (e) => { if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('del'); else if (e.key === 'Escape') cancel(); });
  sheet.tabIndex = -1; sheet.focus();
}


// ---- the lock screen ----
function initPinLock() {
  const settings = getSettings();
  if (!settings.pinEnabled || !hasPin()) return false;
  bindPinScreen();
  lockApp();
  return true;
}


function lockApp() {
  if (!getSetting('pinEnabled', false) || !hasPin()) return;
  _pinEntered = '';
  paintPinDots();
  show('pin-screen');
  hide('main-app');
  tickPinLockout();
}


function paintPinDots() {
  qsa('#pin-screen .pin-dot').forEach((d, i) => d.classList.toggle('filled', i < _pinEntered.length));
}


let _pinTimer = null;
function tickPinLockout() {
  clearInterval(_pinTimer);
  const errorEl = qs('#pin-screen .pin-error');
  const keys = qsa('#pin-screen .pin-key:not(.pin-key-empty)');
  const update = () => {
    const left = pinLockRemaining();
    keys.forEach(k => { k.disabled = left > 0; });
    if (left > 0) { errorEl.textContent = `Too many attempts. Try again in ${left}s.`; errorEl.classList.remove('hidden'); }
    else { clearInterval(_pinTimer); if (errorEl.dataset.lock === '1') { errorEl.classList.add('hidden'); } }
    errorEl.dataset.lock = left > 0 ? '1' : '0';
  };
  update();
  if (pinLockRemaining() > 0) _pinTimer = setInterval(update, 500);
}


function bindPinScreen() {
  if (_pinBound) return;
  _pinBound = true;
  const errorEl = qs('#pin-screen .pin-error');
  const defaultErr = errorEl ? errorEl.textContent : 'Wrong PIN';


  const press = async (val) => {
    if (_pinBusy || pinLockRemaining() > 0) return;
    if (val === 'del') { _pinEntered = _pinEntered.slice(0, -1); paintPinDots(); errorEl.classList.add('hidden'); return; }
    if (_pinEntered.length >= 4) return;
    _pinEntered += val; paintPinDots(); haptic('light');
    if (_pinEntered.length < 4) return;


    _pinBusy = true;
    try {
      if (await verifyPin(_pinEntered)) {
        hide('pin-screen'); show('main-app'); haptic('medium');
        _pinEntered = ''; paintPinDots();
      } else {
        haptic('heavy');
        _pinEntered = ''; paintPinDots();
        if (pinLockRemaining() > 0) tickPinLockout();
        else { errorEl.textContent = defaultErr; errorEl.classList.remove('hidden'); setTimeout(() => errorEl.classList.add('hidden'), 1000); }
      }
    } finally { _pinBusy = false; }
  };


  qsa('#pin-screen .pin-key').forEach(key => key.addEventListener('click', () => { if (!key.classList.contains('pin-key-empty')) press(key.dataset.key); }));
  document.addEventListener('keydown', (e) => {
    const visible = !el('pin-screen').classList.contains('hidden');
    if (!visible) return;
    if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('del');
  });


  el('pin-forgot')?.addEventListener('click', () => {
    const signedIn = typeof canSync === 'function' && canSync();
    // a device that has synced before must never be offered the local erase:
    // when Firebase hasn't loaded (offline start) we'd otherwise mistake it for "no account"
    const syncedBefore = !!(localStorage.getItem('ml_sync_uid') || getSetting('lastSynced', null)) && !getSetting('syncSkipped', false);


    if (signedIn || syncedBefore) {
      if (!navigator.onLine) {
        showToast('Resetting your PIN needs an internet connection, because you verify with Google. Connect and try again.', 'warning', 6000);
        return;
      }
      if (!signedIn) {
        showToast('Still connecting to your account. Wait a few seconds and try again.', 'warning', 5000);
        return;
      }
      showConfirm('Forgot your PIN?',
        'Verify it’s you with Google and the PIN will be removed. Your data stays.',
        async () => {
          try {
            await _currentUser.reauthenticateWithPopup(new firebase.auth.GoogleAuthProvider());
            savePinRecord(null); setSetting('pinEnabled', false);
            const st = getSettings(); delete st.pin; saveSettings(st);
            hide('pin-screen'); show('main-app');
            showToast('PIN removed. Set a new one in Settings.', 'warning', 4000);
          } catch { showToast('Couldn’t verify with Google', 'error'); }
        }, false, { okLabel: 'Verify with Google' });
    } else {
      showConfirm('Forgot your PIN?',
        'Without a Google account linked, the only way back in is to erase the data stored on this device. Restore from a backup afterwards if you have one.',
        async () => {
          await clearAllData();
          savePinRecord(null);
          location.reload();
        }, true, { okLabel: 'Erase and reset' });
    }
  });
}


// auto-lock + hide contents in the app switcher
function markHiddenAt() {
  _hiddenAt = Date.now();
  if (getSetting('pinEnabled', false) && hasPin()) document.body.classList.add('app-hidden');
}
function maybeAutoLock() {
  document.body.classList.remove('app-hidden');
  if (!getSetting('pinEnabled', false) || !hasPin() || !_hiddenAt) return;
  const mins = getSetting('autoLockMinutes', 1);
  if (mins < 0) return;                                   // "Never"
  if (Date.now() - _hiddenAt >= mins * 60000) lockApp();
}


// ============================================
// BACKUP & RESTORE
// ============================================


function initBackupRestore() {
  el('go-backup')?.addEventListener('click', openBackupSheet);
}


function openBackupSheet() {
  el('backup-sheet')?.remove();


  const sheet = document.createElement('div');
  sheet.id = 'backup-sheet';
  sheet.className = 'modal';
  sheet.innerHTML = `
    <div class="modal-backdrop"></div>
    <div class="modal-sheet" style="max-height:78vh">
      <div class="modal-handle"></div>
      <div class="modal-header">
        <button class="modal-close" type="button" aria-label="Close">✕</button>
        <span class="modal-title">Backup & Restore</span>
        <span></span>
      </div>
      <div class="modal-body">
        <div class="more-menu" style="margin-bottom:16px">
          <button class="more-item" id="backup-export-btn" type="button">
            <span class="more-item-icon">📤</span><span class="more-item-label">Export Backup File</span><span class="more-item-arrow">›</span>
          </button>
          <button class="more-item" id="backup-import-btn" type="button">
            <span class="more-item-icon">📥</span><span class="more-item-label">Restore from Backup</span><span class="more-item-arrow">›</span>
          </button>
        </div>
        <input type="file" id="backup-file-input" accept=".json,application/json" style="display:none" />
        <p style="font-size:12px;color:var(--text3);line-height:1.6;padding:0 4px">
          Export saves all your data as a JSON file. Restore checks the file first, saves a safety copy of
          what you have now, then replaces your data with the backup. Your PIN is never included in backups.
        </p>
        <p style="font-size:12px;color:var(--text3);line-height:1.6;padding:8px 4px 0">
          Backups made by the older version of the app don’t contain your custom categories, so add those
          back after restoring or those entries will show “Unknown category”.
        </p>
        <div class="form-bottom-space"></div>
      </div>
    </div>`;
  document.body.appendChild(sheet);


  const close = () => sheet.remove();
  qs('.modal-backdrop', sheet).addEventListener('click', close);
  qs('.modal-close', sheet).addEventListener('click', close);


  el('backup-export-btn').addEventListener('click', async () => {
    try {
      const data = await exportAllData();
      downloadJSON(data, `my-ledger-backup-${todayISO()}.json`);
      showToast('Backup downloaded ✓', 'success');
    } catch (err) { showToast('Export failed', 'error'); console.error(err); }
  });


  el('backup-import-btn').addEventListener('click', () => el('backup-file-input').click());


  el('backup-file-input').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) { showToast('That file is too large to be a backup', 'error'); return; }


    let data, clean;
    try {
      data = JSON.parse(await file.text());
      clean = validateBackup(data);                       // nothing is touched if this throws
    } catch (err) {
      showToast(err && err.message ? err.message : 'Invalid backup file', 'error', 4500);
      return;
    }
    const summary = `${clean.accounts.length} accounts, ${clean.transactions.length} transactions, ` +
                    `${clean.budgets.length} budgets, ${clean.goals.length} goals, ${clean.debts.length} debts`;
    const cloudNote = (typeof canSync === 'function' && canSync())
      ? '\n\nYou’re signed in, so the restored data will also upload and merge with your cloud copy.'
      : '';
    showConfirm('Restore Backup',
      `This backup has ${summary}.\n\nIt will REPLACE everything you have now (a safety copy of your current data is downloaded first).${cloudNote}`,
      async () => {
        try {
          downloadJSON(await exportAllData(), `my-ledger-before-restore-${todayISO()}.json`);
          await importAllData(data);
          close();
          showToast('Restore complete ✓', 'success');
          setTimeout(() => location.reload(), 1200);
        } catch (err) {
          console.error(err);
          showToast('Restore failed — nothing was changed', 'error', 4500);
        }
      }, true, { okLabel: 'Replace my data' });
  });
}


// ============================================
// DATA HEALTH CHECK
// ============================================


async function runDataHealthCheck() {
  const [txs, accounts, debts] = await Promise.all([getAllTransactions(), getAllAccounts(), getAllDebts()]);
  const accIds = new Set(accounts.map(a => a.id)), txIds = new Set(txs.map(t => t.id)), debtIds = new Set(debts.map(d => d.id));
  const issues = [];   // { text, examples?: string[], fix?: () => void }


  // Fixes edit a shared working copy of each record, so two fixes on the same entry can't overwrite each other.
  const working = new Map();
  const patch = (t, fn) => { const cur = working.get(t.id) || { ...t }; fn(cur); working.set(t.id, cur); };
  const examplesOf = (list, n = 3) => {
    const out = list.slice(0, n).map(t => `${String(t.date || '').slice(0, 10) || 'no date'} · ${t.description || t.type || 'entry'} · ${t.amount}`);
    if (list.length > n) out.push(`…and ${list.length - n} more`);
    return out;
  };


  const badAcc = txs.filter(t => (t.accountId && !accIds.has(t.accountId)) || (t.fromAccountId && !accIds.has(t.fromAccountId)) || (t.toAccountId && !accIds.has(t.toAccountId)));
  if (badAcc.length) issues.push({ text: `${badAcc.length} transaction${badAcc.length > 1 ? 's point' : ' points'} to an account that no longer exists (shown as “?”).` });


  const payLaterRefs = new Set(txs.filter(t => t.payLaterRef).map(t => t.payLaterRef));
  const paidNoPay = txs.filter(t => t.type === 'paylater' && t.status === 'paid' && !payLaterRefs.has(t.id));
  if (paidNoPay.length) issues.push({ text: `${paidNoPay.length} Pay Later item${paidNoPay.length > 1 ? 's are' : ' is'} marked paid but has no payment — it can go back to pending.`,
    fix: () => paidNoPay.forEach(t => patch(t, n => { n.status = 'pending'; delete n.paidAt; delete n.paidAmount; delete n.paidAccountId; delete n.paidNote; })) });


  const payNoPl = txs.filter(t => t.payLaterRef && !txIds.has(t.payLaterRef));
  if (payNoPl.length) issues.push({ text: `${payNoPl.length} payment${payNoPl.length > 1 ? 's' : ''} refer to a Pay Later item that was deleted — they can become normal expenses.`,
    fix: () => payNoPl.forEach(t => patch(t, n => { delete n.payLaterRef; })) });


  const feeNoTr = txs.filter(t => (t.transferRef && !txIds.has(t.transferRef)) || (t.feeRef && !txIds.has(t.feeRef)));
  if (feeNoTr.length) issues.push({ text: `${feeNoTr.length} transfer fee${feeNoTr.length > 1 ? 's' : ''} lost their transfer — they can become normal expenses.`,
    fix: () => feeNoTr.forEach(t => patch(t, n => { delete n.transferRef; delete n.feeRef; })) });


  // an entry records a fee, but the separate fee entry is gone
  const feeLinked = new Set();
  txs.forEach(t => {
    if (t.transferRef && txIds.has(t.transferRef)) { feeLinked.add(t.transferRef); feeLinked.add(t.id); }
    if (t.feeRef && txIds.has(t.feeRef)) { feeLinked.add(t.feeRef); feeLinked.add(t.id); }
  });
  const feeGone = txs.filter(t => Number(t.fee) > 0 && !feeLinked.has(t.id));
  if (feeGone.length) {
    // only auto-reset a fee that has no effect on balances, so the fix can never move money
    const feeGoneSafe = feeGone.filter(t => {
      try { return JSON.stringify(txEffects({ ...t, fee: 0 })) === JSON.stringify(txEffects(t)); } catch { return false; }
    });
    issues.push({
      text: `${feeGone.length} entr${feeGone.length > 1 ? 'ies record' : 'y records'} a fee, but the fee entry is gone — the fee can be reset to 0.` +
            (feeGoneSafe.length < feeGone.length ? ' Some of these also affect balances, so check those by hand.' : ''),
      examples: examplesOf(feeGone),
      fix: feeGoneSafe.length ? () => feeGoneSafe.forEach(t => patch(t, n => { n.fee = 0; delete n.feeRef; })) : undefined
    });
  }


  // category id no longer in the category list
  const expIds = new Set(getExpenseCategories().map(c => c.id));
  const incIds = new Set(getIncomeCategories().map(c => c.id));
  const badCat = txs.filter(t => {
    if (!t.category) return false;
    if (t.type === 'income') return !incIds.has(t.category);
    if (t.type === 'expense' || t.type === 'paylater') return !expIds.has(t.category);
    return false;
  });
  if (badCat.length) {
    const fixCat = badCat.filter(t => (t.type === 'income' ? incIds : expIds).has('other'));
    issues.push({
      text: `${badCat.length} entr${badCat.length > 1 ? 'ies use' : 'y uses'} a category that no longer exists (shown as “Unknown category”) — they can be moved to Other.`,
      examples: examplesOf(badCat),
      fix: fixCat.length ? () => fixCat.forEach(t => patch(t, n => { n.category = 'other'; })) : undefined
    });
  }


  const badAmt = txs.filter(t => !Number.isFinite(Number(t.amount)) || Number(t.amount) <= 0);
  if (badAmt.length) issues.push({ text: `${badAmt.length} entr${badAmt.length > 1 ? 'ies have' : 'y has'} an amount that isn’t a positive number. Open ${badAmt.length > 1 ? 'them' : 'it'} in Transactions and correct or delete.`, examples: examplesOf(badAmt) });


  const badDate = txs.filter(t => !t.date || isNaN(new Date(t.date).getTime()));   // validity check only
  if (badDate.length) issues.push({ text: `${badDate.length} entr${badDate.length > 1 ? 'ies have' : 'y has'} a missing or invalid date, so ${badDate.length > 1 ? 'they' : 'it'} may not show up in period views.`, examples: examplesOf(badDate) });


  const loanNoDebt = txs.filter(t => t.type === 'loan' && !debtIds.has(t.debtId));
  if (loanNoDebt.length) issues.push({ text: `${loanNoDebt.length} loan entr${loanNoDebt.length > 1 ? 'ies have' : 'y has'} no matching debt record.` });


  const dupKey = t => [t.type, t.amount, t.accountId || t.fromAccountId, (t.description || '').toLowerCase(), String(t.date).slice(0, 16)].join('|');
  const seen = new Map(); const dupList = [];
  txs.forEach(t => { if (t.type === 'paylater') return; const k = dupKey(t); if (seen.has(k)) dupList.push(t); else seen.set(k, t.id); });
  if (dupList.length) issues.push({ text: `${dupList.length} entr${dupList.length > 1 ? 'ies look' : 'y looks'} like exact duplicates (same time, amount, account and description). Review them in Transactions.`, examples: examplesOf(dupList) });


  // the same MoMo / bank reference on more than one entry (fee entries are skipped)
  const byRef = new Map();
  txs.forEach(t => {
    if (!t.momoId || t.transferRef || t.feeRef) return;
    const k = String(t.momoId).trim().toLowerCase();
    if (!byRef.has(k)) byRef.set(k, []);
    byRef.get(k).push(t);
  });
  const dupRefs = Array.from(byRef.values()).filter(g => g.length > 1);
  if (dupRefs.length) {
    const ex = dupRefs.slice(0, 3).map(g => `${g[0].momoId} · ${g.length} entries`);
    if (dupRefs.length > 3) ex.push(`…and ${dupRefs.length - 3} more`);
    issues.push({ text: `${dupRefs.length} MoMo/bank reference${dupRefs.length > 1 ? 's appear' : ' appears'} on more than one entry — the same SMS may have been entered twice. Review in Transactions.`, examples: ex });
  }


  const unlinkedDebts = debts.filter(d => !d.accountId && d.status !== 'paid').length;
  if (unlinkedDebts) issues.push({ text: `${unlinkedDebts} open debt${unlinkedDebts > 1 ? 's' : ''} aren’t linked to an account, so they don’t move any balance (older entries).` });


  el('health-sheet')?.remove();
  const sheet = document.createElement('div');
  sheet.id = 'health-sheet';
  sheet.className = 'modal';
  const fixable = issues.filter(i => i.fix);
  sheet.innerHTML = `
    <div class="modal-backdrop"></div>
    <div class="modal-sheet" style="max-height:80vh">
      <div class="modal-handle"></div>
      <div class="modal-header">
        <button class="modal-close" type="button" aria-label="Close">✕</button>
        <span class="modal-title">Data Health</span><span></span>
      </div>
      <div class="modal-body">
        ${issues.length === 0
          ? `<div class="empty-state"><div class="empty-icon">✅</div><p>Everything looks consistent</p><span>${txs.length} transactions checked</span></div>`
          : issues.map(i => `<div class="health-item">⚠️ ${escapeHTML(i.text)}${(i.examples || []).map(x => `<div style="font-size:12px;color:var(--text3);margin-top:4px">${escapeHTML(x)}</div>`).join('')}</div>`).join('')}
        ${fixable.length ? `<button class="btn-primary" id="health-fix-btn" type="button" style="margin-top:12px">Fix ${fixable.length} issue${fixable.length > 1 ? 's' : ''} automatically</button>` : ''}
        <div class="form-bottom-space"></div>
      </div>
    </div>`;
  document.body.appendChild(sheet);
  const close = () => sheet.remove();
  qs('.modal-backdrop', sheet).addEventListener('click', close);
  qs('.modal-close', sheet).addEventListener('click', close);
  el('health-fix-btn')?.addEventListener('click', withBusy('health-fix-btn', async () => {
    working.clear();
    fixable.forEach(i => i.fix());
    const ops = Array.from(working.values()).map(rec => ({ store: 'transactions', put: rec }));
    if (ops.length) await applyOps(ops);
    close(); showToast(`Fixed ${fixable.length} issue${fixable.length > 1 ? 's' : ''} ✓`, 'success');
    await refreshAll();
  }));
}


// ============================================
// ABOUT
// ============================================


function openAboutSheet() {
  el('about-sheet')?.remove();


  const sheet = document.createElement('div');
  sheet.id = 'about-sheet';
  sheet.className = 'modal';
  sheet.innerHTML = `
    <div class="modal-backdrop"></div>
    <div class="modal-sheet" style="max-height:75vh">
      <div class="modal-handle"></div>
      <div class="modal-header">
        <button class="modal-close" type="button" aria-label="Close">✕</button>
        <span class="modal-title">About</span><span></span>
      </div>
      <div class="modal-body" style="text-align:center;padding-top:24px">
        <div class="splash-icon" style="margin:0 auto 16px;width:72px;height:72px;font-size:36px">₵</div>
        <h2 style="font-size:22px;margin-bottom:4px">My Ledger</h2>
        <p style="color:var(--text3);font-size:13px;margin-bottom:24px">Version ${escapeHTML(APP_VERSION)}</p>
        <p style="color:var(--text2);font-size:14px;line-height:1.7;margin-bottom:16px">
          A personal finance tracker built for Ghana. Private, offline-first, syncs across devices.</p>
        <div style="background:var(--bg3);border-radius:var(--radius-sm);padding:16px;margin-bottom:16px;border:1px solid var(--border)">
          <div style="font-size:12px;color:var(--text3);margin-bottom:8px">FEATURES</div>
          <div style="font-size:13px;color:var(--text2);line-height:2;text-align:left">
            ✅ Income, expense & transfer tracking<br>✅ Pay Later with safe payments<br>
            ✅ Loans linked to your accounts<br>✅ Budgets, goals & recurring entries<br>
            ✅ On-device smart categories<br>✅ Insights & custom date ranges<br>
            ✅ Cloud sync that carries deletions between devices<br>✅ Hashed PIN lock, light & dark mode
          </div>
        </div>
        <p style="font-size:11px;color:var(--text3);line-height:1.6">
          Icons: Tabler Icons (MIT) · Charts: Chart.js (MIT) · Font: Inter (SIL Open Font Licence)</p>
        <div class="form-bottom-space"></div>
      </div>
    </div>`;
  document.body.appendChild(sheet);
  const close = () => sheet.remove();
  qs('.modal-backdrop', sheet).addEventListener('click', close);
  qs('.modal-close', sheet).addEventListener('click', close);
}