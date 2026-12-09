import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { webcrypto, createHash } from 'node:crypto';
import { File } from 'node:buffer';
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
<div class="animation-settings"><div class="animation-settings-header"><h3>Walking</h3></div><input type="checkbox" name="mirror"><input class="animation-slider-value" name="overdrive" type="number" value="50" min="0" max="100"><input type="number" name="trim" value="0"><input type="number" name="trim" value="100"></div><span class="playback-frames-total">21</span>`;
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

test('automatic export validates options then submits exactly once', async () => {
  const modal = `<div class="asset-download-modal"><select><option value="fbx7_2019">FBX</option><option value="fbx7_unity">Unity</option></select><select><option value="true">With skin</option><option value="false">No skin</option></select><select><option value="24">24</option><option value="30">30</option></select><select><option value="0">none</option><option value="1">uniform</option></select><div class="modal-footer"><button class="btn-primary">Download</button></div></div>`;
  const { dom, call } = page(fixture + modal);
  let clicks = 0;
  dom.window.document.querySelector('button').onclick = () => clicks++;
  const args = { format: 'fbx_unity', skin: false, fps: 30, keyframe_reduction: 'none' };
  try {
    assert.equal((await call('download', { ...args, fps: 999 })).ok, false);
    assert.equal(clicks, 0);
    const result = await call('download', args);
    assert.equal(result.result.submitted, true);
    assert.equal(result.result.complete, undefined);
    assert.equal(clicks, 1);
    assert.deepEqual([...dom.window.document.querySelectorAll('select')].map(x=>x.value), ['fbx7_unity','false','30','0']);
  } finally { dom.window.close(); }
});

test('upload distinguishes manual marker input and does not infer success from closed dialog', async () => {
  const { dom, call } = page(fixture + '<div class="autorig-modal">Place markers on chin, wrists and knees.</div>');
  try {
    assert.equal((await call('upload_status')).result.state, 'needs_markers');
    assert.match((await call('open_upload')).result.next_step, /mixamo_upload_character/);
    dom.window.document.querySelector('.autorig-modal').remove();
    assert.equal((await call('upload_status')).result.state, 'no_upload_dialog');
  } finally { dom.window.close(); }
});

test('character IDs and indexed trim controls are read and edited without ambiguous writes',async()=>{
 const {dom,call}=page(fixture+'<div class="product-character"><img src="https://www.mixamo.com/api/v1/characters/12345678-1234-1234-1234-123456789abc/assets/thumbnails/static.png"><p>Y Bot</p></div>');
 try{
  dom.window.location.hash='/?page=1&type=Character&query=';
  const result=await call('catalog',{kind:'characters',page:1,query:''});
  assert.equal(result.ok,true);assert.equal(result.result.items[0].name,'Y Bot');
  assert.equal((await call('set_parameter',{name:'trim',index:1,value:90})).ok,true);
  assert.equal(dom.window.document.querySelectorAll('[name=trim]')[1].value,'90');
  assert.equal((await call('set_parameter',{name:'trim',index:8,value:10})).ok,false);
 }finally{dom.window.close();}
});

test('upload verifies full content hash and never dispatches the same file twice',async()=>{
 const {dom,call}=page(fixture+'<div class="autorig-modal"><input type="file"></div>');
 const input=dom.window.document.querySelector('input[type=file]');let files=[],changes=0;
 Object.defineProperty(input,'files',{get:()=>files,set:value=>{files=value;}});
 Object.defineProperty(dom.window.crypto,'subtle',{value:webcrypto.subtle});dom.window.File=File;
 dom.window.DataTransfer=class{files=[];items={add:file=>this.files.push(file)};};
 input.addEventListener('change',()=>changes++);
 const bytes=Buffer.from('test FBX bytes');
 const args={request_id:'upload-content-001',name:'test.fbx',size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
 try{
  assert.equal((await call('upload_begin',args)).result.received,0);
  assert.match((await call('upload_chunk',{request_id:args.request_id,offset:1,data:bytes.toString('base64')})).error,/offset/);
  await call('upload_chunk',{request_id:args.request_id,offset:0,data:bytes.toString('base64')});
  const result=await call('upload_commit',{request_id:args.request_id});assert.equal(result.result.state,'submitted');
  assert.equal(changes,1);assert.deepEqual(Buffer.from(await files[0].arrayBuffer()),bytes);
  await call('upload_commit',{request_id:args.request_id});assert.equal(changes,1);
 }finally{dom.window.close();}
 const bad=page(fixture+'<div class="autorig-modal"><input type="file"></div>');
 Object.defineProperty(bad.dom.window.crypto,'subtle',{value:webcrypto.subtle});bad.dom.window.File=File;
 try{
  await bad.call('upload_begin',{...args,sha256:'0'.repeat(64)});
  await bad.call('upload_chunk',{request_id:args.request_id,offset:0,data:bytes.toString('base64')});
  assert.match((await bad.call('upload_commit',{request_id:args.request_id})).error,/hash mismatch/);
 }finally{bad.dom.window.close();}
});

test('playback frame selection pauses first and rejects frames outside the live clip',async()=>{
 const {dom,call}=page(fixture+'<div class="viewer"><canvas></canvas></div><div class="playback-buttons"><span class="fa fa-pause"></span></div><input class="playback-frames-current" value="5"><span class="playback-frames-total">21</span>');
 const button=dom.window.document.querySelector('.playback-buttons span');button.onclick=()=>{button.className=button.classList.contains('fa-pause')?'fa fa-play':'fa fa-pause';};
 dom.window.document.querySelector('.playback-frames-current').addEventListener('blur',()=>{button.className='fa fa-pause';});
 try{
  assert.equal((await call('preview',{action:'status'})).result.playing,true);
  assert.equal((await call('preview',{action:'frame',frame:10})).result.after.frame,10);
  assert.equal((await call('preview',{action:'status'})).result.playing,false);
  assert.match((await call('preview',{action:'frame',frame:22})).error,/outside/);
 }finally{dom.window.close();}
});

test('rig status distinguishes orientation, confirmation and instructions from processing',async()=>{
 const {dom,call}=page(fixture+'<div class="autorig-modal">Upload character. Learn Auto-Rigging basics.</div>');
 const modal=dom.window.document.querySelector('.autorig-modal');
 try{
  assert.equal((await call('upload_status')).result.state,'awaiting_file_or_input');
  modal.textContent='Orient. Use arrow buttons. Have its front face forward.';
  assert.equal((await call('upload_status')).result.state,'orientation_required');
  modal.textContent='Change Character. Proceed with this new character?';
  assert.equal((await call('upload_status')).result.state,'character_confirmation');
  modal.textContent='Auto-Rigging… Please Wait...';
  assert.equal((await call('upload_status')).result.state,'processing');
 }finally{dom.window.close();}
});

test('selection waits for the new animation preview instead of stale controls',async()=>{
 const {dom,call}=page(fixture+'<div class="product-animation"><div class="product-image"><img src="https://example.test/motions/125/animated.gif"></div><p>Jump</p></div>');
 const target=dom.window.document.querySelectorAll('.product-animation')[1];
 target.onclick=()=>{
  dom.window.document.querySelector('.product-selected').classList.remove('product-selected');target.classList.add('product-selected');
  dom.window.document.querySelector('.playback-frames-total').textContent='0';
  setTimeout(()=>{dom.window.document.querySelector('h3').textContent='Jump';dom.window.document.querySelector('.playback-frames-total').textContent='40';},100);
 };
 try{
  const result=await call('select',{animation_id:'125'});
  assert.equal(result.result.active_animation,'Jump');assert.equal(result.result.preview_ready,true);
 }finally{dom.window.close();}
});
