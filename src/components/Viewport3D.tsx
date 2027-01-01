import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { DEFAULT_LIGHT_THEME, DEFAULT_THEME } from '../engine/storage';
import {
  ActiveTool,
  BooleanOp,
  BuildPlateConfig,
  CameraPreset,
  FaceSide,
  formatUnit,
  MaterialPreset,
  MeasurePoint,
  MeasureState,
  MM_PER_INCH,
  PrimitiveKind,
  ScenePart,
  SelectableEdge,
  ShadingMode,
  SplitPlaneConfig,
  ThemeConfig,
  toDisplayUnit,
  TransformMode,
  Units,
} from '../types/model';
import {
  computeSplitPlaneTransform,
  createCleanFeatureEdgesGeometry,
  deserializeGeometry,
  extractSelectableEdges,
} from '../engine/geometryKernel';

interface Viewport3DProps {
  parts: ScenePart[];
  selectedIds: string[];
  selectedEdges: SelectableEdge[];
  activeTool: ActiveTool;
  transformMode: TransformMode;
  shadingMode: ShadingMode;
  units: Units;
  snapEnabled: boolean;
  gridStepMm: number;
  buildPlate: BuildPlateConfig;
  theme: ThemeConfig;
  isOrthographic: boolean;
  zoomSpeed?: number;
  invertZoom?: boolean;
  showAxisGizmo?: boolean;
  booleanOp?: BooleanOp;
  booleanBaseId?: string | null;
  booleanCutterId?: string | null;
  splitConfig: SplitPlaneConfig;
  measureState: MeasureState;
  cameraRequest: { preset: CameraPreset; seq: number } | null;
  onSelectPart: (id: string | null, additive: boolean, clickedFace?: FaceSide) => void;
  onSelectEdge: (edge: SelectableEdge | null, additive: boolean) => void;
  onDropPrimitive: (kind: PrimitiveKind, worldXZ: [number, number]) => void;
  onTransformCommit: (
    updates: Array<{
      id: string;
      position: [number, number, number];
      rotation: [number, number, number];
      scale: [number, number, number];
    }>
  ) => void;
  onMeasureUpdate: (next: MeasureState) => void;
  onCameraPreset: (preset: CameraPreset) => void;
}

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();

type FaceHandleMeta = {
  handleType: 'face';
  axisIndex: 0 | 1 | 2;
  sign: 1 | -1;
  label: string;
  baseColor: number;
};

type CornerHandleMeta = {
  handleType: 'corner';
  sx: 1 | -1;
  sy: 1 | -1;
  sz: 1 | -1;
  baseColor: number;
};

type DirectHandleMeta = FaceHandleMeta | CornerHandleMeta;

interface DirectDragHUD {
  x: number;
  y: number;
  title: string;
  detail: string;
}

interface HoveredEdgeBadge {
  x: number;
  y: number;
  lengthMm: number;
  isLoop: boolean;
  partName: string;
}

function worldNormalToFaceSide(n: THREE.Vector3): FaceSide {
  const ax = Math.abs(n.x);
  const ay = Math.abs(n.y);
  const az = Math.abs(n.z);
  if (ay >= ax && ay >= az) {
    return n.y >= 0 ? 'top' : 'bottom';
  }
  if (ax >= ay && ax >= az) {
    return n.x >= 0 ? 'right' : 'left';
  }
  return n.z >= 0 ? 'front' : 'back';
}

function getClickedFaceSide(hit: THREE.Intersection, rayDirection?: THREE.Vector3): FaceSide | undefined {
  const mesh = hit.object as THREE.Mesh;
  if (!hit.face) return undefined;
  let worldNormal: THREE.Vector3 | null = null;
  const posAttr = mesh.geometry?.getAttribute('position');
  if (posAttr) {
    _vec3A.fromBufferAttribute(posAttr, hit.face.a).applyMatrix4(mesh.matrixWorld);
    _vec3B.fromBufferAttribute(posAttr, hit.face.b).applyMatrix4(mesh.matrixWorld);
    _vec3C.fromBufferAttribute(posAttr, hit.face.c).applyMatrix4(mesh.matrixWorld);
    const cross = new THREE.Vector3()
      .subVectors(_vec3B, _vec3A)
      .cross(new THREE.Vector3().subVectors(_vec3C, _vec3A));
    if (cross.lengthSq() > 1e-10) {
      worldNormal = cross.normalize();
    }
  }
  if (!worldNormal) {
    const nm = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
    worldNormal = hit.face.normal.clone().applyMatrix3(nm).normalize();
  }
  if (rayDirection && worldNormal.dot(rayDirection) > 0) {
    worldNormal.negate();
  }
  return worldNormalToFaceSide(worldNormal);
}

function disposeGroupResources(group: THREE.Group): void {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  while (group.children.length > 0) {
    const child = group.children[0];
    group.remove(child);
    child.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) geos.add(m.geometry);
      if (m.material) {
        if (Array.isArray(m.material)) m.material.forEach((mt) => mats.add(mt));
        else mats.add(m.material);
      }
    });
  }
  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
}

function rebuildThickEdgeGroup(
  group: THREE.Group,
  edges: SelectableEdge[],
  colorHex: number,
  radiusMm: number,
  renderOrder: number
): void {
  disposeGroupResources(group);
  if (edges.length === 0) return;

  const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1);
  const sphereGeo = new THREE.SphereGeometry(1, 8, 8);
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.96,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const up = new THREE.Vector3(0, 1, 0);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const mid = new THREE.Vector3();
  const q = new THREE.Quaternion();

  for (const edge of edges) {
    const segs = edge.segments;
    for (let i = 0; i < segs.length; i++) {
      const [p0, p1] = segs[i];
      a.set(p0[0], p0[1], p0[2]);
      b.set(p1[0], p1[1], p1[2]);
      dir.subVectors(b, a);
      const len = dir.length();
      if (len < 1e-4) continue;

      mid.addVectors(a, b).multiplyScalar(0.5);
      q.setFromUnitVectors(up, dir.divideScalar(len));

      const rod = new THREE.Mesh(cylGeo, mat);
      rod.position.copy(mid);
      rod.quaternion.copy(q);
      rod.scale.set(radiusMm, len, radiusMm);
      rod.renderOrder = renderOrder;
      group.add(rod);
    }

    // Crisp endpoint caps on non-loop edges so corners read clearly
    if (!edge.isLoop && segs.length > 0) {
      const firstPt = segs[0][0];
      const lastPt = segs[segs.length - 1][1];
      for (const pt of [firstPt, lastPt]) {
        const cap = new THREE.Mesh(sphereGeo, mat);
        cap.position.set(pt[0], pt[1], pt[2]);
        cap.scale.setScalar(radiusMm * 1.25);
        cap.renderOrder = renderOrder + 1;
        group.add(cap);
      }
    }
  }
}

function pointToSegment2D(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): { dist: number; t: number } {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  let t = 0;
  if (lenSq > 1e-8) {
    t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  }
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return { dist: Math.hypot(px - cx, py - cy), t };
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createMaterialForPart(
  color: string,
  preset: MaterialPreset,
  shadingMode: ShadingMode,
  isSoftwareGl: boolean
): THREE.MeshPhysicalMaterial {
  const baseColor = new THREE.Color(color);
  let roughness = 0.55;
  let metalness = 0.05;
  let clearcoat = 0.0;
  let opacity = 1.0;
  let transparent = false;

  switch (preset) {
    case 'pla-matte':
      roughness = 0.62;
      metalness = 0.04;
      clearcoat = 0.05;
      break;
    case 'pla-silk':
      roughness = 0.26;
      metalness = 0.32;
      clearcoat = 0.4;
      break;
    case 'resin-gloss':
      roughness = 0.14;
      metalness = 0.04;
      clearcoat = 0.9;
      break;
    case 'petg-clear':
      roughness = 0.12;
      metalness = 0.02;
      clearcoat = 0.85;
      transparent = true;
      opacity = isSoftwareGl ? 0.58 : 0.62;
      break;
    case 'metal-brushed':
      roughness = 0.24;
      metalness = 0.88;
      clearcoat = 0.15;
      break;
  }

  if (shadingMode === 'xray') {
    transparent = true;
    opacity = 0.36;
  }

  return new THREE.MeshPhysicalMaterial({
    color: baseColor,
    roughness,
    metalness,
    clearcoat,
    clearcoatRoughness: 0.16,
    wireframe: shadingMode === 'wireframe',
    transparent,
    opacity,
    side: shadingMode === 'xray' ? THREE.DoubleSide : THREE.FrontSide,
    polygonOffset: shadingMode === 'solid-edges',
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
}

function createUnitGridShaderMaterial(
  units: Units,
  theme: ThemeConfig
): THREE.ShaderMaterial {
  const isMm = units === 'mm';
  const isDark = theme.mode === 'dark';
  const defaults = isDark ? DEFAULT_THEME : DEFAULT_LIGHT_THEME;
  // The grid shader writes display colors directly. Preserve the brighter inch grid for stock themes.
  const minor = !isMm && theme.minorGridColor === defaults.minorGridColor
    ? defaults.majorGridColor : theme.minorGridColor;
  const major = !isMm && theme.majorGridColor === defaults.majorGridColor
    ? (isDark ? '#eff4f8' : '#010206') : theme.majorGridColor;
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    uniforms: {
      uMinorStep: { value: isMm ? 1.0 : MM_PER_INCH },
      uMajorStep: { value: isMm ? 10.0 : MM_PER_INCH * 5.0 },
      uMinorColor: { value: new THREE.Color(minor).convertLinearToSRGB() },
      uMajorColor: { value: new THREE.Color(major).convertLinearToSRGB() },
      uMinorOpacity: { value: isMm ? (isDark ? 0.34 : 0.28) : isDark ? 0.68 : 0.58 },
      uMajorOpacity: { value: isMm ? (isDark ? 0.72 : 0.62) : isDark ? 0.9 : 0.8 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vWorldXZ;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldXZ = worldPos.xz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uMinorStep;
      uniform float uMajorStep;
      uniform vec3 uMinorColor;
      uniform vec3 uMajorColor;
      uniform float uMinorOpacity;
      uniform float uMajorOpacity;
      varying vec2 vWorldXZ;

      float gridLineMask(vec2 coord, float lineWidthPx) {
        vec2 deriv = fwidth(coord);
        vec2 distToLine = abs(fract(coord - 0.5) - 0.5) / max(deriv, vec2(0.0001));
        float minDist = min(distToLine.x, distToLine.y);
        return 1.0 - clamp(minDist / max(lineWidthPx, 0.5), 0.0, 1.0);
      }

      void main() {
        vec2 minorCoord = vWorldXZ / uMinorStep;
        vec2 majorCoord = vWorldXZ / uMajorStep;

        vec2 minorDeriv = fwidth(minorCoord);
        float minorCellPx = 1.0 / max(max(minorDeriv.x, minorDeriv.y), 0.0001);
        // Keep exact 1-unit squares clearly visible down to ~1.3 screen pixels per square, smoothly fading only when sub-pixel
        float minorFade = smoothstep(0.9, 2.2, minorCellPx);

        float minorMask = gridLineMask(minorCoord, 1.05) * minorFade;
        float majorMask = gridLineMask(majorCoord, 1.45);

        float minorA = minorMask * uMinorOpacity;
        float majorA = majorMask * uMajorOpacity;
        float outA = max(majorA, minorA);

        if (outA < 0.005) discard;

        vec3 outColor = mix(uMinorColor, uMajorColor, clamp(majorMask, 0.0, 1.0));
        gl_FragColor = vec4(outColor, outA);
      }
    `,
  });
}

function createPlateRulerTexture(
  effWidthMm: number,
  units: Units,
  isDark: boolean
): THREE.CanvasTexture {
  const w = 2048;
  const h = 72;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  const halfW = effWidthMm / 2;
  const toCanvasX = (worldX: number) => ((worldX + halfW) / effWidthMm) * w;

  ctx.strokeStyle = isDark ? 'rgba(203, 213, 225, 0.55)' : 'rgba(30, 41, 59, 0.55)';
  ctx.fillStyle = isDark ? 'rgba(203, 213, 225, 0.82)' : 'rgba(30, 41, 59, 0.82)';
  ctx.font = '600 24px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  if (units === 'mm') {
    const labelEvery = effWidthMm > 320 ? 50 : effWidthMm > 160 ? 20 : 10;
    const minTick = Math.ceil(-halfW / 10) * 10;
    const maxTick = Math.floor(halfW / 10) * 10;
    for (let x = minTick; x <= maxTick; x += 10) {
      const cx = toCanvasX(x);
      if (cx < 32 || cx > w - 32) continue;
      const isLabeled = x % labelEvery === 0;
      ctx.lineWidth = isLabeled ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, isLabeled ? 20 : 11);
      ctx.stroke();
      if (isLabeled) {
        ctx.fillText(`${x}`, cx, 24);
      }
    }
  } else {
    const halfIn = halfW / MM_PER_INCH;
    const labelEveryIn = halfIn * 2 > 14 ? 2 : 1;
    const minIn = Math.ceil(-halfIn);
    const maxIn = Math.floor(halfIn);
    for (let inch = minIn; inch <= maxIn; inch += 1) {
      const cx = toCanvasX(inch * MM_PER_INCH);
      if (cx < 32 || cx > w - 32) continue;
      const isLabeled = inch % labelEveryIn === 0;
      ctx.lineWidth = isLabeled ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, isLabeled ? 20 : 11);
      ctx.stroke();
      if (isLabeled) {
        ctx.fillText(`${inch}"`, cx, 24);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createPlateCaptionTexture(
  leftText: string,
  rightText: string,
  isDark: boolean,
  outOfBounds: boolean
): THREE.CanvasTexture {
  const w = 1024;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = outOfBounds
    ? '#ef4444'
    : isDark
    ? 'rgba(203, 213, 225, 0.78)'
    : 'rgba(30, 41, 59, 0.78)';
  ctx.font = '600 28px "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';

  ctx.textAlign = 'left';
  ctx.fillText(leftText, 18, h / 2);

  ctx.textAlign = 'right';
  ctx.fillText(rightText, w - 18, h / 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export const Viewport3D: React.FC<Viewport3DProps> = ({
  parts,
  selectedIds,
  selectedEdges,
  activeTool,
  transformMode,
  shadingMode,
  units,
  snapEnabled,
  gridStepMm,
  buildPlate,
  theme,
  isOrthographic,
  zoomSpeed = 1.0,
  invertZoom = false,
  showAxisGizmo = true,
  booleanOp = 'subtract',
  booleanBaseId = null,
  booleanCutterId = null,
  splitConfig,
  measureState,
  cameraRequest,
  onSelectPart,
  onSelectEdge,
  onDropPrimitive,
  onTransformCommit,
  onMeasureUpdate,
  onCameraPreset,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const axisSvgRef = useRef<SVGSVGElement>(null);
  const effectivePlateDimsRef = useRef<{ widthMm: number; depthMm: number }>({
    widthMm: buildPlate.widthMm,
    depthMm: buildPlate.depthMm,
  });
  const [contextLost, setContextLost] = useState(false);
  const [measureLabelPos, setMeasureLabelPos] = useState<{ x: number; y: number; text: string; sub?: string } | null>(null);
  const [hoverSnapText, setHoverSnapText] = useState<string | null>(null);
  const [hoveredEdgeBadge, setHoveredEdgeBadge] = useState<HoveredEdgeBadge | null>(null);
  const [directHud, setDirectHud] = useState<DirectDragHUD | null>(null);
  const [cursorStyle, setCursorStyle] = useState<string>('default');
  const [viewMenuOpen, setViewMenuOpen] = useState(false);
  const [isTriadDragging, setIsTriadDragging] = useState(false);
  const triadDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    didDrag: boolean;
    clickedAxis: CameraPreset | null;
  } | null>(null);

  const propsRef = useRef({
    parts,
    selectedIds,
    selectedEdges,
    activeTool,
    transformMode,
    shadingMode,
    units,
    snapEnabled,
    gridStepMm,
    buildPlate,
    theme,
    isOrthographic,
    booleanOp,
    booleanBaseId,
    booleanCutterId,
    splitConfig,
    measureState,
    onSelectPart,
    onSelectEdge,
    onDropPrimitive,
    onTransformCommit,
    onMeasureUpdate,
  });
  propsRef.current = {
    parts,
    selectedIds,
    selectedEdges,
    activeTool,
    transformMode,
    shadingMode,
    units,
    snapEnabled,
    gridStepMm,
    buildPlate,
    theme,
    isOrthographic,
    booleanOp,
    booleanBaseId,
    booleanCutterId,
    splitConfig,
    measureState,
    onSelectPart,
    onSelectEdge,
    onDropPrimitive,
    onTransformCommit,
    onMeasureUpdate,
  };

  const engineRef = useRef<{
    isSoftwareGl: boolean;
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    perspCamera: THREE.PerspectiveCamera;
    orthoCamera: THREE.OrthographicCamera;
    activeCamera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
    controls: OrbitControls;
    transformControls: TransformControls;
    partsGroup: THREE.Group;
    plateGroup: THREE.Group;
    splitGroup: THREE.Group;
    measureGroup: THREE.Group;
    directCageGroup: THREE.Group;
    edgeSelectGroup: THREE.Group;
    edgeHoverGroup: THREE.Group;
    hoveredEdgeId: string | null;
    selectableEdgesCache: Map<string, { geomRef: object; transformSig: string; edges: SelectableEdge[] }>;
    directHandleMeshes: THREE.Mesh[];
    faceHighlightMesh: THREE.Mesh | null;
    isDirectDragging: boolean;
    selectionProxy: THREE.Object3D;
    meshMap: Map<string, { mesh: THREE.Mesh; edges?: THREE.LineSegments; geomRef: object }>;
    requestRender: () => void;
    rebuildDirectHandles: () => void;
    cameraAnim: {
      active: boolean;
      targetPos: THREE.Vector3;
      targetLook: THREE.Vector3;
    };
    snapMarker: THREE.Mesh;
    updateMeasureOverlay: () => void;
  } | null>(null);

  // ============================================================================
  // 1. One-time WebGL & Three.js Scene Initialization
  // ============================================================================
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(propsRef.current.theme.viewportBg);
    scene.fog = new THREE.Fog(propsRef.current.theme.viewportBg, 620, 1450);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const perspCamera = new THREE.PerspectiveCamera(42, width / height, 0.5, 4000);
    perspCamera.position.set(145, 118, 168);

    const frustum = 180;
    const aspect = width / height;
    const orthoCamera = new THREE.OrthographicCamera(
      (-frustum * aspect) / 2,
      (frustum * aspect) / 2,
      frustum / 2,
      -frustum / 2,
      -1000,
      4000
    );
    orthoCamera.position.copy(perspCamera.position);

    // 3-Point Studio Lighting
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x292929, 0.82);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff5e6, 1.55);
    keyLight.position.set(160, 240, 140);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 20;
    keyLight.shadow.camera.far = 700;
    const d = 190;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xf5f5f5, 0.72);
    rimLight.position.set(-160, 130, -170);
    scene.add(rimLight);

    const shadowCatcher = new THREE.Mesh(
      new THREE.PlaneGeometry(1600, 1600),
      new THREE.ShadowMaterial({ opacity: 0.22 })
    );
    shadowCatcher.rotation.x = -Math.PI / 2;
    shadowCatcher.position.y = -0.15;
    shadowCatcher.receiveShadow = true;
    scene.add(shadowCatcher);

    // Structural Groups
    const plateGroup = new THREE.Group();
    const partsGroup = new THREE.Group();
    const splitGroup = new THREE.Group();
    const measureGroup = new THREE.Group();
    const directCageGroup = new THREE.Group();
    const edgeSelectGroup = new THREE.Group();
    const edgeHoverGroup = new THREE.Group();
    const selectionProxy = new THREE.Object3D();
    scene.add(
      plateGroup,
      partsGroup,
      splitGroup,
      measureGroup,
      directCageGroup,
      edgeSelectGroup,
      edgeHoverGroup,
      selectionProxy
    );

    const snapMarker = new THREE.Mesh(
      new THREE.SphereGeometry(1.6, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, depthTest: false })
    );
    snapMarker.renderOrder = 999;
    snapMarker.visible = false;
    scene.add(snapMarker);

    const controls = new OrbitControls(perspCamera, renderer.domElement);
    controls.target.set(0, 18, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 12;
    controls.maxDistance = 1200;
    controls.maxPolarAngle = Math.PI * 0.96;

    const transformControls = new TransformControls(perspCamera, renderer.domElement);
    transformControls.setSize(0.85);
    const tcHelper =
      typeof (transformControls as unknown as { getHelper?: () => THREE.Object3D }).getHelper === 'function'
        ? (transformControls as unknown as { getHelper: () => THREE.Object3D }).getHelper()
        : (transformControls as unknown as THREE.Object3D);
    scene.add(tcHelper);

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;
    let lastTime = performance.now();

    const cameraAnim = {
      active: false,
      targetPos: new THREE.Vector3(),
      targetLook: new THREE.Vector3(),
    };

    const updateMeasureLabelProjection = () => {
      const eng = engineRef.current;
      if (!eng) return;
      const ms = propsRef.current.measureState;
      const u = propsRef.current.units;

      let anchor: THREE.Vector3 | null = null;
      let text = '';
      let sub = '';

      if (ms.mode === 'distance' && ms.pointA && ms.pointB) {
        _vec3A.set(...ms.pointA.position);
        _vec3B.set(...ms.pointB.position);
        const dist = _vec3A.distanceTo(_vec3B);
        anchor = _vec3A.clone().lerp(_vec3B, 0.5);
        text = formatUnit(dist, u);
        sub = `ΔX ${formatUnit(Math.abs(_vec3B.x - _vec3A.x), u)} · ΔY ${formatUnit(Math.abs(_vec3B.y - _vec3A.y), u)} · ΔZ ${formatUnit(Math.abs(_vec3B.z - _vec3A.z), u)}`;
      } else if (ms.mode === 'edge' && ms.edgeInfo) {
        _vec3A.set(...ms.edgeInfo.start);
        _vec3B.set(...ms.edgeInfo.end);
        anchor = _vec3A.clone().lerp(_vec3B, 0.5);
        text = `Edge: ${formatUnit(ms.edgeInfo.lengthMm, u)}`;
      } else if (ms.mode === 'face' && ms.faceInfo) {
        anchor = new THREE.Vector3(...ms.faceInfo.center);
        const areaDisplay =
          u === 'in'
            ? `${(ms.faceInfo.areaMm2 / (MM_PER_INCH * MM_PER_INCH)).toFixed(3)} in²`
            : `${ms.faceInfo.areaMm2.toFixed(1)} mm²`;
        text = `Area: ${areaDisplay}`;
        sub = `Perimeter: ${formatUnit(ms.faceInfo.perimeterMm, u)}`;
      }

      if (!anchor) {
        setMeasureLabelPos(null);
        return;
      }

      const projected = anchor.clone().project(eng.activeCamera);
      if (projected.z > 1) {
        setMeasureLabelPos(null);
        return;
      }
      const rect = eng.renderer.domElement.getBoundingClientRect();
      setMeasureLabelPos({
        x: ((projected.x + 1) / 2) * rect.width,
        y: (-(projected.y - 1) / 2) * rect.height,
        text,
        sub,
      });
    };

    // Helper: Rebuilds the Parametric Direct Manipulation Cage (6 Face Push/Pull + 8 Corner Volume handles)
    const rebuildDirectHandles = () => {
      const eng = engineRef.current;
      if (!eng) return;

      while (eng.directCageGroup.children.length > 0) {
        const c = eng.directCageGroup.children[0];
        eng.directCageGroup.remove(c);
        if ((c as THREE.Mesh).geometry) (c as THREE.Mesh).geometry.dispose();
        if ((c as THREE.Mesh).material) {
          const m = (c as THREE.Mesh).material;
          if (Array.isArray(m)) m.forEach((mt) => mt.dispose());
          else m.dispose();
        }
      }
      eng.directHandleMeshes = [];
      eng.faceHighlightMesh = null;

      const { activeTool: tool, transformMode: tMode, selectedIds: selIds, parts: curParts, theme: curTheme } =
        propsRef.current;
      if (tool !== 'select' || tMode !== 'direct' || selIds.length !== 1) return;

      const part = curParts.find((p) => p.id === selIds[0]);
      if (!part || !part.visible || part.locked) return;
      const entry = eng.meshMap.get(part.id);
      if (!entry) return;

      const mesh = entry.mesh;
      mesh.geometry.computeBoundingBox();
      const bb = mesh.geometry.boundingBox;
      if (!bb) return;

      const baseSize = new THREE.Vector3();
      const baseCenter = new THREE.Vector3();
      bb.getSize(baseSize);
      bb.getCenter(baseCenter);

      // Actual oriented box dimensions (mesh scale applied to local geometry size)
      const w = Math.max(0.5, baseSize.x * Math.abs(mesh.scale.x));
      const h = Math.max(0.5, baseSize.y * Math.abs(mesh.scale.y));
      const dLen = Math.max(0.5, baseSize.z * Math.abs(mesh.scale.z));

      const hx = w / 2;
      const hy = h / 2;
      const hz = dLen / 2;

      // Orient the direct cage group to match the part's world position & rotation
      const offsetCenter = baseCenter.clone().multiply(mesh.scale).applyQuaternion(mesh.quaternion);
      eng.directCageGroup.position.copy(mesh.position).add(offsetCenter);
      eng.directCageGroup.quaternion.copy(mesh.quaternion);
      eng.directCageGroup.scale.set(1, 1, 1);

      const accentHex = new THREE.Color(curTheme.primaryAccent).getHex();
      const maxDim = Math.max(w, h, dLen);
      const handleScale = THREE.MathUtils.clamp(maxDim * 0.085, 2.2, 6.2);

      // Subtle bounding wireframe cage
      const cageGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, dLen));
      const cageLines = new THREE.LineSegments(
        cageGeo,
        new THREE.LineBasicMaterial({ color: accentHex, transparent: true, opacity: 0.45 })
      );
      eng.directCageGroup.add(cageLines);

      // Active face highlight plane (hidden until hovering or pulling a face)
      const faceHlGeo = new THREE.PlaneGeometry(1, 1);
      const faceHlMat = new THREE.MeshBasicMaterial({
        color: accentHex,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const faceHl = new THREE.Mesh(faceHlGeo, faceHlMat);
      faceHl.visible = false;
      faceHl.renderOrder = 920;
      eng.directCageGroup.add(faceHl);
      eng.faceHighlightMesh = faceHl;

      // 6 Face Push/Pull Handles (+X, -X, +Y, -Y, +Z, -Z)
      const faceSpecs: Array<{
        axisIndex: 0 | 1 | 2;
        sign: 1 | -1;
        pos: [number, number, number];
        dims: [number, number, number];
        color: number;
        label: string;
      }> = [
        { axisIndex: 0, sign: 1, pos: [hx + handleScale * 0.36, 0, 0], dims: [handleScale * 0.48, handleScale * 1.15, handleScale * 1.15], color: 0xef4444, label: 'Right Face (+X)' },
        { axisIndex: 0, sign: -1, pos: [-hx - handleScale * 0.36, 0, 0], dims: [handleScale * 0.48, handleScale * 1.15, handleScale * 1.15], color: 0xef4444, label: 'Left Face (-X)' },
        { axisIndex: 1, sign: 1, pos: [0, hy + handleScale * 0.36, 0], dims: [handleScale * 1.15, handleScale * 0.48, handleScale * 1.15], color: 0x22c55e, label: 'Top Face (+Y)' },
        { axisIndex: 1, sign: -1, pos: [0, -hy - handleScale * 0.36, 0], dims: [handleScale * 1.15, handleScale * 0.48, handleScale * 1.15], color: 0x22c55e, label: 'Bottom Face (-Y)' },
        { axisIndex: 2, sign: 1, pos: [0, 0, hz + handleScale * 0.36], dims: [handleScale * 1.15, handleScale * 1.15, handleScale * 0.48], color: 0x3b82f6, label: 'Front Face (+Z)' },
        { axisIndex: 2, sign: -1, pos: [0, 0, -hz - handleScale * 0.36], dims: [handleScale * 1.15, handleScale * 1.15, handleScale * 0.48], color: 0x3b82f6, label: 'Back Face (-Z)' },
      ];

      for (const spec of faceSpecs) {
        const geo = new THREE.BoxGeometry(...spec.dims);
        const mat = new THREE.MeshBasicMaterial({
          color: spec.color,
          transparent: true,
          opacity: 0.92,
        });
        const handleMesh = new THREE.Mesh(geo, mat);
        handleMesh.position.set(...spec.pos);
        handleMesh.renderOrder = 950;
        const meta: FaceHandleMeta = {
          handleType: 'face',
          axisIndex: spec.axisIndex,
          sign: spec.sign,
          label: spec.label,
          baseColor: spec.color,
        };
        handleMesh.userData = meta;
        // Thin crisp outline around handle pad
        const outline = new THREE.LineSegments(
          new THREE.EdgesGeometry(geo),
          new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 })
        );
        handleMesh.add(outline);
        eng.directCageGroup.add(handleMesh);
        eng.directHandleMeshes.push(handleMesh);
      }

      // 8 Corner Volume Resize Handles (±X, ±Y, ±Z)
      const cornerCubeSize = handleScale * 0.88;
      const cornerColor = 0xf8fafc;
      for (const sx of [-1, 1] as const) {
        for (const sy of [-1, 1] as const) {
          for (const sz of [-1, 1] as const) {
            const cGeo = new THREE.BoxGeometry(cornerCubeSize, cornerCubeSize, cornerCubeSize);
            const cMat = new THREE.MeshBasicMaterial({ color: cornerColor });
            const cMesh = new THREE.Mesh(cGeo, cMat);
            cMesh.position.set(sx * hx, sy * hy, sz * hz);
            cMesh.renderOrder = 960;
            const meta: CornerHandleMeta = {
              handleType: 'corner',
              sx,
              sy,
              sz,
              baseColor: cornerColor,
            };
            cMesh.userData = meta;
            const cOutline = new THREE.LineSegments(
              new THREE.EdgesGeometry(cGeo),
              new THREE.LineBasicMaterial({ color: accentHex })
            );
            cMesh.add(cOutline);
            eng.directCageGroup.add(cMesh);
            eng.directHandleMeshes.push(cMesh);
          }
        }
      }
    };

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 70);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        const now = performance.now();
        const dt = Math.min(0.1, (now - lastTime) / 1000);
        lastTime = now;

        const eng = engineRef.current;
        const cam = eng ? eng.activeCamera : perspCamera;

        let needsMoreFrames = false;
        if (cameraAnim.active) {
          if (isSoftwareGl) {
            cam.position.copy(cameraAnim.targetPos);
            controls.target.copy(cameraAnim.targetLook);
            cameraAnim.active = false;
          } else {
            const lambda = 10;
            cam.position.x = THREE.MathUtils.damp(cam.position.x, cameraAnim.targetPos.x, lambda, dt);
            cam.position.y = THREE.MathUtils.damp(cam.position.y, cameraAnim.targetPos.y, lambda, dt);
            cam.position.z = THREE.MathUtils.damp(cam.position.z, cameraAnim.targetPos.z, lambda, dt);
            controls.target.x = THREE.MathUtils.damp(controls.target.x, cameraAnim.targetLook.x, lambda, dt);
            controls.target.y = THREE.MathUtils.damp(controls.target.y, cameraAnim.targetLook.y, lambda, dt);
            controls.target.z = THREE.MathUtils.damp(controls.target.z, cameraAnim.targetLook.z, lambda, dt);

            if (
              cam.position.distanceTo(cameraAnim.targetPos) < 0.2 &&
              controls.target.distanceTo(cameraAnim.targetLook) < 0.2
            ) {
              cam.position.copy(cameraAnim.targetPos);
              controls.target.copy(cameraAnim.targetLook);
              cameraAnim.active = false;
            } else {
              needsMoreFrames = true;
            }
          }
        }

        const dampingChanged = controls.update();
        if (dampingChanged && !isSoftwareGl) {
          needsMoreFrames = true;
        }

        renderer.render(scene, cam);
        updateMeasureLabelProjection();

        // Update live 3D RGB Coordinate Axis Triad SVG directly (zero React re-renders)
        const svg = axisSvgRef.current;
        if (svg) {
          const layer = svg.querySelector('[data-triad-layer="1"]');
          if (layer) {
            const invQ = _quat.copy(cam.quaternion).invert();
            const radius = 29;
            const axes: Array<{ id: string; vec: THREE.Vector3; pos: boolean }> = [
              { id: 'px', vec: new THREE.Vector3(1, 0, 0), pos: true },
              { id: 'py', vec: new THREE.Vector3(0, 1, 0), pos: true },
              { id: 'pz', vec: new THREE.Vector3(0, 0, 1), pos: true },
              { id: 'nx', vec: new THREE.Vector3(-1, 0, 0), pos: false },
              { id: 'ny', vec: new THREE.Vector3(0, -1, 0), pos: false },
              { id: 'nz', vec: new THREE.Vector3(0, 0, -1), pos: false },
            ];
            const projected = axes.map((a) => {
              const v = a.vec.applyQuaternion(invQ);
              return { id: a.id, x: v.x * radius, y: -v.y * radius, z: v.z, pos: a.pos };
            });
            projected.sort((a, b) => a.z - b.z);

            for (const item of projected) {
              const g = layer.querySelector(`[data-axis="${item.id}"]`) as SVGGElement | null;
              if (!g) continue;
              const line = g.querySelector('line');
              const arrow = g.querySelector('polygon');
              const circle = g.querySelector('circle');
              const text = g.querySelector('text');

              if (line) {
                line.setAttribute('x2', item.x.toFixed(1));
                line.setAttribute('y2', item.y.toFixed(1));
                line.setAttribute('opacity', item.z < -0.25 ? '0.45' : '0.95');
              }
              if (arrow && item.pos) {
                const len = Math.hypot(item.x, item.y);
                if (len > 4) {
                  const ux = item.x / len;
                  const uy = item.y / len;
                  const tipX = item.x - ux * 6.5;
                  const tipY = item.y - uy * 6.5;
                  const baseX = tipX - ux * 6;
                  const baseY = tipY - uy * 6;
                  const px = -uy * 3.2;
                  const py = ux * 3.2;
                  arrow.setAttribute(
                    'points',
                    `${tipX.toFixed(1)},${tipY.toFixed(1)} ${(baseX + px).toFixed(1)},${(baseY + py).toFixed(1)} ${(baseX - px).toFixed(1)},${(baseY - py).toFixed(1)}`
                  );
                  arrow.setAttribute('opacity', item.z < -0.25 ? '0.45' : '1');
                } else {
                  arrow.setAttribute('opacity', '0');
                }
              }
              if (circle) {
                circle.setAttribute('cx', item.x.toFixed(1));
                circle.setAttribute('cy', item.y.toFixed(1));
                circle.setAttribute('opacity', item.z < -0.25 ? '0.55' : '1');
              }
              if (text) {
                text.setAttribute('x', item.x.toFixed(1));
                text.setAttribute('y', (item.y + 3.2).toFixed(1));
              }
              layer.appendChild(g);
            }
          }
        }

        const done = () => {
          renderBusy = false;
          if (renderDirty || needsMoreFrames) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    controls.addEventListener('start', () => {
      cameraAnim.active = false;
    });
    controls.addEventListener('change', requestRender);

    // TransformControls Gizmo Drag Handling (for Move / Rotate / Scale modes)
    let dragStartProxyInv = new THREE.Matrix4();
    let dragStartPartMatrices = new Map<string, THREE.Matrix4>();
    let isGizmoDragging = false;

    transformControls.addEventListener('dragging-changed', (event) => {
      const dragging = Boolean((event as unknown as { value: boolean }).value);
      controls.enabled = !dragging;
      isGizmoDragging = dragging;

      const eng = engineRef.current;
      if (!eng) return;

      const activeGizmoIds =
        propsRef.current.activeTool === 'boolean' && propsRef.current.booleanCutterId
          ? [propsRef.current.booleanCutterId]
          : propsRef.current.selectedIds;

      if (dragging) {
        selectionProxy.updateMatrixWorld(true);
        dragStartProxyInv.copy(selectionProxy.matrixWorld).invert();
        dragStartPartMatrices.clear();
        for (const id of activeGizmoIds) {
          const entry = eng.meshMap.get(id);
          if (entry) {
            entry.mesh.updateMatrixWorld(true);
            dragStartPartMatrices.set(id, entry.mesh.matrixWorld.clone());
          }
        }
      } else {
        const updates: Array<{
          id: string;
          position: [number, number, number];
          rotation: [number, number, number];
          scale: [number, number, number];
        }> = [];
        for (const id of activeGizmoIds) {
          const entry = eng.meshMap.get(id);
          if (!entry) continue;
          const m = entry.mesh;
          updates.push({
            id,
            position: [m.position.x, m.position.y, m.position.z],
            rotation: [m.rotation.x, m.rotation.y, m.rotation.z],
            scale: [
              Math.abs(m.scale.x) < 0.005 ? 0.005 : m.scale.x,
              Math.abs(m.scale.y) < 0.005 ? 0.005 : m.scale.y,
              Math.abs(m.scale.z) < 0.005 ? 0.005 : m.scale.z,
            ],
          });
        }
        if (updates.length > 0) {
          propsRef.current.onTransformCommit(updates);
        }
      }
      requestRender();
    });

    transformControls.addEventListener('objectChange', () => {
      const eng = engineRef.current;
      if (!eng || !isGizmoDragging) return;
      const isBooleanCutterDrag =
        propsRef.current.activeTool === 'boolean' && Boolean(propsRef.current.booleanCutterId);
      const selIds = propsRef.current.selectedIds;

      if (!isBooleanCutterDrag && selIds.length > 1) {
        selectionProxy.updateMatrixWorld(true);
        const deltaMat = _mat4.copy(selectionProxy.matrixWorld).multiply(dragStartProxyInv);
        for (const id of selIds) {
          const entry = eng.meshMap.get(id);
          const initMat = dragStartPartMatrices.get(id);
          if (!entry || !initMat) continue;
          const nextMat = new THREE.Matrix4().multiplyMatrices(deltaMat, initMat);
          nextMat.decompose(_vec3A, _quat, _vec3B);
          _euler.setFromQuaternion(_quat, 'XYZ');
          entry.mesh.position.copy(_vec3A);
          entry.mesh.rotation.copy(_euler);
          entry.mesh.scale.copy(_vec3B);
        }
      }
      requestRender();
    });

    transformControls.addEventListener('change', requestRender);

    // ============================================================================
    // Direct Interaction Engine:
    // 1. Face Push/Pull handles (drag any face out/in, opposite face anchored)
    // 2. Corner Volume Resize handles (drag any corner to resize overall volume)
    // 3. Direct Drag-and-Drop of Parts on the Build Plate
    // 4. Selection & 3D Measuring Tool
    // ============================================================================
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownXY = { x: 0, y: 0 };
    let lastHoverTs = 0;
    let hoveredHandle: THREE.Mesh | null = null;
    let pendingEdgeClick: { edge: SelectableEdge; additive: boolean } | null = null;

    type ActiveDirectDrag =
      | {
          kind: 'face';
          partId: string;
          meta: FaceHandleMeta;
          dragPlane: THREE.Plane;
          startHit: THREE.Vector3;
          worldAxis: THREE.Vector3;
          startPos: THREE.Vector3;
          startScale: THREE.Vector3;
          baseSize: THREE.Vector3;
          startSideLen: number;
          changed: boolean;
        }
      | {
          kind: 'corner';
          partId: string;
          meta: CornerHandleMeta;
          dragPlane: THREE.Plane;
          startHit: THREE.Vector3;
          diagWorld: THREE.Vector3;
          anchorWorld: THREE.Vector3;
          cornerLocalHalf: THREE.Vector3;
          origDiagLen: number;
          startQuat: THREE.Quaternion;
          startScale: THREE.Vector3;
          baseSize: THREE.Vector3;
          changed: boolean;
        }
      | {
          kind: 'body-pending' | 'body';
          clickedId: string;
          clickedFace?: FaceSide;
          additive: boolean;
          dragPlane: THREE.Plane;
          startHit: THREE.Vector3;
          targetIds: string[];
          startPositions: Map<string, THREE.Vector3>;
          changed: boolean;
        };

    let activeDrag: ActiveDirectDrag | null = null;

    const getVisibleSelectableMeshes = (): THREE.Mesh[] => {
      const eng = engineRef.current;
      if (!eng) return [];
      const list: THREE.Mesh[] = [];
      eng.meshMap.forEach((v) => {
        if (v.mesh.visible) list.push(v.mesh);
      });
      return list;
    };

    const showFaceHighlight = (eng: NonNullable<typeof engineRef.current>, meta: FaceHandleMeta | null, partId: string) => {
      const hl = eng.faceHighlightMesh;
      if (!hl) return;
      if (!meta) {
        hl.visible = false;
        return;
      }
      const entry = eng.meshMap.get(partId);
      if (!entry) return;
      entry.mesh.geometry.computeBoundingBox();
      const bb = entry.mesh.geometry.boundingBox!;
      const sz = new THREE.Vector3();
      bb.getSize(sz);
      const w = sz.x * Math.abs(entry.mesh.scale.x);
      const h = sz.y * Math.abs(entry.mesh.scale.y);
      const dLen = sz.z * Math.abs(entry.mesh.scale.z);

      hl.visible = true;
      hl.rotation.set(0, 0, 0);
      if (meta.axisIndex === 0) {
        hl.scale.set(dLen, h, 1);
        hl.rotation.y = Math.PI / 2;
        hl.position.set(meta.sign * (w / 2 + 0.15), 0, 0);
      } else if (meta.axisIndex === 1) {
        hl.scale.set(w, dLen, 1);
        hl.rotation.x = Math.PI / 2;
        hl.position.set(0, meta.sign * (h / 2 + 0.15), 0);
      } else {
        hl.scale.set(w, h, 1);
        hl.position.set(0, 0, meta.sign * (dLen / 2 + 0.15));
      }
    };

    const setPointerFromEvent = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      return rect;
    };

    const getSnappedHitPoint = (hit: THREE.Intersection): {
      point: THREE.Vector3;
      kind: MeasurePoint['kind'];
      edgeStart?: THREE.Vector3;
      edgeEnd?: THREE.Vector3;
      faceTri?: [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    } => {
      const mesh = hit.object as THREE.Mesh;
      const geo = mesh.geometry;
      const posAttr = geo.getAttribute('position');
      if (!hit.face || !posAttr) {
        return { point: hit.point.clone(), kind: 'surface' };
      }

      const vA = new THREE.Vector3().fromBufferAttribute(posAttr, hit.face.a).applyMatrix4(mesh.matrixWorld);
      const vB = new THREE.Vector3().fromBufferAttribute(posAttr, hit.face.b).applyMatrix4(mesh.matrixWorld);
      const vC = new THREE.Vector3().fromBufferAttribute(posAttr, hit.face.c).applyMatrix4(mesh.matrixWorld);

      const verts = [vA, vB, vC];
      const edges: Array<[THREE.Vector3, THREE.Vector3]> = [
        [vA, vB],
        [vB, vC],
        [vC, vA],
      ];

      let bestEdge: [THREE.Vector3, THREE.Vector3] = edges[0];
      let bestEdgeDist = Infinity;
      const line = new THREE.Line3();
      const closestPt = new THREE.Vector3();
      for (const e of edges) {
        line.set(e[0], e[1]);
        line.closestPointToPoint(hit.point, true, closestPt);
        const dist = closestPt.distanceTo(hit.point);
        if (dist < bestEdgeDist) {
          bestEdgeDist = dist;
          bestEdge = e;
        }
      }

      for (const v of verts) {
        if (v.distanceTo(hit.point) < 4.5) {
          return { point: v, kind: 'vertex', edgeStart: bestEdge[0], edgeEnd: bestEdge[1], faceTri: [vA, vB, vC] };
        }
      }
      for (const e of edges) {
        const mid = e[0].clone().lerp(e[1], 0.5);
        if (mid.distanceTo(hit.point) < 4.0) {
          return { point: mid, kind: 'edge-mid', edgeStart: bestEdge[0], edgeEnd: bestEdge[1], faceTri: [vA, vB, vC] };
        }
      }

      return {
        point: hit.point.clone(),
        kind: 'surface',
        edgeStart: bestEdge[0],
        edgeEnd: bestEdge[1],
        faceTri: [vA, vB, vC],
      };
    };

    const buildAxisDragPlane = (origin: THREE.Vector3, axisDir: THREE.Vector3, cam: THREE.Camera): THREE.Plane => {
      const camDir = new THREE.Vector3();
      cam.getWorldDirection(camDir);
      const side = new THREE.Vector3().crossVectors(axisDir, camDir);
      if (side.lengthSq() < 1e-5) {
        side.set(1, 0, 0).cross(axisDir);
      }
      const planeNormal = new THREE.Vector3().crossVectors(axisDir, side).normalize();
      return new THREE.Plane().setFromNormalAndCoplanarPoint(planeNormal, origin);
    };

    const isEdgePickingActive = (): boolean => {
      const { shadingMode: sh, activeTool: tool } = propsRef.current;
      if (tool === 'measure' || tool === 'boolean' || tool === 'split') return false;
      return sh === 'solid-edges' || tool === 'detail';
    };

    const getCachedEdgesForPart = (
      eng: NonNullable<typeof engineRef.current>,
      part: ScenePart
    ): SelectableEdge[] => {
      const transformSig = `${part.position.join(',')}|${part.rotation.join(',')}|${part.scale.join(',')}`;
      const existing = eng.selectableEdgesCache.get(part.id);
      if (existing && existing.geomRef === part.geometryData && existing.transformSig === transformSig) {
        return existing.edges;
      }
      const edges = extractSelectableEdges(part, 22);
      eng.selectableEdgesCache.set(part.id, {
        geomRef: part.geometryData,
        transformSig,
        edges,
      });
      return edges;
    };

    const computeEdgeRodRadius = (eng: NonNullable<typeof engineRef.current>, partId: string): number => {
      const entry = eng.meshMap.get(partId);
      if (!entry) return 0.65;
      entry.mesh.geometry.computeBoundingBox();
      const bb = entry.mesh.geometry.boundingBox;
      if (!bb) return 0.65;
      const sz = new THREE.Vector3();
      bb.getSize(sz);
      const diag = Math.hypot(
        sz.x * Math.abs(entry.mesh.scale.x),
        sz.y * Math.abs(entry.mesh.scale.y),
        sz.z * Math.abs(entry.mesh.scale.z)
      );
      return THREE.MathUtils.clamp(diag * 0.0105, 0.35, 1.35);
    };

    const pickEdgeAtPointer = (
      clientX: number,
      clientY: number,
      rect: DOMRect,
      eng: NonNullable<typeof engineRef.current>,
      precomputedHits?: THREE.Intersection[]
    ): { edge: SelectableEdge; partName: string } | null => {
      const px = clientX - rect.left;
      const py = clientY - rect.top;
      const cam = eng.activeCamera;
      const camPos = cam.position;
      const hits = precomputedHits ?? raycaster.intersectObjects(getVisibleSelectableMeshes(), false);

      const candidateParts: Array<{ part: ScenePart; hitPoint: THREE.Vector3 | null; hitDist: number }> = [];
      if (hits.length > 0) {
        const hit = hits[0];
        const hitId = hit.object.userData.partId as string;
        const part = propsRef.current.parts.find((p) => p.id === hitId && p.visible);
        if (part) {
          candidateParts.push({ part, hitPoint: hit.point, hitDist: hit.distance });
        }
      } else {
        // Allow grabbing silhouette edges within a tight 9px band just outside a mesh boundary
        for (const p of propsRef.current.parts) {
          if (p.visible) candidateParts.push({ part: p, hitPoint: null, hitDist: Infinity });
        }
      }

      let bestEdge: SelectableEdge | null = null;
      let bestPartName = '';
      let bestDistPx = hits.length > 0 ? 12.5 : 9.0;
      let bestCamDist = Infinity;

      const pA = new THREE.Vector3();
      const pB = new THREE.Vector3();
      const projA = new THREE.Vector3();
      const projB = new THREE.Vector3();
      const closest3D = new THREE.Vector3();

      for (const cand of candidateParts) {
        const edges = getCachedEdgesForPart(eng, cand.part);
        const max3DProximity = cand.hitPoint ? Math.max(8.0, cand.hitDist * 0.065) : Infinity;

        for (const edge of edges) {
          for (let i = 0; i < edge.segments.length; i++) {
            const [s0, s1] = edge.segments[i];
            pA.set(s0[0], s0[1], s0[2]);
            pB.set(s1[0], s1[1], s1[2]);

            projA.copy(pA).project(cam);
            projB.copy(pB).project(cam);
            if (projA.z > 1 && projB.z > 1) continue;

            const x1 = ((projA.x + 1) * 0.5) * rect.width;
            const y1 = (-(projA.y - 1) * 0.5) * rect.height;
            const x2 = ((projB.x + 1) * 0.5) * rect.width;
            const y2 = (-(projB.y - 1) * 0.5) * rect.height;

            const { dist, t } = pointToSegment2D(px, py, x1, y1, x2, y2);
            if (dist > bestDistPx) continue;

            closest3D.lerpVectors(pA, pB, t);
            const camDist = camPos.distanceTo(closest3D);
            if (cand.hitPoint) {
              if (closest3D.distanceTo(cand.hitPoint) > max3DProximity) continue;
              if (camDist > cand.hitDist + 3.5) continue;
            }

            if (dist < bestDistPx - 0.5 || (Math.abs(dist - bestDistPx) <= 0.5 && camDist < bestCamDist)) {
              bestDistPx = dist;
              bestCamDist = camDist;
              bestEdge = edge;
              bestPartName = cand.part.name;
            }
          }
        }
      }

      return bestEdge ? { edge: bestEdge, partName: bestPartName } : null;
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownXY = { x: e.clientX, y: e.clientY };
      pendingEdgeClick = null;
      if (e.button !== 0 || isGizmoDragging) return;

      const eng = engineRef.current;
      if (!eng) return;

      const rect = setPointerFromEvent(e);
      raycaster.setFromCamera(pointer, eng.activeCamera);

      // PRIORITY 1: Direct Face Push/Pull & Corner Volume Resize Handles
      if (
        propsRef.current.activeTool === 'select' &&
        propsRef.current.transformMode === 'direct' &&
        eng.directHandleMeshes.length > 0 &&
        propsRef.current.selectedIds.length === 1
      ) {
        const handleHits = raycaster.intersectObjects(eng.directHandleMeshes, false);
        if (handleHits.length > 0) {
          const hitMesh = handleHits[0].object as THREE.Mesh;
          const meta = hitMesh.userData as DirectHandleMeta;
          const partId = propsRef.current.selectedIds[0];
          const entry = eng.meshMap.get(partId);
          if (entry) {
            entry.mesh.updateMatrixWorld(true);
            entry.mesh.geometry.computeBoundingBox();
            const bb = entry.mesh.geometry.boundingBox!;
            const baseSize = new THREE.Vector3();
            bb.getSize(baseSize);
            const handleWorldPos = new THREE.Vector3();
            hitMesh.getWorldPosition(handleWorldPos);

            controls.enabled = false;
            eng.isDirectDragging = true;
            renderer.domElement.setPointerCapture(e.pointerId);

            if (meta.handleType === 'face') {
              const localAxis = new THREE.Vector3(
                meta.axisIndex === 0 ? meta.sign : 0,
                meta.axisIndex === 1 ? meta.sign : 0,
                meta.axisIndex === 2 ? meta.sign : 0
              );
              const worldAxis = localAxis.applyQuaternion(entry.mesh.quaternion).normalize();
              const dragPlane = buildAxisDragPlane(handleWorldPos, worldAxis, eng.activeCamera);
              const startHit = new THREE.Vector3();
              raycaster.ray.intersectPlane(dragPlane, startHit);

              const startSideLen = baseSize.getComponent(meta.axisIndex) * Math.abs(entry.mesh.scale.getComponent(meta.axisIndex));
              activeDrag = {
                kind: 'face',
                partId,
                meta,
                dragPlane,
                startHit,
                worldAxis,
                startPos: entry.mesh.position.clone(),
                startScale: entry.mesh.scale.clone(),
                baseSize,
                startSideLen,
                changed: false,
              };
              showFaceHighlight(eng, meta, partId);
              setCursorStyle('grabbing');
              requestRender();
              return;
            } else {
              // Corner Volume Resize Handle (anchors diagonally opposite corner!)
              const cornerLocalHalf = new THREE.Vector3(
                meta.sx * (baseSize.x * Math.abs(entry.mesh.scale.x)) * 0.5,
                meta.sy * (baseSize.y * Math.abs(entry.mesh.scale.y)) * 0.5,
                meta.sz * (baseSize.z * Math.abs(entry.mesh.scale.z)) * 0.5
              );
              const cornerWorldOffset = cornerLocalHalf.clone().applyQuaternion(entry.mesh.quaternion);
              const anchorWorld = entry.mesh.position.clone().sub(cornerWorldOffset);
              const diagWorld = cornerWorldOffset.clone().normalize();
              const dragPlane = buildAxisDragPlane(handleWorldPos, diagWorld, eng.activeCamera);
              const startHit = new THREE.Vector3();
              raycaster.ray.intersectPlane(dragPlane, startHit);

              activeDrag = {
                kind: 'corner',
                partId,
                meta,
                dragPlane,
                startHit,
                diagWorld,
                anchorWorld,
                cornerLocalHalf,
                origDiagLen: cornerLocalHalf.length() * 2,
                startQuat: entry.mesh.quaternion.clone(),
                startScale: entry.mesh.scale.clone(),
                baseSize,
                changed: false,
              };
              setCursorStyle('nwse-resize');
              requestRender();
              return;
            }
          }
        }
      }

      // PRIORITY 2: Individual Edge Selection (active in Edges view or Fillet/Chamfer Detail tool)
      if (isEdgePickingActive()) {
        const pickedEdge = pickEdgeAtPointer(e.clientX, e.clientY, rect, eng);
        if (pickedEdge) {
          pendingEdgeClick = {
            edge: pickedEdge.edge,
            additive: e.shiftKey || e.ctrlKey || e.metaKey,
          };
          // Do not start a body drag when clicking directly on an edge
          return;
        }
      }

      if (propsRef.current.activeTool !== 'select') return;

      // PRIORITY 3: Direct Click & Drag-and-Drop on any Part Body on the Build Surface
      if (propsRef.current.transformMode === 'direct' || propsRef.current.transformMode === 'translate') {
        const partHits = raycaster.intersectObjects(getVisibleSelectableMeshes(), false);
        if (partHits.length > 0) {
          const hit = partHits[0];
          const clickedId = hit.object.userData.partId as string;
          const partObj = propsRef.current.parts.find((p) => p.id === clickedId);
          if (partObj && !partObj.locked) {
            const additive = e.shiftKey || e.ctrlKey || e.metaKey;
            // Determine which parts move if user starts dragging
            const alreadySelected = propsRef.current.selectedIds.includes(clickedId);
            const targetIds =
              alreadySelected && !additive
                ? propsRef.current.selectedIds.filter((id) => !propsRef.current.parts.find((p) => p.id === id)?.locked)
                : partObj.groupId && !additive
                ? propsRef.current.parts.filter((p) => p.groupId === partObj.groupId && !p.locked).map((p) => p.id)
                : [clickedId];

            const startPositions = new Map<string, THREE.Vector3>();
            for (const id of targetIds) {
              const entry = eng.meshMap.get(id);
              if (entry) startPositions.set(id, entry.mesh.position.clone());
            }

            const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -hit.point.y);
            const startHit = new THREE.Vector3();
            raycaster.ray.intersectPlane(dragPlane, startHit);

            const clickedFace = getClickedFaceSide(hit, raycaster.ray.direction);

            // Pause orbit immediately so dragging a primitive NEVER accidentally spins the camera!
            controls.enabled = false;
            if (!alreadySelected && !additive) {
              propsRef.current.onSelectPart(
                clickedId,
                false,
                propsRef.current.transformMode === 'direct' ? clickedFace : undefined
              );
            }
            activeDrag = {
              kind: 'body-pending',
              clickedId,
              clickedFace,
              additive,
              dragPlane,
              startHit,
              targetIds,
              startPositions,
              changed: false,
            };
          }
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const eng = engineRef.current;
      if (!eng) return;

      // Active Direct Dragging (Face Push/Pull, Corner Volume Resize, or Build-Plate Drag)
      if (activeDrag) {
        const rect = setPointerFromEvent(e);
        raycaster.setFromCamera(pointer, eng.activeCamera);
        const { snapEnabled: snap, gridStepMm: step, units: u } = propsRef.current;

        if (activeDrag.kind === 'face') {
          const hitPt = new THREE.Vector3();
          if (raycaster.ray.intersectPlane(activeDrag.dragPlane, hitPt)) {
            let delta = hitPt.clone().sub(activeDrag.startHit).dot(activeDrag.worldAxis);
            let newLen = Math.max(1.0, activeDrag.startSideLen + delta);
            if (snap) {
              newLen = Math.max(step, Math.round(newLen / step) * step);
            }
            const appliedDelta = newLen - activeDrag.startSideLen;
            const entry = eng.meshMap.get(activeDrag.partId);
            if (entry) {
              const axisIdx = activeDrag.meta.axisIndex;
              const nextScale = activeDrag.startScale.clone();
              const signScale = nextScale.getComponent(axisIdx) < 0 ? -1 : 1;
              nextScale.setComponent(axisIdx, signScale * (newLen / Math.max(0.001, activeDrag.baseSize.getComponent(axisIdx))));
              entry.mesh.scale.copy(nextScale);
              entry.mesh.position.copy(activeDrag.startPos).addScaledVector(activeDrag.worldAxis, appliedDelta * 0.5);
              activeDrag.changed = true;

              eng.rebuildDirectHandles();
              showFaceHighlight(eng, activeDrag.meta, activeDrag.partId);

              const axisNames = ['Width (X)', 'Height (Y)', 'Depth (Z)'];
              setDirectHud({
                x: e.clientX - rect.left,
                y: e.clientY - rect.top,
                title: `${axisNames[axisIdx]}: ${formatUnit(newLen, u)}`,
                detail: `${appliedDelta >= 0 ? '+' : ''}${formatUnit(appliedDelta, u)} · Opposite side anchored`,
              });
              requestRender();
            }
          }
          return;
        }

        if (activeDrag.kind === 'corner') {
          const hitPt = new THREE.Vector3();
          if (raycaster.ray.intersectPlane(activeDrag.dragPlane, hitPt)) {
            const delta = hitPt.clone().sub(activeDrag.startHit).dot(activeDrag.diagWorld);
            let k = Math.max(0.08, (activeDrag.origDiagLen + delta) / Math.max(0.5, activeDrag.origDiagLen));
            const curW = activeDrag.baseSize.x * Math.abs(activeDrag.startScale.x);
            const curH = activeDrag.baseSize.y * Math.abs(activeDrag.startScale.y);
            const curD = activeDrag.baseSize.z * Math.abs(activeDrag.startScale.z);
            const maxDim = Math.max(curW, curH, curD);
            if (snap && maxDim > 0) {
              const snappedMax = Math.max(step, Math.round((maxDim * k) / step) * step);
              k = snappedMax / maxDim;
            }

            const entry = eng.meshMap.get(activeDrag.partId);
            if (entry) {
              entry.mesh.scale.copy(activeDrag.startScale).multiplyScalar(k);
              const scaledOffset = activeDrag.cornerLocalHalf
                .clone()
                .multiplyScalar(k)
                .applyQuaternion(activeDrag.startQuat);
              entry.mesh.position.copy(activeDrag.anchorWorld).add(scaledOffset);
              activeDrag.changed = true;

              eng.rebuildDirectHandles();

              const nw = curW * k;
              const nh = curH * k;
              const nd = curD * k;
              const volCm3 = (nw * nh * nd) / 1000;
              setDirectHud({
                x: e.clientX - rect.left,
                y: e.clientY - rect.top,
                title: `${toDisplayUnit(nw, u).toFixed(u === 'in' ? 2 : 1)} × ${toDisplayUnit(nh, u).toFixed(u === 'in' ? 2 : 1)} × ${toDisplayUnit(nd, u).toFixed(u === 'in' ? 2 : 1)} ${u}`,
                detail: `Volume scale ${(k * 100).toFixed(0)}% · ~${volCm3.toFixed(1)} cm³ box`,
              });
              requestRender();
            }
          }
          return;
        }

        if (activeDrag.kind === 'body-pending' || activeDrag.kind === 'body') {
          const moveDist = Math.hypot(e.clientX - pointerDownXY.x, e.clientY - pointerDownXY.y);
          if (activeDrag.kind === 'body-pending') {
            if (moveDist < 4) return;
            activeDrag.kind = 'body';
            eng.isDirectDragging = true;
            renderer.domElement.setPointerCapture(e.pointerId);
            // Focus/select the dragged part immediately so it becomes the active item in focus!
            if (!propsRef.current.selectedIds.includes(activeDrag.clickedId)) {
              propsRef.current.onSelectPart(activeDrag.clickedId, false);
            }
            setCursorStyle('grabbing');
          }

          const hitPt = new THREE.Vector3();
          if (raycaster.ray.intersectPlane(activeDrag.dragPlane, hitPt)) {
            let dx = hitPt.x - activeDrag.startHit.x;
            let dz = hitPt.z - activeDrag.startHit.z;
            if (snap) {
              dx = Math.round(dx / step) * step;
              dz = Math.round(dz / step) * step;
            }
            let leadPos: THREE.Vector3 | null = null;
            for (const id of activeDrag.targetIds) {
              const entry = eng.meshMap.get(id);
              const startP = activeDrag.startPositions.get(id);
              if (!entry || !startP) continue;
              entry.mesh.position.set(startP.x + dx, startP.y, startP.z + dz);
              if (!leadPos) leadPos = entry.mesh.position;
            }
            activeDrag.changed = true;
            eng.rebuildDirectHandles();

            if (leadPos) {
              setDirectHud({
                x: e.clientX - rect.left,
                y: e.clientY - rect.top,
                title: `X ${formatUnit(leadPos.x, u)} · Z ${formatUnit(leadPos.z, u)}`,
                detail: snap ? `Snapped to ${formatUnit(step, u)} grid` : 'Free build-plate drag',
              });
            }
            requestRender();
          }
          return;
        }
      }

      // Throttled Hover Detection (Handles, Parts, and Measure Snap)
      const now = performance.now();
      if (now - lastHoverTs < 35) return;
      lastHoverTs = now;

      const rect = setPointerFromEvent(e);
      raycaster.setFromCamera(pointer, eng.activeCamera);

      const clearHoverEdge = () => {
        if (eng.hoveredEdgeId !== null) {
          eng.hoveredEdgeId = null;
          disposeGroupResources(eng.edgeHoverGroup);
          setHoveredEdgeBadge(null);
          requestRender();
        }
      };

      // Measure tool hover snap
      if (propsRef.current.activeTool === 'measure') {
        clearHoverEdge();
        const hits = raycaster.intersectObjects(getVisibleSelectableMeshes(), false);
        if (hits.length > 0) {
          const snapped = getSnappedHitPoint(hits[0]);
          snapMarker.position.copy(snapped.point);
          snapMarker.visible = true;
          setHoverSnapText(
            snapped.kind === 'vertex'
              ? 'Snap: Vertex'
              : snapped.kind === 'edge-mid'
              ? 'Snap: Edge Midpoint'
              : 'Surface'
          );
        } else {
          snapMarker.visible = false;
          setHoverSnapText(null);
        }
        requestRender();
        return;
      } else if (snapMarker.visible) {
        snapMarker.visible = false;
        setHoverSnapText(null);
      }

      // Direct handle hover highlight & cursor feedback (takes priority over edge hover)
      let hoveringDirectHandle = false;
      if (propsRef.current.activeTool === 'select' && propsRef.current.transformMode === 'direct') {
        const handleHits = raycaster.intersectObjects(eng.directHandleMeshes, false);
        const nextHandle = handleHits.length > 0 ? (handleHits[0].object as THREE.Mesh) : null;
        hoveringDirectHandle = Boolean(nextHandle);

        if (hoveredHandle !== nextHandle) {
          if (hoveredHandle) {
            const oldMeta = hoveredHandle.userData as DirectHandleMeta;
            (hoveredHandle.material as THREE.MeshBasicMaterial).color.setHex(oldMeta.baseColor);
            hoveredHandle.scale.setScalar(1);
          }
          hoveredHandle = nextHandle;
          if (hoveredHandle) {
            clearHoverEdge();
            const meta = hoveredHandle.userData as DirectHandleMeta;
            (hoveredHandle.material as THREE.MeshBasicMaterial).color.setHex(0xfacc15);
            hoveredHandle.scale.setScalar(1.22);
            if (meta.handleType === 'face' && propsRef.current.selectedIds[0]) {
              showFaceHighlight(eng, meta, propsRef.current.selectedIds[0]);
              setCursorStyle('grab');
            } else {
              showFaceHighlight(eng, null, '');
              setCursorStyle('nwse-resize');
            }
          } else {
            showFaceHighlight(eng, null, '');
          }
          requestRender();
        }
      } else if (hoveredHandle) {
        const oldMeta = hoveredHandle.userData as DirectHandleMeta;
        (hoveredHandle.material as THREE.MeshBasicMaterial).color.setHex(oldMeta.baseColor);
        hoveredHandle.scale.setScalar(1);
        hoveredHandle = null;
        showFaceHighlight(eng, null, '');
        requestRender();
      }

      if (hoveringDirectHandle) return;

      // Individual Edge Hover Detection (in Edges shading mode or Detail tool)
      if (isEdgePickingActive()) {
        const hits = raycaster.intersectObjects(getVisibleSelectableMeshes(), false);
        const picked = pickEdgeAtPointer(e.clientX, e.clientY, rect, eng, hits);
        if (picked) {
          const radius = computeEdgeRodRadius(eng, picked.edge.partId) * 1.08;
          if (eng.hoveredEdgeId !== picked.edge.id) {
            eng.hoveredEdgeId = picked.edge.id;
            rebuildThickEdgeGroup(eng.edgeHoverGroup, [picked.edge], 0xfacc15, radius, 955);
            requestRender();
          }
          setHoveredEdgeBadge({
            x: e.clientX - rect.left,
            y: e.clientY - rect.top,
            lengthMm: picked.edge.lengthMm,
            isLoop: picked.edge.isLoop,
            partName: picked.partName,
          });
          setCursorStyle('pointer');
          return;
        } else {
          clearHoverEdge();
          if (propsRef.current.activeTool === 'select' && propsRef.current.transformMode === 'direct') {
            setCursorStyle(hits.length > 0 ? 'move' : 'default');
          } else {
            setCursorStyle('default');
          }
          return;
        }
      } else {
        clearHoverEdge();
      }

      if (propsRef.current.activeTool === 'select' && propsRef.current.transformMode === 'direct') {
        const partHits = raycaster.intersectObjects(getVisibleSelectableMeshes(), false);
        setCursorStyle(partHits.length > 0 ? 'move' : 'default');
      } else {
        setCursorStyle('default');
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const eng = engineRef.current;

      // Finish active direct drag (Face Push/Pull, Corner Volume Resize, or Body Drag)
      if (activeDrag) {
        const finished = activeDrag;
        activeDrag = null;
        if (eng) eng.isDirectDragging = false;
        controls.enabled = true;
        setDirectHud(null);
        setCursorStyle('default');
        if (renderer.domElement.hasPointerCapture(e.pointerId)) {
          renderer.domElement.releasePointerCapture(e.pointerId);
        }
        if (eng) showFaceHighlight(eng, null, '');

        if (finished.kind === 'body-pending') {
          if (propsRef.current.selectedEdges.length > 0) {
            propsRef.current.onSelectEdge(null, false);
          }
          // User clicked a face without dragging -> focus part, open Direct Edit & Dimensions, and highlight clicked Anchor Side
          propsRef.current.onSelectPart(finished.clickedId, finished.additive, finished.clickedFace);
          return;
        }

        if (finished.kind === 'face' && !finished.changed) {
          propsRef.current.onSelectPart(
            finished.partId,
            false,
            worldNormalToFaceSide(finished.worldAxis)
          );
          eng?.requestRender();
          return;
        }

        if (finished.changed && eng) {
          const idsToCommit =
            finished.kind === 'face' || finished.kind === 'corner' ? [finished.partId] : finished.targetIds;
          const updates: Array<{
            id: string;
            position: [number, number, number];
            rotation: [number, number, number];
            scale: [number, number, number];
          }> = [];
          for (const id of idsToCommit) {
            const entry = eng.meshMap.get(id);
            if (!entry) continue;
            const m = entry.mesh;
            updates.push({
              id,
              position: [m.position.x, m.position.y, m.position.z],
              rotation: [m.rotation.x, m.rotation.y, m.rotation.z],
              scale: [
                Math.abs(m.scale.x) < 0.005 ? 0.005 : m.scale.x,
                Math.abs(m.scale.y) < 0.005 ? 0.005 : m.scale.y,
                Math.abs(m.scale.z) < 0.005 ? 0.005 : m.scale.z,
              ],
            });
          }
          if (updates.length > 0) {
            propsRef.current.onTransformCommit(updates);
          }
        }
        eng?.requestRender();
        return;
      }

      if (e.button !== 0 || isGizmoDragging) return;
      const dist = Math.hypot(e.clientX - pointerDownXY.x, e.clientY - pointerDownXY.y);
      if (dist > 5) {
        pendingEdgeClick = null;
        return;
      }

      if (pendingEdgeClick) {
        const picked = pendingEdgeClick;
        pendingEdgeClick = null;
        propsRef.current.onSelectEdge(picked.edge, picked.additive);
        return;
      }

      if (!eng) return;

      setPointerFromEvent(e);
      raycaster.setFromCamera(pointer, eng.activeCamera);

      const hits = raycaster.intersectObjects(getVisibleSelectableMeshes(), false);

      // Measuring Tool Click Handling
      if (propsRef.current.activeTool === 'measure') {
        if (hits.length === 0) return;
        const hit = hits[0];
        const snapped = getSnappedHitPoint(hit);
        const ms = propsRef.current.measureState;
        const partId = hit.object.userData.partId as string;

        if (ms.mode === 'distance') {
          const pt: MeasurePoint = {
            position: [snapped.point.x, snapped.point.y, snapped.point.z],
            partId,
            kind: snapped.kind,
          };
          if (!ms.pointA || (ms.pointA && ms.pointB)) {
            propsRef.current.onMeasureUpdate({ ...ms, pointA: pt, pointB: null });
          } else {
            propsRef.current.onMeasureUpdate({ ...ms, pointB: pt });
          }
        } else if (ms.mode === 'edge' && snapped.edgeStart && snapped.edgeEnd) {
          propsRef.current.onMeasureUpdate({
            ...ms,
            edgeInfo: {
              lengthMm: snapped.edgeStart.distanceTo(snapped.edgeEnd),
              start: [snapped.edgeStart.x, snapped.edgeStart.y, snapped.edgeStart.z],
              end: [snapped.edgeEnd.x, snapped.edgeEnd.y, snapped.edgeEnd.z],
            },
          });
        } else if (ms.mode === 'face' && snapped.faceTri) {
          const mesh = hit.object as THREE.Mesh;
          const geo = mesh.geometry;
          const posAttr = geo.getAttribute('position');
          const idxAttr = geo.getIndex();
          const [ta, tb, tc] = snapped.faceTri;
          const clickedNormal = new THREE.Vector3()
            .subVectors(tb, ta)
            .cross(new THREE.Vector3().subVectors(tc, ta))
            .normalize();
          const planeD = clickedNormal.dot(ta);

          let totalArea = 0;
          const centroidSum = new THREE.Vector3();
          let triMatches = 0;
          const triCount = idxAttr ? idxAttr.count / 3 : posAttr.count / 3;

          for (let t = 0; t < triCount; t++) {
            const i0 = idxAttr ? idxAttr.getX(t * 3) : t * 3;
            const i1 = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
            const i2 = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;
            _vec3A.fromBufferAttribute(posAttr, i0).applyMatrix4(mesh.matrixWorld);
            _vec3B.fromBufferAttribute(posAttr, i1).applyMatrix4(mesh.matrixWorld);
            _vec3C.fromBufferAttribute(posAttr, i2).applyMatrix4(mesh.matrixWorld);
            const n = new THREE.Vector3()
              .subVectors(_vec3B, _vec3A)
              .cross(new THREE.Vector3().subVectors(_vec3C, _vec3A));
            const area = n.length() * 0.5;
            if (area < 1e-6) continue;
            n.normalize();
            if (n.dot(clickedNormal) > 0.995 && Math.abs(clickedNormal.dot(_vec3A) - planeD) < 0.08) {
              totalArea += area;
              centroidSum.addScaledVector(
                _vec3A.clone().add(_vec3B).add(_vec3C).multiplyScalar(1 / 3),
                area
              );
              triMatches++;
            }
          }

          const center = triMatches > 0 && totalArea > 0 ? centroidSum.divideScalar(totalArea) : hit.point.clone();
          const e0 = ta.distanceTo(tb);
          const e1 = tb.distanceTo(tc);
          const e2 = tc.distanceTo(ta);

          propsRef.current.onMeasureUpdate({
            ...ms,
            faceInfo: {
              areaMm2: totalArea,
              perimeterMm: e0 + e1 + e2,
              normal: [clickedNormal.x, clickedNormal.y, clickedNormal.z],
              center: [center.x, center.y, center.z],
              edgeLengthsMm: [e0, e1, e2],
            },
          });
        }
        return;
      }

      // Standard Object Selection (e.g. clicking empty space to deselect or clicking a face while another tool window is open)
      const additive = e.shiftKey || e.ctrlKey || e.metaKey;
      if (hits.length > 0) {
        const hitId = hits[0].object.userData.partId as string;
        const clickedFace = getClickedFaceSide(hits[0], raycaster.ray.direction);
        if (propsRef.current.selectedEdges.length > 0) {
          propsRef.current.onSelectEdge(null, false);
        }
        propsRef.current.onSelectPart(hitId, additive, clickedFace);
      } else if (!additive) {
        if (propsRef.current.selectedEdges.length > 0) {
          propsRef.current.onSelectEdge(null, false);
        }
        propsRef.current.onSelectPart(null, false);
      }
    };

    const onPointerCancel = (e: PointerEvent) => {
      const eng = engineRef.current;
      if (activeDrag) {
        activeDrag = null;
        if (eng) {
          eng.isDirectDragging = false;
          showFaceHighlight(eng, null, '');
        }
        controls.enabled = true;
        setDirectHud(null);
        setCursorStyle('default');
        if (renderer.domElement.hasPointerCapture(e.pointerId)) {
          renderer.domElement.releasePointerCapture(e.pointerId);
        }
        eng?.requestRender();
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerCancel);

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(1, entry.contentRect.width);
      const h = Math.max(1, entry.contentRect.height);
      const asp = w / h;

      perspCamera.aspect = asp;
      perspCamera.updateProjectionMatrix();

      const fH = orthoCamera.top - orthoCamera.bottom;
      orthoCamera.left = (-fH * asp) / 2;
      orthoCamera.right = (fH * asp) / 2;
      orthoCamera.updateProjectionMatrix();

      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(container);

    engineRef.current = {
      isSoftwareGl,
      renderer,
      scene,
      perspCamera,
      orthoCamera,
      activeCamera: perspCamera,
      controls,
      transformControls,
      partsGroup,
      plateGroup,
      splitGroup,
      measureGroup,
      directCageGroup,
      edgeSelectGroup,
      edgeHoverGroup,
      hoveredEdgeId: null,
      selectableEdgesCache: new Map(),
      directHandleMeshes: [],
      faceHighlightMesh: null,
      isDirectDragging: false,
      selectionProxy,
      meshMap: new Map(),
      requestRender,
      rebuildDirectHandles,
      cameraAnim,
      snapMarker,
      updateMeasureOverlay: updateMeasureLabelProjection,
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, perspCamera);
    }
    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerCancel);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      controls.dispose();
      transformControls.dispose();
      envTarget.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
          else m.material?.dispose();
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      engineRef.current = null;
    };
  }, []);

  // ============================================================================
  // 2. Sync Theme Background & Fog
  // ============================================================================
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.scene.background = new THREE.Color(theme.viewportBg);
    eng.scene.fog = new THREE.Fog(theme.viewportBg, 620, 1450);
    eng.requestRender();
  }, [theme.viewportBg]);

  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.controls.zoomSpeed = (invertZoom ? -1 : 1) * Math.max(0.2, zoomSpeed);
  }, [zoomSpeed, invertZoom]);

  useEffect(() => {
    if (showAxisGizmo) {
      engineRef.current?.requestRender();
    }
  }, [showAxisGizmo]);

  // ============================================================================
  // 3. Sync Perspective / Orthographic Camera Switch
  // ============================================================================
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;
    const prev = eng.activeCamera;
    const next = isOrthographic ? eng.orthoCamera : eng.perspCamera;
    if (prev !== next) {
      next.position.copy(prev.position);
      next.quaternion.copy(prev.quaternion);
      if (next === eng.orthoCamera) {
        const dist = prev.position.distanceTo(eng.controls.target);
        const fH = dist * 0.85;
        const asp = eng.renderer.domElement.clientWidth / Math.max(1, eng.renderer.domElement.clientHeight);
        eng.orthoCamera.top = fH / 2;
        eng.orthoCamera.bottom = -fH / 2;
        eng.orthoCamera.left = (-fH * asp) / 2;
        eng.orthoCamera.right = (fH * asp) / 2;
        eng.orthoCamera.zoom = 1;
        eng.orthoCamera.updateProjectionMatrix();
      }
      eng.activeCamera = next;
      eng.controls.object = next;
      eng.transformControls.camera = next;
      eng.controls.update();
      eng.requestRender();
    }
  }, [isOrthographic]);

  // ============================================================================
  // 4. Sync Scene Parts, Materials, Selection Outlines, Direct Handles & Gizmo
  // ============================================================================
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;

    const currentIds = new Set(parts.map((p) => p.id));

    for (const [id, entry] of eng.meshMap.entries()) {
      if (!currentIds.has(id)) {
        eng.partsGroup.remove(entry.mesh);
        entry.mesh.geometry.dispose();
        (entry.mesh.material as THREE.Material).dispose();
        if (entry.edges) {
          entry.edges.geometry.dispose();
          (entry.edges.material as THREE.Material).dispose();
        }
        eng.meshMap.delete(id);
      }
    }

    const accentColor = new THREE.Color(theme.primaryAccent);
    const secondaryColor = new THREE.Color(theme.secondaryAccent);

    for (const part of parts) {
      let entry = eng.meshMap.get(part.id);
      const isSelected = selectedIds.includes(part.id);
      const isSecondarySelection = isSelected && selectedIds.length > 1 && selectedIds[0] !== part.id;

      if (!entry) {
        const geo = deserializeGeometry(part.geometryData);
        const mat = createMaterialForPart(part.color, part.materialPreset, shadingMode, eng.isSoftwareGl);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = !eng.isSoftwareGl;
        mesh.receiveShadow = !eng.isSoftwareGl;
        mesh.userData.partId = part.id;
        eng.partsGroup.add(mesh);
        entry = { mesh, geomRef: part.geometryData };
        eng.meshMap.set(part.id, entry);
      } else if (entry.geomRef !== part.geometryData) {
        entry.mesh.geometry.dispose();
        entry.mesh.geometry = deserializeGeometry(part.geometryData);
        entry.geomRef = part.geometryData;
        eng.selectableEdgesCache.delete(part.id);
        if (eng.hoveredEdgeId !== null) {
          eng.hoveredEdgeId = null;
          disposeGroupResources(eng.edgeHoverGroup);
          setHoveredEdgeBadge(null);
        }
        if (entry.edges) {
          entry.mesh.remove(entry.edges);
          entry.edges.geometry.dispose();
          (entry.edges.material as THREE.Material).dispose();
          entry.edges = undefined;
        }
      }

      const isSubtractPreview = activeTool === 'boolean' && booleanOp === 'subtract';
      const isBooleanCutter = isSubtractPreview && booleanCutterId === part.id;
      const isBooleanBase = isSubtractPreview && booleanBaseId === part.id;

      const oldMat = entry.mesh.material as THREE.Material;
      if (isBooleanCutter) {
        entry.mesh.material = new THREE.MeshPhysicalMaterial({
          color: new THREE.Color('#ef4444'),
          emissive: new THREE.Color('#7f1d1d'),
          emissiveIntensity: 0.35,
          roughness: 0.35,
          metalness: 0.05,
          transparent: true,
          opacity: 0.56,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        entry.mesh.renderOrder = 3;
      } else if (isBooleanBase) {
        const baseMat = createMaterialForPart(part.color, part.materialPreset, shadingMode, eng.isSoftwareGl);
        baseMat.transparent = true;
        baseMat.opacity = Math.min(baseMat.opacity, 0.72);
        entry.mesh.material = baseMat;
        entry.mesh.renderOrder = 2;
      } else {
        entry.mesh.material = createMaterialForPart(part.color, part.materialPreset, shadingMode, eng.isSoftwareGl);
        entry.mesh.renderOrder = 0;
      }
      oldMat.dispose();

      entry.mesh.visible = part.visible;
      if (!eng.isDirectDragging) {
        entry.mesh.position.set(...part.position);
        entry.mesh.rotation.set(part.rotation[0], part.rotation[1], part.rotation[2], 'XYZ');
        entry.mesh.scale.set(...part.scale);
        entry.mesh.updateMatrixWorld(true);
      }

      const hasSelectedEdgesOnPart = selectedEdges.some((e) => e.partId === part.id);
      const needsEdges = isSelected || isBooleanCutter || isBooleanBase || shadingMode === 'solid-edges';
      if (needsEdges) {
        const edgeColor = isBooleanCutter
          ? new THREE.Color('#f87171')
          : isBooleanBase
          ? accentColor
          : isSelected && !hasSelectedEdgesOnPart
          ? isSecondarySelection
            ? secondaryColor
            : accentColor
          : new THREE.Color(theme.mode === 'dark' ? 0x0f172a : 0x334155);
        const edgeOpacity =
          isBooleanCutter || isBooleanBase
            ? 0.95
            : isSelected && !hasSelectedEdgesOnPart
            ? shadingMode === 'solid-edges'
              ? 0.58
              : 0.9
            : hasSelectedEdgesOnPart
            ? 0.28
            : 0.22;

        if (!entry.edges) {
          const edgeGeo = createCleanFeatureEdgesGeometry(entry.mesh.geometry, 24);
          const edgeMat = new THREE.LineBasicMaterial({
            color: edgeColor,
            transparent: true,
            opacity: edgeOpacity,
          });
          entry.edges = new THREE.LineSegments(edgeGeo, edgeMat);
          entry.mesh.add(entry.edges);
        } else {
          const edgeMat = entry.edges.material as THREE.LineBasicMaterial;
          edgeMat.color.copy(edgeColor);
          edgeMat.opacity = edgeOpacity;
        }
        entry.edges.visible = part.visible;
      } else if (entry.edges) {
        entry.edges.visible = false;
      }
    }

    // Rebuild parametric Face Push/Pull & Corner Volume handles
    eng.rebuildDirectHandles();

    // Attach TransformControls gizmo:
    // - In Subtract/Combine mode: attach Move gizmo directly to the Cutter part so user can sink/slide it visually!
    // - In Select + Move/Rotate/Scale modes: attach to selected part(s).
    const activeSelectable = parts.filter((p) => selectedIds.includes(p.id) && p.visible && !p.locked);
    const cutterPart =
      activeTool === 'boolean' && booleanCutterId
        ? parts.find((p) => p.id === booleanCutterId && p.visible && !p.locked) ?? null
        : null;
    const showGizmo =
      Boolean(cutterPart) ||
      (activeTool === 'select' && transformMode !== 'direct' && activeSelectable.length > 0);

    if (!showGizmo) {
      eng.transformControls.detach();
    } else if (cutterPart) {
      const cutterMesh = eng.meshMap.get(cutterPart.id)?.mesh;
      if (cutterMesh) {
        eng.transformControls.attach(cutterMesh);
        eng.transformControls.setMode('translate');
      }
    } else if (activeSelectable.length === 1) {
      const targetMesh = eng.meshMap.get(activeSelectable[0].id)?.mesh;
      if (targetMesh) {
        eng.transformControls.attach(targetMesh);
      }
    } else {
      const combinedBox = new THREE.Box3();
      for (const p of activeSelectable) {
        const m = eng.meshMap.get(p.id)?.mesh;
        if (m) {
          m.updateMatrixWorld(true);
          combinedBox.expandByObject(m);
        }
      }
      combinedBox.getCenter(eng.selectionProxy.position);
      eng.selectionProxy.rotation.set(0, 0, 0);
      eng.selectionProxy.scale.set(1, 1, 1);
      eng.selectionProxy.updateMatrixWorld(true);
      eng.transformControls.attach(eng.selectionProxy);
    }

    if (!cutterPart && transformMode !== 'direct') {
      eng.transformControls.setMode(transformMode);
    }
    eng.transformControls.setTranslationSnap(snapEnabled ? gridStepMm : null);
    eng.transformControls.setRotationSnap(snapEnabled ? THREE.MathUtils.degToRad(15) : null);
    eng.transformControls.setScaleSnap(snapEnabled ? 0.1 : null);

    eng.requestRender();
  }, [
    parts,
    selectedIds,
    selectedEdges,
    activeTool,
    transformMode,
    shadingMode,
    snapEnabled,
    gridStepMm,
    booleanOp,
    booleanBaseId,
    booleanCutterId,
    theme.mode,
    theme.primaryAccent,
    theme.secondaryAccent,
  ]);

  // ============================================================================
  // 4b. Sync Selected Individual Edge Highlights (Thick 3D Accent Rods)
  // ============================================================================
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;

    if (selectedEdges.length === 0) {
      disposeGroupResources(eng.edgeSelectGroup);
      eng.requestRender();
      return;
    }

    const firstPartId = selectedEdges[0].partId;
    const entry = eng.meshMap.get(firstPartId);
    let radius = 0.72;
    if (entry) {
      entry.mesh.geometry.computeBoundingBox();
      const bb = entry.mesh.geometry.boundingBox;
      if (bb) {
        const sz = new THREE.Vector3();
        bb.getSize(sz);
        const diag = Math.hypot(
          sz.x * Math.abs(entry.mesh.scale.x),
          sz.y * Math.abs(entry.mesh.scale.y),
          sz.z * Math.abs(entry.mesh.scale.z)
        );
        radius = THREE.MathUtils.clamp(diag * 0.0115, 0.38, 1.45);
      }
    }

    const selColorHex = new THREE.Color(theme.primaryAccent).getHex();
    rebuildThickEdgeGroup(eng.edgeSelectGroup, selectedEdges, selColorHex, radius, 945);
    eng.requestRender();
  }, [selectedEdges, theme.primaryAccent, parts]);

  // Clear hover overlay if edge picking mode is deactivated
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;
    if ((shadingMode !== 'solid-edges' && activeTool !== 'detail') || activeTool === 'measure' || activeTool === 'boolean' || activeTool === 'split') {
      eng.hoveredEdgeId = null;
      disposeGroupResources(eng.edgeHoverGroup);
      setHoveredEdgeBadge(null);
      eng.requestRender();
    }
  }, [shadingMode, activeTool]);

  // ============================================================================
  // 5. Sync Build Plate (Exact 1-Unit mm/in Squares) & Optional Printer Volume Cage
  // ============================================================================
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;

    while (eng.plateGroup.children.length > 0) {
      const child = eng.plateGroup.children[0];
      eng.plateGroup.remove(child);
      if ((child as THREE.Mesh).isMesh || (child as THREE.LineSegments).isLineSegments || (child as THREE.Line).isLine) {
        const obj = child as THREE.Mesh;
        obj.geometry?.dispose();
        const mat = obj.material as THREE.MeshStandardMaterial;
        mat.map?.dispose();
        mat.dispose();
      }
    }

    if (!buildPlate.showPlate) {
      eng.requestRender();
      return;
    }

    // Determine effective plate dimensions: fixed printer bed OR auto-scaling to model area
    let effWidthMm = buildPlate.widthMm;
    let effDepthMm = buildPlate.depthMm;
    let outOfBounds = false;

    if (buildPlate.useBuildVolume) {
      const halfW = buildPlate.widthMm / 2 + 0.05;
      const halfD = buildPlate.depthMm / 2 + 0.05;
      for (const p of parts) {
        if (!p.visible) continue;
        const entry = eng.meshMap.get(p.id);
        if (!entry) continue;
        entry.mesh.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(entry.mesh);
        if (
          box.min.x < -halfW ||
          box.max.x > halfW ||
          box.min.z < -halfD ||
          box.max.z > halfD ||
          box.max.y > buildPlate.heightMm + 0.05
        ) {
          outOfBounds = true;
          break;
        }
      }
    } else {
      // Free Modeling Mode: automatically size build plate smoothly around the model's area
      let maxAbsX = 0;
      let maxAbsZ = 0;
      let hasVisibleParts = false;
      for (const p of parts) {
        if (!p.visible) continue;
        const entry = eng.meshMap.get(p.id);
        if (!entry) continue;
        hasVisibleParts = true;
        entry.mesh.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(entry.mesh);
        maxAbsX = Math.max(maxAbsX, Math.abs(box.min.x), Math.abs(box.max.x));
        maxAbsZ = Math.max(maxAbsZ, Math.abs(box.min.z), Math.abs(box.max.z));
      }
      const step = units === 'in' ? MM_PER_INCH * 2 : 20;
      const emptySpan = units === 'in' ? MM_PER_INCH * 4 : 60;
      if (!hasVisibleParts) {
        effWidthMm = emptySpan;
        effDepthMm = emptySpan;
      } else {
        const padX = Math.max(step, maxAbsX * 0.45);
        const padZ = Math.max(step, maxAbsZ * 0.45);
        effWidthMm = Math.max(emptySpan, Math.ceil((maxAbsX * 2 + padX * 2) / step) * step);
        effDepthMm = Math.max(emptySpan, Math.ceil((maxAbsZ * 2 + padZ * 2) / step) * step);
      }
    }

    effectivePlateDimsRef.current = { widthMm: effWidthMm, depthMm: effDepthMm };

    // Solid shadow-receiving build plate base surface
    const plateMat = new THREE.MeshStandardMaterial({
      color: theme.plateColor,
      roughness: 0.78,
      metalness: 0.12,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    const plateMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(effWidthMm, effDepthMm),
      plateMat
    );
    plateMesh.rotation.x = -Math.PI / 2;
    plateMesh.position.y = -0.06;
    plateMesh.receiveShadow = !eng.isSoftwareGl;
    eng.plateGroup.add(plateMesh);

    // Razor-sharp world-space anti-aliased 1-unit grid (exact 1 mm × 1 mm or 1 in × 1 in squares)
    if (buildPlate.showGrid) {
      const gridShaderMat = createUnitGridShaderMaterial(units, theme);
      const gridOverlay = new THREE.Mesh(
        new THREE.PlaneGeometry(effWidthMm, effDepthMm),
        gridShaderMat
      );
      gridOverlay.rotation.x = -Math.PI / 2;
      gridOverlay.position.y = -0.015;
      gridOverlay.renderOrder = 1;
      eng.plateGroup.add(gridOverlay);

      // Center X (Red) and Z (Blue) origin reference lines across the bed
      const xLineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-effWidthMm / 2, -0.005, 0),
        new THREE.Vector3(effWidthMm / 2, -0.005, 0),
      ]);
      eng.plateGroup.add(
        new THREE.Line(
          xLineGeo,
          new THREE.LineBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.65 })
        )
      );
      const zLineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, -0.005, -effDepthMm / 2),
        new THREE.Vector3(0, -0.005, effDepthMm / 2),
      ]);
      eng.plateGroup.add(
        new THREE.Line(
          zLineGeo,
          new THREE.LineBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.65 })
        )
      );

      // Aligned numeric scale ruler ticks along the front edge of the build plate
      const rulerTex = createPlateRulerTexture(effWidthMm, units, theme.mode === 'dark');
      rulerTex.anisotropy = eng.renderer.capabilities.getMaxAnisotropy();
      const rulerH = Math.max(5.5, Math.min(11, effWidthMm * 0.042));
      const rulerMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(effWidthMm, rulerH),
        new THREE.MeshBasicMaterial({ map: rulerTex, transparent: true, depthWrite: false })
      );
      rulerMesh.rotation.x = -Math.PI / 2;
      rulerMesh.position.set(0, -0.002, effDepthMm / 2 + rulerH * 0.55);
      eng.plateGroup.add(rulerMesh);
    }

    // Crisp outer perimeter border line on the build plate
    const borderGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-effWidthMm / 2, -0.005, -effDepthMm / 2),
      new THREE.Vector3(effWidthMm / 2, -0.005, -effDepthMm / 2),
      new THREE.Vector3(effWidthMm / 2, -0.005, effDepthMm / 2),
      new THREE.Vector3(-effWidthMm / 2, -0.005, effDepthMm / 2),
      new THREE.Vector3(-effWidthMm / 2, -0.005, -effDepthMm / 2),
    ]);
    eng.plateGroup.add(
      new THREE.Line(
        borderGeo,
        new THREE.LineBasicMaterial({
          color: outOfBounds ? 0xef4444 : new THREE.Color(theme.primaryAccent).getHex(),
        })
      )
    );

    // Subtle solid base slab underneath the grid surface
    const slabMat = new THREE.MeshStandardMaterial({
      color: theme.mode === 'dark' ? 0x151515 : 0xcbd5e1,
      roughness: 0.85,
      metalness: 0.25,
    });
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(effWidthMm + 4, 3.2, effDepthMm + 4),
      slabMat
    );
    slab.position.y = -1.7;
    eng.plateGroup.add(slab);

    // Crisp Front Apron Caption Strip (unit scale + bed size)
    const dimLabel =
      units === 'in'
        ? buildPlate.useBuildVolume
          ? `${(effWidthMm / MM_PER_INCH).toFixed(1)}" × ${(effDepthMm / MM_PER_INCH).toFixed(1)}" × ${(buildPlate.heightMm / MM_PER_INCH).toFixed(1)}"`
          : `${(effWidthMm / MM_PER_INCH).toFixed(0)}" × ${(effDepthMm / MM_PER_INCH).toFixed(0)}"`
        : buildPlate.useBuildVolume
        ? `${Math.round(effWidthMm)} × ${Math.round(effDepthMm)} × ${Math.round(buildPlate.heightMm)} mm`
        : `${Math.round(effWidthMm)} × ${Math.round(effDepthMm)} mm`;
    const leftCaption = buildPlate.useBuildVolume
      ? `${buildPlate.name.toUpperCase()} · ${dimLabel}`
      : `AUTO PLATE · ${dimLabel}`;
    const rightCaption = outOfBounds
      ? 'EXCEEDS BUILD VOLUME'
      : units === 'in'
      ? '1 SQ = 1 IN · FRONT'
      : '1 SQ = 1 MM · MAJOR = 10 MM';
    const captionTex = createPlateCaptionTexture(
      leftCaption,
      rightCaption,
      theme.mode === 'dark',
      outOfBounds
    );
    captionTex.anisotropy = eng.renderer.capabilities.getMaxAnisotropy();
    const captionH = Math.max(6.5, Math.min(13, effWidthMm * 0.052));
    const captionMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(effWidthMm, captionH),
      new THREE.MeshBasicMaterial({ map: captionTex, transparent: true, depthWrite: false })
    );
    captionMesh.rotation.x = -Math.PI / 2;
    captionMesh.position.set(0, -0.002, effDepthMm / 2 - captionH * 0.55);
    eng.plateGroup.add(captionMesh);

    // Printer Volume Cage (only when Build Volume mode is active)
    if (buildPlate.useBuildVolume && buildPlate.showVolumeBox) {
      const volGeo = new THREE.EdgesGeometry(
        new THREE.BoxGeometry(effWidthMm, buildPlate.heightMm, effDepthMm)
      );
      const volMat = new THREE.LineBasicMaterial({
        color: outOfBounds ? 0xef4444 : theme.mode === 'dark' ? 0x595959 : 0x64748b,
        transparent: true,
        opacity: outOfBounds ? 0.75 : 0.35,
      });
      const volLines = new THREE.LineSegments(volGeo, volMat);
      volLines.position.y = buildPlate.heightMm / 2;
      eng.plateGroup.add(volLines);
    }

    eng.requestRender();
  }, [buildPlate, units, theme.mode, theme.primaryAccent, theme.plateColor, theme.minorGridColor, theme.majorGridColor, parts]);

  // ============================================================================
  // 6. Sync Live Split Plane Preview
  // ============================================================================
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;

    while (eng.splitGroup.children.length > 0) {
      const c = eng.splitGroup.children[0];
      eng.splitGroup.remove(c);
      if ((c as THREE.Mesh).geometry) (c as THREE.Mesh).geometry.dispose();
      if ((c as THREE.Mesh).material) ((c as THREE.Mesh).material as THREE.Material).dispose();
    }

    if (activeTool === 'split' && selectedIds.length >= 1) {
      const targetPart = parts.find((p) => p.id === selectedIds[0]);
      if (targetPart) {
        const { center, quaternion } = computeSplitPlaneTransform(targetPart, splitConfig);
        const entry = eng.meshMap.get(targetPart.id);
        let planeSize = 110;
        if (entry) {
          const box = new THREE.Box3().setFromObject(entry.mesh);
          const sz = new THREE.Vector3();
          box.getSize(sz);
          planeSize = Math.max(sz.x, sz.y, sz.z, 40) * 1.65;
        }

        const planeGeo = new THREE.PlaneGeometry(planeSize, planeSize);
        planeGeo.rotateX(-Math.PI / 2);
        const planeMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(theme.primaryAccent),
          transparent: true,
          opacity: 0.24,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const planeMesh = new THREE.Mesh(planeGeo, planeMat);
        planeMesh.position.copy(center);
        planeMesh.quaternion.copy(quaternion);
        eng.splitGroup.add(planeMesh);

        const borderGeo = new THREE.EdgesGeometry(planeGeo);
        const borderMat = new THREE.LineBasicMaterial({
          color: new THREE.Color(theme.primaryAccent),
        });
        const border = new THREE.LineSegments(borderGeo, borderMat);
        border.position.copy(center);
        border.quaternion.copy(quaternion);
        eng.splitGroup.add(border);
      }
    }

    eng.requestRender();
  }, [activeTool, selectedIds, parts, splitConfig, theme.primaryAccent]);

  // ============================================================================
  // 7. Sync 3D Measurement Lines & Markers
  // ============================================================================
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;

    const snapMaterial = eng.snapMarker.material as THREE.MeshBasicMaterial;
    snapMaterial.color.set(theme.measurementColor);
    while (eng.measureGroup.children.length > 0) {
      const c = eng.measureGroup.children[0];
      eng.measureGroup.remove(c);
      if ((c as THREE.Mesh).geometry) (c as THREE.Mesh).geometry.dispose();
      if ((c as THREE.Mesh).material) ((c as THREE.Mesh).material as THREE.Material).dispose();
    }

    const addMarker = (pos: [number, number, number], colorHex: number) => {
      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(1.9, 16, 16),
        new THREE.MeshBasicMaterial({ color: colorHex, depthTest: false })
      );
      dot.position.set(...pos);
      dot.renderOrder = 998;
      eng.measureGroup.add(dot);
    };

    const addLine = (a: [number, number, number], b: [number, number, number], colorHex: number) => {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(...a),
        new THREE.Vector3(...b),
      ]);
      const line = new THREE.Line(
        geo,
        new THREE.LineBasicMaterial({ color: colorHex, depthTest: false })
      );
      line.renderOrder = 997;
      eng.measureGroup.add(line);
    };

    if (activeTool === 'measure') {
      const measureColorHex = new THREE.Color(theme.measurementColor).getHex();
      if (measureState.mode === 'distance') {
        if (measureState.pointA) addMarker(measureState.pointA.position, measureColorHex);
        if (measureState.pointB) addMarker(measureState.pointB.position, measureColorHex);
        if (measureState.pointA && measureState.pointB) {
          addLine(measureState.pointA.position, measureState.pointB.position, measureColorHex);
        }
      } else if (measureState.mode === 'edge' && measureState.edgeInfo) {
        addMarker(measureState.edgeInfo.start, measureColorHex);
        addMarker(measureState.edgeInfo.end, measureColorHex);
        addLine(measureState.edgeInfo.start, measureState.edgeInfo.end, measureColorHex);
      } else if (measureState.mode === 'face' && measureState.faceInfo) {
        const c = measureState.faceInfo.center;
        const n = measureState.faceInfo.normal;
        addMarker(c, measureColorHex);
        addLine(c, [c[0] + n[0] * 18, c[1] + n[1] * 18, c[2] + n[2] * 18], measureColorHex);
      }
    }

    eng.updateMeasureOverlay();
    eng.requestRender();
  }, [activeTool, measureState, units, theme.measurementColor]);

  // ============================================================================
  // 8. Handle Smooth Camera Preset Transitions
  // ============================================================================
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng || !cameraRequest) return;

    const targetBox = new THREE.Box3();
    const targetParts =
      selectedIds.length > 0
        ? parts.filter((p) => selectedIds.includes(p.id) && p.visible)
        : parts.filter((p) => p.visible);

    for (const p of targetParts) {
      const m = eng.meshMap.get(p.id)?.mesh;
      if (m) {
        m.updateMatrixWorld(true);
        targetBox.expandByObject(m);
      }
    }

    const center = new THREE.Vector3(0, 18, 0);
    let radius = 95;
    if (!targetBox.isEmpty()) {
      targetBox.getCenter(center);
      const sphere = new THREE.Sphere();
      targetBox.getBoundingSphere(sphere);
      radius = Math.max(36, sphere.radius * 2.6);
    }

    const dir = new THREE.Vector3();
    switch (cameraRequest.preset) {
      case 'iso':
      case 'fit':
        dir.set(0.76, 0.56, 0.84).normalize();
        break;
      case 'front':
        dir.set(0, 0.05, 1).normalize();
        break;
      case 'back':
        dir.set(0, 0.05, -1).normalize();
        break;
      case 'right':
        dir.set(1, 0.05, 0).normalize();
        break;
      case 'left':
        dir.set(-1, 0.05, 0).normalize();
        break;
      case 'top':
        dir.set(0, 1, 0.001).normalize();
        break;
      case 'bottom':
        dir.set(0, -1, 0.001).normalize();
        break;
    }

    eng.cameraAnim.targetLook.copy(center);
    eng.cameraAnim.targetPos.copy(center).addScaledVector(dir, radius);
    eng.cameraAnim.active = true;
    eng.requestRender();
  }, [cameraRequest]);

  // ============================================================================
  // Drag-and-Drop Primitives Directly from Toolbar onto Build Plate
  // ============================================================================
  const handleViewportDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('application/x-easy3d-primitive')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
  };

  const handleViewportDrop = (e: React.DragEvent) => {
    const primKind = e.dataTransfer.getData('application/x-easy3d-primitive') as PrimitiveKind;
    if (!primKind) return;
    e.preventDefault();
    e.stopPropagation();

    const eng = engineRef.current;
    if (!eng) {
      onDropPrimitive(primKind, [0, 0]);
      return;
    }

    const rect = eng.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    const rc = new THREE.Raycaster();
    rc.setFromCamera(ndc, eng.activeCamera);

    const bedPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const dropPt = new THREE.Vector3();
    const hit = rc.ray.intersectPlane(bedPlane, dropPt);

    let x = hit ? dropPt.x : 0;
    let z = hit ? dropPt.z : 0;

    // Clamp onto build plate (or generous free-mode area) and snap to grid if enabled
    const maxW = buildPlate.useBuildVolume ? buildPlate.widthMm * 0.45 : Math.max(240, effectivePlateDimsRef.current.widthMm * 0.6);
    const maxD = buildPlate.useBuildVolume ? buildPlate.depthMm * 0.45 : Math.max(240, effectivePlateDimsRef.current.depthMm * 0.6);
    x = THREE.MathUtils.clamp(x, -maxW, maxW);
    z = THREE.MathUtils.clamp(z, -maxD, maxD);
    if (snapEnabled) {
      x = Math.round(x / gridStepMm) * gridStepMm;
      z = Math.round(z / gridStepMm) * gridStepMm;
    }

    onDropPrimitive(primKind, [x, z]);
  };

  // ============================================================================
  // Interactive Coordinate Axis Triad Drag-to-Orbit (plus Click-to-Snap)
  // ============================================================================
  const AXIS_PRESET_MAP: Record<string, CameraPreset> = {
    px: 'right',
    nx: 'left',
    py: 'top',
    ny: 'bottom',
    pz: 'front',
    nz: 'back',
  };

  const handleTriadPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    const eng = engineRef.current;
    if (eng) {
      eng.cameraAnim.active = false;
    }

    const axisGroup = (e.target as Element | null)?.closest('[data-axis]');
    const axisKey = axisGroup?.getAttribute('data-axis') ?? null;
    const clickedAxis = axisKey && AXIS_PRESET_MAP[axisKey] ? AXIS_PRESET_MAP[axisKey] : null;

    triadDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      didDrag: false,
      clickedAxis,
    };
    setIsTriadDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleTriadPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = triadDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();

    const dx = e.clientX - drag.lastX;
    const dy = e.clientY - drag.lastY;
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;

    if (!drag.didDrag && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) >= 4) {
      drag.didDrag = true;
    }

    if (!drag.didDrag) return;

    const eng = engineRef.current;
    if (!eng) return;

    const offset = eng.activeCamera.position.clone().sub(eng.controls.target);
    const spherical = new THREE.Spherical().setFromVector3(offset);
    const rotateSpeed = 0.012;
    spherical.theta -= dx * rotateSpeed;
    spherical.phi = THREE.MathUtils.clamp(spherical.phi - dy * rotateSpeed, 0.04, Math.PI * 0.96);
    offset.setFromSpherical(spherical);

    eng.activeCamera.position.copy(eng.controls.target).add(offset);
    eng.activeCamera.lookAt(eng.controls.target);
    eng.controls.update();
    eng.requestRender();
  };

  const handleTriadPointerEnd = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = triadDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();

    triadDragRef.current = null;
    setIsTriadDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (!drag.didDrag && drag.clickedAxis) {
      onCameraPreset(drag.clickedAxis);
    }
  };

  return (
    <div
      className="relative w-full h-full overflow-hidden"
      onDragOver={handleViewportDragOver}
      onDrop={handleViewportDrop}
    >
      {/* Isolated WebGL canvas mount */}
      <div
        ref={mountRef}
        className="w-full h-full"
        style={{ cursor: cursorStyle }}
      />

      {/* WebGL Context Lost Fallback */}
      {contextLost && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center gap-2 z-20"
          style={{ backgroundColor: 'var(--e3d-bg)', color: 'var(--e3d-text)' }}
        >
          <p className="text-sm font-semibold">3D Graphics Context Paused</p>
          <p className="text-xs" style={{ color: 'var(--e3d-text-muted)' }}>
            Waiting for WebGL context restoration...
          </p>
        </div>
      )}

      {/* Top-Right Coordinate Axis Triad (Red X / Green Y / Blue Z) + Collapsible View Presets Drawer */}
      {showAxisGizmo && (
        <div className="absolute top-3 right-3 z-10 flex flex-col items-end gap-1.5 select-none">
          {/* Interactive 3D RGB Coordinate Arrows */}
          <div className="flex flex-col items-center">
            <svg
              ref={axisSvgRef}
              width="84"
              height="84"
              viewBox="-42 -42 84 84"
              onPointerDown={handleTriadPointerDown}
              onPointerMove={handleTriadPointerMove}
              onPointerUp={handleTriadPointerEnd}
              onPointerCancel={handleTriadPointerEnd}
              className={`overflow-visible drop-shadow-sm touch-none ${
                isTriadDragging ? 'cursor-grabbing' : 'cursor-grab'
              }`}
              aria-label="3D Coordinate Orientation Axes — drag to orbit, click an axis to snap view"
            >
              <title>Drag to rotate view · Click X, Y, or Z to snap camera</title>
              {/* Subtle translucent reference ring */}
              <circle
                cx="0"
                cy="0"
                r="36"
                fill={isTriadDragging ? 'rgba(15, 18, 23, 0.42)' : 'rgba(15, 18, 23, 0.24)'}
                stroke={isTriadDragging ? 'var(--e3d-accent)' : 'rgba(148, 163, 184, 0.22)'}
                strokeWidth={isTriadDragging ? '1.5' : '1'}
              />
              {/* Center origin dot */}
              <circle cx="0" cy="0" r="2.2" fill="#94a3b8" />
              <g data-triad-layer="1">
                {/* -X Left */}
                <g data-axis="nx">
                  <title>Drag to orbit · Click for Left View (-X)</title>
                  <line x1="0" y1="0" x2="-22" y2="0" stroke="#ef4444" strokeWidth="1.2" strokeDasharray="2 2" opacity="0.45" />
                  <circle cx="-22" cy="0" r="4.5" fill="rgba(239, 68, 68, 0.35)" stroke="#ef4444" strokeWidth="1.2" />
                </g>
                {/* -Y Bottom */}
                <g data-axis="ny">
                  <title>Drag to orbit · Click for Bottom View (-Y)</title>
                  <line x1="0" y1="0" x2="0" y2="22" stroke="#22c55e" strokeWidth="1.2" strokeDasharray="2 2" opacity="0.45" />
                  <circle cx="0" cy="22" r="4.5" fill="rgba(34, 197, 94, 0.35)" stroke="#22c55e" strokeWidth="1.2" />
                </g>
                {/* -Z Back */}
                <g data-axis="nz">
                  <title>Drag to orbit · Click for Back View (-Z)</title>
                  <line x1="0" y1="0" x2="0" y2="0" stroke="#3b82f6" strokeWidth="1.2" strokeDasharray="2 2" opacity="0.45" />
                  <circle cx="0" cy="0" r="4.5" fill="rgba(59, 130, 246, 0.35)" stroke="#3b82f6" strokeWidth="1.2" />
                </g>
                {/* +X Right (Red) */}
                <g data-axis="px">
                  <title>Drag to orbit · Click for Right View (+X)</title>
                  <line x1="0" y1="0" x2="29" y2="0" stroke="#ef4444" strokeWidth="2.2" strokeLinecap="round" />
                  <polygon points="22,0 16,-3 16,3" fill="#ef4444" />
                  <circle cx="29" cy="0" r="7.5" fill="#ef4444" />
                  <text x="29" y="3.2" textAnchor="middle" fill="#ffffff" fontSize="9" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                    X
                  </text>
                </g>
                {/* +Y Top (Green) */}
                <g data-axis="py">
                  <title>Drag to orbit · Click for Top View (+Y)</title>
                  <line x1="0" y1="0" x2="0" y2="-29" stroke="#22c55e" strokeWidth="2.2" strokeLinecap="round" />
                  <polygon points="0,-22 -3,-16 3,-16" fill="#22c55e" />
                  <circle cx="0" cy="-29" r="7.5" fill="#22c55e" />
                  <text x="0" y="-25.8" textAnchor="middle" fill="#ffffff" fontSize="9" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                    Y
                  </text>
                </g>
                {/* +Z Front (Blue) */}
                <g data-axis="pz">
                  <title>Drag to orbit · Click for Front View (+Z)</title>
                  <line x1="0" y1="0" x2="0" y2="0" stroke="#3b82f6" strokeWidth="2.2" strokeLinecap="round" />
                  <polygon points="0,0 0,0 0,0" fill="#3b82f6" />
                  <circle cx="0" cy="0" r="7.5" fill="#3b82f6" />
                  <text x="0" y="3.2" textAnchor="middle" fill="#ffffff" fontSize="9" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                    Z
                  </text>
                </g>
              </g>
            </svg>

            {/* Compact Toggle to Reveal Hidden Camera Preset Grid Underneath */}
            <button
              type="button"
              onClick={() => setViewMenuOpen((v) => !v)}
              className="mt-1 px-2 py-0.5 rounded border text-[10px] font-medium flex items-center gap-1 transition-colors cursor-pointer"
              style={{
                backgroundColor: 'var(--e3d-surface)',
                borderColor: viewMenuOpen ? 'var(--e3d-accent)' : 'var(--e3d-border)',
                color: viewMenuOpen ? 'var(--e3d-accent)' : 'var(--e3d-text-muted)',
              }}
              title="Toggle Camera View Presets"
            >
              <span>Views</span>
              {viewMenuOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
          </div>

          {/* Hidden Camera Presets Menu (Only visible when opened under the coordinate arrows) */}
          {viewMenuOpen && (
            <div
              className="rounded-lg border p-1.5 shadow-lg"
              style={{
                backgroundColor: 'var(--e3d-surface)',
                borderColor: 'var(--e3d-border)',
              }}
            >
              <div className="grid grid-cols-3 gap-1 text-[10px] font-semibold">
                {(
                  [
                    { preset: 'iso', label: 'ISO', accent: false, muted: false, title: 'Isometric View (0)' },
                    { preset: 'top', label: 'TOP', accent: false, muted: false, title: 'Top View (7)' },
                    { preset: 'fit', label: 'FIT', accent: true, muted: false, title: 'Frame Selection (F)' },
                    { preset: 'left', label: 'L', accent: false, muted: true, title: 'Left View' },
                    { preset: 'front', label: 'FRT', accent: false, muted: false, title: 'Front View (1)' },
                    { preset: 'right', label: 'R', accent: false, muted: true, title: 'Right View (3)' },
                    { preset: 'back', label: 'BCK', accent: false, muted: true, title: 'Back View' },
                    { preset: 'bottom', label: 'BOT', accent: false, muted: true, title: 'Bottom View' },
                  ] as Array<{ preset: CameraPreset; label: string; accent: boolean; muted: boolean; title: string }>
                ).map((item) => (
                  <button
                    key={item.preset}
                    type="button"
                    onClick={() => {
                      onCameraPreset(item.preset);
                      setViewMenuOpen(false);
                    }}
                    className="px-2 py-1 rounded hover:opacity-90 transition-colors cursor-pointer"
                    style={{
                      backgroundColor: 'var(--e3d-surface-2)',
                      color: item.accent
                        ? 'var(--e3d-accent)'
                        : item.muted
                        ? 'var(--e3d-text-muted)'
                        : 'var(--e3d-text)',
                    }}
                    title={item.title}
                  >
                    {item.label}
                  </button>
                ))}
                <div className="flex items-center justify-center gap-0.5 text-[9px] font-mono">
                  <span className="text-red-500">X</span>
                  <span className="text-green-500">Y</span>
                  <span className="text-blue-500">Z</span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Subtle Direct / Edge Mode Guide */}
      {activeTool === 'select' && selectedEdges.length > 0 && !directHud && (
        <div
          className="absolute top-3 left-3 z-10 rounded-lg border px-3 py-1.5 text-[11px] shadow-sm pointer-events-none"
          style={{
            backgroundColor: 'var(--e3d-surface)',
            borderColor: 'var(--e3d-accent)',
            color: 'var(--e3d-text-muted)',
          }}
        >
          <span className="font-semibold" style={{ color: 'var(--e3d-accent)' }}>
            {selectedEdges.length} Edge{selectedEdges.length === 1 ? '' : 's'} Selected
          </span>
          <span className="mx-1.5">·</span>
          <span>Shift+Click more edges</span>
          <span className="mx-1.5">·</span>
          <span>Use Fillet or Chamfer to bevel</span>
          <span className="mx-1.5">·</span>
          <span>Esc to clear</span>
        </div>
      )}

      {activeTool === 'select' && transformMode === 'direct' && selectedIds.length === 1 && selectedEdges.length === 0 && !directHud && (
        <div
          className="absolute top-3 left-3 z-10 rounded-lg border px-3 py-1.5 text-[11px] shadow-sm pointer-events-none"
          style={{
            backgroundColor: 'var(--e3d-surface)',
            borderColor: 'var(--e3d-border)',
            color: 'var(--e3d-text-muted)',
          }}
        >
          <span className="font-semibold" style={{ color: 'var(--e3d-text)' }}>Direct Edit</span>
          <span className="mx-1.5">·</span>
          <span>Drag part to move</span>
          <span className="mx-1.5">·</span>
          <span>Colored pads push/pull faces</span>
          <span className="mx-1.5">·</span>
          <span>White corners scale volume</span>
          {shadingMode === 'solid-edges' && (
            <>
              <span className="mx-1.5">·</span>
              <span>Click any edge to select it</span>
            </>
          )}
        </div>
      )}

      {/* Hovered Edge Tooltip */}
      {hoveredEdgeBadge && !directHud && (
        <div
          className="absolute z-20 pointer-events-none rounded-md border px-2 py-1 shadow-md whitespace-nowrap"
          style={{
            left: `${Math.min(Math.max(12, hoveredEdgeBadge.x + 14), 720)}px`,
            top: `${Math.max(12, hoveredEdgeBadge.y - 38)}px`,
            backgroundColor: 'var(--e3d-surface)',
            borderColor: '#facc15',
            color: 'var(--e3d-text)',
          }}
        >
          <div className="text-[11px] font-mono font-semibold tabular-nums">
            {hoveredEdgeBadge.isLoop ? 'Edge Loop' : 'Edge'} · {formatUnit(hoveredEdgeBadge.lengthMm, units)}
          </div>
          <div className="text-[10px]" style={{ color: 'var(--e3d-text-muted)' }}>
            Click to select · Shift+Click to add
          </div>
        </div>
      )}

      {/* Live Parametric Drag Readout (Face Push/Pull, Corner Volume, or Bed Drag) */}
      {directHud && (
        <div
          className="absolute z-20 pointer-events-none rounded-md border px-2.5 py-1.5 shadow-lg whitespace-nowrap"
          style={{
            left: `${Math.min(Math.max(12, directHud.x + 16), 720)}px`,
            top: `${Math.max(12, directHud.y - 46)}px`,
            backgroundColor: 'var(--e3d-surface)',
            borderColor: 'var(--e3d-accent)',
            color: 'var(--e3d-text)',
          }}
        >
          <div className="text-xs font-mono font-semibold tabular-nums">{directHud.title}</div>
          <div className="text-[10px] font-mono tabular-nums" style={{ color: 'var(--e3d-text-muted)' }}>
            {directHud.detail}
          </div>
        </div>
      )}

      {/* Active Measure Tool Context Hint */}
      {activeTool === 'measure' && (
        <div
          className="absolute top-3 left-3 z-10 rounded-lg border px-3 py-1.5 text-xs shadow-sm pointer-events-none"
          style={{
            backgroundColor: 'var(--e3d-surface)',
            borderColor: 'var(--e3d-border)',
            color: 'var(--e3d-text)',
          }}
        >
          <span className="font-semibold">Measure Mode</span>
          <span className="mx-1.5" style={{ color: 'var(--e3d-text-muted)' }}>·</span>
          <span style={{ color: 'var(--e3d-text-muted)' }}>
            {measureState.mode === 'distance'
              ? !measureState.pointA
                ? 'Click first point on any model'
                : !measureState.pointB
                ? 'Click second point to measure'
                : 'Click again to start a new measurement'
              : measureState.mode === 'edge'
              ? 'Click near any edge to measure its length'
              : 'Click any surface face to inspect area & normal'}
          </span>
          {hoverSnapText && (
            <>
              <span className="mx-1.5" style={{ color: 'var(--e3d-text-muted)' }}>·</span>
              <span style={{ color: 'var(--e3d-accent)' }}>{hoverSnapText}</span>
            </>
          )}
        </div>
      )}

      {/* Projected 3D Caliper Measurement Callout */}
      {activeTool === 'measure' && measureLabelPos && (
        <div
          className="absolute z-10 pointer-events-none -translate-x-1/2 -translate-y-full rounded-md border px-2.5 py-1 shadow-md whitespace-nowrap"
          style={{
            left: `${measureLabelPos.x}px`,
            top: `${Math.max(40, measureLabelPos.y - 10)}px`,
            backgroundColor: 'var(--e3d-surface)',
            borderColor: 'var(--e3d-accent)',
            color: 'var(--e3d-text)',
          }}
        >
          <div className="text-xs font-mono font-semibold tabular-nums">{measureLabelPos.text}</div>
          {measureLabelPos.sub && (
            <div className="text-[10px] font-mono tabular-nums" style={{ color: 'var(--e3d-text-muted)' }}>
              {measureLabelPos.sub}
            </div>
          )}
        </div>
      )}

      {/* Quiet Camera & Gizmo Controls Hint (bottom-left corner) */}
      {!directHud && (
        <div
          className="absolute bottom-2.5 left-3 z-10 pointer-events-none rounded-md border px-2.5 py-1 text-[10px] opacity-85"
          style={{
            backgroundColor: 'var(--e3d-surface)',
            borderColor: 'var(--e3d-border)',
            color: 'var(--e3d-text-muted)',
          }}
        >
          <span>Orbit: Left-Drag Empty or Gizmo</span>
          <span className="mx-1.5" aria-hidden="true">·</span>
          <span>Pan: Right-Drag</span>
          <span className="mx-1.5" aria-hidden="true">·</span>
          <span>Zoom: Scroll</span>
        </div>
      )}
    </div>
  );
};
