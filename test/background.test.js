import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const source = readFileSync(new URL('../extension/background.js', import.meta.url),'utf8');
const helper = readFileSync(new URL('../extension/downloads.js', import.meta.url),'utf8');
test('background records jobs before submission, replays do not click again, and status reads completion',async()=>{
 let calls=0;
 let records=[];
 const sandbox={console,URL,Date,Map,Number,JSON,String,Boolean,RegExp,Error,setTimeout,clearTimeout,setInterval,clearInterval,
 chrome:{storage:{session:{get:async()=>({}),set:async()=>{},remove:async()=>{}}},runtime:{onMessage:{addListener(){}}},tabs:{onRemoved:{addListener(){}},sendMessage:async(id,message)=>{if(message.action==='status') return {ok:true,result:{content_protocol:2}};calls++;return {ok:true,result:{submitted:false,awaiting_user_confirmation:true}};}},downloads:{onCreated:{addListener(){}},search:async query=>query.id?records.filter(x=>x.id===query.id):records}},
 importScripts(){},MIXAMO_BRIDGE_CONFIG:{port:18767,token:'test'}};
 const ctx=vm.createContext(sandbox);vm.runInContext(helper,ctx);vm.runInContext(source,ctx);
 const call=(action,args)=>{ctx.action=action;ctx.args=args;return vm.runInContext('transferCommand(action,args)',ctx);};
 const args={request_id:'export-test-001',format:'fbx_unity',skin:true,fps:30,keyframe_reduction:'none'};
 const first=await call('download',args); assert.equal(first.state,'awaiting_user_confirmation');assert.equal(calls,1);
 await call('download',args);assert.equal(calls,1);
 await assert.rejects(call('download',{...args,fps:60}),/different/);
 await assert.rejects(call('download',{...args,request_id:'export-test-002'}),/active/);
 records=[{id:71,startTime:new Date(first.started_at+100).toISOString(),referrer:'https://www.mixamo.com/',filename:'Running.fbx',state:'complete',bytesReceived:500,totalBytes:500,exists:true}];
 assert.equal((await call('download_status',{request_id:args.request_id})).state,'awaiting_user_confirmation');
 vm.runInContext("jobs.get('export-test-001').state = 'awaiting_download'",ctx);
 const status=await call('download_status',{request_id:args.request_id});assert.equal(status.state,'complete');assert.equal(status.download_id,71);
});
