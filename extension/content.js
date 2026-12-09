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
  async function execute(action, args = {}) {
    if (action === 'status') return state();
    requireLogin();
    if (action === 'list') return { items: cards(), pagination: text(document.querySelector('.search-description')), route: location.hash };
    if (action === 'parameters') return parameters();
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
