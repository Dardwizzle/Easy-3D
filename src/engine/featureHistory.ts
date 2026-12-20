import * as THREE from 'three';
import type {ScenePart} from '../types/model';
import {performBooleanOperation,getPartWorldDimensions} from './geometryKernel';
import {localResizeFactors} from './dimensionResize';

export function rebuildFeature(part:ScenePart, index:number, dimensions:[number,number,number]):ScenePart {
  const history=part.featureHistory;
  if(!history || !history.operands[index]) throw Error('Feature not found.');
  const operands=history.operands.map(p=>({...p}));
  const operand=operands[index];
  const current=getPartWorldDimensions(operand);
  const factors=localResizeFactors(operand.rotation,dimensions.map((v,i)=>v/current[i]) as [number,number,number]);
  if(!factors) throw Error('Align this feature to an axis before editing individual dimensions.');
  operand.scale=operand.scale.map((v,i)=>v*factors[i]) as [number,number,number];
  const rebuilt=performBooleanOperation(operands,history.operation);
  const offset=new THREE.Vector3(...rebuilt.position)
    .multiply(new THREE.Vector3(...part.scale))
    .applyEuler(new THREE.Euler(...part.rotation,'XYZ'))
    .add(new THREE.Vector3(...part.position));
  return {...part,geometryData:rebuilt.geometryData,featureHistory:rebuilt.featureHistory,position:[offset.x,offset.y,offset.z]};
}
