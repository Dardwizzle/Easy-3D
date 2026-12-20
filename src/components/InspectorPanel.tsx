import { FeatureEditor } from './FeatureEditor';
import React, { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpDown,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Combine,
  Crosshair,
  FlipHorizontal2,
  Link2,
  Link2Off,
  MinusSquare,
  RotateCcw,
  Scissors,
  Sparkles,
  SquaresIntersect,
  Wrench,
  X,
} from 'lucide-react';
import { HollowCubeIcon } from './HollowCubeIcon';
import {
  ActiveTool,
  BooleanOp,
  BuildPlateConfig,
  DetailOp,
  DimensionAnchor,
  formatUnit,
  fromDisplayUnit,
  MaterialPreset,
  MeasureState,
  MM_PER_INCH,
  ScenePart,
  SelectableEdge,
  ShadingMode,
  SplitPlaneConfig,
  toDisplayUnit,
  TransformMode,
  Units,
} from '../types/model';
import {
  analyzePartMesh,
  EmbossFace,
  getPartWorldBoundingBox,
  getPartWorldDimensions,
  PART_PALETTE,
} from '../engine/geometryKernel';
import { StampShapeKind } from '../engine/vectorFont';

interface InspectorPanelProps {
  open: boolean;
  width: number;
  onToggleOpen: () => void;
  activeTool: ActiveTool;
  onSetTool: (tool: ActiveTool) => void;
  transformMode: TransformMode;
  onSetTransformMode: (mode: TransformMode) => void;
  activeDetailOp: DetailOp;
  onChangeDetailOp: (op: DetailOp) => void;
  booleanOp: BooleanOp;
  onChangeBooleanOp: (op: BooleanOp) => void;
  booleanBaseId: string | null;
  onChangeBooleanBaseId: (id: string | null) => void;
  booleanCutterId: string | null;
  onChangeBooleanCutterId: (id: string | null) => void;
  onRunBooleanTargeted: (op: BooleanOp, baseId: string, cutterId: string, keepCutter: boolean) => void;
  parts: ScenePart[];
  selectedIds: string[];
  selectedEdges: SelectableEdge[];
  onClearSelectedEdges: () => void;
  units: Units;
  buildPlate: BuildPlateConfig;
  shadingMode: ShadingMode;
  splitConfig: SplitPlaneConfig;
  onChangeSplitConfig: (next: SplitPlaneConfig) => void;
  measureState: MeasureState;
  onChangeMeasureState: (next: MeasureState) => void;
  onUpdatePart: (id: string, patch: Partial<ScenePart>, recordHistory?: boolean) => void;
  dimAnchor: DimensionAnchor;
  onChangeDimAnchor: (anchor: DimensionAnchor) => void;
  onRebuildFeature: (id:string,index:number,dims:[number,number,number])=>void;
  onResizePartDimensions: (id: string, nextDimsMm: [number, number, number], anchor?: DimensionAnchor) => void;
  onRunSplit: () => void;
  onRunHollow: (opts: {
    wallThicknessMm: number;
    addDrainHoles: boolean;
    drainHoleDiameterMm: number;
    drainHoleCount: 1 | 2;
  }) => void;
  onRunEmboss: (opts: {
    mode: 'emboss' | 'deboss' | 'standalone';
    kind: 'text' | 'stamp';
    text: string;
    stampShape: StampShapeKind;
    face: EmbossFace;
    sizeMm: number;
    depthMm: number;
    bevelMm: number;
  }) => void;
  onRunDetail: (op: DetailOp, strength: number) => void;
  onRunMirror: (axis: 'x' | 'y' | 'z') => void;
  onRunAlign: (axis: 'x' | 'y' | 'z', mode: 'min' | 'center' | 'max' | 'bed-center' | 'distribute') => void;
  onRunRepair: () => void;
  onAction: (action: string, payload?: unknown) => void;
}

const MATERIAL_OPTIONS: Array<{ id: MaterialPreset; label: string }> = [
  { id: 'pla-matte', label: 'Matte Finish' },
  { id: 'pla-silk', label: 'Satin Sheen' },
  { id: 'resin-gloss', label: 'High Gloss' },
  { id: 'petg-clear', label: 'Translucent' },
  { id: 'metal-brushed', label: 'Brushed Metal' },
];

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  open,
  width,
  onToggleOpen,
  activeTool,
  onSetTool,
  transformMode,
  onSetTransformMode,
  activeDetailOp,
  onChangeDetailOp,
  booleanOp,
  onChangeBooleanOp,
  booleanBaseId,
  onChangeBooleanBaseId,
  booleanCutterId,
  onChangeBooleanCutterId,
  onRunBooleanTargeted,
  parts,
  selectedIds,
  selectedEdges,
  onClearSelectedEdges,
  units,
  buildPlate,
  shadingMode,
  splitConfig,
  onChangeSplitConfig,
  measureState,
  onChangeMeasureState,
  onUpdatePart,
  dimAnchor,
  onChangeDimAnchor,
  onResizePartDimensions,
  onRebuildFeature,
  onRunSplit,
  onRunHollow,
  onRunEmboss,
  onRunDetail,
  onRunMirror,
  onRunAlign,
  onRunRepair,
  onAction,
}) => {
  const selectedParts = useMemo(
    () => parts.filter((p) => selectedIds.includes(p.id)),
    [parts, selectedIds]
  );
  const primaryPart = selectedParts[0] ?? null;

  // Dimensions editing state
  const [lockAspect, setLockAspect] = useState(false);
  const dimsMm = useMemo(
    () => (primaryPart ? getPartWorldDimensions(primaryPart) : ([0, 0, 0] as [number, number, number])),
    [primaryPart]
  );
  const diagnostics = useMemo(
    () => (primaryPart && activeTool === 'repair' ? analyzePartMesh(primaryPart, buildPlate) : null),
    [primaryPart, buildPlate, activeTool]
  );

  // Subtract / Combine state
  const [keepCutter, setKeepCutter] = useState(false);

  // Hollow state
  const [hollowWall, setHollowWall] = useState(2.4);
  const [addDrainHoles, setAddDrainHoles] = useState(true);
  const [drainDia, setDrainDia] = useState(4.5);
  const [drainCount, setDrainCount] = useState<1 | 2>(2);

  // Emboss state
  const [embossMode, setEmbossMode] = useState<'emboss' | 'deboss' | 'standalone'>('emboss');
  const [embossKind, setEmbossKind] = useState<'text' | 'stamp'>('text');
  const [embossText, setEmbossText] = useState('EASY 3D');
  const [embossStamp, setEmbossStamp] = useState<StampShapeKind>('star');
  const [embossFace, setEmbossFace] = useState<EmbossFace>('top');
  const [embossSize, setEmbossSize] = useState(10);
  const [embossDepth, setEmbossDepth] = useState(2.2);
  const [embossBevel, setEmbossBevel] = useState(0.3);

  // Detail state (synced with activeDetailOp)
  const detailOp = activeDetailOp;
  const setDetailOp = onChangeDetailOp;
  const [detailStrength, setDetailStrength] = useState(2.5);

  useEffect(() => {
    if (detailOp === 'fillet') setDetailStrength(2.5);
    else if (detailOp === 'chamfer') setDetailStrength(2.5);
    else if (detailOp === 'smooth') setDetailStrength(3);
    else setDetailStrength(0.35);
  }, [detailOp]);

  if (!open) {
    return (
      <div
        className="w-9 border-l flex flex-col items-center py-2 shrink-0"
        style={{
          backgroundColor: 'var(--e3d-surface)',
          borderColor: 'var(--e3d-border)',
        }}
      >
        <button
          type="button"
          onClick={onToggleOpen}
          className="p-1.5 rounded hover:opacity-80 cursor-pointer"
          style={{ color: 'var(--e3d-text-muted)' }}
          title="Expand Inspector Panel"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span
          className="mt-4 text-[10px] font-semibold tracking-wider"
          style={{ color: 'var(--e3d-text-muted)', writingMode: 'vertical-rl' }}
        >
          Inspector
        </span>
      </div>
    );
  }

  const handleDimInput = (axis: 0 | 1 | 2, rawValue: number) => {
    if (!primaryPart || !Number.isFinite(rawValue) || rawValue <= 0) return;
    const targetMm = fromDisplayUnit(rawValue, units);
    const currentMm = dimsMm[axis];
    if (currentMm <= 0) return;
    if (lockAspect) {
      const ratio = targetMm / currentMm;
      onResizePartDimensions(
        primaryPart.id,
        [dimsMm[0] * ratio, dimsMm[1] * ratio, dimsMm[2] * ratio],
        dimAnchor
      );
    } else {
      const next: [number, number, number] = [...dimsMm];
      next[axis] = targetMm;
      onResizePartDimensions(primaryPart.id, next, dimAnchor);
    }
  };

  const nudgeDim = (axis: 0 | 1 | 2, deltaMm: number) => {
    if (!primaryPart) return;
    const next: [number, number, number] = [...dimsMm];
    next[axis] = dimsMm[axis] + deltaMm;
    if (next[axis] <= 0) return;
    onResizePartDimensions(primaryPart.id, next, dimAnchor);
  };

  const scaleUniform = (factor: number) => {
    if (!primaryPart) return;
    onResizePartDimensions(
      primaryPart.id,
      [
        dimsMm[0] * factor,
        dimsMm[1] * factor,
        dimsMm[2] * factor,
      ],
      dimAnchor
    );
  };

  const handlePosInput = (axis: 0 | 1 | 2, rawValue: number) => {
    if (!primaryPart || !Number.isFinite(rawValue)) return;
    const next: [number, number, number] = [...primaryPart.position];
    next[axis] = fromDisplayUnit(rawValue, units);
    onUpdatePart(primaryPart.id, { position: next }, true);
  };

  const handleRotInput = (axis: 0 | 1 | 2, deg: number) => {
    if (!primaryPart || !Number.isFinite(deg)) return;
    const next: [number, number, number] = [...primaryPart.rotation];
    next[axis] = THREE.MathUtils.degToRad(deg);
    onUpdatePart(primaryPart.id, { rotation: next }, true);
  };

  const nudgeRot = (axis: 0 | 1 | 2, deltaDeg: number) => {
    if (!primaryPart) return;
    const curDeg = THREE.MathUtils.radToDeg(primaryPart.rotation[axis]);
    handleRotInput(axis, Math.round(curDeg + deltaDeg));
  };

  const selectModeTitles: Record<TransformMode, string> = {
    direct: 'Direct Edit & Dimensions',
    scale: 'Resize & Dimensions',
    translate: 'Move & Position',
    rotate: 'Rotate Part',
  };

  const detailOpTitles: Record<DetailOp, string> = {
    fillet: 'Fillet Edges',
    chamfer: 'Chamfer Edges',
    smooth: 'Smooth Mesh',
    simplify: 'Simplify Mesh',
  };

  const booleanOpTitles: Record<BooleanOp, string> = {
    subtract: 'Subtract (Cut Hole / Carve)',
    union: 'Combine (Fuse Solid)',
    intersect: 'Intersect (Keep Overlap)',
  };

  const currentHeaderTitle =
    activeTool === 'select'
      ? selectModeTitles[transformMode]
      : activeTool === 'detail'
      ? detailOpTitles[detailOp]
      : activeTool === 'boolean'
      ? booleanOpTitles[booleanOp]
      : ({
          split: 'Split / Cut Plane',
          hollow: 'Shell & Hollow',
          emboss: 'Emboss & 3D Text',
          align: 'Mirror & Align',
          measure: 'Measure Tool',
          repair: 'Mesh Diagnostics & Repair',
        }[activeTool] ?? 'Properties');

  const NumberField: React.FC<{
    label: string;
    value: number;
    step?: number;
    suffix?: string;
    axisColor?: string;
    onCommit: (v: number) => void;
  }> = ({ label, value, step = 1, suffix, axisColor, onCommit }) => {
    const decimals = units === 'in' && suffix !== '°' ? 5 : 4;
    const [text, setText] = useState(String(Number(value.toFixed(decimals)) || value));
    useEffect(() => {
      setText(String(Number(value.toFixed(decimals)) || value));
    }, [value, decimals]);

    return (
      <label className="flex flex-col gap-1">
        <span className="text-[11px] font-medium flex items-center gap-1" style={{ color: 'var(--e3d-text-muted)' }}>
          {axisColor && <span className="w-1.5 h-1.5 rounded-full inline-block" style={{ backgroundColor: axisColor }} />}
          {label}
        </span>
        <div
          className="flex items-center rounded-lg border px-2 py-1.5 transition-shadow focus-within:ring-2 focus-within:ring-[var(--e3d-accent)]"
          style={{
            backgroundColor: 'var(--e3d-surface-2)',
            borderColor: 'var(--e3d-border)',
          }}
        >
          <input
            type="number"
            step={suffix === '°' ? step : 'any'}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={() => {
              const num = parseFloat(text);
              setText(String(Number(value.toFixed(decimals)) || value));
              if (Number.isFinite(num) && text !== String(Number(value.toFixed(decimals)) || value)) onCommit(num);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                (e.target as HTMLInputElement).blur();
              }
            }}
            className="w-full bg-transparent text-xs font-mono tabular-nums outline-none"
            style={{ color: 'var(--e3d-text)' }}
          />
          {suffix && (
            <span className="text-[10px] font-mono ml-1 shrink-0" style={{ color: 'var(--e3d-text-muted)' }}>
              {suffix}
            </span>
          )}
        </div>
      </label>
    );
  };

  return (
    <aside
      className="border-l flex flex-col shrink-0 select-none"
      style={{
        width: `${width}px`,
        backgroundColor: 'var(--e3d-surface)',
        borderColor: 'var(--e3d-border)',
      }}
    >
      {/* Header */}
      <div
        className="h-9 px-3 flex items-center justify-between border-b shrink-0"
        style={{ borderColor: 'var(--e3d-border)' }}
      >
        <span className="text-xs font-semibold truncate">{currentHeaderTitle}</span>
        <div className="flex items-center gap-1">
          {activeTool !== 'select' && (
            <button
              type="button"
              onClick={() => onSetTool('select')}
              className="p-1 rounded hover:opacity-80 cursor-pointer"
              style={{ color: 'var(--e3d-text-muted)' }}
              title="Back to Transform Properties (Esc)"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onToggleOpen}
            className="p-1 rounded hover:opacity-80 cursor-pointer"
            style={{ color: 'var(--e3d-text-muted)' }}
            title="Collapse Panel"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* ============================================================ */}
        {/* ACTIVE TRANSFORM / FUNCTION PROPERTIES (Direct, Resize, Move, Rotate) */}
        {/* ============================================================ */}
        {activeTool === 'select' && (
          <>
            {/* Quick Function Mode Switcher */}
            <div
              className="grid grid-cols-4 gap-1 p-1 rounded-lg border"
              style={{
                backgroundColor: 'var(--e3d-surface-2)',
                borderColor: 'var(--e3d-border)',
              }}
            >
              {([
                { id: 'direct', label: 'Direct' },
                { id: 'scale', label: 'Resize' },
                { id: 'translate', label: 'Move' },
                { id: 'rotate', label: 'Rotate' },
              ] as Array<{ id: TransformMode; label: string }>).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSetTransformMode(m.id)}
                  className="py-1 rounded text-[11px] font-medium transition-colors cursor-pointer"
                  style={{
                    backgroundColor: transformMode === m.id ? 'var(--e3d-accent)' : 'transparent',
                    color: transformMode === m.id ? 'var(--e3d-accent-fg)' : 'var(--e3d-text-muted)',
                  }}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {!primaryPart ? (
              <div className="py-6 text-center space-y-2">
                <p className="text-xs font-medium">No Part Selected</p>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--e3d-text-muted)' }}>
                  Click any primitive or part on the build surface to bring it into focus and configure its dimensions, position, rotation, or 3D functions here.
                </p>
              </div>
            ) : (
              <>
                {/* Selected Part Focus Summary */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: primaryPart.color }}
                    />
                    <span className="text-xs font-semibold truncate">{primaryPart.name}</span>
                  </div>
                  {selectedParts.length > 1 && (
                    <span className="text-[11px] font-mono shrink-0" style={{ color: 'var(--e3d-accent)' }}>
                      +{selectedParts.length - 1} more
                    </span>
                  )}
                </div>

                {/* Selected Individual Edges Card */}
                {selectedEdges.length > 0 && (
                  <div
                    className="p-2.5 rounded-lg border space-y-2"
                    style={{
                      backgroundColor: 'var(--e3d-surface-2)',
                      borderColor: 'var(--e3d-accent)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold" style={{ color: 'var(--e3d-accent)' }}>
                        {selectedEdges.length} Edge{selectedEdges.length === 1 ? '' : 's'} Selected
                      </span>
                      <button
                        type="button"
                        onClick={onClearSelectedEdges}
                        className="text-[11px] hover:underline cursor-pointer"
                        style={{ color: 'var(--e3d-text-muted)' }}
                      >
                        Clear
                      </button>
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums" style={{ color: 'var(--e3d-text-muted)' }}>
                      <span>
                        {selectedEdges.length === 1
                          ? selectedEdges[0].isLoop
                            ? 'Closed Loop'
                            : 'Edge Length'
                          : 'Total Length'}
                      </span>
                      <span style={{ color: 'var(--e3d-text)' }}>
                        {formatUnit(
                          selectedEdges.reduce((sum, e) => sum + e.lengthMm, 0),
                          units
                        )}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={() => onAction('detail:open', 'fillet')}
                        className="py-1.5 px-2 rounded-md text-[11px] font-semibold cursor-pointer"
                        style={{
                          backgroundColor: 'var(--e3d-accent)',
                          color: 'var(--e3d-accent-fg)',
                        }}
                      >
                        Fillet Selected
                      </button>
                      <button
                        type="button"
                        onClick={() => onAction('detail:open', 'chamfer')}
                        className="py-1.5 px-2 rounded-md border text-[11px] font-semibold cursor-pointer"
                        style={{
                          backgroundColor: 'var(--e3d-surface)',
                          borderColor: 'var(--e3d-border)',
                          color: 'var(--e3d-text)',
                        }}
                      >
                        Chamfer Selected
                      </button>
                    </div>
                  </div>
                )}

                {/* PRIMARY FUNCTION SECTION: RESIZE & DIMENSIONS (Top in Resize or Direct mode) */}
                {primaryPart?.featureHistory && !primaryPart.locked && <FeatureEditor part={primaryPart} onApply={(index,dims)=>onRebuildFeature(primaryPart.id,index,dims)} />}
                {(transformMode === 'scale' || transformMode === 'direct') && (
                  <div className="space-y-2.5 pt-2 border-t" style={{ borderColor: 'var(--e3d-border)' }}>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold">Dimensions ({units})</span>
                      <button
                        type="button"
                        onClick={() => setLockAspect((v) => !v)}
                        className="flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded cursor-pointer"
                        style={{
                          color: lockAspect ? 'var(--e3d-accent)' : 'var(--e3d-text-muted)',
                          backgroundColor: lockAspect ? 'var(--e3d-surface-2)' : 'transparent',
                        }}
                        title="Free mode lets you elongate one side (e.g. cube to rectangle); Locked scales uniformly"
                      >
                        {lockAspect ? <Link2 className="w-3 h-3" /> : <Link2Off className="w-3 h-3" />}
                        {lockAspect ? 'Uniform' : 'Free Sides'}
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <NumberField
                        label="Width (X)"
                        axisColor="#ef4444"
                        value={toDisplayUnit(dimsMm[0], units)}
                        step={units === 'in' ? 0.1 : 1}
                        onCommit={(v) => handleDimInput(0, v)}
                      />
                      <NumberField
                        label="Height (Y)"
                        axisColor="#22c55e"
                        value={toDisplayUnit(dimsMm[1], units)}
                        step={units === 'in' ? 0.1 : 1}
                        onCommit={(v) => handleDimInput(1, v)}
                      />
                      <NumberField
                        label="Depth (Z)"
                        axisColor="#3b82f6"
                        value={toDisplayUnit(dimsMm[2], units)}
                        step={units === 'in' ? 0.1 : 1}
                        onCommit={(v) => handleDimInput(2, v)}
                      />
                    </div>

                    {/* Anchor Side Control for Manual Parametric Expansion */}
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-medium block" style={{ color: 'var(--e3d-text-muted)' }}>
                        Anchor Side (Fixed When Typing Dimensions)
                      </span>
                      <div className="space-y-1">
                        <div className="grid grid-cols-3 gap-1">
                          {([
                            { id: 'top', label: 'Top (+Y)' },
                            { id: 'bottom', label: 'Bottom (-Y)' },
                            { id: 'center', label: 'Center' },
                          ] as Array<{ id: DimensionAnchor; label: string }>).map((a) => {
                            const active = dimAnchor === a.id;
                            return (
                              <button
                                key={a.id}
                                type="button"
                                aria-pressed={active}
                                onClick={() => onChangeDimAnchor(a.id)}
                                className="py-1 px-1.5 rounded border text-[10px] cursor-pointer transition-all"
                                style={{
                                  fontWeight: active ? 700 : 500,
                                  backgroundColor: active ? 'var(--e3d-accent)' : 'var(--e3d-surface-2)',
                                  borderColor: active ? 'var(--e3d-accent)' : 'var(--e3d-border)',
                                  color: active ? 'var(--e3d-accent-fg)' : 'var(--e3d-text)',
                                  boxShadow: active ? '0 0 0 1px var(--e3d-accent)' : 'none',
                                }}
                              >
                                {a.label}
                              </button>
                            );
                          })}
                        </div>
                        <div className="grid grid-cols-2 gap-1">
                          {([
                            { id: 'left', label: 'Left (-X)' },
                            { id: 'right', label: 'Right (+X)' },
                            { id: 'front', label: 'Front (+Z)' },
                            { id: 'back', label: 'Back (-Z)' },
                          ] as Array<{ id: DimensionAnchor; label: string }>).map((a) => {
                            const active = dimAnchor === a.id;
                            return (
                              <button
                                key={a.id}
                                type="button"
                                aria-pressed={active}
                                onClick={() => onChangeDimAnchor(a.id)}
                                className="py-1 px-1.5 rounded border text-[10px] cursor-pointer transition-all"
                                style={{
                                  fontWeight: active ? 700 : 500,
                                  backgroundColor: active ? 'var(--e3d-accent)' : 'var(--e3d-surface-2)',
                                  borderColor: active ? 'var(--e3d-accent)' : 'var(--e3d-border)',
                                  color: active ? 'var(--e3d-accent-fg)' : 'var(--e3d-text)',
                                  boxShadow: active ? '0 0 0 1px var(--e3d-accent)' : 'none',
                                }}
                              >
                                {a.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Quick Elongate & Volume Presets (shown prominently in Resize mode) */}
                    {transformMode === 'scale' && (
                      <div className="space-y-1.5 pt-1">
                        <span className="text-[11px] font-medium block" style={{ color: 'var(--e3d-text-muted)' }}>
                          Quick Adjust
                        </span>
                        <div className="grid grid-cols-3 gap-1">
                          <button
                            type="button"
                            onClick={() => nudgeDim(0, 10)}
                            className="py-1 rounded border text-[11px] font-mono cursor-pointer"
                            style={{ backgroundColor: 'var(--e3d-surface-2)', borderColor: 'var(--e3d-border)' }}
                          >
                            +10 X
                          </button>
                          <button
                            type="button"
                            onClick={() => nudgeDim(1, 10)}
                            className="py-1 rounded border text-[11px] font-mono cursor-pointer"
                            style={{ backgroundColor: 'var(--e3d-surface-2)', borderColor: 'var(--e3d-border)' }}
                          >
                            +10 Y
                          </button>
                          <button
                            type="button"
                            onClick={() => nudgeDim(2, 10)}
                            className="py-1 rounded border text-[11px] font-mono cursor-pointer"
                            style={{ backgroundColor: 'var(--e3d-surface-2)', borderColor: 'var(--e3d-border)' }}
                          >
                            +10 Z
                          </button>
                        </div>
                        <div className="grid grid-cols-4 gap-1">
                          {[
                            { label: '½×', f: 0.5 },
                            { label: '0.9×', f: 0.9 },
                            { label: '1.1×', f: 1.1 },
                            { label: '2×', f: 2.0 },
                          ].map((p) => (
                            <button
                              key={p.label}
                              type="button"
                              onClick={() => scaleUniform(p.f)}
                              className="py-1 rounded border text-[11px] font-mono cursor-pointer"
                              style={{ backgroundColor: 'var(--e3d-surface-2)', borderColor: 'var(--e3d-border)' }}
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {transformMode === 'direct' && (
                      <p className="text-[11px] leading-snug" style={{ color: 'var(--e3d-text-muted)' }}>
                        Drag colored face handles to push/pull a single side, drag white corner cubes to resize overall volume, or enter exact numbers above.
                      </p>
                    )}
                  </div>
                )}

                {/* POSITION SECTION (Top when in Move mode, secondary in Direct mode) */}
                {(transformMode === 'translate' || transformMode === 'direct') && (
                  <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--e3d-border)' }}>
                    <span className="text-xs font-semibold block">Position ({units})</span>
                    <div className="grid grid-cols-3 gap-2">
                      <NumberField
                        label="X"
                        axisColor="#ef4444"
                        value={toDisplayUnit(primaryPart.position[0], units)}
                        step={units === 'in' ? 0.1 : 1}
                        onCommit={(v) => handlePosInput(0, v)}
                      />
                      <NumberField
                        label="Y (Height)"
                        axisColor="#22c55e"
                        value={toDisplayUnit(primaryPart.position[1], units)}
                        step={units === 'in' ? 0.1 : 1}
                        onCommit={(v) => handlePosInput(1, v)}
                      />
                      <NumberField
                        label="Z"
                        axisColor="#3b82f6"
                        value={toDisplayUnit(primaryPart.position[2], units)}
                        step={units === 'in' ? 0.1 : 1}
                        onCommit={(v) => handlePosInput(2, v)}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => onAction('arrange:drop')}
                        className="px-2.5 py-1.5 rounded-md border text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                        style={{
                          backgroundColor: 'var(--e3d-surface-2)',
                          borderColor: 'var(--e3d-border)',
                          color: 'var(--e3d-text)',
                        }}
                      >
                        <ArrowDownToLine className="w-3.5 h-3.5" />
                        Drop to Bed
                      </button>
                      <button
                        type="button"
                        onClick={() => onAction('arrange:settle')}
                        className="px-2.5 py-1.5 rounded-md border text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                        style={{
                          backgroundColor: 'var(--e3d-surface-2)',
                          borderColor: 'var(--e3d-border)',
                          color: 'var(--e3d-text)',
                        }}
                      >
                        Settle Flat
                      </button>
                    </div>
                    {transformMode === 'translate' && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => onRunAlign('x', 'bed-center')}
                          className="py-1 rounded-md border text-[11px] font-medium cursor-pointer"
                          style={{ backgroundColor: 'var(--e3d-surface-2)', borderColor: 'var(--e3d-border)' }}
                        >
                          Center X = 0
                        </button>
                        <button
                          type="button"
                          onClick={() => onRunAlign('z', 'bed-center')}
                          className="py-1 rounded-md border text-[11px] font-medium cursor-pointer"
                          style={{ backgroundColor: 'var(--e3d-surface-2)', borderColor: 'var(--e3d-border)' }}
                        >
                          Center Z = 0
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* ROTATION SECTION (Top when in Rotate mode, secondary in Direct mode) */}
                {(transformMode === 'rotate' || transformMode === 'direct') && (
                  <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--e3d-border)' }}>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold">Rotation (deg)</span>
                      <button
                        type="button"
                        onClick={() => onUpdatePart(primaryPart.id, { rotation: [0, 0, 0] }, true)}
                        className="text-[11px] hover:underline cursor-pointer"
                        style={{ color: 'var(--e3d-text-muted)' }}
                      >
                        Reset 0°
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <NumberField
                        label="Pitch X"
                        axisColor="#ef4444"
                        value={THREE.MathUtils.radToDeg(primaryPart.rotation[0])}
                        step={15}
                        suffix="°"
                        onCommit={(v) => handleRotInput(0, v)}
                      />
                      <NumberField
                        label="Yaw Y"
                        axisColor="#22c55e"
                        value={THREE.MathUtils.radToDeg(primaryPart.rotation[1])}
                        step={15}
                        suffix="°"
                        onCommit={(v) => handleRotInput(1, v)}
                      />
                      <NumberField
                        label="Roll Z"
                        axisColor="#3b82f6"
                        value={THREE.MathUtils.radToDeg(primaryPart.rotation[2])}
                        step={15}
                        suffix="°"
                        onCommit={(v) => handleRotInput(2, v)}
                      />
                    </div>
                    {transformMode === 'rotate' && (
                      <div className="space-y-1.5 pt-1">
                        {([
                          { axis: 0 as const, label: 'X' },
                          { axis: 1 as const, label: 'Y' },
                          { axis: 2 as const, label: 'Z' },
                        ]).map((row) => (
                          <div key={row.label} className="grid grid-cols-5 gap-1 items-center">
                            <span className="text-[11px] font-mono font-semibold" style={{ color: 'var(--e3d-text-muted)' }}>
                              {row.label}
                            </span>
                            {[-90, -45, 45, 90].map((deg) => (
                              <button
                                key={deg}
                                type="button"
                                onClick={() => nudgeRot(row.axis, deg)}
                                className="py-1 rounded border text-[11px] font-mono cursor-pointer"
                                style={{ backgroundColor: 'var(--e3d-surface-2)', borderColor: 'var(--e3d-border)' }}
                              >
                                {deg > 0 ? `+${deg}°` : `${deg}°`}
                              </button>
                            ))}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Quick Mirror */}
                <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--e3d-border)' }}>
                  <span className="text-xs font-semibold block">Mirror Part</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['x', 'y', 'z'] as const).map((ax) => (
                      <button
                        key={ax}
                        type="button"
                        onClick={() => onRunMirror(ax)}
                        className="px-2 py-1 rounded-md border text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer"
                        style={{
                          backgroundColor: 'var(--e3d-surface-2)',
                          borderColor: 'var(--e3d-border)',
                          color: 'var(--e3d-text)',
                        }}
                      >
                        <FlipHorizontal2 className="w-3 h-3" />
                        Mirror {ax.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Color & Surface Finish */}
                <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--e3d-border)' }}>
                  <span className="text-xs font-semibold block">Color & Surface Finish</span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {PART_PALETTE.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() =>
                          selectedParts.forEach((p) => onUpdatePart(p.id, { color: hex }, true))
                        }
                        className="w-6 h-6 rounded-md border transition-transform hover:scale-105 cursor-pointer"
                        style={{
                          backgroundColor: hex,
                          borderColor:
                            primaryPart.color.toLowerCase() === hex.toLowerCase()
                              ? 'var(--e3d-text)'
                              : 'transparent',
                        }}
                        title={hex}
                      />
                    ))}
                    <label
                      className="w-6 h-6 rounded-md border flex items-center justify-center cursor-pointer overflow-hidden"
                      style={{ borderColor: 'var(--e3d-border)', backgroundColor: primaryPart.color }}
                      title="Pick Custom Color"
                    >
                      <input
                        type="color"
                        value={primaryPart.color}
                        onChange={(e) =>
                          selectedParts.forEach((p) => onUpdatePart(p.id, { color: e.target.value }, false))
                        }
                        className="opacity-0 w-full h-full cursor-pointer"
                      />
                    </label>
                  </div>
                  <select
                    value={primaryPart.materialPreset}
                    onChange={(e) =>
                      selectedParts.forEach((p) =>
                        onUpdatePart(p.id, { materialPreset: e.target.value as MaterialPreset }, true)
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded-md border outline-none cursor-pointer"
                    style={{
                      backgroundColor: 'var(--e3d-surface-2)',
                      borderColor: 'var(--e3d-border)',
                      color: 'var(--e3d-text)',
                    }}
                  >
                    {MATERIAL_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}
          </>
        )}

        {/* ============================================================ */}
        {/* SPLIT / CUT TOOL */}
        {/* ============================================================ */}
        {activeTool === 'split' && (
          <div className="space-y-3.5">
            {!primaryPart ? (
              <p className="text-xs" style={{ color: 'var(--e3d-text-muted)' }}>
                Select a part to position the cutting plane.
              </p>
            ) : (
              <>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--e3d-text-muted)' }}>
                  Slice <strong style={{ color: 'var(--e3d-text)' }}>{primaryPart.name}</strong> cleanly along the live cutting plane. You can hide either half in the Scene panel afterward.
                </p>

                <div className="space-y-1.5">
                  <span className="text-xs font-semibold block">Plane Axis</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([
                      { id: 'y', label: 'Horizontal (Y)' },
                      { id: 'x', label: 'Side (X)' },
                      { id: 'z', label: 'Front (Z)' },
                    ] as const).map((ax) => (
                      <button
                        key={ax.id}
                        type="button"
                        onClick={() => onChangeSplitConfig({ ...splitConfig, axis: ax.id, offsetMm: 0 })}
                        className="py-1.5 px-2 rounded-md border text-[11px] font-medium cursor-pointer"
                        style={{
                          backgroundColor: splitConfig.axis === ax.id ? 'var(--e3d-accent)' : 'var(--e3d-surface-2)',
                          borderColor: splitConfig.axis === ax.id ? 'var(--e3d-accent)' : 'var(--e3d-border)',
                          color: splitConfig.axis === ax.id ? 'var(--e3d-accent-fg)' : 'var(--e3d-text)',
                        }}
                      >
                        {ax.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span>Offset</span>
                    <span className="font-mono tabular-nums">{formatUnit(splitConfig.offsetMm, units)}</span>
                  </div>
                  <input
                    type="range"
                    min={-Math.max(20, Math.round(Math.max(...dimsMm) * 0.6))}
                    max={Math.max(20, Math.round(Math.max(...dimsMm) * 0.6))}
                    step={0.5}
                    value={splitConfig.offsetMm}
                    onChange={(e) => onChangeSplitConfig({ ...splitConfig, offsetMm: Number(e.target.value) })}
                    className="w-full e3d-slider"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span>Tilt Pitch</span>
                    <span className="font-mono tabular-nums">{splitConfig.pitchDeg}°</span>
                  </div>
                  <input
                    type="range"
                    min={-85}
                    max={85}
                    step={1}
                    value={splitConfig.pitchDeg}
                    onChange={(e) => onChangeSplitConfig({ ...splitConfig, pitchDeg: Number(e.target.value) })}
                    className="w-full e3d-slider"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span>Tilt Roll</span>
                    <span className="font-mono tabular-nums">{splitConfig.rollDeg}°</span>
                  </div>
                  <input
                    type="range"
                    min={-85}
                    max={85}
                    step={1}
                    value={splitConfig.rollDeg}
                    onChange={(e) => onChangeSplitConfig({ ...splitConfig, rollDeg: Number(e.target.value) })}
                    className="w-full e3d-slider"
                  />
                </div>

                <div className="space-y-1.5">
                  <span className="text-xs font-semibold block">Keep Pieces</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([
                      { id: 'both', label: 'Keep Both' },
                      { id: 'top', label: 'Keep Top' },
                      { id: 'bottom', label: 'Keep Bottom' },
                    ] as const).map((k) => (
                      <button
                        key={k.id}
                        type="button"
                        onClick={() => onChangeSplitConfig({ ...splitConfig, keep: k.id })}
                        className="py-1.5 px-2 rounded-md border text-[11px] font-medium cursor-pointer"
                        style={{
                          backgroundColor: splitConfig.keep === k.id ? 'var(--e3d-accent)' : 'var(--e3d-surface-2)',
                          borderColor: splitConfig.keep === k.id ? 'var(--e3d-accent)' : 'var(--e3d-border)',
                          color: splitConfig.keep === k.id ? 'var(--e3d-accent-fg)' : 'var(--e3d-text)',
                        }}
                      >
                        {k.label}
                      </button>
                    ))}
                  </div>
                </div>

                {splitConfig.keep === 'both' && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span>Separation Gap</span>
                      <span className="font-mono tabular-nums">{formatUnit(splitConfig.separationMm, units)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={20}
                      step={0.5}
                      value={splitConfig.separationMm}
                      onChange={(e) => onChangeSplitConfig({ ...splitConfig, separationMm: Number(e.target.value) })}
                      className="w-full e3d-slider"
                    />
                  </div>
                )}

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() =>
                      onChangeSplitConfig({
                        axis: 'y',
                        offsetMm: 0,
                        pitchDeg: 0,
                        rollDeg: 0,
                        keep: 'both',
                        separationMm: 4,
                      })
                    }
                    className="px-3 py-2 rounded-md border text-xs font-medium cursor-pointer"
                    style={{
                      backgroundColor: 'var(--e3d-surface-2)',
                      borderColor: 'var(--e3d-border)',
                      color: 'var(--e3d-text)',
                    }}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={onRunSplit}
                    className="flex-1 py-2 px-3 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--e3d-accent)',
                      color: 'var(--e3d-accent-fg)',
                    }}
                  >
                    <Scissors className="w-3.5 h-3.5" />
                    Split Model
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* SHELL / HOLLOW & RESIN AUTO-HOLLOWING */}
        {/* ============================================================ */}
        {activeTool === 'hollow' && (
          <div className="space-y-3.5">
            {!primaryPart ? (
              <p className="text-xs" style={{ color: 'var(--e3d-text-muted)' }}>
                Select a solid part to hollow it out for resin or lightweight printing.
              </p>
            ) : (
              <>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--e3d-text-muted)' }}>
                  Carves an internal cavity inside <strong style={{ color: 'var(--e3d-text)' }}>{primaryPart.name}</strong> to save resin and prevent suction-cup print failures.
                  {' '}
                  <button
                    type="button"
                    onClick={() => onAction('boolean:open', 'subtract')}
                    className="underline font-medium cursor-pointer"
                    style={{ color: 'var(--e3d-accent)' }}
                  >
                    Want to carve one part out of another? Use Subtract.
                  </button>
                </p>

                {primaryPart.metadata?.isHollowed && (
                  <div
                    className="p-2.5 rounded-lg border text-[11px] leading-relaxed"
                    style={{
                      backgroundColor: 'var(--e3d-surface-2)',
                      borderColor: 'var(--e3d-accent)',
                      color: 'var(--e3d-text)',
                    }}
                  >
                    This part is already hollowed ({primaryPart.metadata.wallThicknessMm?.toFixed(1) ?? '2.0'} mm walls). Press <strong>Undo (Ctrl+Z)</strong> first if you want to re-hollow with a different thickness.
                  </div>
                )}

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span>Wall Thickness</span>
                    <span className="font-mono tabular-nums">{formatUnit(hollowWall, units)}</span>
                  </div>
                  <input
                    type="range"
                    min={1.0}
                    max={8.0}
                    step={0.2}
                    value={hollowWall}
                    onChange={(e) => setHollowWall(Number(e.target.value))}
                    className="w-full e3d-slider"
                  />
                </div>

                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={addDrainHoles}
                    onChange={(e) => setAddDrainHoles(e.target.checked)}
                    className="rounded cursor-pointer"
                  />
                  <span>Add automatic resin drain holes on bottom</span>
                </label>

                {addDrainHoles && (
                  <div className="space-y-3 pl-3 border-l" style={{ borderColor: 'var(--e3d-border)' }}>
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span>Drain Hole Diameter</span>
                        <span className="font-mono tabular-nums">{formatUnit(drainDia, units)}</span>
                      </div>
                      <input
                        type="range"
                        min={2.0}
                        max={10.0}
                        step={0.5}
                        value={drainDia}
                        onChange={(e) => setDrainDia(Number(e.target.value))}
                        className="w-full e3d-slider"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {([1, 2] as const).map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setDrainCount(n)}
                          className="py-1.5 rounded-md border text-xs font-medium cursor-pointer"
                          style={{
                            backgroundColor: drainCount === n ? 'var(--e3d-accent)' : 'var(--e3d-surface-2)',
                            borderColor: drainCount === n ? 'var(--e3d-accent)' : 'var(--e3d-border)',
                            color: drainCount === n ? 'var(--e3d-accent-fg)' : 'var(--e3d-text)',
                          }}
                        >
                          {n === 1 ? '1 Center Hole' : '2 Vent Holes'}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => onAction('view:shading', shadingMode === 'xray' ? 'solid' : 'xray')}
                  className="w-full py-1.5 px-3 rounded-md border text-xs font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'var(--e3d-surface-2)',
                    borderColor: 'var(--e3d-border)',
                    color: 'var(--e3d-text)',
                  }}
                >
                  {shadingMode === 'xray' ? 'Exit X-Ray Preview' : 'Toggle X-Ray View to Inspect Inside'}
                </button>

                <button
                  type="button"
                  disabled={Boolean(primaryPart.metadata?.isHollowed)}
                  onClick={() =>
                    onRunHollow({
                      wallThicknessMm: hollowWall,
                      addDrainHoles,
                      drainHoleDiameterMm: drainDia,
                      drainHoleCount: drainCount,
                    })
                  }
                  className="w-full py-2 px-3 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  style={{
                    backgroundColor: 'var(--e3d-accent)',
                    color: 'var(--e3d-accent-fg)',
                  }}
                >
                  <HollowCubeIcon className="w-3.5 h-3.5" />
                  Apply Hollow Shell
                </button>
              </>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* EMBOSS / DEBOSS & 3D TEXT */}
        {/* ============================================================ */}
        {activeTool === 'emboss' && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-1">
              {([
                { id: 'emboss', label: 'Emboss' },
                { id: 'deboss', label: 'Engrave' },
                { id: 'standalone', label: '3D Text' },
              ] as const).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setEmbossMode(m.id)}
                  className="py-1.5 rounded-md border text-[11px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: embossMode === m.id ? 'var(--e3d-accent)' : 'var(--e3d-surface-2)',
                    borderColor: embossMode === m.id ? 'var(--e3d-accent)' : 'var(--e3d-border)',
                    color: embossMode === m.id ? 'var(--e3d-accent-fg)' : 'var(--e3d-text)',
                  }}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <p className="text-[11px] leading-relaxed" style={{ color: 'var(--e3d-text-muted)' }}>
              {embossMode === 'emboss'
                ? 'Raises 3D text or a stamp out of the selected face of your part.'
                : embossMode === 'deboss'
                ? 'Carves recessed text or a stamp cleanly into the selected face.'
                : 'Creates a separate, standalone 3D-printable text or stamp object on the build plate.'}
            </p>

            {embossMode !== 'standalone' && !primaryPart && (
              <p className="text-xs text-amber-500">
                Select a target part first, or switch to &ldquo;3D Text&rdquo; to place standalone text on the build plate.
              </p>
            )}

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setEmbossKind('text')}
                className="py-1.5 rounded-md border text-xs font-medium cursor-pointer"
                style={{
                  backgroundColor: embossKind === 'text' ? 'var(--e3d-surface-hover)' : 'var(--e3d-surface-2)',
                  borderColor: embossKind === 'text' ? 'var(--e3d-accent)' : 'var(--e3d-border)',
                }}
              >
                Text Label
              </button>
              <button
                type="button"
                onClick={() => setEmbossKind('stamp')}
                className="py-1.5 rounded-md border text-xs font-medium cursor-pointer"
                style={{
                  backgroundColor: embossKind === 'stamp' ? 'var(--e3d-surface-hover)' : 'var(--e3d-surface-2)',
                  borderColor: embossKind === 'stamp' ? 'var(--e3d-accent)' : 'var(--e3d-border)',
                }}
              >
                Shape Stamp
              </button>
            </div>

            {embossKind === 'text' ? (
              <div className="space-y-1">
                <label className="text-xs font-medium block">Text</label>
                <input
                  type="text"
                  maxLength={18}
                  value={embossText}
                  onChange={(e) => setEmbossText(e.target.value)}
                  placeholder="EASY 3D"
                  className="w-full px-2.5 py-1.5 text-xs font-mono uppercase rounded-md border outline-none"
                  style={{
                    backgroundColor: 'var(--e3d-surface-2)',
                    borderColor: 'var(--e3d-border)',
                    color: 'var(--e3d-text)',
                  }}
                />
              </div>
            ) : (
              <div className="grid grid-cols-4 gap-1">
                {(['star', 'heart', 'hexagon', 'arrow', 'bolt', 'shield', 'gear'] as StampShapeKind[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setEmbossStamp(st)}
                    className="py-1.5 px-1 rounded border text-[11px] capitalize cursor-pointer"
                    style={{
                      backgroundColor: embossStamp === st ? 'var(--e3d-accent)' : 'var(--e3d-surface-2)',
                      borderColor: embossStamp === st ? 'var(--e3d-accent)' : 'var(--e3d-border)',
                      color: embossStamp === st ? 'var(--e3d-accent-fg)' : 'var(--e3d-text)',
                    }}
                  >
                    {st}
                  </button>
                ))}
              </div>
            )}

            {embossMode !== 'standalone' && (
              <div className="space-y-1">
                <span className="text-xs font-medium block">Target Surface Face</span>
                <div className="grid grid-cols-3 gap-1">
                  {(['top', 'front', 'back', 'left', 'right', 'bottom'] as EmbossFace[]).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setEmbossFace(f)}
                      className="py-1 rounded border text-[11px] capitalize cursor-pointer"
                      style={{
                        backgroundColor: embossFace === f ? 'var(--e3d-accent)' : 'var(--e3d-surface-2)',
                        borderColor: embossFace === f ? 'var(--e3d-accent)' : 'var(--e3d-border)',
                        color: embossFace === f ? 'var(--e3d-accent-fg)' : 'var(--e3d-text)',
                      }}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span>Size</span>
                <span className="font-mono tabular-nums">{formatUnit(embossSize, units)}</span>
              </div>
              <input
                type="range"
                min={4}
                max={36}
                step={0.5}
                value={embossSize}
                onChange={(e) => setEmbossSize(Number(e.target.value))}
                className="w-full e3d-slider"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span>Relief Depth</span>
                <span className="font-mono tabular-nums">{formatUnit(embossDepth, units)}</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={12}
                step={0.2}
                value={embossDepth}
                onChange={(e) => setEmbossDepth(Number(e.target.value))}
                className="w-full e3d-slider"
              />
            </div>

            {embossMode !== 'deboss' && (
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span>Edge Bevel</span>
                  <span className="font-mono tabular-nums">{formatUnit(embossBevel, units)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1.2}
                  step={0.1}
                  value={embossBevel}
                  onChange={(e) => setEmbossBevel(Number(e.target.value))}
                  className="w-full e3d-slider"
                />
              </div>
            )}

            <button
              type="button"
              disabled={embossMode !== 'standalone' && !primaryPart}
              onClick={() =>
                onRunEmboss({
                  mode: embossMode,
                  kind: embossKind,
                  text: embossText,
                  stampShape: embossStamp,
                  face: embossFace,
                  sizeMm: embossSize,
                  depthMm: embossDepth,
                  bevelMm: embossBevel,
                })
              }
              className="w-full py-2 px-3 rounded-md text-xs font-semibold disabled:opacity-40 cursor-pointer"
              style={{
                backgroundColor: 'var(--e3d-accent)',
                color: 'var(--e3d-accent-fg)',
              }}
            >
              {embossMode === 'standalone'
                ? 'Create 3D Text / Stamp'
                : embossMode === 'emboss'
                ? 'Emboss onto Face'
                : 'Engrave into Face'}
            </button>
          </div>
        )}

        {/* ============================================================ */}
        {/* DETAIL EDITING: FILLET, CHAMFER, SMOOTH, SIMPLIFY */}
        {/* ============================================================ */}
        {activeTool === 'detail' && (
          <div className="space-y-3.5">
            {!primaryPart ? (
              <p className="text-xs" style={{ color: 'var(--e3d-text-muted)' }}>
                Select a part to fillet, chamfer, smooth, or simplify its geometry.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-1.5">
                  {([
                    { id: 'fillet', label: 'Fillet Edges' },
                    { id: 'chamfer', label: 'Chamfer Edges' },
                    { id: 'smooth', label: 'Smooth Mesh' },
                    { id: 'simplify', label: 'Simplify Mesh' },
                  ] as const).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setDetailOp(item.id)}
                      className="py-1.5 px-2 rounded-md border text-xs font-medium cursor-pointer"
                      style={{
                        backgroundColor: detailOp === item.id ? 'var(--e3d-accent)' : 'var(--e3d-surface-2)',
                        borderColor: detailOp === item.id ? 'var(--e3d-accent)' : 'var(--e3d-border)',
                        color: detailOp === item.id ? 'var(--e3d-accent-fg)' : 'var(--e3d-text)',
                      }}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <p className="text-xs leading-relaxed" style={{ color: 'var(--e3d-text-muted)' }}>
                  {detailOp === 'fillet'
                    ? 'Rounds off sharp edges smoothly while preserving watertightness.'
                    : detailOp === 'chamfer'
                    ? 'Cuts crisp 45° beveled chamfers along sharp edges for strong, print-friendly corners.'
                    : detailOp === 'smooth'
                    ? 'Applies volume-preserving Taubin smoothing to soften faceted surfaces.'
                    : 'Reduces polygon count for lighter, faster slicer files while keeping overall form.'}
                </p>

                {(detailOp === 'fillet' || detailOp === 'chamfer') && (
                  <div
                    className="p-2.5 rounded-lg border space-y-1 text-[11px]"
                    style={{
                      backgroundColor: 'var(--e3d-surface-2)',
                      borderColor: selectedEdges.length > 0 ? 'var(--e3d-accent)' : 'var(--e3d-border)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold" style={{ color: selectedEdges.length > 0 ? 'var(--e3d-accent)' : 'var(--e3d-text)' }}>
                        {selectedEdges.length > 0
                          ? `Target: ${selectedEdges.length} Selected Edge${selectedEdges.length === 1 ? '' : 's'}`
                          : 'Target: All Sharp Edges'}
                      </span>
                      {selectedEdges.length > 0 && (
                        <button
                          type="button"
                          onClick={onClearSelectedEdges}
                          className="hover:underline cursor-pointer"
                          style={{ color: 'var(--e3d-text-muted)' }}
                        >
                          Use All
                        </button>
                      )}
                    </div>
                    <p style={{ color: 'var(--e3d-text-muted)' }}>
                      {selectedEdges.length > 0
                        ? 'Shift+Click more edges in the viewport to add to this selection.'
                        : 'Click any edge in the viewport (Shift+Click for multiple) to bevel only specific edges.'}
                    </p>
                  </div>
                )}

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span>
                      {detailOp === 'smooth'
                        ? 'Smoothing Passes'
                        : detailOp === 'simplify'
                        ? 'Reduction Strength'
                        : 'Bevel Radius'}
                    </span>
                    <span className="font-mono tabular-nums">
                      {detailOp === 'smooth'
                        ? `${Math.round(detailStrength)}x`
                        : detailOp === 'simplify'
                        ? `${Math.round(detailStrength * 100)}%`
                        : formatUnit(detailStrength, units)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={detailOp === 'smooth' ? 1 : detailOp === 'simplify' ? 0.1 : 0.6}
                    max={detailOp === 'smooth' ? 10 : detailOp === 'simplify' ? 0.8 : 8}
                    step={detailOp === 'smooth' ? 1 : detailOp === 'simplify' ? 0.05 : 0.2}
                    value={detailStrength}
                    onChange={(e) => setDetailStrength(Number(e.target.value))}
                    className="w-full e3d-slider"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => onRunDetail(detailOp, detailStrength)}
                  className="w-full py-2 px-3 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--e3d-accent)',
                    color: 'var(--e3d-accent-fg)',
                  }}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Apply {detailOp.charAt(0).toUpperCase() + detailOp.slice(1)}
                  {(detailOp === 'fillet' || detailOp === 'chamfer') && selectedEdges.length > 0
                    ? ` to ${selectedEdges.length} Edge${selectedEdges.length === 1 ? '' : 's'}`
                    : ''}
                </button>
              </>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* MIRROR & ALIGN TOOL */}
        {/* ============================================================ */}
        {activeTool === 'align' && (
          <div className="space-y-4">
            {selectedParts.length === 0 ? (
              <p className="text-xs" style={{ color: 'var(--e3d-text-muted)' }}>
                Select 1 part to align to the print bed or mirror, or 2+ parts to align them to each other.
              </p>
            ) : (
              <>
                <div className="space-y-2">
                  <span className="text-xs font-semibold block">Mirror Selected Parts</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['x', 'y', 'z'] as const).map((ax) => (
                      <button
                        key={ax}
                        type="button"
                        onClick={() => onRunMirror(ax)}
                        className="py-1.5 rounded-md border text-xs font-medium cursor-pointer"
                        style={{
                          backgroundColor: 'var(--e3d-surface-2)',
                          borderColor: 'var(--e3d-border)',
                          color: 'var(--e3d-text)',
                        }}
                      >
                        Flip {ax.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--e3d-border)' }}>
                  <span className="text-xs font-semibold block">Align to Print Bed / Grid</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onRunAlign('x', 'bed-center')}
                      className="py-1.5 rounded-md border text-[11px] font-medium cursor-pointer"
                      style={{
                        backgroundColor: 'var(--e3d-surface-2)',
                        borderColor: 'var(--e3d-border)',
                      }}
                    >
                      Center X
                    </button>
                    <button
                      type="button"
                      onClick={() => onRunAlign('z', 'bed-center')}
                      className="py-1.5 rounded-md border text-[11px] font-medium cursor-pointer"
                      style={{
                        backgroundColor: 'var(--e3d-surface-2)',
                        borderColor: 'var(--e3d-border)',
                      }}
                    >
                      Center Z
                    </button>
                    <button
                      type="button"
                      onClick={() => onRunAlign('y', 'bed-center')}
                      className="py-1.5 rounded-md border text-[11px] font-medium cursor-pointer"
                      style={{
                        backgroundColor: 'var(--e3d-surface-2)',
                        borderColor: 'var(--e3d-border)',
                      }}
                    >
                      Floor Y=0
                    </button>
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--e3d-border)' }}>
                  <span className="text-xs font-semibold block">
                    Align Parts to Each Other ({selectedParts.length} selected)
                  </span>
                  {(['x', 'y', 'z'] as const).map((ax) => (
                    <div key={ax} className="space-y-1">
                      <span className="text-[11px] font-mono uppercase" style={{ color: 'var(--e3d-text-muted)' }}>
                        Axis {ax.toUpperCase()}
                      </span>
                      <div className="grid grid-cols-4 gap-1">
                        {([
                          { mode: 'min', label: 'Min' },
                          { mode: 'center', label: 'Center' },
                          { mode: 'max', label: 'Max' },
                          { mode: 'distribute', label: 'Space' },
                        ] as const).map((btn) => (
                          <button
                            key={btn.mode}
                            type="button"
                            disabled={
                              btn.mode === 'distribute'
                                ? selectedParts.length < 3
                                : selectedParts.length < 2
                            }
                            onClick={() => onRunAlign(ax, btn.mode)}
                            className="py-1 rounded border text-[11px] disabled:opacity-35 cursor-pointer"
                            style={{
                              backgroundColor: 'var(--e3d-surface-2)',
                              borderColor: 'var(--e3d-border)',
                            }}
                          >
                            {btn.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* MEASURING TOOL */}
        {/* ============================================================ */}
        {activeTool === 'measure' && (
          <div className="space-y-3.5">
            <div className="grid grid-cols-3 gap-1">
              {([
                { id: 'distance', label: 'Point-Point' },
                { id: 'edge', label: 'Edge' },
                { id: 'face', label: 'Face' },
              ] as const).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() =>
                    onChangeMeasureState({
                      mode: m.id,
                      pointA: null,
                      pointB: null,
                    })
                  }
                  className="py-1.5 rounded-md border text-[11px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: measureState.mode === m.id ? 'var(--e3d-accent)' : 'var(--e3d-surface-2)',
                    borderColor: measureState.mode === m.id ? 'var(--e3d-accent)' : 'var(--e3d-border)',
                    color: measureState.mode === m.id ? 'var(--e3d-accent-fg)' : 'var(--e3d-text)',
                  }}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {measureState.mode === 'distance' && (
              <div className="space-y-2 text-xs">
                <p style={{ color: 'var(--e3d-text-muted)' }}>
                  Click two points anywhere on any model. Automatically snaps to vertices and edge midpoints.
                </p>
                {measureState.pointA && measureState.pointB ? (
                  (() => {
                    const a = new THREE.Vector3(...measureState.pointA.position);
                    const b = new THREE.Vector3(...measureState.pointB.position);
                    const d = a.distanceTo(b);
                    return (
                      <div
                        className="p-3 rounded-lg border space-y-1.5 font-mono tabular-nums"
                        style={{
                          backgroundColor: 'var(--e3d-surface-2)',
                          borderColor: 'var(--e3d-border)',
                        }}
                      >
                        <div className="flex justify-between text-sm font-semibold">
                          <span>Distance</span>
                          <span style={{ color: 'var(--e3d-accent)' }}>{formatUnit(d, units)}</span>
                        </div>
                        <div className="flex justify-between text-[11px]" style={{ color: 'var(--e3d-text-muted)' }}>
                          <span>ΔX</span>
                          <span>{formatUnit(Math.abs(b.x - a.x), units)}</span>
                        </div>
                        <div className="flex justify-between text-[11px]" style={{ color: 'var(--e3d-text-muted)' }}>
                          <span>ΔY (Height)</span>
                          <span>{formatUnit(Math.abs(b.y - a.y), units)}</span>
                        </div>
                        <div className="flex justify-between text-[11px]" style={{ color: 'var(--e3d-text-muted)' }}>
                          <span>ΔZ</span>
                          <span>{formatUnit(Math.abs(b.z - a.z), units)}</span>
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  <div className="text-[11px] py-2" style={{ color: 'var(--e3d-text-muted)' }}>
                    {measureState.pointA ? 'Point A placed. Click Point B...' : 'Waiting for Point A...'}
                  </div>
                )}
              </div>
            )}

            {measureState.mode === 'edge' && (
              <div className="space-y-2 text-xs">
                <p style={{ color: 'var(--e3d-text-muted)' }}>
                  Click directly on or near any edge of a model to measure its exact span.
                </p>
                {measureState.edgeInfo && (
                  <div
                    className="p-3 rounded-lg border space-y-1 font-mono tabular-nums"
                    style={{
                      backgroundColor: 'var(--e3d-surface-2)',
                      borderColor: 'var(--e3d-border)',
                    }}
                  >
                    <div className="flex justify-between text-sm font-semibold">
                      <span>Edge Length</span>
                      <span style={{ color: 'var(--e3d-accent)' }}>
                        {formatUnit(measureState.edgeInfo.lengthMm, units)}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {measureState.mode === 'face' && (
              <div className="space-y-2 text-xs">
                <p style={{ color: 'var(--e3d-text-muted)' }}>
                  Click any flat or curved face to compute coplanar surface area, perimeter, and angle from print bed.
                </p>
                {measureState.faceInfo && (
                  <div
                    className="p-3 rounded-lg border space-y-1.5 font-mono tabular-nums"
                    style={{
                      backgroundColor: 'var(--e3d-surface-2)',
                      borderColor: 'var(--e3d-border)',
                    }}
                  >
                    <div className="flex justify-between text-sm font-semibold">
                      <span>Face Area</span>
                      <span style={{ color: 'var(--e3d-accent)' }}>
                        {units === 'in'
                          ? `${(measureState.faceInfo.areaMm2 / (MM_PER_INCH * MM_PER_INCH)).toFixed(3)} in²`
                          : `${measureState.faceInfo.areaMm2.toFixed(1)} mm²`}
                      </span>
                    </div>
                    <div className="flex justify-between text-[11px]" style={{ color: 'var(--e3d-text-muted)' }}>
                      <span>Bed Tilt Angle</span>
                      <span>
                        {THREE.MathUtils.radToDeg(
                          Math.acos(THREE.MathUtils.clamp(measureState.faceInfo.normal[1], -1, 1))
                        ).toFixed(1)}°
                      </span>
                    </div>
                    <div className="flex justify-between text-[11px]" style={{ color: 'var(--e3d-text-muted)' }}>
                      <span>Tri Edges</span>
                      <span>
                        {measureState.faceInfo.edgeLengthsMm
                          .map((l) => toDisplayUnit(l, units).toFixed(1))
                          .join(' / ')}{' '}
                        {units}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() =>
                onChangeMeasureState({ mode: measureState.mode, pointA: null, pointB: null })
              }
              className="w-full py-1.5 rounded-md border text-xs font-medium cursor-pointer"
              style={{
                backgroundColor: 'var(--e3d-surface-2)',
                borderColor: 'var(--e3d-border)',
              }}
            >
              Clear Measurement
            </button>
          </div>
        )}

        {/* ============================================================ */}
        {/* SUBTRACT (CUT HOLE), COMBINE (FUSE), & INTERSECT TOOL */}
        {/* ============================================================ */}
        {activeTool === 'boolean' && (() => {
          const visibleParts = parts.filter((p) => p.visible);
          const basePart = visibleParts.find((p) => p.id === booleanBaseId) ?? visibleParts[0] ?? null;
          const cutterPart =
            visibleParts.find((p) => p.id === booleanCutterId && p.id !== basePart?.id) ??
            visibleParts.find((p) => p.id !== basePart?.id) ??
            null;

          const baseBox = basePart ? getPartWorldBoundingBox(basePart) : null;
          const cutterBox = cutterPart ? getPartWorldBoundingBox(cutterPart) : null;
          const baseCenter = baseBox ? baseBox.getCenter(new THREE.Vector3()) : null;
          const cutterCenter = cutterBox ? cutterBox.getCenter(new THREE.Vector3()) : null;
          const baseSize = baseBox ? baseBox.getSize(new THREE.Vector3()) : null;
          const cutterSize = cutterBox ? cutterBox.getSize(new THREE.Vector3()) : null;

          const boxesOverlap = Boolean(baseBox && cutterBox && baseBox.intersectsBox(cutterBox));
          const sinkFromTopMm =
            baseBox && cutterBox && boxesOverlap
              ? Math.max(0, Math.min(baseBox.max.y - cutterBox.min.y, baseSize?.y ?? 0))
              : 0;
          const isThroughCut = Boolean(
            baseBox && cutterBox && cutterBox.min.y <= baseBox.min.y + 0.05 && cutterBox.max.y >= baseBox.max.y - 0.05
          );

          const minSliderY = baseBox && cutterSize ? Math.floor(baseBox.min.y - cutterSize.y * 0.2) : -40;
          const maxSliderY = baseBox && cutterSize ? Math.ceil(baseBox.max.y + cutterSize.y * 0.65) : 120;

          const setCutterBottomY = (targetBottomY: number) => {
            if (!cutterPart || !cutterBox) return;
            const deltaY = targetBottomY - cutterBox.min.y;
            const nextPos: [number, number, number] = [
              cutterPart.position[0],
              cutterPart.position[1] + deltaY,
              cutterPart.position[2],
            ];
            onUpdatePart(cutterPart.id, { position: nextPos }, true);
          };

          const centerCutterOnBaseXZ = () => {
            if (!cutterPart || !baseCenter || !cutterCenter) return;
            const dx = baseCenter.x - cutterCenter.x;
            const dz = baseCenter.z - cutterCenter.z;
            onUpdatePart(
              cutterPart.id,
              {
                position: [
                  cutterPart.position[0] + dx,
                  cutterPart.position[1],
                  cutterPart.position[2] + dz,
                ],
              },
              true
            );
          };

          return (
            <div className="space-y-3.5">
              {/* Operation Mode Switcher */}
              <div className="grid grid-cols-3 gap-1">
                {([
                  { id: 'subtract', label: 'Subtract', icon: <MinusSquare className="w-3.5 h-3.5" /> },
                  { id: 'union', label: 'Combine', icon: <Combine className="w-3.5 h-3.5" /> },
                  { id: 'intersect', label: 'Intersect', icon: <SquaresIntersect className="w-3.5 h-3.5" /> },
                ] as const).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onChangeBooleanOp(item.id)}
                    className="py-1.5 px-1.5 rounded-md border text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                    style={{
                      backgroundColor: booleanOp === item.id ? 'var(--e3d-accent)' : 'var(--e3d-surface-2)',
                      borderColor: booleanOp === item.id ? 'var(--e3d-accent)' : 'var(--e3d-border)',
                      color: booleanOp === item.id ? 'var(--e3d-accent-fg)' : 'var(--e3d-text)',
                    }}
                  >
                    {item.icon}
                    {item.label}
                  </button>
                ))}
              </div>

              <p className="text-xs leading-relaxed" style={{ color: 'var(--e3d-text-muted)' }}>
                {booleanOp === 'subtract'
                  ? 'Carves the red Cutter shape out of the Base shape — ideal for peg holes, screw recesses, pockets, and wire channels.'
                  : booleanOp === 'union'
                  ? 'Fuses two overlapping shapes into one seamless, watertight solid part ready for 3D printing.'
                  : 'Keeps only the overlapping volume shared between both shapes.'}
              </p>

              {visibleParts.length < 2 ? (
                <div
                  className="p-3 rounded-lg border space-y-2.5 text-xs"
                  style={{
                    backgroundColor: 'var(--e3d-surface-2)',
                    borderColor: 'var(--e3d-border)',
                  }}
                >
                  <p style={{ color: 'var(--e3d-text)' }}>
                    Add a second shape to use as the {booleanOp === 'subtract' ? 'hole cutter' : 'second part'}:
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onAction('boolean:add-cutter', 'cylinder')}
                      className="py-1.5 px-2 rounded-md border text-[11px] font-medium cursor-pointer"
                      style={{
                        backgroundColor: 'var(--e3d-surface)',
                        borderColor: 'var(--e3d-accent)',
                        color: 'var(--e3d-text)',
                      }}
                    >
                      + Cylinder Cutter
                    </button>
                    <button
                      type="button"
                      onClick={() => onAction('boolean:add-cutter', 'cube')}
                      className="py-1.5 px-2 rounded-md border text-[11px] font-medium cursor-pointer"
                      style={{
                        backgroundColor: 'var(--e3d-surface)',
                        borderColor: 'var(--e3d-border)',
                        color: 'var(--e3d-text)',
                      }}
                    >
                      + Box Cutter
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Base & Cutter Pickers */}
                  <div className="space-y-2">
                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium flex items-center gap-1.5" style={{ color: 'var(--e3d-text-muted)' }}>
                        <span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: 'var(--e3d-accent)' }} />
                        {booleanOp === 'subtract' ? 'Base Part (Keep & Carve Into)' : 'First Part (Base)'}
                      </span>
                      <select
                        value={basePart?.id ?? ''}
                        onChange={(e) => {
                          const nextBase = e.target.value;
                          onChangeBooleanBaseId(nextBase);
                          if (nextBase === cutterPart?.id && basePart) {
                            onChangeBooleanCutterId(basePart.id);
                          }
                        }}
                        className="w-full px-2.5 py-1.5 text-xs rounded-md border outline-none cursor-pointer"
                        style={{
                          backgroundColor: 'var(--e3d-surface-2)',
                          borderColor: 'var(--e3d-border)',
                          color: 'var(--e3d-text)',
                        }}
                      >
                        {visibleParts.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <div className="flex justify-center">
                      <button
                        type="button"
                        onClick={() => {
                          if (!basePart || !cutterPart) return;
                          onChangeBooleanBaseId(cutterPart.id);
                          onChangeBooleanCutterId(basePart.id);
                        }}
                        className="px-2.5 py-1 rounded border text-[11px] font-medium flex items-center gap-1 cursor-pointer hover:opacity-90"
                        style={{
                          backgroundColor: 'var(--e3d-surface-2)',
                          borderColor: 'var(--e3d-border)',
                          color: 'var(--e3d-text-muted)',
                        }}
                        title="Swap Base and Cutter roles"
                      >
                        <ArrowUpDown className="w-3 h-3" />
                        Swap {booleanOp === 'subtract' ? 'Base ↔ Cutter' : 'Parts'}
                      </button>
                    </div>

                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium flex items-center gap-1.5" style={{ color: 'var(--e3d-text-muted)' }}>
                        <span
                          className="w-2 h-2 rounded-full inline-block"
                          style={{ backgroundColor: booleanOp === 'subtract' ? '#ef4444' : 'var(--e3d-accent-secondary)' }}
                        />
                        {booleanOp === 'subtract' ? 'Cutter Shape (Red — Carves Hole)' : 'Second Part'}
                      </span>
                      <select
                        value={cutterPart?.id ?? ''}
                        onChange={(e) => {
                          const nextCutter = e.target.value;
                          onChangeBooleanCutterId(nextCutter);
                          if (nextCutter === basePart?.id && cutterPart) {
                            onChangeBooleanBaseId(cutterPart.id);
                          }
                        }}
                        className="w-full px-2.5 py-1.5 text-xs rounded-md border outline-none cursor-pointer"
                        style={{
                          backgroundColor: 'var(--e3d-surface-2)',
                          borderColor: booleanOp === 'subtract' ? 'rgba(239, 68, 68, 0.5)' : 'var(--e3d-border)',
                          color: 'var(--e3d-text)',
                        }}
                      >
                        {visibleParts
                          .filter((p) => p.id !== basePart?.id)
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                      </select>
                    </label>
                  </div>

                  {/* Guided Cutter Alignment & Sink Depth Controls (Subtract Mode) */}
                  {booleanOp === 'subtract' && basePart && cutterPart && baseBox && cutterBox && baseSize && cutterSize && (
                    <div
                      className="p-2.5 rounded-lg border space-y-2.5"
                      style={{
                        backgroundColor: 'var(--e3d-surface-2)',
                        borderColor: 'var(--e3d-border)',
                      }}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold">Position & Sink Cutter</span>
                        <span
                          className="text-[10px] font-mono tabular-nums"
                          style={{ color: boxesOverlap ? '#22c55e' : '#f59e0b' }}
                        >
                          {boxesOverlap
                            ? isThroughCut
                              ? 'Through-Hole'
                              : `Depth: ${formatUnit(sinkFromTopMm, units)}`
                            : 'Not overlapping'}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-1">
                        <button
                          type="button"
                          onClick={centerCutterOnBaseXZ}
                          className="py-1.5 px-1 rounded border text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer"
                          style={{
                            backgroundColor: 'var(--e3d-surface)',
                            borderColor: 'var(--e3d-border)',
                            color: 'var(--e3d-text)',
                          }}
                          title="Center cutter X & Z directly onto the base part"
                        >
                          <Crosshair className="w-3 h-3" />
                          Center
                        </button>
                        <button
                          type="button"
                          onClick={() => setCutterBottomY(baseBox.max.y - baseSize.y * 0.5)}
                          className="py-1.5 px-1 rounded border text-[10px] font-medium cursor-pointer"
                          style={{
                            backgroundColor: 'var(--e3d-surface)',
                            borderColor: 'var(--e3d-border)',
                            color: 'var(--e3d-text)',
                          }}
                          title="Sink cutter halfway down into the base"
                        >
                          Half Depth
                        </button>
                        <button
                          type="button"
                          onClick={() => setCutterBottomY(baseBox.min.y - 2)}
                          className="py-1.5 px-1 rounded border text-[10px] font-medium cursor-pointer"
                          style={{
                            backgroundColor: 'var(--e3d-surface)',
                            borderColor: 'var(--e3d-border)',
                            color: 'var(--e3d-text)',
                          }}
                          title="Push cutter all the way through the base"
                        >
                          Through
                        </button>
                      </div>

                      {/* Live Sink Depth / Vertical Y Slider */}
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span style={{ color: 'var(--e3d-text-muted)' }}>Cutter Bottom Height (Y)</span>
                          <span className="font-mono tabular-nums">{formatUnit(cutterBox.min.y, units)}</span>
                        </div>
                        <input
                          type="range"
                          min={minSliderY}
                          max={maxSliderY}
                          step={0.5}
                          value={Math.max(minSliderY, Math.min(maxSliderY, cutterBox.min.y))}
                          onChange={(e) => setCutterBottomY(Number(e.target.value))}
                          className="w-full e3d-slider"
                        />
                        <p className="text-[10px] leading-snug" style={{ color: 'var(--e3d-text-muted)' }}>
                          Slide down or drag the red cutter&apos;s 3D arrows in the viewport to set exact hole depth.
                        </p>
                      </div>

                      <label className="flex items-center gap-2 text-xs pt-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={keepCutter}
                          onChange={(e) => setKeepCutter(e.target.checked)}
                          className="accent-[var(--e3d-accent)]"
                        />
                        <span>Keep cutter shape after carving</span>
                      </label>
                    </div>
                  )}

                  {!boxesOverlap && basePart && cutterPart && (
                    <div className="flex items-start gap-2 text-[11px] text-amber-500 leading-snug">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>
                        Move or sink <strong>{cutterPart.name}</strong> so it overlaps <strong>{basePart.name}</strong> before applying.
                      </span>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={!basePart || !cutterPart || !boxesOverlap}
                    onClick={() => {
                      if (!basePart || !cutterPart) return;
                      onRunBooleanTargeted(booleanOp, basePart.id, cutterPart.id, booleanOp === 'subtract' && keepCutter);
                    }}
                    className="w-full py-2.5 px-3 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    style={{
                      backgroundColor: booleanOp === 'subtract' ? '#ef4444' : 'var(--e3d-accent)',
                      color: booleanOp === 'subtract' ? '#ffffff' : 'var(--e3d-accent-fg)',
                    }}
                  >
                    {booleanOp === 'subtract' ? (
                      <>
                        <MinusSquare className="w-3.5 h-3.5" />
                        Subtract Cutter from Base
                      </>
                    ) : booleanOp === 'union' ? (
                      <>
                        <Combine className="w-3.5 h-3.5" />
                        Combine into One Solid
                      </>
                    ) : (
                      <>
                        <SquaresIntersect className="w-3.5 h-3.5" />
                        Keep Shared Overlap
                      </>
                    )}
                  </button>
                </>
              )}
            </div>
          );
        })()}

        {/* ============================================================ */}
        {/* MESH DIAGNOSTICS & AUTO-REPAIR */}
        {/* ============================================================ */}
        {activeTool === 'repair' && (
          <div className="space-y-3.5">
            {!diagnostics ? (
              <p className="text-xs" style={{ color: 'var(--e3d-text-muted)' }}>
                Select a part to inspect manifold watertightness and run automatic 3D-print mesh repair.
              </p>
            ) : (
              <>
                <div className="flex items-center gap-2 text-xs font-semibold">
                  {diagnostics.isWatertight ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                  )}
                  <span>
                    {diagnostics.isWatertight
                      ? 'Mesh is watertight & print-ready'
                      : 'Mesh has printable geometry issues'}
                  </span>
                </div>

                <div
                  className="rounded-lg border divide-y text-xs font-mono tabular-nums"
                  style={{
                    backgroundColor: 'var(--e3d-surface-2)',
                    borderColor: 'var(--e3d-border)',
                  }}
                >
                  {[
                    ['Triangles', diagnostics.triangles.toLocaleString()],
                    ['Welded Vertices', diagnostics.vertices.toLocaleString()],
                    ['Open Boundary Edges', String(diagnostics.openEdges)],
                    ['Non-Manifold Edges', String(diagnostics.nonManifoldEdges)],
                    ['Degenerate Faces', String(diagnostics.degenerateTriangles)],
                    ['Volume', `${diagnostics.volumeCm3.toFixed(2)} cm³`],
                    ['Surface Area', `${diagnostics.surfaceAreaCm2.toFixed(1)} cm²`],
                  ].map(([k, v]) => (
                    <div key={k} className="px-3 py-1.5 flex justify-between" style={{ borderColor: 'var(--e3d-border)' }}>
                      <span style={{ color: 'var(--e3d-text-muted)' }}>{k}</span>
                      <span>{v}</span>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={onRunRepair}
                  className="w-full py-2 px-3 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--e3d-accent)',
                    color: 'var(--e3d-accent-fg)',
                  }}
                >
                  <Wrench className="w-3.5 h-3.5" />
                  Auto-Repair Mesh
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
