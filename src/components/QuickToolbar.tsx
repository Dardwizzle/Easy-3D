import React, { useState } from 'react';
import {
  AlignCenterHorizontal,
  ArrowDownToLine,
  Box,
  Circle,
  Combine,
  Cone,
  Cylinder,
  FlipHorizontal2,
  Grid2x2,
  Magnet,
  Maximize2,
  MinusSquare,
  Move,
  MousePointer2,
  Plus,
  Redo2,
  RotateCw,
  Ruler,
  Scissors,
  Sparkles,
  SquaresIntersect,
  Type,
  Undo2,
  Wrench,
} from 'lucide-react';
import { HollowCubeIcon } from './HollowCubeIcon';
import {
  ActiveTool,
  BooleanOp,
  PrimitiveKind,
  ToolbarVisibility,
  TransformMode,
  Units,
} from '../types/model';

interface QuickToolbarProps {
  visibility: ToolbarVisibility;
  activeTool: ActiveTool;
  booleanOp: BooleanOp;
  transformMode: TransformMode;
  snapEnabled: boolean;
  gridStepMm: number;
  units: Units;
  canUndo: boolean;
  canRedo: boolean;
  hasSelection: boolean;
  selectionCount: number;
  onAction: (action: string, payload?: unknown) => void;
}

const EXTRA_PRIMITIVES: Array<{ kind: PrimitiveKind; label: string }> = [
  { kind: 'torus', label: 'Torus' },
  { kind: 'prism', label: 'Hex Prism' },
  { kind: 'pyramid', label: 'Pyramid' },
  { kind: 'wedge', label: 'Wedge' },
  { kind: 'tube', label: 'Hollow Tube' },
  { kind: 'capsule', label: 'Capsule' },
  { kind: 'gear', label: 'Spur Gear' },
];

export const QuickToolbar: React.FC<QuickToolbarProps> = ({
  visibility,
  activeTool,
  booleanOp,
  transformMode,
  snapEnabled,
  gridStepMm,
  units,
  canUndo,
  canRedo,
  hasSelection,
  selectionCount,
  onAction,
}) => {
  const [morePrimsOpen, setMorePrimsOpen] = useState(false);

  const startPrimitiveDrag = (e: React.DragEvent, kind: PrimitiveKind) => {
    e.dataTransfer.setData('application/x-easy3d-primitive', kind);
    e.dataTransfer.effectAllowed = 'copy';
  };

  const ToolBtn: React.FC<{
    icon: React.ReactNode;
    label?: string;
    title: string;
    active?: boolean;
    disabled?: boolean;
    draggablePrimitive?: PrimitiveKind;
    onClick: () => void;
  }> = ({ icon, label, title, active, disabled, draggablePrimitive, onClick }) => (
    <button
      type="button"
      title={title}
      disabled={disabled}
      draggable={Boolean(draggablePrimitive)}
      onDragStart={draggablePrimitive ? (e) => startPrimitiveDrag(e, draggablePrimitive) : undefined}
      onClick={onClick}
      className="h-8 px-2 flex items-center gap-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
      style={{
        backgroundColor: active ? 'var(--e3d-accent)' : 'transparent',
        color: active ? 'var(--e3d-accent-fg)' : 'var(--e3d-text)',
      }}
      onMouseEnter={(e) => {
        if (!active && !disabled) e.currentTarget.style.backgroundColor = 'var(--e3d-surface-hover)';
      }}
      onMouseLeave={(e) => {
        if (!active) e.currentTarget.style.backgroundColor = 'transparent';
      }}
    >
      {icon}
      {label && <span className="hidden xl:inline">{label}</span>}
    </button>
  );

  const Sep = () => (
    <div className="h-5 w-px mx-1 shrink-0" style={{ backgroundColor: 'var(--e3d-border)' }} />
  );

  const anyVisible = Object.values(visibility).some(Boolean);
  if (!anyVisible) return null;

  return (
    <div
      className="h-11 px-2.5 flex items-center gap-0.5 border-b overflow-x-auto shrink-0 relative z-20"
      style={{
        backgroundColor: 'var(--e3d-surface-2)',
        borderColor: 'var(--e3d-border)',
      }}
    >
      {/* Undo / Redo always accessible */}
      <ToolBtn
        icon={<Undo2 className="w-3.5 h-3.5" />}
        title="Undo (Ctrl+Z)"
        disabled={!canUndo}
        onClick={() => onAction('edit:undo')}
      />
      <ToolBtn
        icon={<Redo2 className="w-3.5 h-3.5" />}
        title="Redo (Ctrl+Y)"
        disabled={!canRedo}
        onClick={() => onAction('edit:redo')}
      />

      {/* Transform, Direct Push/Pull & Snap */}
      {visibility.transform && (
        <>
          <Sep />
          <ToolBtn
            icon={<MousePointer2 className="w-3.5 h-3.5" />}
            label="Direct"
            title="Direct Select, Drag on Bed, Face Push/Pull & Corner Volume Resize (Q)"
            active={activeTool === 'select' && transformMode === 'direct'}
            onClick={() => onAction('transform:mode', 'direct')}
          />
          <ToolBtn
            icon={<Move className="w-3.5 h-3.5" />}
            label="Move"
            title="3-Axis Move Gizmo (W)"
            active={activeTool === 'select' && transformMode === 'translate'}
            onClick={() => onAction('transform:mode', 'translate')}
          />
          <ToolBtn
            icon={<RotateCw className="w-3.5 h-3.5" />}
            label="Rotate"
            title="Rotate Gizmo (E)"
            active={activeTool === 'select' && transformMode === 'rotate'}
            onClick={() => onAction('transform:mode', 'rotate')}
          />
          <ToolBtn
            icon={<Maximize2 className="w-3.5 h-3.5" />}
            label="Resize"
            title="Resize & Manual Dimensions (R)"
            active={activeTool === 'select' && transformMode === 'scale'}
            onClick={() => onAction('transform:mode', 'scale')}
          />
          <ToolBtn
            icon={<Magnet className="w-3.5 h-3.5" />}
            title={snapEnabled ? 'Grid Snap Enabled' : 'Enable Grid Snap'}
            active={snapEnabled}
            onClick={() => onAction('snap:toggle')}
          />
          <select
            aria-label="Grid Snap Increment"
            value={gridStepMm}
            onChange={(e) => onAction('snap:step', Number(e.target.value))}
            className="h-7 px-1.5 text-[11px] font-mono rounded border outline-none cursor-pointer shrink-0"
            style={{
              backgroundColor: 'var(--e3d-surface)',
              borderColor: 'var(--e3d-border)',
              color: 'var(--e3d-text)',
            }}
            title="Grid Snap Step"
          >
            {units === 'mm' ? (
              <>
                <option value={0.5}>0.5 mm</option>
                <option value={1}>1 mm</option>
                <option value={2}>2 mm</option>
                <option value={5}>5 mm</option>
                <option value={10}>10 mm</option>
              </>
            ) : (
              <>
                <option value={1.5875}>1/16 in</option>
                <option value={3.175}>1/8 in</option>
                <option value={6.35}>1/4 in</option>
                <option value={12.7}>1/2 in</option>
                <option value={25.4}>1 in</option>
              </>
            )}
          </select>
        </>
      )}

      {/* Primitives (Click or Drag & Drop onto Build Plate!) */}
      {visibility.primitives && (
        <>
          <Sep />
          <ToolBtn
            icon={<Box className="w-3.5 h-3.5" />}
            title="Add Cube (click or drag onto build plate)"
            draggablePrimitive="cube"
            onClick={() => onAction('add:primitive', 'cube')}
          />
          <ToolBtn
            icon={<Circle className="w-3.5 h-3.5" />}
            title="Add Sphere (click or drag onto build plate)"
            draggablePrimitive="sphere"
            onClick={() => onAction('add:primitive', 'sphere')}
          />
          <ToolBtn
            icon={<Cylinder className="w-3.5 h-3.5" />}
            title="Add Cylinder (click or drag onto build plate)"
            draggablePrimitive="cylinder"
            onClick={() => onAction('add:primitive', 'cylinder')}
          />
          <ToolBtn
            icon={<Cone className="w-3.5 h-3.5" />}
            title="Add Cone (click or drag onto build plate)"
            draggablePrimitive="cone"
            onClick={() => onAction('add:primitive', 'cone')}
          />
          <div className="relative">
            <ToolBtn
              icon={<Plus className="w-3.5 h-3.5" />}
              label="Shapes"
              title="More Primitives (click or drag onto build plate)"
              active={morePrimsOpen}
              onClick={() => setMorePrimsOpen((v) => !v)}
            />
            {morePrimsOpen && (
              <div
                className="fixed mt-1 w-44 rounded-lg border p-1 shadow-xl z-50"
                style={{
                  backgroundColor: 'var(--e3d-surface)',
                  borderColor: 'var(--e3d-border)',
                }}
                onMouseLeave={() => setMorePrimsOpen(false)}
              >
                {EXTRA_PRIMITIVES.map((item) => (
                  <button
                    key={item.kind}
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      startPrimitiveDrag(e, item.kind);
                      setMorePrimsOpen(false);
                    }}
                    onClick={() => {
                      setMorePrimsOpen(false);
                      onAction('add:primitive', item.kind);
                    }}
                    className="w-full text-left px-2.5 py-1.5 text-xs rounded transition-colors cursor-grab active:cursor-grabbing"
                    style={{ color: 'var(--e3d-text)' }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--e3d-surface-hover)')}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* Combine & Carve (Subtract Holes, Combine Solids, Intersect) */}
      {visibility.booleans && (
        <>
          <Sep />
          <ToolBtn
            icon={<MinusSquare className="w-3.5 h-3.5" />}
            label="Subtract"
            title="Subtract / Cut Hole — sink one shape into another to carve peg holes, pockets, or channels"
            active={activeTool === 'boolean' && booleanOp === 'subtract'}
            onClick={() => onAction('boolean:open', 'subtract')}
          />
          <ToolBtn
            icon={<Combine className="w-3.5 h-3.5" />}
            label="Combine"
            title="Combine / Fuse — join overlapping shapes into one solid printable part"
            active={activeTool === 'boolean' && booleanOp === 'union'}
            onClick={() => onAction('boolean:open', 'union')}
          />
          <ToolBtn
            icon={<SquaresIntersect className="w-3.5 h-3.5" />}
            label="Intersect"
            title="Intersect — keep only the shared overlapping area of two shapes"
            active={activeTool === 'boolean' && booleanOp === 'intersect'}
            onClick={() => onAction('boolean:open', 'intersect')}
          />
        </>
      )}

      {/* Core 3D Modeling Modifiers */}
      {visibility.modify && (
        <>
          <Sep />
          <ToolBtn
            icon={<Scissors className="w-3.5 h-3.5" />}
            label="Split"
            title="Split / Cut with Plane"
            active={activeTool === 'split'}
            disabled={!hasSelection && activeTool !== 'split'}
            onClick={() => onAction('tool:set', activeTool === 'split' ? 'select' : 'split')}
          />
          <ToolBtn
            icon={<HollowCubeIcon className="w-3.5 h-3.5" />}
            label="Hollow"
            title="Shell / Hollow & Resin Drain Holes"
            active={activeTool === 'hollow'}
            disabled={!hasSelection && activeTool !== 'hollow'}
            onClick={() => onAction('tool:set', activeTool === 'hollow' ? 'select' : 'hollow')}
          />
          <ToolBtn
            icon={<Type className="w-3.5 h-3.5" />}
            label="Emboss"
            title="Emboss / Deboss Text or Stamp"
            active={activeTool === 'emboss'}
            onClick={() => onAction('tool:set', activeTool === 'emboss' ? 'select' : 'emboss')}
          />
          <ToolBtn
            icon={<Sparkles className="w-3.5 h-3.5" />}
            label="Fillet"
            title="Detail Editing: Fillet, Chamfer, Smooth, Simplify"
            active={activeTool === 'detail'}
            disabled={!hasSelection && activeTool !== 'detail'}
            onClick={() => onAction('tool:set', activeTool === 'detail' ? 'select' : 'detail')}
          />
        </>
      )}

      {/* Arrange */}
      {visibility.arrange && (
        <>
          <Sep />
          <ToolBtn
            icon={<ArrowDownToLine className="w-3.5 h-3.5" />}
            label="Settle"
            title="Lay Flat on Build Plate (Settle)"
            disabled={!hasSelection}
            onClick={() => onAction('arrange:settle')}
          />
          <ToolBtn
            icon={<FlipHorizontal2 className="w-3.5 h-3.5" />}
            title="Mirror & Align Tools"
            active={activeTool === 'align'}
            disabled={!hasSelection && activeTool !== 'align'}
            onClick={() => onAction('tool:set', activeTool === 'align' ? 'select' : 'align')}
          />
          <ToolBtn
            icon={<AlignCenterHorizontal className="w-3.5 h-3.5" />}
            title="Align Parts / Grid"
            active={activeTool === 'align'}
            disabled={!hasSelection && activeTool !== 'align'}
            onClick={() => onAction('tool:set', activeTool === 'align' ? 'select' : 'align')}
          />
        </>
      )}

      {/* Inspect & Repair */}
      {visibility.inspect && (
        <>
          <Sep />
          <ToolBtn
            icon={<Ruler className="w-3.5 h-3.5" />}
            label="Measure"
            title="Measure Point-to-Point, Edge, or Face Area"
            active={activeTool === 'measure'}
            onClick={() => onAction('tool:set', activeTool === 'measure' ? 'select' : 'measure')}
          />
          <ToolBtn
            icon={<Wrench className="w-3.5 h-3.5" />}
            label="Repair"
            title="Mesh Diagnostics & Auto-Repair for 3D Printing"
            active={activeTool === 'repair'}
            disabled={!hasSelection && activeTool !== 'repair'}
            onClick={() => onAction('tool:set', activeTool === 'repair' ? 'select' : 'repair')}
          />
          <ToolBtn
            icon={<Grid2x2 className="w-3.5 h-3.5" />}
            title="Toggle Build Plate Grid"
            onClick={() => onAction('plate:toggle-grid')}
          />
        </>
      )}
    </div>
  );
};

