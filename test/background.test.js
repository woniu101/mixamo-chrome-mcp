import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const source = readFileSync(new URL('../extension/background.js', import.meta.url),'utf8');
const helper = readFileSync(new URL('../extension/downloads.js', import.meta.url),'utf8');
function harness({failDownload=false,pageResponse,probe={}}={}) {
 let calls=0, downloadCalls=0;
 let records=[];
 let nav;
 let downloadArgs;
 const sandbox={console,URL,Date,Map,Number,JSON,String,Boolean,RegExp,Error,setTimeout,clearTimeout,setInterval,clearInterval,
 chrome:{storage:{session:{get:async()=>({}),set:async()=>{},remove:async()=>{}}},runtime:{onMessage:{addListener(){}}},
 tabs:{get:async()=>({url:'https://www.mixamo.com/#/?query=running'}),update:async()=>({}),onRemoved:{addListener(){}},sendMessage:async(id,message)=>{if(message.action==='status') return {ok:true,result:{content_protocol:4,...probe}};calls++;return pageResponse? pageResponse(message):{ok:true,result:{submitted:true}};}},
 webNavigation:{onBeforeNavigate:{addListener(fn){nav=fn;}}},
 downloads:{onCreated:{addListener(){}},download:async args=>{downloadCalls++;downloadArgs=args;if(failDownload)throw new Error('do not leak signed URL');return 71;},search:async query=>query.id?records.filter(x=>x.id===query.id):records}},
 importScripts(){},MIXAMO_BRIDGE_CONFIG:{port:18767,token:'test'}};
 const ctx=vm.createContext(sandbox);vm.runInContext(helper,ctx);vm.runInContext(source,ctx);vm.runInContext('tabId=7',ctx);
 return {ctx,call(action,args){ctx.action=action;ctx.args=args;return vm.runInContext('transferCommand(action,args)',ctx);},capture(details){ctx.details=details;return vm.runInContext('captureExport(details)',ctx);},get calls(){return calls;},get downloadCalls(){return downloadCalls;},get downloadArgs(){return downloadArgs;},set records(value){records=value;}};
}
const args={request_id:'export-test-001',format:'fbx_unity',skin:true,fps:30,keyframe_reduction:'none'};
const url='https://mixamo-storage-prod.s3.us-west-2.amazonaws.com/system/tmp/export_12345678-1234-1234-1234-123456789abc.fbx?response-content-disposition=attachment%3B%20filename%3D%22X%20Bot%40Running.fbx%22&X-Amz-Signature=test-secret&X-Amz-Expires=300';
test('automatic job submits once, captures exact bound export and polls returned download ID',async()=>{
 const h=harness();
 const first=await h.call('download',args);assert.equal(first.state,'awaiting_export');assert.equal(h.calls,1);
 await h.call('download',args);assert.equal(h.calls,1);
 await assert.rejects(h.call('download',{...args,fps:60}),/different/);
 await assert.rejects(h.call('download',{...args,request_id:'export-test-002'}),/active/);
 await h.capture({tabId:8,frameId:0,url});await h.capture({tabId:7,frameId:1,url});
 await h.capture({tabId:7,frameId:0,url:'https://evil.test/model.fbx'});assert.equal(h.downloadCalls,0);
 await h.capture({tabId:7,frameId:0,url});await h.capture({tabId:7,frameId:0,url});
 assert.equal(h.downloadCalls,1);assert.equal(h.downloadArgs.filename,'Mixamo/X Bot@Running.fbx');assert.equal(h.downloadArgs.saveAs,false);
 h.records=[{id:71,state:'complete',filename:'Downloads/Mixamo/X Bot@Running.fbx',bytesReceived:500,totalBytes:500,exists:true,danger:'safe'}];
 const status=await h.call('download_status',{request_id:args.request_id});
 assert.equal(status.state,'complete');assert.equal(status.download_id,71);
 assert.equal(JSON.stringify(status).includes('test-secret'),false);assert.equal(status.return_url,undefined);
});
test('failed download initiation stays uncertain and does not replay or leak signed URL',async()=>{
 const h=harness({failDownload:true});await h.call('download',args);
 await h.capture({tabId:7,frameId:0,url});
 const status=await h.call('download_status',{request_id:args.request_id});assert.equal(status.state,'unconfirmed');
 assert.equal(JSON.stringify(status).includes('test-secret'),false);
 await h.call('download',args);await h.capture({tabId:7,frameId:0,url});assert.equal(h.downloadCalls,1);
});

test('upload commit uncertainty is retained and never replays the file input',async()=>{
 let commits=0;
 const h=harness({pageResponse:message=>{
  if(message.action==='upload_commit'){commits++;throw new Error('page disconnected during submit');}
  return {ok:true,result:{state:'receiving',received:0}};
 }});
 const metadata={request_id:'upload-session-001',sha256:'a'.repeat(64),size:12,name:'model.fbx'};
 await h.call('upload_begin',metadata);
 await assert.rejects(h.call('upload_commit',{request_id:metadata.request_id}),/uncertain/);
 assert.equal((await h.call('upload_begin',metadata)).state,'unconfirmed');
 assert.equal((await h.call('upload_commit',{request_id:metadata.request_id})).state,'unconfirmed');
 assert.equal(commits,1);
 await assert.rejects(h.call('upload_begin',{...metadata,sha256:'b'.repeat(64)}),/different file/);
 const status=await h.call('upload_status',{request_id:metadata.request_id});assert.equal(status.job.state,'unconfirmed');
});

test('custom character export is accepted only when its filename matches the selected motion',async()=>{
 const probe={character:'Test Character',selected_animation:{name:'Idle'}};
 const h=harness({probe});await h.call('download',args);
 const custom=new URL(url);custom.pathname='/user/TEST%40AdobeID/character/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/tmp/export_12345678-1234-1234-1234-123456789abc.fbx';
 custom.searchParams.set('response-content-disposition','attachment; filename="Test Character@Idle.fbx"');
 await h.capture({tabId:7,frameId:0,url:custom.href});assert.equal(h.downloadCalls,1);
 const stale=harness({probe});await stale.call('download',args);
 await stale.capture({tabId:7,frameId:0,url});assert.equal(stale.downloadCalls,0);
 const status=await stale.call('download_status',{request_id:args.request_id});assert.equal(status.state,'unconfirmed');assert.match(status.error,/filename/);
 assert.equal(status.expected_stem,undefined);
});
