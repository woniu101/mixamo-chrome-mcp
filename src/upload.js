import { open } from 'node:fs/promises';
import { basename, extname, isAbsolute } from 'node:path';
import { createHash } from 'node:crypto';
export async function uploadFile(call, {file_path,request_id}) {
  if (!isAbsolute(file_path) || !['.fbx','.obj','.zip'].includes(extname(file_path).toLowerCase())) throw new Error('Provide an absolute FBX/OBJ/ZIP path');
  const handle=await open(file_path,'r');
  try {
    const stat=await handle.stat();
    if (!stat.isFile() || stat.size<1 || stat.size>128*1024*1024) throw new Error('Model must be a regular file between 1 byte and 128 MiB');
    const bytes=await handle.readFile();
    if (bytes.length!==stat.size) throw new Error('File changed while reading');
    const sha256=createHash('sha256').update(bytes).digest('hex');
    const begin=await call('upload_begin',{request_id,name:basename(file_path),size:bytes.length,sha256});
    if (begin.state!=='receiving') return begin;
    if (!Number.isInteger(begin.received) || begin.received<0 || begin.received>bytes.length) throw new Error('Invalid resume offset');
    for(let offset=begin.received;offset<bytes.length;offset+=128*1024) {
      await call('upload_chunk',{request_id,offset,data:bytes.subarray(offset,Math.min(offset+128*1024,bytes.length)).toString('base64')});
    }
    return await call('upload_commit',{request_id});
  } finally { await handle.close(); }
}
