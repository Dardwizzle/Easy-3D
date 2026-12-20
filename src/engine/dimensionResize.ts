import { Euler, Vector3 } from 'three';
import type { ScenePart } from '../types/model';

/** Map world axes to local scale axes for quarter-turn rotations. */
export function localResizeFactors(rotation: ScenePart['rotation'], world: [number,number,number]): [number,number,number] | null {
  if (world.some(v => !Number.isFinite(v) || v <= 0)) return null;
  if (Math.max(...world) - Math.min(...world) < 1e-9) return [world[0],world[0],world[0]];
  const e = new Euler(...rotation, 'XYZ');
  const axes = [new Vector3(1,0,0),new Vector3(0,1,0),new Vector3(0,0,1)];
  const result: [number,number,number] = [1,1,1];
  const used = new Set<number>();
  for (let local=0;local<3;local++) {
    const v=axes[local].applyEuler(e);
    const components=[Math.abs(v.x),Math.abs(v.y),Math.abs(v.z)];
    const axis=components.indexOf(Math.max(...components));
    if (components[axis] < 1-1e-7 || used.has(axis)) return null;
    used.add(axis);
    result[local]=world[axis];
  }
  return result;
}
