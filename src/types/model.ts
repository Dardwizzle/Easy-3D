export type PrimitiveKind =
  | 'cube'
  | 'sphere'
  | 'cylinder'
  | 'cone'
  | 'torus'
  | 'prism'
  | 'pyramid'
  | 'wedge'
  | 'tube'
  | 'capsule'
  | 'gear';

export type MaterialPreset =
  | 'pla-matte'
  | 'pla-silk'
  | 'resin-gloss'
  | 'petg-clear'
  | 'metal-brushed';

export type SourceKind =
  | PrimitiveKind
  | 'csg'
  | 'split'
  | 'hollow'
  | 'emboss'
  | 'imported';

export interface SerializedGeometry {
  positions: number[];
  normals?: number[];
  indices?: number[];
}

export interface ScenePart {
  id: string;
  name: string;
  groupId: string | null;
  visible: boolean;
  locked: boolean;
  color: string;
  materialPreset: MaterialPreset;
  /** World position in millimeters (Y-up; Y=0 is the build plate surface) */
  position: [number, number, number];
  /** Euler XYZ rotation in radians */
  rotation: [number, number, number];
  /** Non-zero scale multiplier */
  scale: [number, number, number];
  geometryData: SerializedGeometry;
  sourceKind: SourceKind;
  /** Boolean operands in the result’s local coordinate frame. */
  featureHistory?: { operation: BooleanOp; operands: ScenePart[] };
  metadata?: {
    isHollowed?: boolean;
    wallThicknessMm?: number;
    repaired?: boolean;
    detailOp?: string;
  };
}

export interface PartGroup {
  id: string;
  name: string;
  collapsed?: boolean;
}

export type Units = 'mm' | 'in';

export type TransformMode = 'direct' | 'translate' | 'rotate' | 'scale';

export type ShadingMode = 'solid' | 'solid-edges' | 'wireframe' | 'xray';

export type ActiveTool =
  | 'select'
  | 'boolean'
  | 'measure'
  | 'split'
  | 'hollow'
  | 'emboss'
  | 'detail'
  | 'align'
  | 'repair';

export type BooleanOp = 'subtract' | 'union' | 'intersect';

export interface SelectableEdge {
  id: string;
  partId: string;
  segments: Array<[[number, number, number], [number, number, number]]>;
  lengthMm: number;
  midpoint: [number, number, number];
  isLoop: boolean;
}

export type CameraPreset =
  | 'iso'
  | 'front'
  | 'back'
  | 'left'
  | 'right'
  | 'top'
  | 'bottom'
  | 'fit';

export interface CustomPrinterProfile {
  presetId: string;
  name: string;
  widthMm: number;  // X
  depthMm: number;  // Z
  heightMm: number; // Y
}

export interface BuildPlateConfig {
  presetId: string;
  name: string;
  widthMm: number;  // X
  depthMm: number;  // Z
  heightMm: number; // Y (print volume height)
  useBuildVolume: boolean;
  showPlate: boolean;
  showVolumeBox: boolean;
  showGrid: boolean;
}

export const BUILD_PLATE_PRESETS: CustomPrinterProfile[] = [
  { presetId: 'bambu-x1c', name: 'Bambu Lab X1C / P1S', widthMm: 256, depthMm: 256, heightMm: 256 },
  { presetId: 'prusa-mk4', name: 'Prusa MK4S', widthMm: 250, depthMm: 210, heightMm: 220 },
  { presetId: 'ender-3', name: 'Creality Ender-3', widthMm: 220, depthMm: 220, heightMm: 250 },
  { presetId: 'bambu-a1mini', name: 'Bambu Lab A1 Mini', widthMm: 180, depthMm: 180, heightMm: 180 },
  { presetId: 'saturn-resin', name: 'Elegoo Saturn 4 (Resin)', widthMm: 218, depthMm: 123, heightMm: 220 },
  { presetId: 'form4-resin', name: 'Formlabs Form 4 (Resin)', widthMm: 200, depthMm: 125, heightMm: 210 },
  { presetId: 'custom', name: 'Custom Printer', widthMm: 240, depthMm: 240, heightMm: 240 },
];

export type AccentPreset = 'blue' | 'orange' | 'red' | 'green' | 'purple' | 'custom';

export interface ThemeConfig {
  mode: 'dark' | 'light';
  accentPreset: AccentPreset;
  primaryAccent: string;
  secondaryAccent: string;
  uiBg: string;
  uiSurface: string;
  viewportBg: string;
  measurementColor: string;
  plateColor: string;
  minorGridColor: string;
  majorGridColor: string;
}

export const ACCENT_PRESETS: Record<Exclude<AccentPreset, 'custom'>, { label: string; primary: string; secondary: string }> = {
  blue: { label: 'Blue', primary: '#3b82f6', secondary: '#38bdf8' },
  orange: { label: 'Orange', primary: '#f97316', secondary: '#fbbf24' },
  red: { label: 'Red', primary: '#ef4444', secondary: '#fb7185' },
  green: { label: 'Green', primary: '#22c55e', secondary: '#2dd4bf' },
  purple: { label: 'Purple', primary: '#a855f7', secondary: '#818cf8' },
};

export interface ToolbarVisibility {
  transform: boolean;
  primitives: boolean;
  booleans: boolean;
  modify: boolean;
  arrange: boolean;
  inspect: boolean;
}

export type DetailOp = 'fillet' | 'chamfer' | 'smooth' | 'simplify';

export type DimensionAnchor = 'center' | 'top' | 'bottom' | 'left' | 'right' | 'front' | 'back';
export type FaceSide = Exclude<DimensionAnchor, 'center'>;

export interface AppSettings {
  mcpEnabled: boolean;
  autosaveEnabled: boolean;
  autosaveDelaySec: number;
  undoLimit: number;
  startupScene: 'starter' | 'empty';
  zoomSpeed: number;
  invertZoom: boolean;
  showAxisGizmo: boolean;
  leftPanelWidth: number;
  rightPanelWidth: number;
}

export interface SplitPlaneConfig {
  axis: 'y' | 'x' | 'z';
  offsetMm: number;
  pitchDeg: number;
  rollDeg: number;
  keep: 'both' | 'top' | 'bottom';
  separationMm: number;
}

export interface MeasurePoint {
  position: [number, number, number];
  partId?: string;
  normal?: [number, number, number];
  kind: 'vertex' | 'edge-mid' | 'surface' | 'face';
}

export interface MeasureState {
  mode: 'distance' | 'face' | 'edge';
  pointA: MeasurePoint | null;
  pointB: MeasurePoint | null;
  faceInfo?: {
    areaMm2: number;
    perimeterMm: number;
    normal: [number, number, number];
    center: [number, number, number];
    edgeLengthsMm: [number, number, number];
  };
  edgeInfo?: {
    lengthMm: number;
    start: [number, number, number];
    end: [number, number, number];
  };
}

export interface MeshDiagnostics {
  partId: string;
  partName: string;
  triangles: number;
  vertices: number;
  openEdges: number;
  nonManifoldEdges: number;
  degenerateTriangles: number;
  volumeCm3: number;
  surfaceAreaCm2: number;
  isWatertight: boolean;
  fitsOnPlate: boolean;
  dimensionsMm: [number, number, number];
}

export interface ProjectSnapshot {
  version: number;
  projectName: string;
  savedAt: number;
  units: Units;
  snapEnabled: boolean;
  gridStepMm: number;
  buildPlate: BuildPlateConfig;
  parts: ScenePart[];
  groups: PartGroup[];
}

export const MM_PER_INCH = 25.4;

export function toDisplayUnit(mm: number, units: Units): number {
  return units === 'in' ? mm / MM_PER_INCH : mm;
}

export function fromDisplayUnit(val: number, units: Units): number {
  return units === 'in' ? val * MM_PER_INCH : val;
}

export function formatUnit(mm: number, units: Units, decimals?: number): string {
  const d = decimals ?? (units === 'in' ? 3 : 2);
  return `${toDisplayUnit(mm, units).toFixed(d)} ${units}`;
}
