import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import Module, { type Manifold, type ManifoldToplevel } from 'manifold-3d';

let manifoldModule: ManifoldToplevel | null = null;
let initPromise: Promise<boolean> | null = null;

/**
 * Initializes the manifold-3d WASM CAD kernel once at application startup.
 * After initialization completes, all Boolean calls run synchronously.
 */
export function initManifoldKernel(): Promise<boolean> {
  if (manifoldModule) return Promise.resolve(true);
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      const config =
        typeof window !== 'undefined'
          ? { locateFile: () => '/manifold.wasm' }
          : undefined;
      const mod = await Module(config);
      mod.setup();
      manifoldModule = mod;
      return true;
    } catch (err) {
      console.warn('manifold-3d WASM initialization failed; falling back to three-bvh-csg:', err);
      manifoldModule = null;
      return false;
    }
  })();

  return initPromise;
}

export function isManifoldKernelReady(): boolean {
  return manifoldModule !== null;
}

/**
 * Converts a world-space Three.js BufferGeometry into a guaranteed 2-manifold
 * Manifold object by welding coincident vertices (position-only) and stitching
 * via Manifold's Mesh.merge(). Returns null if the input mesh is not manifold.
 */
function geometryToManifold(
  mod: ManifoldToplevel,
  inputGeo: THREE.BufferGeometry
): Manifold | null {
  const srcPos = inputGeo.getAttribute('position');
  if (!srcPos || srcPos.count < 3) return null;

  // Strip to position-only so BoxGeometry/CylinderGeometry split-normal seams weld cleanly
  const posOnly = new THREE.BufferGeometry();
  const posCopy = new Float32Array(srcPos.count * 3);
  for (let i = 0; i < srcPos.count; i++) {
    posCopy[i * 3] = srcPos.getX(i);
    posCopy[i * 3 + 1] = srcPos.getY(i);
    posCopy[i * 3 + 2] = srcPos.getZ(i);
  }
  posOnly.setAttribute('position', new THREE.BufferAttribute(posCopy, 3));
  if (inputGeo.index) {
    posOnly.setIndex(inputGeo.index.clone());
  }

  const welded = mergeVertices(posOnly, 1e-4);
  posOnly.dispose();

  try {
    const wPos = welded.getAttribute('position');
    const wIdx = welded.getIndex();
    if (!wPos || !wIdx || wIdx.count < 3) return null;

    const vertProperties = new Float32Array(wPos.count * 3);
    for (let i = 0; i < wPos.count; i++) {
      vertProperties[i * 3] = wPos.getX(i);
      vertProperties[i * 3 + 1] = wPos.getY(i);
      vertProperties[i * 3 + 2] = wPos.getZ(i);
    }

    // Filter out any degenerate triangles where two vertex indices match
    const rawTriCount = Math.floor(wIdx.count / 3);
    const cleanTris: number[] = [];
    for (let t = 0; t < rawTriCount; t++) {
      const a = wIdx.getX(t * 3);
      const b = wIdx.getX(t * 3 + 1);
      const c = wIdx.getX(t * 3 + 2);
      if (a !== b && b !== c && c !== a) {
        cleanTris.push(a, b, c);
      }
    }
    if (cleanTris.length < 3) return null;

    const triVerts = new Uint32Array(cleanTris);
    const mesh = new mod.Mesh({ numProp: 3, vertProperties, triVerts });
    const mergedMesh = mesh.merge();
    const m = new mod.Manifold(mergedMesh);
    if (m.isEmpty() || m.numTri() === 0) {
      m.delete();
      return null;
    }
    return m;
  } catch {
    return null;
  } finally {
    welded.dispose();
  }
}

/**
 * Converts a Manifold solid back into a Three.js BufferGeometry.
 * Emits non-indexed triangles using exact Float32 coordinates from vertProperties
 * (so shared edges remain bitwise identical and 100% manifold in STL/3MF) while
 * supporting crisp per-face crease normals in the viewport.
 */
function manifoldToGeometry(manifold: Manifold): THREE.BufferGeometry {
  const out = manifold.getMesh();
  const triCount = out.numTri;
  const numProp = out.numProp;
  const vp = out.vertProperties;
  const tv = out.triVerts;

  const positions = new Float32Array(triCount * 9);
  for (let t = 0; t < triCount; t++) {
    const i0 = tv[t * 3] * numProp;
    const i1 = tv[t * 3 + 1] * numProp;
    const i2 = tv[t * 3 + 2] * numProp;
    const dst = t * 9;
    positions[dst] = vp[i0];
    positions[dst + 1] = vp[i0 + 1];
    positions[dst + 2] = vp[i0 + 2];
    positions[dst + 3] = vp[i1];
    positions[dst + 4] = vp[i1 + 1];
    positions[dst + 5] = vp[i1 + 2];
    positions[dst + 6] = vp[i2];
    positions[dst + 7] = vp[i2 + 1];
    positions[dst + 8] = vp[i2 + 2];
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Executes a mathematically guaranteed 2-manifold Boolean operation
 * (union, subtract, or intersect) on 2 or more world-space BufferGeometries.
 * Returns null if manifold-3d is not initialized or any operand is non-manifold.
 */
export function booleanGeometriesWithManifold(
  geometries: THREE.BufferGeometry[],
  op: 'union' | 'subtract' | 'intersect'
): THREE.BufferGeometry | null {
  const mod = manifoldModule;
  if (!mod || geometries.length < 2) return null;

  const operands: Manifold[] = [];
  let result: Manifold | null = null;

  try {
    for (const geo of geometries) {
      const m = geometryToManifold(mod, geo);
      if (!m) return null;
      operands.push(m);
    }

    if (op === 'union') {
      result = mod.Manifold.union(operands);
    } else if (op === 'subtract') {
      result = mod.Manifold.difference(operands);
    } else {
      result = mod.Manifold.intersection(operands);
    }

    if (!result || result.isEmpty() || result.numTri() === 0) {
      return new THREE.BufferGeometry();
    }

    return manifoldToGeometry(result);
  } catch (err) {
    console.warn(`manifold-3d ${op} failed; falling back to three-bvh-csg:`, err);
    return null;
  } finally {
    if (result) {
      try {
        result.delete();
      } catch {
        // Ignore double-delete
      }
    }
    for (const m of operands) {
      try {
        m.delete();
      } catch {
        // Ignore double-delete
      }
    }
  }
}
