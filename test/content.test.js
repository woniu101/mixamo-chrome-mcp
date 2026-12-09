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

test('download prepares options without any final click, and untrusted clicks cannot arm a receipt', async () => {
  const modal = `<div class="asset-download-modal"><select><option value="fbx7_2019">FBX</option><option value="fbx7_unity">Unity</option></select><select><option value="true">With skin</option><option value="false">No skin</option></select><select><option value="24">24</option><option value="30">30</option></select><select><option value="0">none</option><option value="1">uniform</option></select><div class="modal-footer"><button class="btn-primary">Download</button></div></div>`;
  const { dom, call } = page(fixture + modal);
  let clicks = 0;
  dom.window.document.querySelector('button').onclick = () => clicks++;
  const args = { format: 'fbx_unity', skin: false, fps: 30, keyframe_reduction: 'none' };
  try {
    assert.equal((await call('download', { ...args, fps: 999 })).ok, false);
    assert.equal(clicks, 0);
    const result = await call('download', args);
    assert.equal(result.result.submitted, false);
    assert.equal(result.result.awaiting_user_confirmation, true);
    assert.equal(result.result.complete, undefined);
    assert.equal(clicks, 0);
    dom.window.document.querySelector('button').click();
    assert.equal(clicks, 1); // Does not call runtime.sendMessage (not available in this fixture).
    assert.deepEqual([...dom.window.document.querySelectorAll('select')].map(x=>x.value), ['fbx7_unity','false','30','0']);
  } finally { dom.window.close(); }
});

test('upload distinguishes manual marker input and does not infer success from closed dialog', async () => {
  const { dom, call } = page(fixture + '<div class="autorig-modal">Place markers on chin, wrists and knees.</div>');
  try {
    assert.equal((await call('upload_status')).result.state, 'needs_markers');
    assert.match((await call('open_upload')).result.next_step, /manual/);
    dom.window.document.querySelector('.autorig-modal').remove();
    assert.equal((await call('upload_status')).result.state, 'no_upload_dialog');
  } finally { dom.window.close(); }
});
