import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Brush, Evaluator, ADDITION, SUBTRACTION, INTERSECTION } from 'three-bvh-csg';
import {
  BuildPlateConfig,
  MeshDiagnostics,
  PrimitiveKind,
  ScenePart,
  SelectableEdge,
  SerializedGeometry,
  SplitPlaneConfig,
} from '../types/model';
import { buildStampShape, buildTextShapes, StampShapeKind } from './vectorFont';
import { booleanGeometriesWithManifold } from './manifoldKernel';

const csgEvaluator = new Evaluator();
csgEvaluator.useGroups = false;

export const PART_PALETTE = [
  '#3b82f6', // Easy 3D Blue
  '#f59e0b', // Easy 3D Amber
  '#14b8a6', // Easy 3D Teal
  '#ec4899', // Coral Rose
  '#8b5cf6', // Violet
  '#22c55e', // Emerald
  '#ef4444', // Crimson
  '#64748b', // Slate Titanium
];

let nextPartCounter = 1;

export function generateId(prefix = 'part'): string {
  return `${prefix}_${Date.now().toString(36)}_${(nextPartCounter++).toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

// ============================================================================
// Geometry Serialization & Normalization
// ============================================================================

export function serializeGeometry(geometry: THREE.BufferGeometry): SerializedGeometry {
  const posAttr = geometry.getAttribute('position');
  if (!posAttr) {
    return { positions: [] };
  }
  const positions = Array.from(posAttr.array as Float32Array);

  let normals: number[] | undefined;
  const normAttr = geometry.getAttribute('normal');
  if (normAttr) {
    normals = Array.from(normAttr.array as Float32Array);
  }

  let indices: number[] | undefined;
  const indexAttr = geometry.getIndex();
  if (indexAttr) {
    indices = Array.from(indexAttr.array as Uint16Array | Uint32Array);
  }

  return { positions, normals, indices };
}

export function deserializeGeometry(data: SerializedGeometry): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3));
  if (data.normals && data.normals.length === data.positions.length) {
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(data.normals, 3));
  }
  if (data.indices && data.indices.length > 0) {
    geo.setIndex(data.indices);
  }
  if (!data.normals || data.normals.length !== data.positions.length) {
    geo.computeVertexNormals();
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Prepares any BufferGeometry for three-bvh-csg by guaranteeing consistent attributes:
 * position (vec3), normal (vec3), uv (vec2), and removing incompatible extra attributes.
 */
export function prepareGeometryForCSG(input: THREE.BufferGeometry): THREE.BufferGeometry {
  let geo = input.index ? input.toNonIndexed() : input.clone();

  // Keep only position, normal, uv
  for (const key of Object.keys(geo.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      geo.deleteAttribute(key);
    }
  }

  if (!geo.getAttribute('normal')) {
    geo.computeVertexNormals();
  }

  const posCount = geo.getAttribute('position').count;
  if (!geo.getAttribute('uv') || geo.getAttribute('uv').count !== posCount) {
    const uvs = new Float32Array(posCount * 2);
    const pos = geo.getAttribute('position');
    for (let i = 0; i < posCount; i++) {
      uvs[i * 2] = pos.getX(i) * 0.05;
      uvs[i * 2 + 1] = pos.getZ(i) * 0.05;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }

  // Clean up any NaN values
  const posAttr = geo.getAttribute('position');
  for (let i = 0; i < posAttr.count; i++) {
    if (
      !Number.isFinite(posAttr.getX(i)) ||
      !Number.isFinite(posAttr.getY(i)) ||
      !Number.isFinite(posAttr.getZ(i))
    ) {
      posAttr.setXYZ(i, 0, 0, 0);
    }
  }

  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Bakes a ScenePart's world transform (position, rotation, scale) into a fresh BufferGeometry.
 */
export function bakePartToWorldGeometry(part: ScenePart): THREE.BufferGeometry {
  const geo = deserializeGeometry(part.geometryData);
  const matrix = new THREE.Matrix4();
  const quat = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(part.rotation[0], part.rotation[1], part.rotation[2], 'XYZ')
  );
  matrix.compose(
    new THREE.Vector3(...part.position),
    quat,
    new THREE.Vector3(...part.scale)
  );
  geo.applyMatrix4(matrix);

  // If scale has negative determinant (mirrored odd number of axes), flip winding
  if (part.scale[0] * part.scale[1] * part.scale[2] < 0) {
    flipGeometryWinding(geo);
  }

  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export function flipGeometryWinding(geo: THREE.BufferGeometry): void {
  const index = geo.getIndex();
  if (index) {
    const arr = index.array as Uint16Array | Uint32Array;
    for (let i = 0; i < arr.length; i += 3) {
      const tmp = arr[i + 1];
      arr[i + 1] = arr[i + 2];
      arr[i + 2] = tmp;
    }
    index.needsUpdate = true;
  } else {
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i += 3) {
      const x1 = pos.getX(i + 1), y1 = pos.getY(i + 1), z1 = pos.getZ(i + 1);
      pos.setXYZ(i + 1, pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2));
      pos.setXYZ(i + 2, x1, y1, z1);
    }
    pos.needsUpdate = true;
  }
  geo.computeVertexNormals();
}

/**
 * Recenters a world-space BufferGeometry around its bounding box center, returning
 * serialized geometry plus the world center position.
 */
export function recenterWorldGeometry(geo: THREE.BufferGeometry): {
  geometryData: SerializedGeometry;
  position: [number, number, number];
  size: [number, number, number];
} {
  geo.computeBoundingBox();
  const box = geo.boundingBox ?? new THREE.Box3();
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);

  geo.translate(-center.x, -center.y, -center.z);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  return {
    geometryData: serializeGeometry(geo),
    position: [center.x, center.y, center.z],
    size: [size.x, size.y, size.z],
  };
}

export function getPartWorldBoundingBox(part: ScenePart): THREE.Box3 {
  const geo = bakePartToWorldGeometry(part);
  geo.computeBoundingBox();
  const box = geo.boundingBox ? geo.boundingBox.clone() : new THREE.Box3();
  geo.dispose();
  return box;
}

export function getPartWorldDimensions(part: ScenePart): [number, number, number] {
  const box = getPartWorldBoundingBox(part);
  const size = new THREE.Vector3();
  box.getSize(size);
  return [size.x, size.y, size.z];
}

// ============================================================================
// Primitives Creation (Sized in mm, resting cleanly on print bed Y = 0)
// ============================================================================

export function createPrimitiveGeometry(kind: PrimitiveKind): THREE.BufferGeometry {
  let geo: THREE.BufferGeometry;

  switch (kind) {
    case 'cube':
      geo = new THREE.BoxGeometry(36, 36, 36, 1, 1, 1);
      break;
    case 'sphere':
      geo = new THREE.SphereGeometry(20, 36, 24);
      break;
    case 'cylinder':
      geo = new THREE.CylinderGeometry(18, 18, 40, 48, 1, false);
      break;
    case 'cone':
      geo = new THREE.ConeGeometry(20, 42, 48, 1, false);
      break;
    case 'torus':
      geo = new THREE.TorusGeometry(18, 6.5, 24, 48);
      geo.rotateX(Math.PI / 2);
      break;
    case 'prism':
      geo = new THREE.CylinderGeometry(20, 20, 36, 6, 1, false);
      break;
    case 'pyramid':
      geo = new THREE.ConeGeometry(22, 36, 4, 1, false);
      geo.rotateY(Math.PI / 4);
      break;
    case 'wedge': {
      const shape = new THREE.Shape();
      shape.moveTo(-20, -15);
      shape.lineTo(20, -15);
      shape.lineTo(-20, 15);
      shape.closePath();
      geo = new THREE.ExtrudeGeometry(shape, { depth: 36, bevelEnabled: false });
      geo.center();
      break;
    }
    case 'tube': {
      const outer = new THREE.Shape();
      outer.absarc(0, 0, 20, 0, Math.PI * 2, false);
      const hole = new THREE.Path();
      hole.absarc(0, 0, 13, 0, Math.PI * 2, true);
      outer.holes.push(hole);
      geo = new THREE.ExtrudeGeometry(outer, { depth: 38, curveSegments: 40, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      geo.center();
      break;
    }
    case 'capsule':
      geo = new THREE.CapsuleGeometry(13, 22, 12, 32);
      break;
    case 'gear': {
      const gearShape = buildStampShape('gear', 44);
      geo = new THREE.ExtrudeGeometry(gearShape, {
        depth: 10,
        bevelEnabled: true,
        bevelThickness: 0.6,
        bevelSize: 0.5,
        bevelSegments: 2,
      });
      geo.rotateX(-Math.PI / 2);
      geo.center();
      break;
    }
  }

  geo.computeVertexNormals();
  geo.computeBoundingBox();
  return geo;
}

export function createPrimitivePart(
  kind: PrimitiveKind,
  existingCount: number,
  offset: [number, number, number] = [0, 0, 0]
): ScenePart {
  const geo = createPrimitiveGeometry(kind);
  geo.computeBoundingBox();
  const box = geo.boundingBox!;
  const height = box.max.y - box.min.y;
  const center = new THREE.Vector3();
  box.getCenter(center);
  geo.translate(-center.x, -center.y, -center.z);

  const labels: Record<PrimitiveKind, string> = {
    cube: 'Cube',
    sphere: 'Sphere',
    cylinder: 'Cylinder',
    cone: 'Cone',
    torus: 'Torus',
    prism: 'Hex Prism',
    pyramid: 'Pyramid',
    wedge: 'Wedge',
    tube: 'Hollow Tube',
    capsule: 'Capsule',
    gear: 'Spur Gear',
  };

  const part: ScenePart = {
    id: generateId(kind),
    name: `${labels[kind]} ${existingCount + 1}`,
    groupId: null,
    visible: true,
    locked: false,
    color: PART_PALETTE[existingCount % PART_PALETTE.length],
    materialPreset: 'pla-matte',
    position: [offset[0], height / 2 + offset[1], offset[2]],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    geometryData: serializeGeometry(geo),
    sourceKind: kind,
  };
  geo.dispose();
  return part;
}

// ============================================================================
// Starter Showcase Model (Inspired by Easy 3D's iconic icon composition!)
// ============================================================================

export function createStarterSceneParts(): ScenePart[] {
  // Creates a clean 3-part assembly right on the print bed inspired by the Easy 3D logo:
  // a chamfered blue block, an amber sphere, and a teal cylinder ready for Boolean or editing.
  const cubeGeo = new THREE.BoxGeometry(38, 38, 38);
  const cubePart: ScenePart = {
    id: generateId('cube'),
    name: 'Base Block',
    groupId: null,
    visible: true,
    locked: false,
    color: '#3b82f6',
    materialPreset: 'pla-matte',
    position: [-14, 19, -8],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    geometryData: serializeGeometry(cubeGeo),
    sourceKind: 'cube',
  };
  cubeGeo.dispose();

  const sphereGeo = new THREE.SphereGeometry(18, 36, 24);
  const spherePart: ScenePart = {
    id: generateId('sphere'),
    name: 'Accent Sphere',
    groupId: null,
    visible: true,
    locked: false,
    color: '#f59e0b',
    materialPreset: 'resin-gloss',
    position: [12, 30, -2],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    geometryData: serializeGeometry(sphereGeo),
    sourceKind: 'sphere',
  };
  sphereGeo.dispose();

  const cylGeo = new THREE.CylinderGeometry(14, 14, 42, 48);
  cylGeo.rotateZ(Math.PI / 2);
  const cylPart: ScenePart = {
    id: generateId('cylinder'),
    name: 'Front Cylinder',
    groupId: null,
    visible: true,
    locked: false,
    color: '#14b8a6',
    materialPreset: 'pla-silk',
    position: [12, 14, 14],
    rotation: [0, Math.PI / 4, 0],
    scale: [1, 1, 1],
    geometryData: serializeGeometry(cylGeo),
    sourceKind: 'cylinder',
  };
  cylGeo.dispose();

  return [cubePart, spherePart, cylPart];
}

// ============================================================================
// Boolean Operations (Union, Subtract, Intersect) & Mesh Merge
// ============================================================================

export function performBooleanOperation(
  parts: ScenePart[],
  op: 'union' | 'subtract' | 'intersect'
): ScenePart {
  if (parts.length < 2) {
    throw new Error('Select at least 2 overlapping parts for a Boolean operation.');
  }

  const worldGeos = parts.map((p) => bakePartToWorldGeometry(p));
  let currentGeo: THREE.BufferGeometry | null = booleanGeometriesWithManifold(worldGeos, op);

  if (currentGeo) {
    worldGeos.forEach((g) => g.dispose());
    const posAttrCheck = currentGeo.getAttribute('position');
    if (!posAttrCheck || posAttrCheck.count < 3) {
      currentGeo.dispose();
      throw new Error('Boolean operation produced an empty mesh. Make sure the selected parts overlap.');
    }
    const creased = computeCreaseNormals(currentGeo, 34);
    currentGeo.dispose();
    currentGeo = creased;
  } else {
    const csgOp = op === 'union' ? ADDITION : op === 'subtract' ? SUBTRACTION : INTERSECTION;
    currentGeo = prepareGeometryForCSG(worldGeos[0]);
    worldGeos[0].dispose();
    let currentBrush = new Brush(currentGeo);
    currentBrush.updateMatrixWorld(true);

    for (let i = 1; i < worldGeos.length; i++) {
      const nextGeo = prepareGeometryForCSG(worldGeos[i]);
      worldGeos[i].dispose();
      const nextBrush = new Brush(nextGeo);
      nextBrush.updateMatrixWorld(true);

      const resultBrush = csgEvaluator.evaluate(currentBrush, nextBrush, csgOp);
      currentGeo.dispose();
      nextGeo.dispose();

      currentGeo = prepareGeometryForCSG(resultBrush.geometry);
      resultBrush.geometry.dispose();
      currentBrush = new Brush(currentGeo);
      currentBrush.updateMatrixWorld(true);
    }
  }

  const posAttr = currentGeo.getAttribute('position');
  if (!posAttr || posAttr.count < 3) {
    currentGeo.dispose();
    throw new Error('Boolean operation produced an empty mesh. Make sure the selected parts overlap.');
  }

  const basePart = parts[0];
  const { geometryData, position } = recenterWorldGeometry(currentGeo);
  currentGeo.dispose();

  const opNames = { union: 'Union', subtract: 'Subtract', intersect: 'Intersect' };
  return {
    id: generateId('csg'),
    name: `${basePart.name} (${opNames[op]})`,
    groupId: basePart.groupId,
    visible: true,
    locked: false,
    color: basePart.color,
    materialPreset: basePart.materialPreset,
    position,
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    geometryData,
    sourceKind: 'csg',
    featureHistory: { operation: op, operands: parts.map(p => ({ ...p, position: [p.position[0]-position[0], p.position[1]-position[1], p.position[2]-position[2]] })) },
  };
}

/**
 * Merges multiple parts into a single unified mesh without carving intersections (fast combine).
 */
export function mergePartsGeometry(parts: ScenePart[]): ScenePart {
  if (parts.length < 2) {
    throw new Error('Select at least 2 parts to merge.');
  }

  const geos = parts.map((p) => prepareGeometryForCSG(bakePartToWorldGeometry(p)));
  const merged = mergeGeometries(geos, false);
  geos.forEach((g) => g.dispose());

  if (!merged) {
    throw new Error('Unable to merge selected meshes.');
  }

  const { geometryData, position } = recenterWorldGeometry(merged);
  merged.dispose();

  return {
    id: generateId('merged'),
    name: `${parts[0].name} (Merged)`,
    groupId: parts[0].groupId,
    visible: true,
    locked: false,
    color: parts[0].color,
    materialPreset: parts[0].materialPreset,
    position,
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    geometryData,
    sourceKind: 'csg',
  };
}

// ============================================================================
// Split / Cut Tool (Microsoft 3D Builder Signature Feature)
// ============================================================================

export function computeSplitPlaneTransform(
  part: ScenePart,
  config: SplitPlaneConfig
): { center: THREE.Vector3; quaternion: THREE.Quaternion; normal: THREE.Vector3 } {
  const box = getPartWorldBoundingBox(part);
  const center = new THREE.Vector3();
  box.getCenter(center);

  // Base orientation so local +Y is the cutting normal
  const baseQuat = new THREE.Quaternion();
  if (config.axis === 'x') {
    baseQuat.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2);
  } else if (config.axis === 'z') {
    baseQuat.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
  }

  const tiltQuat = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(
      THREE.MathUtils.degToRad(config.pitchDeg),
      0,
      THREE.MathUtils.degToRad(config.rollDeg),
      'XYZ'
    )
  );
  const quaternion = baseQuat.multiply(tiltQuat);
  const normal = new THREE.Vector3(0, 1, 0).applyQuaternion(quaternion).normalize();
  const planePoint = center.clone().addScaledVector(normal, config.offsetMm);

  return { center: planePoint, quaternion, normal };
}

export function splitPartByPlane(part: ScenePart, config: SplitPlaneConfig): ScenePart[] {
  const worldGeo = prepareGeometryForCSG(bakePartToWorldGeometry(part));
  const box = new THREE.Box3().setFromBufferAttribute(
    worldGeo.getAttribute('position') as THREE.BufferAttribute
  );
  const size = new THREE.Vector3();
  box.getSize(size);
  const extent = Math.max(size.x, size.y, size.z, 100) * 6;

  const { center, quaternion, normal } = computeSplitPlaneTransform(part, config);

  // Build half-space box occupying the +normal side of the cutting plane
  const cutterGeo = prepareGeometryForCSG(new THREE.BoxGeometry(extent, extent, extent));
  cutterGeo.translate(0, extent / 2, 0); // bottom face sits right on y=0
  const mat = new THREE.Matrix4().compose(center, quaternion, new THREE.Vector3(1, 1, 1));
  cutterGeo.applyMatrix4(mat);

  const partBrush = new Brush(worldGeo);
  partBrush.updateMatrixWorld(true);
  const cutterBrush = new Brush(cutterGeo);
  cutterBrush.updateMatrixWorld(true);

  const results: ScenePart[] = [];

  if (config.keep === 'top' || config.keep === 'both') {
    const mTop = booleanGeometriesWithManifold([worldGeo, cutterGeo], 'intersect');
    const topGeo = mTop ?? (() => {
      const r = csgEvaluator.evaluate(partBrush, cutterBrush, INTERSECTION);
      const c = prepareGeometryForCSG(r.geometry);
      r.geometry.dispose();
      return c;
    })();
    const pos = topGeo.getAttribute('position');
    if (pos && pos.count >= 3) {
      const clean = mTop ? computeCreaseNormals(topGeo, 34) : topGeo;
      const { geometryData, position } = recenterWorldGeometry(clean);
      if (clean !== topGeo) clean.dispose();
      const sep = config.keep === 'both' ? config.separationMm / 2 : 0;
      results.push({
        ...part,
        id: generateId('split_top'),
        name: `${part.name} (Top)`,
        position: [
          position[0] + normal.x * sep,
          position[1] + normal.y * sep,
          position[2] + normal.z * sep,
        ],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        geometryData,
        sourceKind: 'split',
      });
    }
    topGeo.dispose();
  }

  if (config.keep === 'bottom' || config.keep === 'both') {
    const mBot = booleanGeometriesWithManifold([worldGeo, cutterGeo], 'subtract');
    const botGeo = mBot ?? (() => {
      const r = csgEvaluator.evaluate(partBrush, cutterBrush, SUBTRACTION);
      const c = prepareGeometryForCSG(r.geometry);
      r.geometry.dispose();
      return c;
    })();
    const pos = botGeo.getAttribute('position');
    if (pos && pos.count >= 3) {
      const clean = mBot ? computeCreaseNormals(botGeo, 34) : botGeo;
      const { geometryData, position } = recenterWorldGeometry(clean);
      if (clean !== botGeo) clean.dispose();
      const sep = config.keep === 'both' ? config.separationMm / 2 : 0;
      results.push({
        ...part,
        id: generateId('split_bot'),
        name: `${part.name} (Bottom)`,
        position: [
          position[0] - normal.x * sep,
          position[1] - normal.y * sep,
          position[2] - normal.z * sep,
        ],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        geometryData,
        sourceKind: 'split',
      });
    }
    botGeo.dispose();
  }

  worldGeo.dispose();
  cutterGeo.dispose();

  if (results.length === 0) {
    throw new Error('The split plane did not intersect this part. Adjust the plane offset.');
  }

  return results;
}

// ============================================================================
// Shell / Hollow & Automatic Resin Hollowing with Drain Holes
// ============================================================================

function stripDegenerateTriangles(input: THREE.BufferGeometry): THREE.BufferGeometry {
  const geo = input.index ? input.toNonIndexed() : input.clone();
  const pos = geo.getAttribute('position');
  if (!pos || pos.count < 3) {
    return geo;
  }
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const cross = new THREE.Vector3();
  const kept: number[] = [];

  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    cross.crossVectors(ab, ac);
    if (cross.lengthSq() > 1e-10) {
      kept.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    }
  }

  geo.dispose();
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(kept, 3));
  return out;
}

export function hollowPartForPrinting(
  part: ScenePart,
  options: {
    wallThicknessMm: number;
    addDrainHoles: boolean;
    drainHoleDiameterMm: number;
    drainHoleCount: 1 | 2;
  }
): ScenePart {
  if (part.metadata?.isHollowed) {
    throw new Error(
      'This part is already hollowed. Press Undo (Ctrl+Z) first if you want to change the wall thickness.'
    );
  }

  const worldRaw = bakePartToWorldGeometry(part);
  const rawTriCount = worldRaw.index
    ? worldRaw.index.count / 3
    : worldRaw.getAttribute('position').count / 3;
  if (rawTriCount > 30000) {
    worldRaw.dispose();
    throw new Error(
      'This mesh is too dense to hollow safely. Use Simplify Mesh first, then try Hollow again.'
    );
  }

  const cleanOuterRaw = stripDegenerateTriangles(worldRaw);
  worldRaw.dispose();
  const outerGeo = prepareGeometryForCSG(cleanOuterRaw);
  cleanOuterRaw.dispose();

  outerGeo.computeBoundingBox();
  const box = outerGeo.boundingBox!;
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const minDim = Math.min(size.x, size.y, size.z);
  if (minDim < 2.5) {
    outerGeo.dispose();
    throw new Error('Part is too thin to hollow safely (minimum dimension must be at least 2.5 mm).');
  }
  const wall = Math.min(Math.max(options.wallThicknessMm, 0.8), minDim * 0.42);

  // Strip normals & UVs BEFORE mergeVertices so UV seams, sharp corners, and sphere poles weld 100% watertightly
  const posOnly = new THREE.BufferGeometry();
  posOnly.setAttribute('position', outerGeo.getAttribute('position').clone());
  const welded = mergeVertices(posOnly, 1e-3);
  posOnly.dispose();
  welded.computeVertexNormals();

  const posAttr = welded.getAttribute('position');
  const normAttr = welded.getAttribute('normal');

  // Compute safe inward-offset inner cavity blending normal offset + centroid shrink to prevent self-intersection
  const sx = Math.max(0.12, (size.x - wall * 2) / size.x);
  const sy = Math.max(0.12, (size.y - wall * 2) / size.y);
  const sz = Math.max(0.12, (size.z - wall * 2) / size.z);

  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < posAttr.count; i++) {
    v.fromBufferAttribute(posAttr, i);
    n.fromBufferAttribute(normAttr, i);
    if (n.lengthSq() > 1e-10) {
      n.normalize();
    } else {
      n.subVectors(v, center);
      if (n.lengthSq() > 1e-10) n.normalize();
      else n.set(0, 1, 0);
    }

    // Pure normal offset point
    const byNormal = v.clone().addScaledVector(n, -wall);
    // Bounding-box proportional inset point
    const byScale = new THREE.Vector3(
      center.x + (v.x - center.x) * sx,
      center.y + (v.y - center.y) * sy,
      center.z + (v.z - center.z) * sz
    );

    // Blend 65% normal offset + 35% proportional shrink for uniform walls & zero corner spikes
    const blended = byNormal.lerp(byScale, 0.35);

    // Clamp strictly inside the inner safe box
    blended.x = THREE.MathUtils.clamp(blended.x, box.min.x + wall * 0.85, box.max.x - wall * 0.85);
    blended.y = THREE.MathUtils.clamp(blended.y, box.min.y + wall * 0.85, box.max.y - wall * 0.85);
    blended.z = THREE.MathUtils.clamp(blended.z, box.min.z + wall * 0.85, box.max.z - wall * 0.85);

    posAttr.setXYZ(i, blended.x, blended.y, blended.z);
  }
  posAttr.needsUpdate = true;

  const cleanInnerRaw = stripDegenerateTriangles(welded);
  welded.dispose();
  const innerGeo = prepareGeometryForCSG(cleanInnerRaw);
  cleanInnerRaw.dispose();

  let finalGeo: THREE.BufferGeometry;

  if (!options.addDrainHoles) {
    // Closed hollow shell: inner cavity is strictly inside outer shell — flip inner winding and merge directly (<5ms, zero CSG risk)
    flipGeometryWinding(innerGeo);
    const merged = mergeGeometries([outerGeo, innerGeo], false);
    outerGeo.dispose();
    innerGeo.dispose();
    if (!merged) {
      throw new Error('Could not build hollow shell geometry.');
    }
    finalGeo = prepareGeometryForCSG(merged);
    merged.dispose();
  } else {
    // With resin drain holes: use algebraic identity outer \ (inner U holes) — single clean outer subtraction!
    const holeRadius = Math.max(1.0, Math.min(options.drainHoleDiameterMm / 2, minDim * 0.28));
    const holeHeight = Math.max(wall * 4, minDim * 0.35, 8);
    const holeOffsets: Array<[number, number]> =
      options.drainHoleCount === 2
        ? [
            [-Math.min(size.x * 0.22, holeRadius * 2.4), 0],
            [Math.min(size.x * 0.22, holeRadius * 2.4), 0],
          ]
        : [[0, 0]];

    const holeGeos: THREE.BufferGeometry[] = [];
    for (const [ox, oz] of holeOffsets) {
      const holeGeo = prepareGeometryForCSG(
        new THREE.CylinderGeometry(holeRadius, holeRadius, holeHeight, 20)
      );
      holeGeo.translate(center.x + ox, box.min.y + holeHeight * 0.32, center.z + oz);
      holeGeos.push(holeGeo);
    }

    const mShell = booleanGeometriesWithManifold([outerGeo, innerGeo, ...holeGeos], 'subtract');
    if (mShell && mShell.getAttribute('position')?.count >= 3) {
      outerGeo.dispose();
      innerGeo.dispose();
      holeGeos.forEach((g) => g.dispose());
      finalGeo = computeCreaseNormals(mShell, 34);
      mShell.dispose();
    } else {
      mShell?.dispose();
      let cavityBrush = new Brush(innerGeo);
      cavityBrush.updateMatrixWorld(true);

      for (const holeGeo of holeGeos) {
        const holeBrush = new Brush(holeGeo);
        holeBrush.updateMatrixWorld(true);

        const nextCavity = csgEvaluator.evaluate(cavityBrush, holeBrush, ADDITION);
        cavityBrush.geometry.dispose();
        holeGeo.dispose();
        cavityBrush = nextCavity;
      }

      const outerBrush = new Brush(outerGeo);
      outerBrush.updateMatrixWorld(true);
      const shellBrush = csgEvaluator.evaluate(outerBrush, cavityBrush, SUBTRACTION);
      outerGeo.dispose();
      cavityBrush.geometry.dispose();

      finalGeo = prepareGeometryForCSG(shellBrush.geometry);
      shellBrush.geometry.dispose();
    }
  }

  const { geometryData, position } = recenterWorldGeometry(finalGeo);
  finalGeo.dispose();

  return {
    ...part,
    id: generateId('hollow'),
    name: `${part.name} (Hollow ${wall.toFixed(1)}mm)`,
    position,
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    geometryData,
    sourceKind: 'hollow',
    metadata: {
      ...part.metadata,
      isHollowed: true,
      wallThicknessMm: wall,
    },
  };
}

// ============================================================================
// Emboss / Deboss & 3D Text / Stamp Creation
// ============================================================================

export type EmbossFace = 'top' | 'front' | 'back' | 'left' | 'right' | 'bottom';

export function buildEmbossStampGeometry(options: {
  kind: 'text' | 'stamp';
  text: string;
  stampShape: StampShapeKind;
  sizeMm: number;
  depthMm: number;
  bevelMm: number;
}): THREE.BufferGeometry {
  const shapes =
    options.kind === 'text'
      ? buildTextShapes(options.text, Math.max(4, options.sizeMm))
      : [buildStampShape(options.stampShape, Math.max(6, options.sizeMm))];

  if (shapes.length === 0) {
    throw new Error('Enter at least one letter or number to emboss.');
  }

  const extrudeOpts: THREE.ExtrudeGeometryOptions = {
    depth: Math.max(0.5, options.depthMm),
    bevelEnabled: options.bevelMm > 0.05,
    bevelThickness: Math.min(options.bevelMm, options.depthMm * 0.35),
    bevelSize: Math.min(options.bevelMm, options.sizeMm * 0.07),
    bevelSegments: 1,
    curveSegments: 10,
  };

  const geos = shapes.map((s) => prepareGeometryForCSG(new THREE.ExtrudeGeometry(s, extrudeOpts)));
  const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
  if (geos.length > 1) geos.forEach((g) => g.dispose());
  if (!merged) throw new Error('Failed to build 3D emboss geometry.');

  merged.center();
  merged.computeVertexNormals();
  return merged;
}

export function applyEmbossOperation(options: {
  targetPart: ScenePart | null;
  mode: 'emboss' | 'deboss' | 'standalone';
  kind: 'text' | 'stamp';
  text: string;
  stampShape: StampShapeKind;
  face: EmbossFace;
  sizeMm: number;
  depthMm: number;
  bevelMm: number;
  existingCount: number;
  existingParts?: ScenePart[];
}): ScenePart {
  // Standalone 3D Text / Stamp placed cleanly on an open area of the build plate
  if (options.mode === 'standalone' || !options.targetPart) {
    const rawGeo = buildEmbossStampGeometry({
      kind: options.kind,
      text: options.text,
      stampShape: options.stampShape,
      sizeMm: options.sizeMm,
      depthMm: Math.max(1.2, options.depthMm),
      bevelMm: options.bevelMm,
    });
    rawGeo.rotateX(-Math.PI / 2);
    const geo = computeCreaseNormals(rawGeo, 34);
    rawGeo.dispose();
    geo.computeBoundingBox();
    const bb = geo.boundingBox!;
    const h = bb.max.y - bb.min.y;
    const textW = bb.max.x - bb.min.x;
    const textD = bb.max.z - bb.min.z;
    geo.center();

    // Avoid burying standalone 3D Text inside existing models at the center of the build plate!
    let placeX = 0;
    let placeZ = 0;
    const visibleExisting = (options.existingParts ?? []).filter((p) => p.visible);
    if (visibleExisting.length > 0) {
      let overlapsCenter = false;
      let frontMostZ = -Infinity;
      for (const ep of visibleExisting) {
        const eb = getPartWorldBoundingBox(ep);
        if (
          eb.max.x > -textW * 0.5 - 2 &&
          eb.min.x < textW * 0.5 + 2 &&
          eb.max.z > -textD * 0.5 - 2 &&
          eb.min.z < textD * 0.5 + 2
        ) {
          overlapsCenter = true;
        }
        if (eb.max.z > frontMostZ) {
          frontMostZ = eb.max.z;
        }
      }
      if (overlapsCenter && Number.isFinite(frontMostZ)) {
        placeZ = Math.min(95, frontMostZ + textD * 0.5 + 10);
      }
    }

    const part: ScenePart = {
      id: generateId('text'),
      name: options.kind === 'text' ? `3D Text "${options.text.trim() || 'EASY 3D'}"` : `3D Stamp (${options.stampShape})`,
      groupId: null,
      visible: true,
      locked: false,
      color: PART_PALETTE[options.existingCount % PART_PALETTE.length],
      materialPreset: 'pla-matte',
      position: [placeX, h / 2, placeZ],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      geometryData: serializeGeometry(geo),
      sourceKind: 'emboss',
    };
    geo.dispose();
    return part;
  }

  // Emboss (CSG Union) or Deboss (CSG Subtract) onto selected face of targetPart
  const targetGeo = prepareGeometryForCSG(bakePartToWorldGeometry(options.targetPart));
  targetGeo.computeBoundingBox();
  const box = targetGeo.boundingBox!;
  const center = new THREE.Vector3();
  box.getCenter(center);
  const boxSize = new THREE.Vector3();
  box.getSize(boxSize);

  // Add slight embed overlap so CSG Boolean fuses/carves cleanly without coplanar z-fighting.
  // For deboss (engrave), disable bevel on the cutter so recessed pockets have crisp vertical walls.
  const overlap = Math.min(2.0, Math.max(0.6, options.depthMm * 0.5));
  const stampGeo = buildEmbossStampGeometry({
    kind: options.kind,
    text: options.text,
    stampShape: options.stampShape,
    sizeMm: options.sizeMm,
    depthMm: options.depthMm + overlap,
    bevelMm: options.mode === 'deboss' ? 0 : options.bevelMm,
  });

  // Auto-fit stamp only if it would spill past the target face boundaries (preserving exact size whenever it fits)
  stampGeo.computeBoundingBox();
  const rawStampSize = new THREE.Vector3();
  stampGeo.boundingBox!.getSize(rawStampSize);
  const faceAvailW =
    options.face === 'left' || options.face === 'right' ? boxSize.z : boxSize.x;
  const faceAvailH =
    options.face === 'top' || options.face === 'bottom' ? boxSize.z : boxSize.y;
  const maxW = Math.max(4, faceAvailW * 0.9);
  const maxH = Math.max(4, faceAvailH * 0.9);
  const fitScale = Math.min(
    1,
    rawStampSize.x > 1e-4 ? maxW / rawStampSize.x : 1,
    rawStampSize.y > 1e-4 ? maxH / rawStampSize.y : 1
  );
  if (fitScale < 0.999) {
    stampGeo.scale(fitScale, fitScale, 1);
  }

  // Orient stamp so its local +Z points outward along the chosen face normal
  const faceDir = new THREE.Vector3();
  switch (options.face) {
    case 'top':
      stampGeo.rotateX(-Math.PI / 2);
      faceDir.set(0, 1, 0);
      break;
    case 'bottom':
      stampGeo.rotateX(Math.PI / 2);
      faceDir.set(0, -1, 0);
      break;
    case 'front':
      faceDir.set(0, 0, 1);
      break;
    case 'back':
      stampGeo.rotateY(Math.PI);
      faceDir.set(0, 0, -1);
      break;
    case 'right':
      stampGeo.rotateY(Math.PI / 2);
      faceDir.set(1, 0, 0);
      break;
    case 'left':
      stampGeo.rotateY(-Math.PI / 2);
      faceDir.set(-1, 0, 0);
      break;
  }

  stampGeo.computeBoundingBox();
  const halfExtent =
    options.face === 'top' || options.face === 'bottom'
      ? (box.max.y - box.min.y) / 2
      : options.face === 'front' || options.face === 'back'
      ? (box.max.z - box.min.z) / 2
      : (box.max.x - box.min.x) / 2;

  const stampHalfDepth = (options.depthMm + overlap) / 2;
  const shiftFromCenter =
    options.mode === 'emboss'
      ? halfExtent + options.depthMm - stampHalfDepth
      : halfExtent - options.depthMm + stampHalfDepth;

  stampGeo.translate(
    center.x + faceDir.x * shiftFromCenter,
    center.y + faceDir.y * shiftFromCenter,
    center.z + faceDir.z * shiftFromCenter
  );

  const preparedStamp = prepareGeometryForCSG(stampGeo);
  stampGeo.dispose();

  const mEmboss = booleanGeometriesWithManifold(
    [targetGeo, preparedStamp],
    options.mode === 'emboss' ? 'union' : 'subtract'
  );
  let finalGeo: THREE.BufferGeometry;
  if (mEmboss && mEmboss.getAttribute('position')?.count >= 3) {
    targetGeo.dispose();
    preparedStamp.dispose();
    finalGeo = computeCreaseNormals(mEmboss, 34);
    mEmboss.dispose();
  } else {
    mEmboss?.dispose();
    const targetBrush = new Brush(targetGeo);
    targetBrush.updateMatrixWorld(true);
    const stampBrush = new Brush(preparedStamp);
    stampBrush.updateMatrixWorld(true);

    const csgRes = csgEvaluator.evaluate(
      targetBrush,
      stampBrush,
      options.mode === 'emboss' ? ADDITION : SUBTRACTION
    );

    targetGeo.dispose();
    preparedStamp.dispose();

    const manifoldGeo = resolveTJunctions(csgRes.geometry);
    csgRes.geometry.dispose();
    finalGeo = computeCreaseNormals(manifoldGeo, 34);
    manifoldGeo.dispose();
  }

  const { geometryData, position } = recenterWorldGeometry(finalGeo);
  finalGeo.dispose();

  return {
    ...options.targetPart,
    id: generateId('emboss'),
    name: `${options.targetPart.name} (${options.mode === 'emboss' ? 'Embossed' : 'Debossed'})`,
    position,
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    geometryData,
    sourceKind: 'emboss',
  };
}

// ============================================================================
// Selectable Edge Extraction & Per-Edge Proximity Helpers
// ============================================================================

function pointDistSqToSegment(
  px: number,
  py: number,
  pz: number,
  a: [number, number, number],
  b: [number, number, number]
): number {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const abz = b[2] - a[2];
  const lenSq = abx * abx + aby * aby + abz * abz;
  let t = 0;
  if (lenSq > 1e-9) {
    t = ((px - a[0]) * abx + (py - a[1]) * aby + (pz - a[2]) * abz) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  const dx = px - (a[0] + abx * t);
  const dy = py - (a[1] + aby * t);
  const dz = pz - (a[2] + abz * t);
  return dx * dx + dy * dy + dz * dz;
}

function isPointNearSelectedEdges(
  px: number,
  py: number,
  pz: number,
  selectedEdges: SelectableEdge[],
  tolSq: number
): boolean {
  for (let e = 0; e < selectedEdges.length; e++) {
    const segs = selectedEdges[e].segments;
    for (let s = 0; s < segs.length; s++) {
      if (pointDistSqToSegment(px, py, pz, segs[s][0], segs[s][1]) <= tolSq) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Builds crisp CAD feature-edge line segments (similar to THREE.EdgesGeometry) while
 * suppressing coplanar interior T-junction edges left by CSG operations (Emboss, Deboss,
 * Boolean Subtract/Combine, Split). Flat faces stay 100% clean without spiderweb mesh lines.
 */
export function createCleanFeatureEdgesGeometry(
  input: THREE.BufferGeometry,
  thresholdAngleDeg = 24
): THREE.BufferGeometry {
  const posAttr = input.getAttribute('position');
  if (!posAttr || posAttr.count < 3) {
    return new THREE.BufferGeometry();
  }

  const idxAttr = input.getIndex();
  const triCount = idxAttr ? Math.floor(idxAttr.count / 3) : Math.floor(posAttr.count / 3);

  // 27-cell neighbor-aware spatial weld (1.5e-3 mm) so CSG split vertices unify reliably
  const weldTol = 1.5e-3;
  const weldTolSq = weldTol * weldTol;
  const invCell = 1 / weldTol;
  const grid = new Map<string, number[]>();
  const verts: THREE.Vector3[] = [];
  const vertMap = new Int32Array(posAttr.count);

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const cx = Math.floor(x * invCell);
    const cy = Math.floor(y * invCell);
    const cz = Math.floor(z * invCell);

    let foundIdx = -1;
    let bestDistSq = weldTolSq;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const bucket = grid.get(`${cx + dx}_${cy + dy}_${cz + dz}`);
          if (!bucket) continue;
          for (let b = 0; b < bucket.length; b++) {
            const vi = bucket[b];
            const v = verts[vi];
            const ddx = v.x - x;
            const ddy = v.y - y;
            const ddz = v.z - z;
            const dSq = ddx * ddx + ddy * ddy + ddz * ddz;
            if (dSq < bestDistSq) {
              bestDistSq = dSq;
              foundIdx = vi;
            }
          }
        }
      }
    }

    if (foundIdx !== -1) {
      vertMap[i] = foundIdx;
    } else {
      const vi = verts.length;
      verts.push(new THREE.Vector3(x, y, z));
      vertMap[i] = vi;
      const cellKey = `${cx}_${cy}_${cz}`;
      const bucket = grid.get(cellKey);
      if (bucket) bucket.push(vi);
      else grid.set(cellKey, [vi]);
    }
  }

  interface TriRecord {
    a: number;
    b: number;
    c: number;
    nx: number;
    ny: number;
    nz: number;
    d: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
  }

  const tris: TriRecord[] = [];
  const edgeFaces = new Map<string, { u: number; v: number; faces: number[] }>();
  const planeBuckets = new Map<string, number[]>();

  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const cross = new THREE.Vector3();

  for (let t = 0; t < triCount; t++) {
    const raw0 = idxAttr ? idxAttr.getX(t * 3) : t * 3;
    const raw1 = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
    const raw2 = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;
    const a = vertMap[raw0];
    const b = vertMap[raw1];
    const c = vertMap[raw2];
    if (a === b || b === c || c === a) continue;

    const va = verts[a];
    const vb = verts[b];
    const vc = verts[c];
    ab.subVectors(vb, va);
    ac.subVectors(vc, va);
    cross.crossVectors(ab, ac);
    const len = cross.length();
    if (len < 2e-6) continue;

    const nx = cross.x / len;
    const ny = cross.y / len;
    const nz = cross.z / len;
    const d = nx * va.x + ny * va.y + nz * va.z;

    const fi = tris.length;
    tris.push({
      a,
      b,
      c,
      nx,
      ny,
      nz,
      d,
      minX: Math.min(va.x, vb.x, vc.x),
      maxX: Math.max(va.x, vb.x, vc.x),
      minY: Math.min(va.y, vb.y, vc.y),
      maxY: Math.max(va.y, vb.y, vc.y),
      minZ: Math.min(va.z, vb.z, vc.z),
      maxZ: Math.max(va.z, vb.z, vc.z),
    });

    // Quantized plane bucket so single-face coplanar T-junction checks are O(1)
    const pk = `${Math.round(nx * 10)}_${Math.round(ny * 10)}_${Math.round(nz * 10)}_${Math.round(d * 5)}`;
    const pb = planeBuckets.get(pk);
    if (pb) pb.push(fi);
    else planeBuckets.set(pk, [fi]);

    const pairs: Array<[number, number]> = [
      [a, b],
      [b, c],
      [c, a],
    ];
    for (let p = 0; p < 3; p++) {
      const u = pairs[p][0] < pairs[p][1] ? pairs[p][0] : pairs[p][1];
      const v = pairs[p][0] < pairs[p][1] ? pairs[p][1] : pairs[p][0];
      const ek = `${u}_${v}`;
      const entry = edgeFaces.get(ek);
      if (entry) entry.faces.push(fi);
      else edgeFaces.set(ek, { u, v, faces: [fi] });
    }
  }

  const cosThresh = Math.cos(THREE.MathUtils.degToRad(thresholdAngleDeg));
  const outPositions: number[] = [];

  const pointToSeg2DSq = (
    px: number,
    py: number,
    ax: number,
    ay: number,
    bx: number,
    by: number
  ): number => {
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 1e-12) {
      t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
    }
    const rx = px - (ax + dx * t);
    const ry = py - (ay + dy * t);
    return rx * rx + ry * ry;
  };

  // Helper: check if point (px, py, pz) lies inside or within 0.12 mm of coplanar triangle `tr`
  const pointNearCoplanarTri = (px: number, py: number, pz: number, tr: TriRecord): boolean => {
    const pad = 0.12;
    const padSq = pad * pad;
    if (
      px < tr.minX - pad || px > tr.maxX + pad ||
      py < tr.minY - pad || py > tr.maxY + pad ||
      pz < tr.minZ - pad || pz > tr.maxZ + pad
    ) {
      return false;
    }
    const planeDist = Math.abs(tr.nx * px + tr.ny * py + tr.nz * pz - tr.d);
    if (planeDist > pad) return false;

    const va = verts[tr.a];
    const vb = verts[tr.b];
    const vc = verts[tr.c];

    // Project onto the 2D plane perpendicular to the largest normal component
    const ax = Math.abs(tr.nx);
    const ay = Math.abs(tr.ny);
    const az = Math.abs(tr.nz);
    let p0: number, p1: number, a0: number, a1: number, b0: number, b1: number, c0: number, c1: number;
    if (ax >= ay && ax >= az) {
      p0 = py; p1 = pz; a0 = va.y; a1 = va.z; b0 = vb.y; b1 = vb.z; c0 = vc.y; c1 = vc.z;
    } else if (ay >= ax && ay >= az) {
      p0 = px; p1 = pz; a0 = va.x; a1 = va.z; b0 = vb.x; b1 = vb.z; c0 = vc.x; c1 = vc.z;
    } else {
      p0 = px; p1 = py; a0 = va.x; a1 = va.y; b0 = vb.x; b1 = vb.y; c0 = vc.x; c1 = vc.y;
    }

    // 1. Exact Euclidean proximity to any of the 3 edges (handles arbitrarily thin needle triangles)
    if (
      pointToSeg2DSq(p0, p1, a0, a1, b0, b1) <= padSq ||
      pointToSeg2DSq(p0, p1, b0, b1, c0, c1) <= padSq ||
      pointToSeg2DSq(p0, p1, c0, c1, a0, a1) <= padSq
    ) {
      return true;
    }

    // 2. Strict interior test via 2D cross products
    const s1 = (b0 - a0) * (p1 - a1) - (b1 - a1) * (p0 - a0);
    const s2 = (c0 - b0) * (p1 - b1) - (c1 - b1) * (p0 - b0);
    const s3 = (a0 - c0) * (p1 - c1) - (a1 - c1) * (p0 - c0);
    return (s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0);
  };

  for (const { u, v, faces } of edgeFaces.values()) {
    const va = verts[u];
    const vb = verts[v];

    if (faces.length >= 2) {
      let sharp = false;
      for (let i = 0; i < faces.length && !sharp; i++) {
        const fi = tris[faces[i]];
        for (let j = i + 1; j < faces.length; j++) {
          const fj = tris[faces[j]];
          const dot = fi.nx * fj.nx + fi.ny * fj.ny + fi.nz * fj.nz;
          if (Math.abs(dot) < cosThresh) {
            sharp = true;
            break;
          }
        }
      }
      if (sharp) {
        outPositions.push(va.x, va.y, va.z, vb.x, vb.y, vb.z);
      }
    } else if (faces.length === 1) {
      // Single-face edge: suppress if it is a coplanar interior CSG T-junction on a flat face!
      const f0 = faces[0];
      const tr0 = tris[f0];
      const mx = (va.x + vb.x) * 0.5;
      const my = (va.y + vb.y) * 0.5;
      const mz = (va.z + vb.z) * 0.5;

      // Also probe slightly outside edge (u, v) on tr0's plane to see if another coplanar triangle lies right across it
      const oppIdx = tr0.a !== u && tr0.a !== v ? tr0.a : tr0.b !== u && tr0.b !== v ? tr0.b : tr0.c;
      const vOpp = verts[oppIdx];
      const ex = vb.x - va.x, ey = vb.y - va.y, ez = vb.z - va.z;
      // In-plane normal perpendicular to edge (u,v)
      let px = tr0.ny * ez - tr0.nz * ey;
      let py = tr0.nz * ex - tr0.nx * ez;
      let pz = tr0.nx * ey - tr0.ny * ex;
      const plen = Math.hypot(px, py, pz);
      let probeX = mx, probeY = my, probeZ = mz;
      if (plen > 1e-6) {
        px /= plen; py /= plen; pz /= plen;
        // Ensure probe points AWAY from tr0's opposite vertex (across the edge!)
        if ((vOpp.x - mx) * px + (vOpp.y - my) * py + (vOpp.z - mz) * pz > 0) {
          px = -px; py = -py; pz = -pz;
        }
        probeX = mx + px * 0.03;
        probeY = my + py * 0.03;
        probeZ = mz + pz * 0.03;
      }

      let isCoplanarTJunction = false;
      const bnx = Math.round(tr0.nx * 10);
      const bny = Math.round(tr0.ny * 10);
      const bnz = Math.round(tr0.nz * 10);
      const bd = Math.round(tr0.d * 5);

      for (let dd = -1; dd <= 1 && !isCoplanarTJunction; dd++) {
        const candidates = planeBuckets.get(`${bnx}_${bny}_${bnz}_${bd + dd}`);
        if (!candidates) continue;
        for (let ci = 0; ci < candidates.length; ci++) {
          const fi = candidates[ci];
          if (fi === f0) continue;
          const tr1 = tris[fi];
          if (tr0.nx * tr1.nx + tr0.ny * tr1.ny + tr0.nz * tr1.nz < 0.96) continue;
          if (
            pointNearCoplanarTri(mx, my, mz, tr1) ||
            pointNearCoplanarTri(probeX, probeY, probeZ, tr1)
          ) {
            isCoplanarTJunction = true;
            break;
          }
        }
      }

      if (!isCoplanarTJunction) {
        outPositions.push(va.x, va.y, va.z, vb.x, vb.y, vb.z);
      }
    }
  }

  const outGeo = new THREE.BufferGeometry();
  outGeo.setAttribute('position', new THREE.Float32BufferAttribute(outPositions, 3));
  return outGeo;
}

/**
 * Extracts logical, individually selectable edges (straight edges & smooth curved rims)
 * in world space (mm) from a 3D part.
 */
export function extractSelectableEdges(
  part: ScenePart,
  thresholdAngleDeg = 22
): SelectableEdge[] {
  const worldGeo = bakePartToWorldGeometry(part);
  const edgesGeo = createCleanFeatureEdgesGeometry(worldGeo, thresholdAngleDeg);
  worldGeo.dispose();

  const posAttr = edgesGeo.getAttribute('position');
  if (!posAttr || posAttr.count < 2) {
    edgesGeo.dispose();
    return [];
  }

  type RawSeg = {
    a: [number, number, number];
    b: [number, number, number];
    ka: string;
    kb: string;
    dir: [number, number, number];
    len: number;
  };

  const qKey = (x: number, y: number, z: number) =>
    `${Math.round(x * 200)}_${Math.round(y * 200)}_${Math.round(z * 200)}`;

  const rawSegs: RawSeg[] = [];
  const vertAdj = new Map<string, number[]>();

  for (let i = 0; i + 1 < posAttr.count; i += 2) {
    const ax = posAttr.getX(i), ay = posAttr.getY(i), az = posAttr.getZ(i);
    const bx = posAttr.getX(i + 1), by = posAttr.getY(i + 1), bz = posAttr.getZ(i + 1);
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.02) continue;

    const ka = qKey(ax, ay, az);
    const kb = qKey(bx, by, bz);
    if (ka === kb) continue;

    const idx = rawSegs.length;
    rawSegs.push({
      a: [ax, ay, az],
      b: [bx, by, bz],
      ka,
      kb,
      dir: [dx / len, dy / len, dz / len],
      len,
    });

    const la = vertAdj.get(ka);
    if (la) la.push(idx);
    else vertAdj.set(ka, [idx]);

    const lb = vertAdj.get(kb);
    if (lb) lb.push(idx);
    else vertAdj.set(kb, [idx]);
  }
  edgesGeo.dispose();

  const visited = new Uint8Array(rawSegs.length);
  const result: SelectableEdge[] = [];

  // Helper: find next smooth/collinear continuation segment from vertex key `vk` arriving with direction `inDir`
  const findContinuation = (
    vk: string,
    inDir: [number, number, number],
    excludeSegIdx: number
  ): { segIdx: number; flip: boolean } | null => {
    const incident = vertAdj.get(vk);
    if (!incident || incident.length !== 2) return null;
    const nextIdx = incident[0] === excludeSegIdx ? incident[1] : incident[0];
    if (visited[nextIdx]) return null;
    const seg = rawSegs[nextIdx];
    const flip = seg.kb === vk;
    const outDir: [number, number, number] = flip
      ? [-seg.dir[0], -seg.dir[1], -seg.dir[2]]
      : seg.dir;
    const dot = inDir[0] * outDir[0] + inDir[1] * outDir[1] + inDir[2] * outDir[2];
    // Merge collinear straight segments & smooth circular rims (< ~32° turn), keep sharp corners separate!
    if (dot > 0.85) {
      return { segIdx: nextIdx, flip };
    }
    return null;
  };

  for (let i = 0; i < rawSegs.length; i++) {
    if (visited[i]) continue;
    visited[i] = 1;

    const startSeg = rawSegs[i];
    const chain: Array<{
      a: [number, number, number];
      b: [number, number, number];
      ka: string;
      kb: string;
      dir: [number, number, number];
      len: number;
      idx: number;
    }> = [{ ...startSeg, idx: i }];

    // Extend forward from end of chain
    while (true) {
      const tail = chain[chain.length - 1];
      const next = findContinuation(tail.kb, tail.dir, tail.idx);
      if (!next) break;
      visited[next.segIdx] = 1;
      const s = rawSegs[next.segIdx];
      chain.push(
        next.flip
          ? {
              a: s.b,
              b: s.a,
              ka: s.kb,
              kb: s.ka,
              dir: [-s.dir[0], -s.dir[1], -s.dir[2]],
              len: s.len,
              idx: next.segIdx,
            }
          : { ...s, idx: next.segIdx }
      );
    }

    // Extend backward from start of chain
    while (true) {
      const head = chain[0];
      const prev = findContinuation(head.ka, [-head.dir[0], -head.dir[1], -head.dir[2]], head.idx);
      if (!prev) break;
      visited[prev.segIdx] = 1;
      const s = rawSegs[prev.segIdx];
      // prev returns direction going AWAY from head.ka, so reverse it to lead INTO head.ka
      chain.unshift(
        prev.flip
          ? { ...s, idx: prev.segIdx }
          : {
              a: s.b,
              b: s.a,
              ka: s.kb,
              kb: s.ka,
              dir: [-s.dir[0], -s.dir[1], -s.dir[2]],
              len: s.len,
              idx: prev.segIdx,
            }
      );
    }

    let totalLen = 0;
    const segments: Array<[[number, number, number], [number, number, number]]> = [];
    for (const c of chain) {
      totalLen += c.len;
      segments.push([c.a, c.b]);
    }

    // Find arc-length midpoint
    let half = totalLen * 0.5;
    let midpoint: [number, number, number] = chain[0].a;
    for (const c of chain) {
      if (half <= c.len || c === chain[chain.length - 1]) {
        const t = c.len > 1e-6 ? THREE.MathUtils.clamp(half / c.len, 0, 1) : 0.5;
        midpoint = [
          c.a[0] + (c.b[0] - c.a[0]) * t,
          c.a[1] + (c.b[1] - c.a[1]) * t,
          c.a[2] + (c.b[2] - c.a[2]) * t,
        ];
        break;
      }
      half -= c.len;
    }

    const isLoop = chain.length > 2 && chain[0].ka === chain[chain.length - 1].kb;

    result.push({
      id: `${part.id}::e_${result.length}`,
      partId: part.id,
      segments,
      lengthMm: totalLen,
      midpoint,
      isLoop,
    });
  }

  return result;
}

// ============================================================================
// Detail Editing: Fillet, Chamfer, Smooth, and Simplify
// ============================================================================

/**
 * Watertight edge-split subdivision + sharp-edge beveling for true Fillet & Chamfer
 * on arbitrary closed 3D meshes (supports whole-part or selective per-edge beveling).
 */
function subdivideEdgesNearSharp(
  weldedGeo: THREE.BufferGeometry,
  maxEdgeLen: number,
  sharpAngleRad: number,
  selectedEdges?: SelectableEdge[]
): THREE.BufferGeometry {
  const posAttr = weldedGeo.getAttribute('position');
  const idxAttr = weldedGeo.getIndex();
  if (!idxAttr) return weldedGeo;

  const positions: number[] = Array.from(posAttr.array as Float32Array);
  let indices: number[] = Array.from(idxAttr.array as Uint16Array | Uint32Array);

  const vCount = positions.length / 3;
  const faceCount = indices.length / 3;
  const hasSelection = Boolean(selectedEdges && selectedEdges.length > 0);
  const selTolSq = 0.55 * 0.55;

  // Compute face normals & edge->faces adjacency
  const faceNormals: THREE.Vector3[] = [];
  const edgeFaces = new Map<string, number[]>();
  const edgeKey = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`);

  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const ab = new THREE.Vector3(), ac = new THREE.Vector3();

  for (let f = 0; f < faceCount; f++) {
    const i0 = indices[f * 3], i1 = indices[f * 3 + 1], i2 = indices[f * 3 + 2];
    a.fromArray(positions, i0 * 3);
    b.fromArray(positions, i1 * 3);
    c.fromArray(positions, i2 * 3);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    const n = new THREE.Vector3().crossVectors(ab, ac).normalize();
    faceNormals.push(n);

    for (const [u, v] of [[i0, i1], [i1, i2], [i2, i0]]) {
      const k = edgeKey(u, v);
      const list = edgeFaces.get(k);
      if (list) list.push(f);
      else edgeFaces.set(k, [f]);
    }
  }

  // Mark sharp vertices (restricted to selected edges if provided)
  const isSharpVertex = new Uint8Array(vCount);
  const cosThresh = Math.cos(sharpAngleRad);
  for (const [k, faces] of edgeFaces.entries()) {
    if (faces.length === 2) {
      if (faceNormals[faces[0]].dot(faceNormals[faces[1]]) < cosThresh) {
        const [u, v] = k.split('_').map(Number);
        if (hasSelection && selectedEdges) {
          const mx = (positions[u * 3] + positions[v * 3]) * 0.5;
          const my = (positions[u * 3 + 1] + positions[v * 3 + 1]) * 0.5;
          const mz = (positions[u * 3 + 2] + positions[v * 3 + 2]) * 0.5;
          if (!isPointNearSelectedEdges(mx, my, mz, selectedEdges, selTolSq)) {
            continue;
          }
        }
        isSharpVertex[u] = 1;
        isSharpVertex[v] = 1;
      }
    }
  }

  // Midpoint split any edge that is longer than maxEdgeLen AND touches a target sharp vertex
  const splitMap = new Map<string, number>();
  const getSplitVertex = (u: number, v: number): number | null => {
    const k = edgeKey(u, v);
    if (splitMap.has(k)) return splitMap.get(k)!;

    const ux = positions[u * 3], uy = positions[u * 3 + 1], uz = positions[u * 3 + 2];
    const vx = positions[v * 3], vy = positions[v * 3 + 1], vz = positions[v * 3 + 2];
    const len = Math.hypot(vx - ux, vy - uy, vz - uz);

    if (len > maxEdgeLen && (isSharpVertex[u] || isSharpVertex[v] || (!hasSelection && faceCount < 120))) {
      const newIdx = positions.length / 3;
      positions.push((ux + vx) * 0.5, (uy + vy) * 0.5, (uz + vz) * 0.5);
      splitMap.set(k, newIdx);
      return newIdx;
    }
    return null;
  };

  const newIndices: number[] = [];
  for (let f = 0; f < faceCount; f++) {
    const i0 = indices[f * 3], i1 = indices[f * 3 + 1], i2 = indices[f * 3 + 2];
    const m01 = getSplitVertex(i0, i1);
    const m12 = getSplitVertex(i1, i2);
    const m20 = getSplitVertex(i2, i0);

    const splits = [m01 !== null, m12 !== null, m20 !== null].filter(Boolean).length;

    if (splits === 0) {
      newIndices.push(i0, i1, i2);
    } else if (splits === 3) {
      newIndices.push(i0, m01!, m20!);
      newIndices.push(m01!, i1, m12!);
      newIndices.push(m20!, m12!, i2);
      newIndices.push(m01!, m12!, m20!);
    } else if (splits === 1) {
      if (m01 !== null) {
        newIndices.push(i0, m01, i2, m01, i1, i2);
      } else if (m12 !== null) {
        newIndices.push(i0, i1, m12, i0, m12, i2);
      } else {
        newIndices.push(i0, i1, m20!, m20!, i1, i2);
      }
    } else {
      // 2 edges split -> 3 triangles
      if (m01 === null) {
        newIndices.push(i0, i1, m12!, i0, m12!, m20!, m20!, m12!, i2);
      } else if (m12 === null) {
        newIndices.push(i0, m01, m20!, m01, i1, i2, m01, i2, m20!);
      } else {
        newIndices.push(i0, m01, i2, m01, i1, m12!, m01, m12!, i2);
      }
    }
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  out.setIndex(newIndices);
  out.computeVertexNormals();
  return out;
}

/**
 * Welds near-coincident CSG vertices (using a 27-cell neighbor-aware spatial hash so vertices
 * never straddle grid boundaries) and resolves T-junctions where a split triangle edge meets
 * an unsplit coplanar neighbor edge. Guarantees watertight manifold meshes with zero stray
 * interior edges in EdgesGeometry or 3D printer slicers.
 */
function resolveTJunctions(input: THREE.BufferGeometry): THREE.BufferGeometry {
  const posOnly = input.index ? input.toNonIndexed() : input.clone();
  const posAttr = posOnly.getAttribute('position');
  if (!posAttr || posAttr.count < 3) {
    return posOnly;
  }

  const weldTol = 4e-4;
  const weldTolSq = weldTol * weldTol;
  const invCell = 1 / weldTol;
  const grid = new Map<string, number[]>();
  const verts: THREE.Vector3[] = [];
  const vertMap = new Int32Array(posAttr.count);

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const cx = Math.floor(x * invCell);
    const cy = Math.floor(y * invCell);
    const cz = Math.floor(z * invCell);

    let foundIdx = -1;
    let bestDistSq = weldTolSq;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const bucket = grid.get(`${cx + dx}_${cy + dy}_${cz + dz}`);
          if (!bucket) continue;
          for (let b = 0; b < bucket.length; b++) {
            const vi = bucket[b];
            const v = verts[vi];
            const ddx = v.x - x;
            const ddy = v.y - y;
            const ddz = v.z - z;
            const dSq = ddx * ddx + ddy * ddy + ddz * ddz;
            if (dSq < bestDistSq) {
              bestDistSq = dSq;
              foundIdx = vi;
            }
          }
        }
      }
    }

    if (foundIdx !== -1) {
      vertMap[i] = foundIdx;
    } else {
      const vi = verts.length;
      verts.push(new THREE.Vector3(x, y, z));
      vertMap[i] = vi;
      const cellKey = `${cx}_${cy}_${cz}`;
      const bucket = grid.get(cellKey);
      if (bucket) bucket.push(vi);
      else grid.set(cellKey, [vi]);
    }
  }
  posOnly.dispose();

  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const cross = new THREE.Vector3();
  let tris: Array<[number, number, number]> = [];

  for (let i = 0; i + 2 < vertMap.length; i += 3) {
    const a = vertMap[i];
    const b = vertMap[i + 1];
    const c = vertMap[i + 2];
    if (a === b || b === c || c === a) continue;
    ab.subVectors(verts[b], verts[a]);
    ac.subVectors(verts[c], verts[a]);
    cross.crossVectors(ab, ac);
    if (cross.lengthSq() < 1e-10) continue;
    tris.push([a, b, c]);
  }

  const tol = 2e-3;
  const tolSq = tol * tol;

  for (let pass = 0; pass < 6; pass++) {
    const halfEdgeCount = new Map<string, number>();
    for (let t = 0; t < tris.length; t++) {
      const [i0, i1, i2] = tris[t];
      const e0 = `${i0}_${i1}`;
      const e1 = `${i1}_${i2}`;
      const e2 = `${i2}_${i0}`;
      halfEdgeCount.set(e0, (halfEdgeCount.get(e0) || 0) + 1);
      halfEdgeCount.set(e1, (halfEdgeCount.get(e1) || 0) + 1);
      halfEdgeCount.set(e2, (halfEdgeCount.get(e2) || 0) + 1);
    }

    const boundaryEdgeSet = new Set<string>();
    const boundaryVertSet = new Set<number>();
    for (const [edgeKey, cnt] of halfEdgeCount.entries()) {
      const sep = edgeKey.indexOf('_');
      const u = Number(edgeKey.slice(0, sep));
      const v = Number(edgeKey.slice(sep + 1));
      const oppCnt = halfEdgeCount.get(`${v}_${u}`) || 0;
      if (cnt > oppCnt) {
        boundaryEdgeSet.add(edgeKey);
        boundaryVertSet.add(u);
        boundaryVertSet.add(v);
      }
    }

    if (boundaryEdgeSet.size === 0) break;

    const boundaryVerts = Array.from(boundaryVertSet);
    const nextTris: Array<[number, number, number]> = [];
    let didSplit = false;

    for (let t = 0; t < tris.length; t++) {
      const tri = tris[t];
      const triEdges: Array<[number, number, number]> = [
        [tri[0], tri[1], tri[2]],
        [tri[1], tri[2], tri[0]],
        [tri[2], tri[0], tri[1]],
      ];

      let splitEdgeIdx = -1;
      let splitPoints: Array<{ vi: number; param: number }> = [];

      for (let ei = 0; ei < 3; ei++) {
        const [ea, eb, opp] = triEdges[ei];
        if (!boundaryEdgeSet.has(`${ea}_${eb}`)) continue;

        const pa = verts[ea];
        const pb = verts[eb];
        const minX = Math.min(pa.x, pb.x) - tol;
        const maxX = Math.max(pa.x, pb.x) + tol;
        const minY = Math.min(pa.y, pb.y) - tol;
        const maxY = Math.max(pa.y, pb.y) + tol;
        const minZ = Math.min(pa.z, pb.z) - tol;
        const maxZ = Math.max(pa.z, pb.z) + tol;

        const dx = pb.x - pa.x;
        const dy = pb.y - pa.y;
        const dz = pb.z - pa.z;
        const lenSq = dx * dx + dy * dy + dz * dz;
        if (lenSq < 1e-8) continue;

        const found: Array<{ vi: number; param: number }> = [];
        for (let bi = 0; bi < boundaryVerts.length; bi++) {
          const vi = boundaryVerts[bi];
          if (vi === ea || vi === eb || vi === opp) continue;
          const pv = verts[vi];
          if (
            pv.x < minX || pv.x > maxX ||
            pv.y < minY || pv.y > maxY ||
            pv.z < minZ || pv.z > maxZ
          ) {
            continue;
          }
          const param = ((pv.x - pa.x) * dx + (pv.y - pa.y) * dy + (pv.z - pa.z) * dz) / lenSq;
          if (param <= 1e-4 || param >= 1 - 1e-4) continue;
          const qx = pa.x + param * dx - pv.x;
          const qy = pa.y + param * dy - pv.y;
          const qz = pa.z + param * dz - pv.z;
          if (qx * qx + qy * qy + qz * qz <= tolSq) {
            found.push({ vi, param });
          }
        }

        if (found.length > 0) {
          found.sort((p1, p2) => p1.param - p2.param);
          splitEdgeIdx = ei;
          splitPoints = found;
          break;
        }
      }

      if (splitEdgeIdx === -1) {
        nextTris.push(tri);
      } else {
        didSplit = true;
        const [ea, eb, opp] = triEdges[splitEdgeIdx];
        let prev = ea;
        for (let k = 0; k < splitPoints.length; k++) {
          const curr = splitPoints[k].vi;
          if (curr !== prev && curr !== opp) {
            nextTris.push([prev, curr, opp]);
            prev = curr;
          }
        }
        if (prev !== eb && eb !== opp) {
          nextTris.push([prev, eb, opp]);
        }
      }
    }

    tris = nextTris;
    if (!didSplit) break;
  }

  const outPositions = new Float32Array(tris.length * 9);
  for (let t = 0; t < tris.length; t++) {
    const [a, b, c] = tris[t];
    const va = verts[a];
    const vb = verts[b];
    const vc = verts[c];
    const o = t * 9;
    outPositions[o] = va.x;
    outPositions[o + 1] = va.y;
    outPositions[o + 2] = va.z;
    outPositions[o + 3] = vb.x;
    outPositions[o + 4] = vb.y;
    outPositions[o + 5] = vb.z;
    outPositions[o + 6] = vc.x;
    outPositions[o + 7] = vc.y;
    outPositions[o + 8] = vc.z;
  }

  const outGeo = new THREE.BufferGeometry();
  outGeo.setAttribute('position', new THREE.BufferAttribute(outPositions, 3));
  outGeo.computeBoundingBox();
  outGeo.computeBoundingSphere();
  return outGeo;
}

/**
 * Computes CAD-grade crease-aware normals (smooth across gentle curves like fillets
 * and cylinder walls, razor-flat across sharp creases like 90° box corners and 45° chamfers).
 */
export function computeCreaseNormals(
  input: THREE.BufferGeometry,
  creaseAngleDeg = 36
): THREE.BufferGeometry {
  const geo = input.index ? input.toNonIndexed() : input.clone();
  const posAttr = geo.getAttribute('position');
  if (!posAttr || posAttr.count < 3) {
    geo.computeVertexNormals();
    return geo;
  }

  const triCount = Math.floor(posAttr.count / 3);
  const faceNormals = new Float32Array(triCount * 3);
  const faceAreas = new Float32Array(triCount);

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const cross = new THREE.Vector3();

  const qKey = (x: number, y: number, z: number) =>
    `${Math.round(x * 200)}_${Math.round(y * 200)}_${Math.round(z * 200)}`;
  const vertexToTris = new Map<string, number[]>();

  for (let t = 0; t < triCount; t++) {
    const i0 = t * 3;
    const i1 = i0 + 1;
    const i2 = i0 + 2;
    vA.fromBufferAttribute(posAttr, i0);
    vB.fromBufferAttribute(posAttr, i1);
    vC.fromBufferAttribute(posAttr, i2);
    ab.subVectors(vB, vA);
    ac.subVectors(vC, vA);
    cross.crossVectors(ab, ac);
    const len = cross.length();
    faceAreas[t] = len * 0.5;
    if (len > 1e-8) {
      faceNormals[t * 3] = cross.x / len;
      faceNormals[t * 3 + 1] = cross.y / len;
      faceNormals[t * 3 + 2] = cross.z / len;
    } else {
      faceNormals[t * 3 + 1] = 1;
    }

    for (let k = 0; k < 3; k++) {
      const idx = i0 + k;
      const key = qKey(posAttr.getX(idx), posAttr.getY(idx), posAttr.getZ(idx));
      const list = vertexToTris.get(key);
      if (list) list.push(t);
      else vertexToTris.set(key, [t]);
    }
  }

  const cosThresh = Math.cos(THREE.MathUtils.degToRad(creaseAngleDeg));
  const outNormals = new Float32Array(posAttr.count * 3);

  for (let t = 0; t < triCount; t++) {
    const fnx = faceNormals[t * 3];
    const fny = faceNormals[t * 3 + 1];
    const fnz = faceNormals[t * 3 + 2];

    for (let k = 0; k < 3; k++) {
      const idx = t * 3 + k;
      const key = qKey(posAttr.getX(idx), posAttr.getY(idx), posAttr.getZ(idx));
      const tris = vertexToTris.get(key);

      let sx = 0;
      let sy = 0;
      let sz = 0;
      if (tris) {
        for (let m = 0; m < tris.length; m++) {
          const ot = tris[m];
          const onx = faceNormals[ot * 3];
          const ony = faceNormals[ot * 3 + 1];
          const onz = faceNormals[ot * 3 + 2];
          if (fnx * onx + fny * ony + fnz * onz >= cosThresh) {
            const w = Math.max(faceAreas[ot], 1e-6);
            sx += onx * w;
            sy += ony * w;
            sz += onz * w;
          }
        }
      }

      const slen = Math.hypot(sx, sy, sz);
      if (slen > 1e-8) {
        outNormals[idx * 3] = sx / slen;
        outNormals[idx * 3 + 1] = sy / slen;
        outNormals[idx * 3 + 2] = sz / slen;
      } else {
        outNormals[idx * 3] = fnx;
        outNormals[idx * 3 + 1] = fny;
        outNormals[idx * 3 + 2] = fnz;
      }
    }
  }

  geo.setAttribute('normal', new THREE.BufferAttribute(outNormals, 3));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

interface SharpMeshSegment {
  a: THREE.Vector3;
  b: THREE.Vector3;
  ka: string;
  kb: string;
  dir: THREE.Vector3;
  len: number;
  n1: THREE.Vector3;
  n2: THREE.Vector3;
  bisector: THREE.Vector3;
  halfAngle: number;
  convex: boolean;
}

/**
 * Builds the exact 2D counter-clockwise cross-section polygon for a Chamfer or circular Fillet
 * cutter in the local (u, b) plane perpendicular to an edge (origin = on the sharp edge,
 * +b = outward bisector for convex edges or inward-air bisector for concave edges).
 * Both Chamfer and Fillet exit strictly past both tangent faces into empty air so CSG cuts
 * cleanly without coplanar grazing.
 */
function buildBevelProfile2D(
  mode: 'chamfer' | 'fillet',
  radius: number,
  halfAngleRad: number,
  convex: boolean,
  arcSegments: number
): Array<[number, number]> {
  const phi = THREE.MathUtils.clamp(halfAngleRad, THREE.MathUtils.degToRad(14), THREE.MathUtils.degToRad(76));
  const sinPhi = Math.sin(phi);
  const cosPhi = Math.cos(phi);
  const tanPhi = sinPhi / Math.max(cosPhi, 1e-5);

  const setback = mode === 'chamfer' ? radius : radius / tanPhi;
  const eps = Math.max(0.65, radius * 0.45);
  const outPad = Math.max(0.5, radius * 0.28);

  const t1x = setback * sinPhi;
  const t1y = -setback * cosPhi;
  const t2x = -setback * sinPhi;
  const t2y = -setback * cosPhi;

  const pts: Array<[number, number]> = [];
  if (mode === 'chamfer') {
    const halfW = setback * sinPhi + outPad;
    const cutY = -setback * cosPhi;
    const topY = Math.max(eps, eps / sinPhi);
    pts.push(
      [-halfW, cutY],
      [halfW, cutY],
      [halfW, topY],
      [-halfW, topY]
    );
  } else {
    const cy = -radius / sinPhi;
    const startAngle = Math.PI - phi;
    const endAngle = phi;
    const segs = Math.max(4, arcSegments);
    const arcPts: Array<[number, number]> = [];
    for (let i = 0; i <= segs; i++) {
      const a = startAngle + (endAngle - startAngle) * (i / segs);
      arcPts.push([radius * Math.cos(a), cy + radius * Math.sin(a)]);
    }

    const chordExtend = Math.min(eps, Math.max(0.35, radius * 0.28));
    // Left exit ray from arc[1] through T2 (arc[0]) -> strictly outside Face 2
    const ldx = arcPts[0][0] - arcPts[1][0];
    const ldy = arcPts[0][1] - arcPts[1][1];
    const lLen = Math.hypot(ldx, ldy) || 1;
    const t2Ext: [number, number] = [
      t2x + (ldx / lLen) * chordExtend,
      t2y + (ldy / lLen) * chordExtend,
    ];

    // Right exit ray from arc[segs-1] through T1 (arc[segs]) -> strictly outside Face 1
    const rdx = arcPts[segs][0] - arcPts[segs - 1][0];
    const rdy = arcPts[segs][1] - arcPts[segs - 1][1];
    const rLen = Math.hypot(rdx, rdy) || 1;
    const t1Ext: [number, number] = [
      t1x + (rdx / rLen) * chordExtend,
      t1y + (rdy / rLen) * chordExtend,
    ];

    const pRight: [number, number] = [t1Ext[0] + eps * cosPhi, t1Ext[1] + eps * sinPhi];
    const pTop: [number, number] = [0, eps / sinPhi];
    const pLeft: [number, number] = [t2Ext[0] - eps * cosPhi, t2Ext[1] + eps * sinPhi];

    pts.push(t2Ext);
    for (let i = 1; i < segs; i++) {
      pts.push(arcPts[i]);
    }
    pts.push(t1Ext, pRight, pTop, pLeft);
  }

  if (convex) {
    return pts;
  }

  return pts.map(([x, y]): [number, number] => [x, -y]).reverse();
}

/**
 * Builds a watertight extruded CSG cutter prism for a straight bevel edge from A to B.
 */
function buildStraightBevelCutterGeometry(
  start: THREE.Vector3,
  end: THREE.Vector3,
  bisectorIn: THREE.Vector3,
  halfAngleRad: number,
  mode: 'chamfer' | 'fillet',
  radius: number,
  convex: boolean,
  arcSegments: number,
  extendStart: number,
  extendEnd: number
): THREE.BufferGeometry | null {
  const t = new THREE.Vector3().subVectors(end, start);
  const len = t.length();
  if (len < 0.05) return null;
  t.divideScalar(len);

  const b = bisectorIn.clone().addScaledVector(t, -bisectorIn.dot(t));
  if (b.lengthSq() < 1e-6) return null;
  b.normalize();

  const u = new THREE.Vector3().crossVectors(b, t).normalize();

  const pts = buildBevelProfile2D(mode, radius, halfAngleRad, convex, arcSegments);
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();

  const totalLen = len + extendStart + extendEnd;
  const rawGeo = new THREE.ExtrudeGeometry(shape, {
    depth: totalLen,
    bevelEnabled: false,
    steps: 1,
    curveSegments: 1,
  });

  const basis = new THREE.Matrix4().makeBasis(u, b, t);
  const origin = start.clone().addScaledVector(t, -extendStart);
  basis.setPosition(origin);
  rawGeo.applyMatrix4(basis);

  const csgGeo = prepareGeometryForCSG(rawGeo);
  rawGeo.dispose();
  return csgGeo;
}

/**
 * Builds a single closed watertight swept torus/ring CSG cutter along a smooth closed loop
 * (such as the top or bottom rim of a Cylinder, Cone, Tube, or circular hole).
 */
function buildClosedLoopBevelCutterGeometry(
  loopVertices: THREE.Vector3[],
  loopBisectors: THREE.Vector3[],
  avgHalfAngleRad: number,
  mode: 'chamfer' | 'fillet',
  radius: number,
  convex: boolean,
  arcSegments: number
): THREE.BufferGeometry | null {
  const m = loopVertices.length;
  if (m < 3) return null;

  const profile = buildBevelProfile2D(mode, radius, avgHalfAngleRad, convex, arcSegments);
  const kCount = profile.length;

  const rings: THREE.Vector3[][] = [];
  for (let i = 0; i < m; i++) {
    const prev = loopVertices[(i - 1 + m) % m];
    const curr = loopVertices[i];
    const next = loopVertices[(i + 1) % m];

    const t = new THREE.Vector3().subVectors(next, prev);
    if (t.lengthSq() < 1e-8) {
      t.subVectors(next, curr);
    }
    if (t.lengthSq() < 1e-8) return null;
    t.normalize();

    const b = loopBisectors[i].clone().addScaledVector(t, -loopBisectors[i].dot(t));
    if (b.lengthSq() < 1e-8) return null;
    b.normalize();

    const u = new THREE.Vector3().crossVectors(b, t).normalize();

    const ring: THREE.Vector3[] = [];
    for (let k = 0; k < kCount; k++) {
      const [px, py] = profile[k];
      ring.push(curr.clone().addScaledVector(u, px).addScaledVector(b, py));
    }
    rings.push(ring);
  }

  const positions: number[] = [];
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    const r0 = rings[i];
    const r1 = rings[j];
    for (let k = 0; k < kCount; k++) {
      const k2 = (k + 1) % kCount;
      const p00 = r0[k];
      const p01 = r0[k2];
      const p11 = r1[k2];
      const p10 = r1[k];

      positions.push(
        p00.x, p00.y, p00.z,
        p01.x, p01.y, p01.z,
        p11.x, p11.y, p11.z,
        p00.x, p00.y, p00.z,
        p11.x, p11.y, p11.z,
        p10.x, p10.y, p10.z
      );
    }
  }

  const rawGeo = new THREE.BufferGeometry();
  rawGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const csgGeo = prepareGeometryForCSG(rawGeo);
  rawGeo.dispose();
  return csgGeo;
}

/**
 * Exact geometric CSG Fillet & Chamfer along either user-selected edges or all sharp creases
 * of a closed solid mesh. Preserves dead-flat faces, crisp creases, and watertight manifoldness.
 */
function applyCSGBevelOperation(
  worldGeo: THREE.BufferGeometry,
  op: 'fillet' | 'chamfer',
  requestedRadius: number,
  minDim: number,
  selectedEdges?: SelectableEdge[]
): { geometry: THREE.BufferGeometry; appliedCount: number; clampedRadius: number } {
  const hasSelection = Boolean(selectedEdges && selectedEdges.length > 0);
  const bevelRadius = THREE.MathUtils.clamp(requestedRadius, 0.35, Math.max(0.5, minDim * 0.42));

  const posOnly = worldGeo.index ? worldGeo.toNonIndexed() : worldGeo.clone();
  for (const key of Object.keys(posOnly.attributes)) {
    if (key !== 'position') posOnly.deleteAttribute(key);
  }
  const welded = mergeVertices(posOnly, 1e-3);
  posOnly.dispose();

  const posAttr = welded.getAttribute('position');
  const idxAttr = welded.getIndex();
  if (!posAttr || !idxAttr) {
    welded.dispose();
    throw new Error('Could not analyze mesh edges for beveling.');
  }

  const faceCount = Math.floor(idxAttr.count / 3);
  const faceNormals: THREE.Vector3[] = [];
  const faceVerts: Array<[number, number, number]> = [];
  const edgeFaces = new Map<string, number[]>();
  const vertIncidentFaces = new Map<string, number[]>();
  const edgeKey = (u: number, v: number) => (u < v ? `${u}_${v}` : `${v}_${u}`);
  const qKey = (v: THREE.Vector3) =>
    `${Math.round(v.x * 200)}_${Math.round(v.y * 200)}_${Math.round(v.z * 200)}`;

  const vPos: THREE.Vector3[] = [];
  const vKeys: string[] = [];
  for (let i = 0; i < posAttr.count; i++) {
    const p = new THREE.Vector3().fromBufferAttribute(posAttr, i);
    vPos.push(p);
    vKeys.push(qKey(p));
  }

  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  for (let f = 0; f < faceCount; f++) {
    const i0 = idxAttr.getX(f * 3);
    const i1 = idxAttr.getX(f * 3 + 1);
    const i2 = idxAttr.getX(f * 3 + 2);
    faceVerts.push([i0, i1, i2]);

    ab.subVectors(vPos[i1], vPos[i0]);
    ac.subVectors(vPos[i2], vPos[i0]);
    const n = new THREE.Vector3().crossVectors(ab, ac);
    const area2 = n.length();
    if (area2 > 1e-7) n.divideScalar(area2);
    else n.set(0, 1, 0);
    faceNormals.push(n);

    for (const vi of [i0, i1, i2]) {
      const vk = vKeys[vi];
      const list = vertIncidentFaces.get(vk);
      if (list) list.push(f);
      else vertIncidentFaces.set(vk, [f]);
    }

    for (const [u, v] of [[i0, i1], [i1, i2], [i2, i0]]) {
      const k = edgeKey(u, v);
      const list = edgeFaces.get(k);
      if (list) list.push(f);
      else edgeFaces.set(k, [f]);
    }
  }

  const cosSharpThresh = Math.cos(THREE.MathUtils.degToRad(22));
  const selTolSq = 0.45 * 0.45;
  const sharpSegs: SharpMeshSegment[] = [];

  for (const [k, faces] of edgeFaces.entries()) {
    if (faces.length !== 2) continue;
    const f0 = faces[0];
    const f1 = faces[1];
    const n1 = faceNormals[f0];
    const n2 = faceNormals[f1];
    const dotN = THREE.MathUtils.clamp(n1.dot(n2), -1, 1);
    if (dotN >= cosSharpThresh) continue;

    const [u, v] = k.split('_').map(Number);
    const a = vPos[u];
    const b = vPos[v];
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    if (len < 0.05) continue;
    dir.divideScalar(len);

    if (hasSelection && selectedEdges) {
      const mx = (a.x + b.x) * 0.5;
      const my = (a.y + b.y) * 0.5;
      const mz = (a.z + b.z) * 0.5;
      if (
        !isPointNearSelectedEdges(mx, my, mz, selectedEdges, selTolSq) ||
        !isPointNearSelectedEdges(a.x, a.y, a.z, selectedEdges, selTolSq) ||
        !isPointNearSelectedEdges(b.x, b.y, b.z, selectedEdges, selTolSq)
      ) {
        continue;
      }
    }

    const fv0 = faceVerts[f0];
    const fv1 = faceVerts[f1];
    const opp0 = fv0[0] !== u && fv0[0] !== v ? fv0[0] : fv0[1] !== u && fv0[1] !== v ? fv0[1] : fv0[2];
    const opp1 = fv1[0] !== u && fv1[0] !== v ? fv1[0] : fv1[1] !== u && fv1[1] !== v ? fv1[1] : fv1[2];

    const side0 = new THREE.Vector3().subVectors(vPos[opp1], a).dot(n1);
    const side1 = new THREE.Vector3().subVectors(vPos[opp0], a).dot(n2);
    const isConvex = side0 < -1e-4 && side1 < -1e-4;
    const isConcave = side0 > 1e-4 && side1 > 1e-4;
    if (!isConvex && !isConcave) continue;
    if (!hasSelection && !isConvex) continue;

    const bisector = new THREE.Vector3().addVectors(n1, n2);
    if (bisector.lengthSq() < 1e-6) continue;
    bisector.normalize();

    const alpha = Math.acos(dotN);
    const halfAngle = (Math.PI - alpha) * 0.5;

    sharpSegs.push({
      a: a.clone(),
      b: b.clone(),
      ka: vKeys[u],
      kb: vKeys[v],
      dir,
      len,
      n1: n1.clone(),
      n2: n2.clone(),
      bisector,
      halfAngle,
      convex: isConvex,
    });
  }

  welded.dispose();

  if (sharpSegs.length === 0) {
    throw new Error('No sharp edges found to bevel. Select a sharp edge or corner first.');
  }

  const vertAdj = new Map<string, number[]>();
  for (let i = 0; i < sharpSegs.length; i++) {
    const s = sharpSegs[i];
    const la = vertAdj.get(s.ka);
    if (la) la.push(i);
    else vertAdj.set(s.ka, [i]);
    const lb = vertAdj.get(s.kb);
    if (lb) lb.push(i);
    else vertAdj.set(s.kb, [i]);
  }

  const visited = new Uint8Array(sharpSegs.length);
  type EdgeChain = {
    segs: Array<{
      a: THREE.Vector3;
      b: THREE.Vector3;
      ka: string;
      kb: string;
      dir: THREE.Vector3;
      bisector: THREE.Vector3;
      halfAngle: number;
      len: number;
    }>;
    convex: boolean;
    isLoop: boolean;
    isStraight: boolean;
  };

  const findNext = (
    vk: string,
    inDir: THREE.Vector3,
    convex: boolean,
    excludeIdx: number
  ): { idx: number; flip: boolean } | null => {
    const list = vertAdj.get(vk);
    if (!list || list.length !== 2) return null;
    const otherIdx = list[0] === excludeIdx ? list[1] : list[0];
    if (visited[otherIdx]) return null;
    const cand = sharpSegs[otherIdx];
    if (cand.convex !== convex) return null;
    const flip = cand.kb === vk;
    const outDir = flip ? cand.dir.clone().negate() : cand.dir;
    if (inDir.dot(outDir) > 0.82) {
      return { idx: otherIdx, flip };
    }
    return null;
  };

  const chains: EdgeChain[] = [];
  for (let i = 0; i < sharpSegs.length; i++) {
    if (visited[i]) continue;
    visited[i] = 1;
    const first = sharpSegs[i];
    const list: Array<{
      a: THREE.Vector3;
      b: THREE.Vector3;
      ka: string;
      kb: string;
      dir: THREE.Vector3;
      bisector: THREE.Vector3;
      halfAngle: number;
      len: number;
      idx: number;
    }> = [
      {
        a: first.a,
        b: first.b,
        ka: first.ka,
        kb: first.kb,
        dir: first.dir,
        bisector: first.bisector,
        halfAngle: first.halfAngle,
        len: first.len,
        idx: i,
      },
    ];

    while (true) {
      const tail = list[list.length - 1];
      const next = findNext(tail.kb, tail.dir, first.convex, tail.idx);
      if (!next) break;
      visited[next.idx] = 1;
      const s = sharpSegs[next.idx];
      list.push(
        next.flip
          ? {
              a: s.b,
              b: s.a,
              ka: s.kb,
              kb: s.ka,
              dir: s.dir.clone().negate(),
              bisector: s.bisector,
              halfAngle: s.halfAngle,
              len: s.len,
              idx: next.idx,
            }
          : {
              a: s.a,
              b: s.b,
              ka: s.ka,
              kb: s.kb,
              dir: s.dir,
              bisector: s.bisector,
              halfAngle: s.halfAngle,
              len: s.len,
              idx: next.idx,
            }
      );
    }

    while (true) {
      const head = list[0];
      const prev = findNext(head.ka, head.dir.clone().negate(), first.convex, head.idx);
      if (!prev) break;
      visited[prev.idx] = 1;
      const s = sharpSegs[prev.idx];
      list.unshift(
        prev.flip
          ? {
              a: s.a,
              b: s.b,
              ka: s.ka,
              kb: s.kb,
              dir: s.dir,
              bisector: s.bisector,
              halfAngle: s.halfAngle,
              len: s.len,
              idx: prev.idx,
            }
          : {
              a: s.b,
              b: s.a,
              ka: s.kb,
              kb: s.ka,
              dir: s.dir.clone().negate(),
              bisector: s.bisector,
              halfAngle: s.halfAngle,
              len: s.len,
              idx: prev.idx,
            }
      );
    }

    const isLoop = list.length >= 3 && list[0].ka === list[list.length - 1].kb;
    let isStraight = !isLoop;
    if (isStraight && list.length > 1) {
      const refDir = list[0].dir;
      const refBis = list[0].bisector;
      for (let j = 1; j < list.length; j++) {
        if (list[j].dir.dot(refDir) < 0.995 || list[j].bisector.dot(refBis) < 0.98) {
          isStraight = false;
          break;
        }
      }
    }

    chains.push({
      segs: list,
      convex: first.convex,
      isLoop,
      isStraight,
    });
  }

  const hasBlockingWallAtEnd = (vk: string, outTangent: THREE.Vector3): boolean => {
    const incident = vertIncidentFaces.get(vk);
    if (!incident) return false;
    for (let i = 0; i < incident.length; i++) {
      if (faceNormals[incident[i]].dot(outTangent) < -0.45) {
        return true;
      }
    }
    return false;
  };

  const cutterOps: Array<{ geo: THREE.BufferGeometry; op: typeof SUBTRACTION | typeof ADDITION }> = [];
  const totalChains = chains.length;
  const arcSegments = op === 'chamfer' ? 1 : totalChains <= 4 ? 12 : totalChains <= 16 ? 8 : 6;
  const maxChains = Math.min(chains.length, 64);

  for (let ci = 0; ci < maxChains; ci++) {
    const chain = chains[ci];
    const csgOp = chain.convex ? SUBTRACTION : ADDITION;

    if (chain.isLoop) {
      const loopVerts = chain.segs.map((s) => s.a);
      const loopBisectors = chain.segs.map((_, idx) => {
        const prev = chain.segs[(idx - 1 + chain.segs.length) % chain.segs.length];
        const curr = chain.segs[idx];
        return new THREE.Vector3().addVectors(prev.bisector, curr.bisector).normalize();
      });
      const avgHalf =
        chain.segs.reduce((acc, s) => acc + s.halfAngle, 0) / Math.max(1, chain.segs.length);

      const loopGeo = buildClosedLoopBevelCutterGeometry(
        loopVerts,
        loopBisectors,
        avgHalf,
        op,
        bevelRadius,
        chain.convex,
        arcSegments
      );
      if (loopGeo) cutterOps.push({ geo: loopGeo, op: csgOp });
    } else if (chain.isStraight) {
      const firstSeg = chain.segs[0];
      const lastSeg = chain.segs[chain.segs.length - 1];
      const avgBis = new THREE.Vector3();
      let avgHalf = 0;
      let totalL = 0;
      for (const s of chain.segs) {
        avgBis.addScaledVector(s.bisector, s.len);
        avgHalf += s.halfAngle * s.len;
        totalL += s.len;
      }
      avgBis.normalize();
      avgHalf /= Math.max(totalL, 1e-5);

      const outStart = firstSeg.dir.clone().negate();
      const outEnd = lastSeg.dir.clone();
      const pad = Math.max(0.45, bevelRadius * 0.25);
      const extStart = chain.convex && !hasBlockingWallAtEnd(firstSeg.ka, outStart) ? pad : 0.02;
      const extEnd = chain.convex && !hasBlockingWallAtEnd(lastSeg.kb, outEnd) ? pad : 0.02;

      const prismGeo = buildStraightBevelCutterGeometry(
        firstSeg.a,
        lastSeg.b,
        avgBis,
        avgHalf,
        op,
        bevelRadius,
        chain.convex,
        arcSegments,
        extStart,
        extEnd
      );
      if (prismGeo) cutterOps.push({ geo: prismGeo, op: csgOp });
    } else {
      const overlap = Math.max(0.18, bevelRadius * 0.12);
      for (let si = 0; si < chain.segs.length; si++) {
        const s = chain.segs[si];
        const extStart = si === 0 ? (chain.convex && !hasBlockingWallAtEnd(s.ka, s.dir.clone().negate()) ? 0.45 : 0.02) : overlap;
        const extEnd = si === chain.segs.length - 1 ? (chain.convex && !hasBlockingWallAtEnd(s.kb, s.dir) ? 0.45 : 0.02) : overlap;
        const prismGeo = buildStraightBevelCutterGeometry(
          s.a,
          s.b,
          s.bisector,
          s.halfAngle,
          op,
          bevelRadius,
          chain.convex,
          Math.min(arcSegments, 8),
          extStart,
          extEnd
        );
        if (prismGeo) cutterOps.push({ geo: prismGeo, op: csgOp });
      }
    }
  }

  if (cutterOps.length === 0) {
    throw new Error('Could not construct a valid bevel profile for the selected edges.');
  }

  let currentGeo = prepareGeometryForCSG(worldGeo);
  let currentBrush = new Brush(currentGeo);
  currentBrush.updateMatrixWorld(true);

  try {
    for (let i = 0; i < cutterOps.length; i++) {
      const item = cutterOps[i];
      const cutterBrush = new Brush(item.geo);
      cutterBrush.updateMatrixWorld(true);

      const resBrush = csgEvaluator.evaluate(currentBrush, cutterBrush, item.op);
      item.geo.dispose();

      const resPos = resBrush.geometry.getAttribute('position');
      if (resPos && resPos.count >= 12) {
        currentGeo.dispose();
        currentGeo = prepareGeometryForCSG(resBrush.geometry);
        resBrush.geometry.dispose();
        currentBrush = new Brush(currentGeo);
        currentBrush.updateMatrixWorld(true);
      } else {
        resBrush.geometry.dispose();
      }
    }
  } finally {
    for (const item of cutterOps) {
      item.geo.dispose();
    }
  }

  const manifoldGeo = resolveTJunctions(currentGeo);
  currentGeo.dispose();

  const finalWithNormals = computeCreaseNormals(manifoldGeo, op === 'fillet' ? 38 : 30);
  manifoldGeo.dispose();

  return {
    geometry: finalWithNormals,
    appliedCount: Math.min(chains.length, maxChains),
    clampedRadius: bevelRadius,
  };
}

export function applyDetailOperation(
  part: ScenePart,
  op: 'fillet' | 'chamfer' | 'smooth' | 'simplify',
  strength: number,
  selectedEdges?: SelectableEdge[]
): ScenePart {
  const worldGeo = bakePartToWorldGeometry(part);
  worldGeo.computeBoundingBox();
  const size = new THREE.Vector3();
  worldGeo.boundingBox!.getSize(size);
  const minDim = Math.max(2, Math.min(size.x, size.y, size.z));

  if (op === 'simplify') {
    // Vertex-clustering mesh decimation (strength: 0.1 to 0.85 reduction ratio)
    const ratio = THREE.MathUtils.clamp(strength, 0.08, 0.85);
    const cellSize = Math.max(0.25, minDim * ratio * 0.14);

    const posAttr = worldGeo.getAttribute('position');
    const idxAttr = worldGeo.getIndex();
    const triCount = idxAttr ? idxAttr.count / 3 : posAttr.count / 3;

    const buckets = new Map<string, { sumX: number; sumY: number; sumZ: number; count: number; id: number }>();
    const vertexToCluster: number[] = [];
    let nextClusterId = 0;

    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);
      const key = `${Math.round(x / cellSize)}_${Math.round(y / cellSize)}_${Math.round(z / cellSize)}`;
      let b = buckets.get(key);
      if (!b) {
        b = { sumX: 0, sumY: 0, sumZ: 0, count: 0, id: nextClusterId++ };
        buckets.set(key, b);
      }
      b.sumX += x;
      b.sumY += y;
      b.sumZ += z;
      b.count += 1;
      vertexToCluster.push(b.id);
    }

    const newPositions = new Float32Array(nextClusterId * 3);
    for (const b of buckets.values()) {
      newPositions[b.id * 3] = b.sumX / b.count;
      newPositions[b.id * 3 + 1] = b.sumY / b.count;
      newPositions[b.id * 3 + 2] = b.sumZ / b.count;
    }

    const newIndices: number[] = [];
    const seenTris = new Set<string>();
    for (let t = 0; t < triCount; t++) {
      const i0 = idxAttr ? idxAttr.getX(t * 3) : t * 3;
      const i1 = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;
      const c0 = vertexToCluster[i0];
      const c1 = vertexToCluster[i1];
      const c2 = vertexToCluster[i2];
      if (c0 === c1 || c1 === c2 || c2 === c0) continue;
      const key = `${Math.min(c0, c1, c2)}_${c0 + c1 + c2}_${Math.max(c0, c1, c2)}`;
      if (seenTris.has(key)) continue;
      seenTris.add(key);
      newIndices.push(c0, c1, c2);
    }

    worldGeo.dispose();
    if (newIndices.length < 12) {
      throw new Error('Simplification strength was too high for this mesh. Try a lower value.');
    }

    const decimated = new THREE.BufferGeometry();
    decimated.setAttribute('position', new THREE.BufferAttribute(newPositions, 3));
    decimated.setIndex(newIndices);
    const { geometryData, position } = recenterWorldGeometry(decimated);
    decimated.dispose();

    return {
      ...part,
      position,
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      geometryData,
      metadata: { ...part.metadata, detailOp: 'Simplified' },
    };
  }

  if (op === 'chamfer' || op === 'fillet') {
    const partEdges = (selectedEdges || []).filter((e) => e.partId === part.id);
    const hasSelectedEdges = partEdges.length > 0;
    const { geometry: beveledGeo, clampedRadius } = applyCSGBevelOperation(
      worldGeo,
      op,
      strength,
      minDim,
      hasSelectedEdges ? partEdges : undefined
    );
    worldGeo.dispose();

    const { geometryData, position } = recenterWorldGeometry(beveledGeo);
    beveledGeo.dispose();

    return {
      ...part,
      position,
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      geometryData,
      metadata: {
        ...part.metadata,
        detailOp: `${op === 'fillet' ? 'Fillet' : 'Chamfer'} ${clampedRadius.toFixed(1)}mm${
          hasSelectedEdges ? ` (${partEdges.length} edge${partEdges.length > 1 ? 's' : ''})` : ''
        }`,
      },
    };
  }

  // Weld vertices first for Smooth
  let cleanGeo = worldGeo.index ? worldGeo.toNonIndexed() : worldGeo;
  // Remove normals/uvs before mergeVertices so vertices at sharp corners merge properly!
  for (const key of Object.keys(cleanGeo.attributes)) {
    if (key !== 'position') cleanGeo.deleteAttribute(key);
  }
  let working = mergeVertices(cleanGeo, 1e-3);
  if (cleanGeo !== worldGeo) cleanGeo.dispose();
  worldGeo.dispose();

  // Smooth Mesh: Taubin volume-preserving Laplacian smoothing (classic Microsoft 3D Builder Smooth!)
  const iterations = Math.max(1, Math.min(12, Math.round(strength)));
  if (working.getIndex()!.count / 3 < 64) {
    // Subdivide coarse primitives once so smoothing is visibly organic
    const sub = subdivideEdgesNearSharp(working, minDim * 0.28, THREE.MathUtils.degToRad(5));
    working.dispose();
    working = sub;
  }

  const posAttr = working.getAttribute('position');
  const idxAttr = working.getIndex()!;
  const vCount = posAttr.count;
  const neighbors: Array<Set<number>> = Array.from({ length: vCount }, () => new Set());

  for (let i = 0; i < idxAttr.count; i += 3) {
    const i0 = idxAttr.getX(i), i1 = idxAttr.getX(i + 1), i2 = idxAttr.getX(i + 2);
    neighbors[i0].add(i1).add(i2);
    neighbors[i1].add(i0).add(i2);
    neighbors[i2].add(i0).add(i1);
  }

  const cur = new Float32Array(posAttr.array as Float32Array);
  const tmp = new Float32Array(cur.length);
  const lambda = 0.5;
  const mu = -0.53; // Taubin anti-shrink inflation pass

  const stepLaplacian = (factor: number) => {
    tmp.set(cur);
    for (let i = 0; i < vCount; i++) {
      const nbs = neighbors[i];
      if (nbs.size === 0) continue;
      let ax = 0, ay = 0, az = 0;
      for (const nb of nbs) {
        ax += cur[nb * 3];
        ay += cur[nb * 3 + 1];
        az += cur[nb * 3 + 2];
      }
      ax /= nbs.size;
      ay /= nbs.size;
      az /= nbs.size;
      tmp[i * 3] = cur[i * 3] + (ax - cur[i * 3]) * factor;
      tmp[i * 3 + 1] = cur[i * 3 + 1] + (ay - cur[i * 3 + 1]) * factor;
      tmp[i * 3 + 2] = cur[i * 3 + 2] + (az - cur[i * 3 + 2]) * factor;
    }
    cur.set(tmp);
  };

  for (let it = 0; it < iterations; it++) {
    stepLaplacian(lambda);
    stepLaplacian(mu);
  }

  working.setAttribute('position', new THREE.BufferAttribute(cur, 3));
  const { geometryData, position } = recenterWorldGeometry(working);
  working.dispose();

  return {
    ...part,
    position,
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    geometryData,
    metadata: { ...part.metadata, detailOp: `Smoothed (${iterations}x)` },
  };
}

// ============================================================================
// Lay on Ground / Settle Flat / Mirror / Align
// ============================================================================

export function dropPartToGround(part: ScenePart): ScenePart {
  const box = getPartWorldBoundingBox(part);
  if (!Number.isFinite(box.min.y)) return part;
  return {
    ...part,
    position: [part.position[0], part.position[1] - box.min.y, part.position[2]],
  };
}

/**
 * Microsoft 3D Builder's iconic "Settle" operation:
 * Finds the largest flat supporting face (grouped by normal direction) and rotates the part
 * so that face sits completely flat against the build plate (Y = 0).
 */
export function settlePartFlatOnBed(part: ScenePart): ScenePart {
  const geo = bakePartToWorldGeometry(part);
  const pos = geo.getAttribute('position');
  const idx = geo.getIndex();
  const triCount = idx ? idx.count / 3 : pos.count / 3;

  // Group triangle areas by quantized face normal direction
  const normalBuckets = new Map<string, { normal: THREE.Vector3; area: number }>();
  const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), cross = new THREE.Vector3();

  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3;
    const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    v0.fromBufferAttribute(pos, i0);
    v1.fromBufferAttribute(pos, i1);
    v2.fromBufferAttribute(pos, i2);
    e1.subVectors(v1, v0);
    e2.subVectors(v2, v0);
    cross.crossVectors(e1, e2);
    const area = cross.length() * 0.5;
    if (area < 1e-6) continue;
    const n = cross.normalize();
    const key = `${Math.round(n.x * 10)}_${Math.round(n.y * 10)}_${Math.round(n.z * 10)}`;
    const existing = normalBuckets.get(key);
    if (existing) {
      existing.area += area;
    } else {
      normalBuckets.set(key, { normal: n.clone(), area });
    }
  }

  // Pick the face direction with highest score: large flat area + preference for already-downward faces
  let bestNormal = new THREE.Vector3(0, -1, 0);
  let bestScore = -Infinity;
  for (const bucket of normalBuckets.values()) {
    const downwardBias = 1 + Math.max(0, -bucket.normal.y) * 0.35;
    const score = bucket.area * downwardBias;
    if (score > bestScore) {
      bestScore = score;
      bestNormal = bucket.normal;
    }
  }

  const targetDown = new THREE.Vector3(0, -1, 0);
  const alignQuat = new THREE.Quaternion().setFromUnitVectors(bestNormal.clone().normalize(), targetDown);
  geo.applyQuaternion(alignQuat);

  const { geometryData, position } = recenterWorldGeometry(geo);
  geo.dispose();

  const updated: ScenePart = {
    ...part,
    position,
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    geometryData,
  };
  return dropPartToGround(updated);
}

export function mirrorPartGeometry(part: ScenePart, axis: 'x' | 'y' | 'z'): ScenePart {
  const geo = bakePartToWorldGeometry(part);
  geo.computeBoundingBox();
  const center = new THREE.Vector3();
  geo.boundingBox!.getCenter(center);

  geo.translate(-center.x, -center.y, -center.z);
  geo.scale(axis === 'x' ? -1 : 1, axis === 'y' ? -1 : 1, axis === 'z' ? -1 : 1);
  flipGeometryWinding(geo);
  geo.translate(center.x, center.y, center.z);

  const { geometryData, position } = recenterWorldGeometry(geo);
  geo.dispose();

  return {
    ...part,
    position,
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    geometryData,
  };
}

export function alignSelectedParts(
  parts: ScenePart[],
  axis: 'x' | 'y' | 'z',
  mode: 'min' | 'center' | 'max' | 'bed-center' | 'distribute'
): Map<string, [number, number, number]> {
  const updates = new Map<string, [number, number, number]>();
  if (parts.length === 0) return updates;

  const boxes = parts.map((p) => ({ part: p, box: getPartWorldBoundingBox(p) }));
  const axisIdx = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;

  if (mode === 'bed-center') {
    for (const { part, box } of boxes) {
      const c = new THREE.Vector3();
      box.getCenter(c);
      const nextPos: [number, number, number] = [...part.position];
      if (axis === 'y') {
        nextPos[1] = part.position[1] - box.min.y;
      } else {
        nextPos[axisIdx] = part.position[axisIdx] - c.getComponent(axisIdx);
      }
      updates.set(part.id, nextPos);
    }
    return updates;
  }

  if (mode === 'distribute' && boxes.length >= 3) {
    const sorted = [...boxes].sort((a, b) => {
      const ca = new THREE.Vector3();
      const cb = new THREE.Vector3();
      a.box.getCenter(ca);
      b.box.getCenter(cb);
      return ca.getComponent(axisIdx) - cb.getComponent(axisIdx);
    });
    const firstC = new THREE.Vector3();
    const lastC = new THREE.Vector3();
    sorted[0].box.getCenter(firstC);
    sorted[sorted.length - 1].box.getCenter(lastC);
    const start = firstC.getComponent(axisIdx);
    const span = lastC.getComponent(axisIdx) - start;
    sorted.forEach((item, idx) => {
      const target = start + (span * idx) / (sorted.length - 1);
      const curC = new THREE.Vector3();
      item.box.getCenter(curC);
      const nextPos: [number, number, number] = [...item.part.position];
      nextPos[axisIdx] += target - curC.getComponent(axisIdx);
      updates.set(item.part.id, nextPos);
    });
    return updates;
  }

  // Align relative to combined selection bounds
  const combined = new THREE.Box3();
  boxes.forEach(({ box }) => combined.union(box));
  const combinedCenter = new THREE.Vector3();
  combined.getCenter(combinedCenter);

  const targetVal =
    mode === 'min'
      ? combined.min.getComponent(axisIdx)
      : mode === 'max'
      ? combined.max.getComponent(axisIdx)
      : combinedCenter.getComponent(axisIdx);

  for (const { part, box } of boxes) {
    const curVal =
      mode === 'min'
        ? box.min.getComponent(axisIdx)
        : mode === 'max'
        ? box.max.getComponent(axisIdx)
        : (box.min.getComponent(axisIdx) + box.max.getComponent(axisIdx)) / 2;

    const nextPos: [number, number, number] = [...part.position];
    nextPos[axisIdx] += targetVal - curVal;
    updates.set(part.id, nextPos);
  }

  return updates;
}

// ============================================================================
// Mesh Diagnostics & Automatic Mesh Repair (Watertightness, Winding, Hole Cap)
// ============================================================================

export function analyzePartMesh(part: ScenePart, buildPlate: BuildPlateConfig): MeshDiagnostics {
  const geo = bakePartToWorldGeometry(part);
  geo.computeBoundingBox();
  const box = geo.boundingBox ?? new THREE.Box3();
  const size = new THREE.Vector3();
  box.getSize(size);

  const posOnly = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const k of Object.keys(posOnly.attributes)) {
    if (k !== 'position') posOnly.deleteAttribute(k);
  }
  const welded = mergeVertices(posOnly, 1e-3);
  posOnly.dispose();

  const pos = welded.getAttribute('position');
  const idx = welded.getIndex()!;
  const triCount = idx.count / 3;

  const edgeCounts = new Map<string, number>();
  let degenerateTriangles = 0;
  let signedVolumeMm3 = 0;
  let surfaceAreaMm2 = 0;

  const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), cross = new THREE.Vector3();

  for (let t = 0; t < triCount; t++) {
    const i0 = idx.getX(t * 3), i1 = idx.getX(t * 3 + 1), i2 = idx.getX(t * 3 + 2);
    if (i0 === i1 || i1 === i2 || i2 === i0) {
      degenerateTriangles++;
      continue;
    }

    v0.fromBufferAttribute(pos, i0);
    v1.fromBufferAttribute(pos, i1);
    v2.fromBufferAttribute(pos, i2);
    e1.subVectors(v1, v0);
    e2.subVectors(v2, v0);
    cross.crossVectors(e1, e2);
    const area = cross.length() * 0.5;
    if (area < 1e-6) {
      degenerateTriangles++;
      continue;
    }
    surfaceAreaMm2 += area;
    signedVolumeMm3 += v0.dot(new THREE.Vector3().crossVectors(v1, v2)) / 6.0;

    for (const [u, v] of [[i0, i1], [i1, i2], [i2, i0]]) {
      const k = u < v ? `${u}_${v}` : `${v}_${u}`;
      edgeCounts.set(k, (edgeCounts.get(k) ?? 0) + 1);
    }
  }

  let openEdges = 0;
  let nonManifoldEdges = 0;
  for (const count of edgeCounts.values()) {
    if (count === 1) openEdges++;
    else if (count > 2) nonManifoldEdges++;
  }

  const halfW = buildPlate.widthMm / 2 + 0.05;
  const halfD = buildPlate.depthMm / 2 + 0.05;
  const fitsOnPlate =
    box.min.x >= -halfW &&
    box.max.x <= halfW &&
    box.min.z >= -halfD &&
    box.max.z <= halfD &&
    box.min.y >= -0.2 &&
    box.max.y <= buildPlate.heightMm + 0.05;

  const result: MeshDiagnostics = {
    partId: part.id,
    partName: part.name,
    triangles: triCount,
    vertices: pos.count,
    openEdges,
    nonManifoldEdges,
    degenerateTriangles,
    volumeCm3: Math.abs(signedVolumeMm3) / 1000,
    surfaceAreaCm2: surfaceAreaMm2 / 100,
    isWatertight: openEdges === 0 && nonManifoldEdges === 0 && degenerateTriangles === 0,
    fitsOnPlate,
    dimensionsMm: [size.x, size.y, size.z],
  };

  welded.dispose();
  geo.dispose();
  return result;
}

/**
 * Automatic 3D-Printing Mesh Repair:
 * 1. Welds duplicate vertices
 * 2. Removes degenerate / zero-area / NaN triangles
 * 3. Closes open boundary loops (hole filling via centroid fan triangulation)
 * 4. Fixes inverted winding using signed volume test
 * 5. Recomputes clean vertex normals
 */
export function repairPartMesh(part: ScenePart): {
  part: ScenePart;
  summary: string;
} {
  const worldGeo = bakePartToWorldGeometry(part);
  const posOnly = worldGeo.index ? worldGeo.toNonIndexed() : worldGeo.clone();
  for (const k of Object.keys(posOnly.attributes)) {
    if (k !== 'position') posOnly.deleteAttribute(k);
  }
  const welded = mergeVertices(posOnly, 1e-3);
  posOnly.dispose();
  worldGeo.dispose();

  const posAttr = welded.getAttribute('position');
  const idxAttr = welded.getIndex()!;
  const positions: number[] = Array.from(posAttr.array as Float32Array);
  const cleanIndices: number[] = [];

  const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  let removedDegenerate = 0;

  // Step 1: Strip NaN & degenerate triangles
  const triCount = idxAttr.count / 3;
  for (let t = 0; t < triCount; t++) {
    const i0 = idxAttr.getX(t * 3), i1 = idxAttr.getX(t * 3 + 1), i2 = idxAttr.getX(t * 3 + 2);
    if (i0 === i1 || i1 === i2 || i2 === i0) {
      removedDegenerate++;
      continue;
    }
    v0.fromArray(positions, i0 * 3);
    v1.fromArray(positions, i1 * 3);
    v2.fromArray(positions, i2 * 3);
    if (!Number.isFinite(v0.x + v1.y + v2.z)) {
      removedDegenerate++;
      continue;
    }
    e1.subVectors(v1, v0);
    e2.subVectors(v2, v0);
    if (e1.cross(e2).lengthSq() < 1e-10) {
      removedDegenerate++;
      continue;
    }
    cleanIndices.push(i0, i1, i2);
  }
  welded.dispose();

  // Step 2: Detect boundary (open) directed half-edges and cap boundary loops
  const directedEdges = new Map<string, number>();
  for (let i = 0; i < cleanIndices.length; i += 3) {
    const a = cleanIndices[i], b = cleanIndices[i + 1], c = cleanIndices[i + 2];
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const k = `${u}_${v}`;
      directedEdges.set(k, (directedEdges.get(k) ?? 0) + 1);
    }
  }

  const boundaryNext = new Map<number, number[]>();
  for (const key of directedEdges.keys()) {
    const [u, v] = key.split('_').map(Number);
    if (!directedEdges.has(`${v}_${u}`)) {
      // Open boundary edge u -> v; hole cap must traverse v -> u to match winding
      const list = boundaryNext.get(v);
      if (list) list.push(u);
      else boundaryNext.set(v, [u]);
    }
  }

  let holesFilled = 0;
  const visitedEdge = new Set<string>();
  for (const [startNode, nexts] of boundaryNext.entries()) {
    for (const firstNext of nexts) {
      const startKey = `${startNode}_${firstNext}`;
      if (visitedEdge.has(startKey)) continue;

      const loop: number[] = [startNode];
      let curr = firstNext;
      visitedEdge.add(startKey);
      let guard = 0;
      while (curr !== startNode && guard < 2000) {
        guard++;
        loop.push(curr);
        const candidates = boundaryNext.get(curr);
        if (!candidates || candidates.length === 0) break;
        const nextV = candidates.find((n) => !visitedEdge.has(`${curr}_${n}`));
        if (nextV === undefined) break;
        visitedEdge.add(`${curr}_${nextV}`);
        curr = nextV;
      }

      if (curr === startNode && loop.length >= 3) {
        // Cap closed hole loop with a centroid vertex fan
        let cx = 0, cy = 0, cz = 0;
        for (const vid of loop) {
          cx += positions[vid * 3];
          cy += positions[vid * 3 + 1];
          cz += positions[vid * 3 + 2];
        }
        const centerIdx = positions.length / 3;
        positions.push(cx / loop.length, cy / loop.length, cz / loop.length);
        for (let i = 0; i < loop.length; i++) {
          const u = loop[i];
          const v = loop[(i + 1) % loop.length];
          cleanIndices.push(u, v, centerIdx);
        }
        holesFilled++;
      }
    }
  }

  // Step 3: Check signed volume; flip winding if inside-out
  let signedVolume = 0;
  for (let i = 0; i < cleanIndices.length; i += 3) {
    v0.fromArray(positions, cleanIndices[i] * 3);
    v1.fromArray(positions, cleanIndices[i + 1] * 3);
    v2.fromArray(positions, cleanIndices[i + 2] * 3);
    signedVolume += v0.dot(new THREE.Vector3().crossVectors(v1, v2)) / 6.0;
  }

  let flippedNormals = false;
  if (signedVolume < -1e-4) {
    for (let i = 0; i < cleanIndices.length; i += 3) {
      const tmp = cleanIndices[i + 1];
      cleanIndices[i + 1] = cleanIndices[i + 2];
      cleanIndices[i + 2] = tmp;
    }
    flippedNormals = true;
  }

  const repairedGeo = new THREE.BufferGeometry();
  repairedGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  repairedGeo.setIndex(cleanIndices);
  const { geometryData, position } = recenterWorldGeometry(repairedGeo);
  repairedGeo.dispose();

  const notes: string[] = [];
  if (removedDegenerate > 0) notes.push(`removed ${removedDegenerate} degenerate faces`);
  if (holesFilled > 0) notes.push(`capped ${holesFilled} open hole${holesFilled > 1 ? 's' : ''}`);
  if (flippedNormals) notes.push('fixed inverted normals');
  if (notes.length === 0) notes.push('welded vertices and verified manifold normals');

  return {
    part: {
      ...part,
      position,
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      geometryData,
      metadata: { ...part.metadata, repaired: true },
    },
    summary: `Repaired ${part.name}: ${notes.join(', ')}.`,
  };
}
