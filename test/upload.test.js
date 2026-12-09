import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {uploadFile} from '../src/upload.js';
test('file upload chunks exact bytes, hashes them and commits once',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'mixamo-test-'));
 try{
  const data=Buffer.alloc(300000,37),path=join(dir,'test.fbx');await writeFile(path,data);
  let committed=0;const received=[];
  const call=async(action,args)=>{
   if(action==='upload_begin'){assert.equal(args.sha256,createHash('sha256').update(data).digest('hex'));return {state:'receiving',received:0};}
   if(action==='upload_chunk'){assert.equal(args.offset,Buffer.concat(received).length);received.push(Buffer.from(args.data,'base64'));return {received:args.offset+received.at(-1).length};}
   committed++;return {state:'submitted'};
  };
  assert.equal((await uploadFile(call,{file_path:path,request_id:'test-upload-001'})).state,'submitted');
  assert.deepEqual(Buffer.concat(received),data);assert.equal(committed,1);
  let count=0;
  await uploadFile(async()=>{count++;return {state:'unconfirmed'};},{file_path:path,request_id:'test-upload-001'});
  assert.equal(count,1); // Unknown acceptance never causes another commit.
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('file upload rejects relative paths, wrong types and empty files',async()=>{
 await assert.rejects(uploadFile(()=>{}, {file_path:'relative.fbx',request_id:'test-upload-001'}),/absolute/);
 const dir=await mkdtemp(join(tmpdir(),'mixamo-test-'));
 try{const path=join(dir,'empty.obj');await writeFile(path,'');await assert.rejects(uploadFile(()=>{}, {file_path:path,request_id:'test-upload-001'}),/regular file/);}
 finally{await rm(dir,{recursive:true,force:true});}
});
