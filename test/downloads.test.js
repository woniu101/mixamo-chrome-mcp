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

test('export URL parser accepts only the observed vendor export location and a safe basename', () => {
 const url = new URL('https://mixamo-storage-prod.s3.us-west-2.amazonaws.com/system/tmp/export_12345678-1234-1234-1234-123456789abc.fbx');
 url.searchParams.set('X-Amz-Signature','private');url.searchParams.set('X-Amz-Expires','300');url.searchParams.set('response-content-disposition','attachment; filename="Running.fbx"');
 assert.equal(api.exportTarget(url.href).filename,'Running.fbx');
 const evil = new URL(url);evil.hostname+='.'+'evil.test';assert.equal(api.exportTarget(evil.href),null);
 const executable = new URL(url);executable.searchParams.set('response-content-disposition','attachment; filename="bad.exe"');assert.equal(api.exportTarget(executable.href),null);
 const credentials = new URL(url);credentials.username='user';assert.equal(api.exportTarget(credentials.href),null);
 const otherPath = new URL(url);otherPath.pathname='/arbitrary.fbx';assert.equal(api.exportTarget(otherPath.href),null);
 const missingSignature = new URL(url);missingSignature.searchParams.delete('X-Amz-Signature');assert.equal(api.exportTarget(missingSignature.href),null);
 const custom=new URL(url);custom.pathname='/user/TESTACCOUNT%40AdobeID/character/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/tmp/export_12345678-1234-1234-1234-123456789abc.fbx';
 assert.equal(api.exportTarget(custom.href).filename,'Running.fbx');
 assert.equal(JSON.stringify(api.exportTarget(custom.href)).includes('TESTACCOUNT'),false);
 custom.pathname=custom.pathname.replace('/tmp/','/assets/');assert.equal(api.exportTarget(custom.href),null);
});
