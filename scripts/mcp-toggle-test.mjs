import {spawn} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
const env={...process.env,PORT:'31749',NODE_ENV:'production',EASY3D_MCP_ENABLED:'0'};
const child=spawn(process.execPath,['server.ts'],{env,stdio:['ignore','pipe','inherit']});
try {
 await once(child.stdout,'data',{signal:AbortSignal.timeout(10000)});
 const base='http://127.0.0.1:31749';
 const toggle=enabled=>fetch(base+'/api/mcp/enabled',{method:'POST',headers:{'Content-Type':'application/json','X-Requested-With':'Easy3D-Studio'},body:JSON.stringify({enabled})});
 assert.equal((await fetch(base)).status,200);
 assert.equal((await fetch(base+'/mcp')).status,503);
 assert.equal((await toggle(true)).status,200);
 assert.equal((await fetch(base+'/mcp')).status,401);
 assert.equal((await toggle(false)).status,200);
 assert.equal((await fetch(base+'/mcp')).status,503);
 assert.equal((await fetch(base)).status,200);
 console.log('MCP disabled, enabled/auth protected, disabled again; app remains available');
} finally {child.kill()}
