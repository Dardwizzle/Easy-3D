import {createInterface} from 'node:readline';
import {readFileSync} from 'node:fs';
import {parse} from 'dotenv';
const reviewKey = process.env.REVIEW_TEST === '1'
  ? parse(readFileSync(new URL('../.env',import.meta.url))).MCP_AUTH_TOKEN
  : null;
const write=obj=>console.log(JSON.stringify(obj));
for await(const line of createInterface({input:process.stdin})){
 const req=JSON.parse(line);
 try{
 const base=process.env.REVIEW_TEST==='1'?'http://127.0.0.1:31748':'http://127.0.0.1:31860';
 const status=process.env.REVIEW_TEST==='1'?null:await (await fetch(base+'/api/mcp/status',{signal:AbortSignal.timeout(5000)})).json();
 const key=reviewKey || status?.authToken;
 if(!key || (status && (!status.enabled || status.viewportClientsConnected===0))) throw Error('Desktop MCP bridge is not ready');
 const res=await fetch(base+'/mcp',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream',Authorization:'Bearer '+key},body:line,signal:AbortSignal.timeout(30000)});
 if(!res.ok)throw Error('HTTP '+res.status);
 const body=await res.text();
 if(!body.trim())continue;
 if(res.headers.get('content-type')?.includes('event-stream')){
 for(const s of body.split(/\r?\n/))if(s.startsWith('data:'))write(JSON.parse(s.slice(5)));
 }else write(JSON.parse(body));
 }catch{if(req.id!=null)write({jsonrpc:'2.0',id:req.id,error:{code:-32603,message:'Open Easy 3D Studio and enable its MCP bridge before retrying.'}})}
}
