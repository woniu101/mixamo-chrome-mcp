import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../extension/downloads.js';
const api = globalThis.MixamoDownloads;
test('download receipt requires Mixamo referrer, bounded time and supported file type', () => {
  const job = { download_id: null, state: 'awaiting_download', started_at: Date.now() };
  const item = { id: 42, startTime: new Date(job.started_at + 1000).toISOString(), referrer: 'https://www.mixamo.com/', filename: '/Downloads/Running.fbx', state: 'complete', bytesReceived: 123, totalBytes: 123, exists: true, url: 'https://cdn.example.test/private-signed-url' };
  assert.equal(api.matches(job,item), true);
  assert.equal(api.matches(job,{...item,referrer:'https://www.mixamo.com.evil.test/'}), false);
  assert.equal(api.matches(job,{...item,referrer:''}), false);
  assert.equal(api.matches(job,{...item,filename:'malware.exe'}), false);
  assert.equal(api.matches(job,{...item,startTime:new Date(job.started_at+190000).toISOString()}), false);
  const receipt=api.receipt(job,item);
  assert.equal(receipt.state,'complete'); assert.equal(receipt.download_id,42);
  assert.equal(receipt.url,undefined);
  assert.equal(api.receipt(job,{...item,state:'interrupted',error:'NETWORK_FAILED'}).state,'interrupted');
});
test('idempotent download options cannot change under one request id', () => {
  const options={format:'fbx_unity',skin:true,fps:30,keyframe_reduction:'none'};
  assert.equal(api.sameOptions(options,{...options}),true);
  assert.equal(api.sameOptions(options,{...options,skin:false}),false);
});
