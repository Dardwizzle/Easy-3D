import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import JSZip from 'jszip';
import { ProjectSnapshot, ScenePart } from '../types/model';
import {
  bakePartToWorldGeometry,
  getPartWorldBoundingBox,
  generateId,
  PART_PALETTE,
  recenterWorldGeometry,
} from './geometryKernel';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Downloads a static support guide from /docs/<filename> using same-origin fetch + Blob URL.
 * This prevents preview proxy frames from intercepting direct <a href> downloads with HTML cookie pages.
 */
export async function downloadSupportDoc(filename: string): Promise<void> {
  const res = await fetch(`/docs/${encodeURIComponent(filename)}`, {
    credentials: 'same-origin',
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`Could not download ${filename} (HTTP ${res.status}).`);
  }
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('text/html')) {
    throw new Error('Browser blocked the direct file download; try downloading from a standalone tab or GitHub.');
  }
  const blob = await res.blob();
  triggerDownload(blob, filename);
}

function sanitizeFilename(name: string, ext: string): string {
  const base = (name || 'Easy3D_Model').replace(/[^a-zA-Z0-9_\-. ]+/g, '').trim() || 'Easy3D_Model';
  return base.toLowerCase().endsWith(ext) ? base : `${base}${ext}`;
}

/**
 * Converts a Three.js Y-up geometry to standard 3D-printing Z-up coordinate system
 * (rotateX +90°) so exported models sit upright in slicers (Bambu, PrusaSlicer, Cura).
 */
function toZUpGeometry(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const copy = geo.clone();
  copy.rotateX(Math.PI / 2);
  copy.computeVertexNormals();
  return copy;
}

/**
 * Converts imported Z-up 3D-printing mesh (STL/3MF) into Three.js Y-up (rotateX -90°).
 */
function fromZUpGeometry(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const copy = geo.clone();
  copy.rotateX(-Math.PI / 2);
  copy.computeVertexNormals();
  return copy;
}

// ============================================================================
// EXPORT: STL, OBJ, 3MF, and .e3d Project
// ============================================================================

export function exportPartsToSTL(parts: ScenePart[], projectName: string, binary = true): void {
  const visibleParts = parts.filter((p) => p.visible);
  const list = visibleParts.length > 0 ? visibleParts : parts;
  if (list.length === 0) throw new Error('No parts available to export.');

  const group = new THREE.Group();
  const tempGeos: THREE.BufferGeometry[] = [];
  const mat = new THREE.MeshBasicMaterial();

  for (const part of list) {
    const worldGeo = bakePartToWorldGeometry(part);
    const zUpRaw = toZUpGeometry(worldGeo);
    worldGeo.dispose();

    // Weld position-only vertices so 3MF stores a clean, compact, indexed manifold mesh
    const posOnly = new THREE.BufferGeometry();
    posOnly.setAttribute('position', zUpRaw.getAttribute('position').clone());
    if (zUpRaw.index) posOnly.setIndex(zUpRaw.index.clone());
    zUpRaw.dispose();
    const zUp = mergeVertices(posOnly, 1e-4);
    posOnly.dispose();
    tempGeos.push(zUp);
    group.add(new THREE.Mesh(zUp, mat));
  }

  const exporter = new STLExporter();
  const result = exporter.parse(group, { binary });
  tempGeos.forEach((g) => g.dispose());
  mat.dispose();

  const blob =
    result instanceof DataView
      ? new Blob([result.buffer.slice(result.byteOffset, result.byteOffset + result.byteLength) as ArrayBuffer], {
          type: 'application/octet-stream',
        })
      : new Blob([result], { type: 'text/plain;charset=utf-8' });

  triggerDownload(blob, sanitizeFilename(projectName, '.stl'));
}

export function exportPartsToOBJ(parts: ScenePart[], projectName: string): void {
  const visibleParts = parts.filter((p) => p.visible);
  const list = visibleParts.length > 0 ? visibleParts : parts;
  if (list.length === 0) throw new Error('No parts available to export.');

  const group = new THREE.Group();
  const tempGeos: THREE.BufferGeometry[] = [];
  const mat = new THREE.MeshBasicMaterial();

  for (const part of list) {
    const worldGeo = bakePartToWorldGeometry(part);
    tempGeos.push(worldGeo);
    const mesh = new THREE.Mesh(worldGeo, mat);
    mesh.name = part.name.replace(/\s+/g, '_');
    group.add(mesh);
  }

  const exporter = new OBJExporter();
  const objText = exporter.parse(group);
  tempGeos.forEach((g) => g.dispose());
  mat.dispose();

  const blob = new Blob([objText], { type: 'text/plain;charset=utf-8' });
  triggerDownload(blob, sanitizeFilename(projectName, '.obj'));
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function exportPartsTo3MF(parts: ScenePart[], projectName: string): Promise<void> {
  const visibleParts = parts.filter((p) => p.visible);
  const list = visibleParts.length > 0 ? visibleParts : parts;
  if (list.length === 0) throw new Error('No parts available to export.');

  const materialsXml: string[] = [];
  const objectsXml: string[] = [];
  const buildItemsXml: string[] = [];

  list.forEach((part, idx) => {
    const objectId = idx + 2; // id 1 reserved for basematerials
    const hex = part.color.startsWith('#') ? part.color.toUpperCase() : '#3B82F6';
    materialsXml.push(`        <base name="${escapeXml(part.name)}" displaycolor="${hex}FF" />`);

    const worldGeo = bakePartToWorldGeometry(part);
    const zUpRaw = toZUpGeometry(worldGeo);
    worldGeo.dispose();

    // Weld position-only vertices so 3MF stores a clean, compact, indexed manifold mesh
    const posOnly = new THREE.BufferGeometry();
    posOnly.setAttribute('position', zUpRaw.getAttribute('position').clone());
    if (zUpRaw.index) posOnly.setIndex(zUpRaw.index.clone());
    zUpRaw.dispose();
    const zUp = mergeVertices(posOnly, 1e-4);
    posOnly.dispose();

    const pos = zUp.getAttribute('position');
    const index = zUp.getIndex();

    const vertsLines: string[] = [];
    for (let i = 0; i < pos.count; i++) {
      vertsLines.push(
        `          <vertex x="${pos.getX(i).toFixed(4)}" y="${pos.getY(i).toFixed(4)}" z="${pos.getZ(i).toFixed(4)}" />`
      );
    }

    const triLines: string[] = [];
    const triCount = index ? index.count / 3 : pos.count / 3;
    for (let t = 0; t < triCount; t++) {
      const v1 = index ? index.getX(t * 3) : t * 3;
      const v2 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const v3 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
      triLines.push(`          <triangle v1="${v1}" v2="${v2}" v3="${v3}" />`);
    }

    zUp.dispose();

    objectsXml.push(`      <object id="${objectId}" type="model" name="${escapeXml(part.name)}" pid="1" pindex="${idx}">
        <mesh>
          <vertices>
${vertsLines.join('\n')}
          </vertices>
          <triangles>
${triLines.join('\n')}
          </triangles>
        </mesh>
      </object>`);

    buildItemsXml.push(`    <item objectid="${objectId}" />`);
  });

  const modelXml = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
  <metadata name="Application">Easy 3D</metadata>
  <metadata name="Title">${escapeXml(projectName)}</metadata>
  <resources>
    <basematerials id="1">
${materialsXml.join('\n')}
    </basematerials>
${objectsXml.join('\n')}
  </resources>
  <build>
${buildItemsXml.join('\n')}
  </build>
</model>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml" />
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml" />
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" />
</Relationships>`;

  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypesXml);
  zip.file('_rels/.rels', relsXml);
  zip.file('3D/3dmodel.model', modelXml);

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  triggerDownload(blob, sanitizeFilename(projectName, '.3mf'));
}

export function exportProjectFile(snapshot: ProjectSnapshot, filename?: string): void {
  const json = JSON.stringify(snapshot, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  triggerDownload(blob, sanitizeFilename(filename || snapshot.projectName, '.e3d'));
}

// ============================================================================
// IMPORT: STL, OBJ, 3MF, and .e3d Project
// ============================================================================

function normalizeImportedPart(
  geo: THREE.BufferGeometry,
  name: string,
  colorIndex: number,
  customColor?: string
): ScenePart {
  const { geometryData, position } = recenterWorldGeometry(geo);
  geo.dispose();

  const part: ScenePart = {
    id: generateId('import'),
    name,
    groupId: null,
    visible: true,
    locked: false,
    color: customColor || PART_PALETTE[colorIndex % PART_PALETTE.length],
    materialPreset: 'pla-matte',
    position,
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    geometryData,
    sourceKind: 'imported',
  };
  return part;
}

// Preserve relative offsets and millimetre scale across an entire import.
function placeAssembly(parts: ScenePart[]): ScenePart[] {
  const floor = parts.reduce((min, part) => Math.min(min, getPartWorldBoundingBox(part).min.y), Infinity);
  if (!Number.isFinite(floor)) throw new Error('Invalid mesh bounds.');
  return parts.map(part => {
    const [x, y, z] = part.position;
    return { ...part, position: [x, y - floor, z] };
  });
}

async function parse3MFFile(buffer: ArrayBuffer, fallbackName: string, startColorIdx: number): Promise<ScenePart[]> {
  const zip = await JSZip.loadAsync(buffer);

  // Locate the .model entry (standard path is 3D/3dmodel.model)
  let modelFile = zip.file('3D/3dmodel.model');
  if (!modelFile) {
    const match = Object.keys(zip.files).find((k) => k.toLowerCase().endsWith('.model'));
    if (match) modelFile = zip.file(match);
  }
  if (!modelFile) {
    throw new Error('Could not find a 3D model inside this .3mf archive.');
  }

  const xmlText = await modelFile.async('text');
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const modelEl = doc.querySelector('model');
  const unitAttr = (modelEl?.getAttribute('unit') || 'millimeter').toLowerCase();

  const unitScale =
    unitAttr === 'inch'
      ? 25.4
      : unitAttr === 'centimeter'
      ? 10
      : unitAttr === 'meter'
      ? 1000
      : unitAttr === 'micron'
      ? 0.001
      : 1;

  // Extract base material colors if present
  const colorMap = new Map<string, string[]>();
  doc.querySelectorAll('basematerials').forEach((bm) => {
    const id = bm.getAttribute('id') || '';
    const colors: string[] = [];
    bm.querySelectorAll('base').forEach((b) => {
      const dc = b.getAttribute('displaycolor') || '';
      if (dc.startsWith('#') && dc.length >= 7) {
        colors.push(dc.slice(0, 7));
      } else {
        colors.push('');
      }
    });
    colorMap.set(id, colors);
  });

  // Parse all mesh objects
  const objectMap = new Map<
    string,
    { name: string; geometry: THREE.BufferGeometry; color?: string }
  >();

  doc.querySelectorAll('object').forEach((objEl) => {
    const id = objEl.getAttribute('id') || '';
    const meshEl = objEl.querySelector('mesh');
    if (!meshEl) return;

    const verts: number[] = [];
    meshEl.querySelectorAll('vertex').forEach((vEl) => {
      const x = parseFloat(vEl.getAttribute('x') || '0') * unitScale;
      const y = parseFloat(vEl.getAttribute('y') || '0') * unitScale;
      const z = parseFloat(vEl.getAttribute('z') || '0') * unitScale;
      verts.push(x, y, z);
    });

    const indices: number[] = [];
    meshEl.querySelectorAll('triangle').forEach((tEl) => {
      indices.push(
        parseInt(tEl.getAttribute('v1') || '0', 10),
        parseInt(tEl.getAttribute('v2') || '0', 10),
        parseInt(tEl.getAttribute('v3') || '0', 10)
      );
    });

    if (verts.length < 9 || indices.length < 3) return;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setIndex(indices);

    const pid = objEl.getAttribute('pid') || '';
    const pindex = parseInt(objEl.getAttribute('pindex') || '0', 10);
    const customColor = colorMap.get(pid)?.[pindex] || undefined;

    objectMap.set(id, {
      name: objEl.getAttribute('name') || `${fallbackName} ${id}`,
      geometry: geo,
      color: customColor,
    });
  });

  const parts: ScenePart[] = [];
  const items = Array.from(doc.querySelectorAll('build > item'));
  const targets =
    items.length > 0
      ? items.map((item) => ({
          objectId: item.getAttribute('objectid') || '',
          transform: item.getAttribute('transform') || '',
        }))
      : Array.from(objectMap.keys()).map((objectId) => ({ objectId, transform: '' }));

  targets.forEach((item, idx) => {
    const obj = objectMap.get(item.objectId);
    if (!obj) return;
    let geo = obj.geometry.clone();

    if (item.transform) {
      const m = item.transform
        .trim()
        .split(/\s+/)
        .map(Number);
      if (m.length === 12 && m.every(Number.isFinite)) {
        // 3MF 4x3 affine matrix (row-major in spec: m00 m01 m02 m10 m11 m12 m20 m21 m22 m30 m31 m32)
        const mat = new THREE.Matrix4().set(
          m[0], m[3], m[6], m[9] * unitScale,
          m[1], m[4], m[7], m[10] * unitScale,
          m[2], m[5], m[8], m[11] * unitScale,
          0, 0, 0, 1
        );
        geo.applyMatrix4(mat);
      }
    }

    const yUp = fromZUpGeometry(geo);
    geo.dispose();
    parts.push(normalizeImportedPart(yUp, obj.name, startColorIdx + idx, obj.color));
  });

  objectMap.forEach((o) => o.geometry.dispose());

  if (parts.length === 0) {
    throw new Error('No valid 3D meshes were found in the .3mf file.');
  }
  return parts;
}

export async function importModelFile(
  file: File,
  existingPartCount: number
): Promise<{ type: 'parts'; parts: ScenePart[] } | { type: 'project'; snapshot: ProjectSnapshot }> {
  const lower = file.name.toLowerCase();
  const baseName = file.name.replace(/\.[^/.]+$/, '') || 'Imported Model';

  if (lower.endsWith('.e3d') || lower.endsWith('.json')) {
    const text = await file.text();
    const parsed = JSON.parse(text) as ProjectSnapshot;
    if (!parsed || !Array.isArray(parsed.parts)) {
      throw new Error('Invalid Easy 3D project file.');
    }
    return { type: 'project', snapshot: parsed };
  }

  if (lower.endsWith('.stl')) {
    const buffer = await file.arrayBuffer();
    const loader = new STLLoader();
    const rawGeo = loader.parse(buffer);
    const yUp = fromZUpGeometry(rawGeo);
    rawGeo.dispose();
    return {
      type: 'parts',
      parts: placeAssembly([normalizeImportedPart(yUp, baseName, existingPartCount)]),
    };
  }

  if (lower.endsWith('.obj')) {
    const text = await file.text();
    const loader = new OBJLoader();
    const group = loader.parse(text);
    const parts: ScenePart[] = [];
    let idx = 0;
    group.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        const geo = mesh.geometry.clone();
        parts.push(
          normalizeImportedPart(
            geo,
            mesh.name || `${baseName} ${idx + 1}`,
            existingPartCount + idx
          )
        );
        idx++;
      }
    });
    if (parts.length === 0) {
      throw new Error('No meshes were found in this OBJ file.');
    }
    return { type: 'parts', parts: placeAssembly(parts) };
  }

  if (lower.endsWith('.3mf')) {
    const buffer = await file.arrayBuffer();
    const parts = await parse3MFFile(buffer, baseName, existingPartCount);
    return { type: 'parts', parts: placeAssembly(parts) };
  }

  throw new Error('Unsupported file format. Import STL, OBJ, 3MF, or Easy 3D (.e3d) project files.');
}
