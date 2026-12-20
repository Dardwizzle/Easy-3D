import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {executeMcpCommand,buildMcpSceneSummary} from '../src/engine/mcpBridgeClient'
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const server=spawn(process.execPath,['server.ts'],{env:{...process.env,PORT:'31748',EASY3D_MCP_ENABLED:'1'},stdio:['ignore','pipe','inherit']})
const client=new Client({name:'review',version:'1'})
let socket:WebSocket|undefined
try{
await once(server.stdout,'data',{signal:AbortSignal.timeout(5000)})
socket=new WebSocket('ws://127.0.0.1:31748/ws/mcp-bridge')
await once(socket,'open',{signal:AbortSignal.timeout(5000)})
let parts:any[]=[]
const plate={name:'Review',presetId:'custom',showGrid:true,showPlate:true,showVolumeBox:false,widthMm:250,heightMm:220,depthMm:210,useBuildVolume:true}
socket.onmessage=({data})=>{
 const m=JSON.parse(data)
 const r=executeMcpCommand(m.payload,parts)
 if(r.nextParts) parts=r.nextParts
 const scene=buildMcpSceneSummary({parts,projectName:'Review',units:'mm',buildPlate:plate,selectedIds:[]})
 console.log(m.payload.type,r.ok,scene.parts.map(p=>p.dimensionsMm))
 socket!.send(JSON.stringify({kind:'mcp:result',requestId:m.requestId,ok:r.ok,message:r.message,data:r.data,scene}))
}
await client.connect(new StdioClientTransport({command:process.execPath,env:{...process.env,REVIEW_TEST:'1'},args:['scripts/local-review.mjs']}))
console.log((await client.listTools()).tools.length,'tools')
async function call(name:string,args:Record<string,unknown>){const r=await client.callTool({name,arguments:args});assert(!r.isError,JSON.stringify(r.content).slice(0,180))}
await call('add_primitive',{kind:'cube',name:'Plate',widthMm:40,heightMm:4,depthMm:24,color:'#ee7815'})
await call('add_primitive',{kind:'cylinder',name:'Hole',widthMm:6,heightMm:10,depthMm:6,y:2})
await call('subtract_parts',{basePartId:'Plate',cutterPartId:'Hole'})
assert.equal(parts.length,1)
assert.equal(parts[0].sourceKind,'csg')
writeFileSync('Review-Plate.e3d',JSON.stringify({projectName:'Review plate',version:1,units:'mm',parts,groups:[]}))
await call('add_primitive',{kind:'cube',name:'Shim',widthMm:0.25,heightMm:0.5,depthMm:1})
assert.equal(parts.length,2)
assert.deepEqual(buildMcpSceneSummary({parts,projectName:'Review',units:'mm',buildPlate:plate,selectedIds:[]}).parts[1].dimensionsMm,[0.25,0.5,1])
}finally{socket?.close();await client.close();server.kill()}
