(() => {
  if (globalThis.__mixamoChromeMcpInstalled) return;
  globalThis.__mixamoChromeMcpInstalled = true;
  const text = element => element?.textContent?.replace(/\s+/g, ' ').trim() || '';
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function until(check, message, timeout = 18000) {
    const start = Date.now();
    while (Date.now() - start < timeout) { const value = check(); if (value) return value; await sleep(150); }
    throw new Error(message);
  }
  function isLoggedIn() {
    return [...document.querySelectorAll('a,button')].some(el => /^log\s*out$/i.test(text(el))) &&
      ![...document.querySelectorAll('a,button')].some(el => /^log\s*in$/i.test(text(el)));
  }
  function requireLogin() { if (!isLoggedIn()) throw new Error('AUTH_REQUIRED: sign in normally in this Chrome tab, then reconnect.'); }
  function cards() {
    return [...document.querySelectorAll('.product-animation')].map(element => {
      const image = element.querySelector('.product-image img');
      return { id: image?.getAttribute('src')?.match(/\/motions\/(\d+)\//)?.[1] || '', name: text(element.querySelector('p.text-capitalize') || element.querySelector('p')), description: text(element.querySelector('.product-metadata')), selected: element.classList.contains('product-selected') };
    }).filter(value => value.id && value.name);
  }
  function parameters() {
    const settings = document.querySelector('.animation-settings');
    if (!settings) return { available: false, controls: [] };
    const occurrences = new Map();
    const controls = [...settings.querySelectorAll('input[name]')].filter(el => el.type !== 'range').map(el => {
      const index = occurrences.get(el.name) || 0; occurrences.set(el.name, index + 1);
      return { name: el.name, index, type: el.type, value: el.type === 'checkbox' ? el.checked : el.value, min: el.getAttribute('min'), max: el.getAttribute('max'), step: el.getAttribute('step'), disabled: el.disabled };
    });
    return { available: controls.length > 0, controls };
  }
  function state() {
    const selected = cards().find(card => card.selected) || null;
    return { origin: location.origin, route: location.hash, logged_in: isLoggedIn(), character: text(document.querySelector('.product-nav h2 strong')) || text(document.querySelector('.product-nav h2')), selected_animation: selected, parameters: parameters(), visible_animation_count: cards().length };
  }
  function signature() { return JSON.stringify(cards().map(card => card.id)); }
  function uploadState() {
    const modal = document.querySelector('.autorig-modal');
    if (!modal) return { dialog_open: false, state: 'no_upload_dialog', character: state().character, note: 'No upload completion can be inferred from a closed dialog.' };
    const message = text(modal);
    const progress = modal.querySelector('[aria-valuenow]');
    const value = progress?.getAttribute('aria-valuenow');
    return { dialog_open: true, state: /place.*marker|chin|wrists|elbows|knees|groin/i.test(message) ? 'needs_markers' : /review/i.test(message) ? 'review_required' : /error|unable|failed/i.test(message) ? 'error' : /uploading|processing|rigging/i.test(message) ? 'processing' : 'awaiting_file_or_input', progress: value === null || value === undefined ? null : Number(value), message: message.slice(0, 2200) };
  }
  async function execute(action, args = {}) {
    if (action === 'status') return { ...state(), content_protocol: 2 };
    requireLogin();
    if (action === 'list') return { items: cards(), pagination: text(document.querySelector('.search-description')), route: location.hash };
    if (action === 'parameters') return parameters();
    if (action === 'upload_status') return uploadState();
    if (action === 'open_upload') {
      if (document.querySelector('.asset-download-modal')) throw new Error('Close the download dialog before opening upload.');
      if (!document.querySelector('.autorig-modal')) {
        const button = [...document.querySelectorAll('button')].find(el => /^upload character$/i.test(text(el)));
        if (!button || button.disabled) throw new Error('Upload Character button is unavailable.');
        button.click();
        await until(() => document.querySelector('.autorig-modal'), 'UPLOAD_DIALOG_TIMEOUT: inspect the tab.');
      }
      return { ...uploadState(), next_step: 'Choose the intended model file in Chrome. Joint markers and review are manual.' };
    }
    if (action === 'download') {
      if (document.querySelector('.autorig-modal')) throw new Error('Finish or close the character upload dialog first.');
      const formats = { fbx_unity: 'fbx7_unity', fbx: 'fbx7_2019', fbx_ascii: 'fbx7_2019_ascii', 'fbx_7.4': 'fbx7_2014', 'fbx_6.1': 'fbx6', collada: 'dae_mixamo' };
      const reduction = { none: '0', uniform: '1', 'non-uniform': '2' };
      if (!Object.hasOwn(formats, args.format) || !Object.hasOwn(reduction, args.keyframe_reduction) || typeof args.skin !== 'boolean' || ![24,30,60].includes(args.fps)) throw new Error('Invalid download options.');
      if (!document.querySelector('.asset-download-modal')) {
        const button = [...document.querySelectorAll('.sidebar-header button')].find(el => /^download$/i.test(text(el)));
        if (!button || button.disabled) throw new Error('Download button is unavailable.');
        button.click();
        await until(() => document.querySelector('.asset-download-modal'), 'DOWNLOAD_DIALOG_TIMEOUT: inspect the tab.');
      }
      const modal = document.querySelector('.asset-download-modal');
      const selects = [...modal.querySelectorAll('select')];
      const values = [formats[args.format], String(args.skin), String(args.fps), reduction[args.keyframe_reduction]];
      if (selects.length !== 4) throw new Error('Download controls changed; no export submitted.');
      for (let i=0; i<values.length; i++) {
        const select = selects[i];
        if (![...select.options].some(option => option.value === values[i])) throw new Error('Requested download option is unavailable.');
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, values[i]);
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }
      if (!selects.every((select,i) => select.value === values[i])) throw new Error('Download settings could not be verified.');
      const button = modal.querySelector('.modal-footer button.btn-primary');
      if (!button || button.disabled || !/^download$/i.test(text(button))) throw new Error('Download confirmation unavailable; no export submitted.');
      // Programmatic click is not user activation. Leave the final action to a
      // genuine click and arm receipt matching only when that click occurs.
      if (button.__mixamoConfirmListener) button.removeEventListener('click', button.__mixamoConfirmListener, true);
      const listener = event => {
        if (!event.isTrusted) return;
        button.removeEventListener('click', listener, true);
        chrome.runtime.sendMessage({ kind: 'mixamo-download-confirmed', request_id: args.request_id }).catch(() => {});
      };
      button.__mixamoConfirmListener = listener;
      button.addEventListener('click', listener, true);
      return { submitted: false, awaiting_user_confirmation: true, options: args, next_step: 'Click Download once in the Mixamo dialog, then poll the original request_id. Settings are prepared; no export has been submitted by MCP.' };
    }
    if (action === 'search') {
      if (typeof args.query !== 'string' || args.query.length > 120) throw new Error('Invalid search query');
      const query = args.query.trim();
      const current = new URLSearchParams(location.hash.split('?')[1] || '');
      if (current.get('query') === query && cards().length) return { query, items: cards(), route: location.hash };
      const before = signature();
      const params = new URLSearchParams({ page: '1', type: 'Motion,MotionPack', query });
      location.hash = `/?${params}`;
      await until(() => signature() !== before && (cards().length || /no results|no assets found/i.test(document.body.innerText)), 'SEARCH_TIMEOUT: no new result page observed; inspect the tab.');
      return { query, items: cards(), pagination: text(document.querySelector('.search-description')), route: location.hash };
    }
    if (action === 'select') {
      if (!/^\d{1,20}$/.test(args.animation_id || '')) throw new Error('Invalid animation ID');
      const element = [...document.querySelectorAll('.product-animation')].find(el => el.querySelector('img')?.getAttribute('src')?.includes(`/motions/${args.animation_id}/`));
      if (!element) throw new Error('Animation is not on the current result page; search/list first.');
      element.click();
      await until(() => cards().some(card => card.id === args.animation_id && card.selected) && parameters().available, 'SELECTION_TIMEOUT: animation controls did not become available.');
      return state();
    }
    if (action === 'set_parameter') {
      if (!/^[a-z][a-z0-9_-]{0,79}$/i.test(args.name || '')) throw new Error('Invalid parameter name');
      const inputs = [...document.querySelectorAll('.animation-settings input[name]')].filter(el => el.name === args.name && el.type !== 'range');
      if (inputs.length !== 1) throw new Error('Parameter missing or ambiguous; inspect live controls first. Trim endpoints are read-only in this version.');
      const input = inputs[0];
      if (input.disabled) throw new Error('Parameter is disabled');
      if (input.type === 'checkbox') {
        if (typeof args.value !== 'boolean') throw new Error('Checkbox requires a boolean');
        if (input.checked !== args.value) input.click();
        await until(() => input.checked === args.value, 'Parameter value was not applied', 3000);
      } else {
        if (typeof args.value !== 'number' || !Number.isFinite(args.value)) throw new Error('Numeric parameter requires a finite number');
        const min = input.getAttribute('min'), max = input.getAttribute('max');
        if (min !== null && args.value < Number(min) || max !== null && args.value > Number(max)) throw new Error('Value is outside the live control limits');
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(input, String(args.value));
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        input.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
        await until(() => Number(input.value) === args.value, 'Parameter value was not applied', 3000);
      }
      return parameters();
    }
    throw new Error('Unsupported action');
  }
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id || message.kind !== 'mixamo-mcp-command') return;
    execute(message.action, message.args).then(result => respond({ ok: true, result }), error => respond({ ok: false, error: error.message }));
    return true;
  });
})();
