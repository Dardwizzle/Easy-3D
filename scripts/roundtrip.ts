import {DOMParser} from 'linkedom'
import {importModelFile,exportPartsTo3MF,exportPartsToSTL,exportPartsToOBJ} from '../src/engine/fileIO'
import {getPartWorldBoundingBox as bounds,getPartWorldDimensions as dims,bakePartToWorldGeometry} from '../src/engine/geometryKernel'
import {executeMcpCommand as run} from '../src/engine/mcpBridgeClient'
import {readFileSync} from 'node:fs'
import * as THREE from 'three'
import assert from 'node:assert/strict'
let blob:Blob
Object.assign(globalThis,{DOMParser,document:{createElement:()=>({click(){}}),body:{appendChild(){},removeChild(){}}}})
URL.createObjectURL=b=>{blob=b as Blob;return 'blob:fixture'}
const plate=await importModelFile(new File([readFileSync('Review-Plate.e3d')],'plate.e3d'),0)
assert(plate.type==='project')
const mesh=new THREE.Mesh(bakePartToWorldGeometry(plate.snapshot.parts[0]),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}))
function hits(x:number){return new THREE.Raycaster(new THREE.Vector3(x,20,0),new THREE.Vector3(0,-1,0)).intersectObject(mesh).length}
assert(!hits(0)&&hits(4)>0)
console.log('Through-hole and surrounding solid confirmed')
const box=(widthMm:number,y:number)=>run({type:'add_primitive',kind:'cube',widthMm,heightMm:widthMm,depthMm:widthMm,y,dropToGround:false},[]).nextParts![0]
for(const [ext,exporter] of Object.entries({obj:exportPartsToOBJ,'3mf':exportPartsTo3MF,stl:exportPartsToSTL})){
 await exporter(ext==='stl'?[box(.25,.125)]:[box(10,5),box(.25,12)],'fixture')
 const r=await importModelFile(new File([blob!],'fixture.'+ext),0)
 assert(r.type==='parts')
 const p=r.parts.at(-1)!
 console.log(ext,dims(p)[0],p.position[1])
 if(Math.abs(dims(p)[0]-.25)>.001||Math.abs(p.position[1]-(ext==='stl'?.125:12))>.001) process.exitCode=1
}
