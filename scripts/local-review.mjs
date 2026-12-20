import {readFileSync} from 'node:fs';
import {parse} from 'dotenv';
import {createInterface} from 'node:readline';
const {MCP_AUTH_TOKEN:key}=parse(readFileSync(new URL('../.env',import.meta.url)));
if(!key) throw Error('Missing local token');
const write=obj=>console.log(JSON.stringify(obj));
for await(const line of createInterface({input:process.stdin})){
 const req=JSON.parse(line);
 try{
 const res=await fetch(process.env.REVIEW_TEST==='1'?'http://127.0.0.1:31748/mcp':'http://127.0.0.1:31859/mcp',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream',Authorization:'Bearer '+key},body:line,signal:AbortSignal.timeout(30000)});
 if(!res.ok)throw Error('HTTP '+res.status);
 const body=await res.text();
 if(!body.trim())continue;
 if(res.headers.get('content-type')?.includes('event-stream')){
 for(const s of body.split(/\r?\n/))if(s.startsWith('data:'))write(JSON.parse(s.slice(5)));
 }else write(JSON.parse(body));
 }catch{if(req.id!=null)write({jsonrpc:'2.0',id:req.id,error:{code:-32603,message:'Check the local Easy 3D review server and viewport before retrying.'}})}
}
