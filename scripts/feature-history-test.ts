import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createPrimitivePart,performBooleanOperation,getPartWorldDimensions,bakePartToWorldGeometry} from '../src/engine/geometryKernel';
import {rebuildFeature} from '../src/engine/featureHistory';
const size=(p:any,d:number[])=>{const cur=getPartWorldDimensions(p);return {...p,scale:p.scale.map((v:number,i:number)=>v*d[i]/cur[i])}};
const base={...size(createPrimitivePart('cube',0),[40,4,24]),position:[0,2,0] as [number,number,number]};
const cutter={...size(createPrimitivePart('cylinder',1),[6,10,6]),position:[0,2,0] as [number,number,number]};
const result=performBooleanOperation([base,cutter],'subtract');
const reopened=JSON.parse(JSON.stringify(result));
const edited=rebuildFeature(reopened,0,[60,4,24]);
const dims=getPartWorldDimensions(edited);
assert(Math.abs(dims[0]-60)<0.01);
assert(Math.abs(dims[1]-4)<0.01);
const hole=getPartWorldDimensions(edited.featureHistory!.operands[1]);
assert(Math.abs(hole[0]-6)<0.01 && Math.abs(hole[2]-6)<0.01);
function hits(x:number) {
 const mesh=new THREE.Mesh(bakePartToWorldGeometry(edited),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));
 mesh.updateMatrixWorld();
 const ray=new THREE.Raycaster(new THREE.Vector3(x,30,0),new THREE.Vector3(0,-1,0));
 return ray.intersectObject(mesh).length;
}
assert.equal(hits(0),0);assert(hits(5)>0);assert(hits(25)>0);
const second=rebuildFeature(JSON.parse(JSON.stringify(edited)),1,[8,10,8]);
assert(Math.abs(getPartWorldDimensions(second.featureHistory!.operands[1])[0]-8)<0.01);
console.log('Saved/reopened plate resized to 60 mm with centered 6 mm hole; cutter edit passed.');
