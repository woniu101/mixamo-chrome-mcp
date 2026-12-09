import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
const source = readFileSync(new URL('../extension/content.js', import.meta.url), 'utf8');
function page(html) {
  const dom = new JSDOM(html, { url: 'https://www.mixamo.com/#/', runScripts: 'outside-only' });
  let listener;
  dom.window.chrome = { runtime: { id: 'local-test', onMessage: { addListener(fn) { listener = fn; } } } };
  dom.window.eval(source);
  const call = (action, args = {}, id = 'local-test') => new Promise(resolve => {
    const accepted = listener({ kind: 'mixamo-mcp-command', action, args }, { id }, resolve);
    if (!accepted) resolve(null);
  });
  return { dom, call };
}
const fixture = `<a>Log out</a><div class="product-nav"><h2>Walking on <strong>Test character</strong></h2></div>
<div class="product-animation product-selected"><div class="product-image"><img src="https://example.test/motions/123/animated.gif"></div><p class="text-capitalize">Walking</p></div>
<div class="animation-settings"><input type="checkbox" name="mirror"><input class="animation-slider-value" name="overdrive" type="number" value="50" min="0" max="100"><input type="number" name="trim" value="0"><input type="number" name="trim" value="100"></div>`;
test('reads cards, selected character and actual checkbox values without account storage', async () => {
  const { dom, call } = page(fixture);
  try {
    const status = await call('status'); assert.equal(status.result.logged_in, true);
    assert.equal(status.result.character, 'Test character');
    assert.equal(status.result.selected_animation.id, '123');
    assert.equal((await call('list')).result.items.length, 1);
    assert.equal(await call('status', {}, 'foreign-extension'), null);
  } finally { dom.window.close(); }
});
test('does not infer logged-in from an empty or still-loading page', async () => {
  const { dom, call } = page('<div>Loading</div>');
  try {
    assert.equal((await call('status')).result.logged_in, false);
    assert.match((await call('list')).error, /AUTH_REQUIRED/);
  } finally { dom.window.close(); }
});
test('checks live bounds and rejects ambiguous controls, then verifies changes', async () => {
  const { dom, call } = page(fixture);
  try {
    assert.match((await call('set_parameter', { name: 'overdrive', value: 101 })).error, /limits/);
    assert.match((await call('set_parameter', { name: 'trim', value: 3 })).error, /ambiguous/);
    assert.equal((await call('set_parameter', { name: 'mirror', value: true })).ok, true);
    assert.equal(dom.window.document.querySelector('[name=mirror]').checked, true);
    assert.equal((await call('set_parameter', { name: 'overdrive', value: 60 })).ok, true);
    assert.equal(dom.window.document.querySelector('[name=overdrive]').value, '60');
  } finally { dom.window.close(); }
});
