import React, { useEffect, useRef, useState } from 'react';
import { Magnet, Redo2, Undo2 } from 'lucide-react';
import { HollowCubeIcon } from './HollowCubeIcon';
import {
  BuildGrid3DIcon,
  Combine3DIcon,
  Cone3DIcon,
  Cube3DIcon,
  Cylinder3DIcon,
  DirectEditIcon,
  Emboss3DIcon,
  Fillet3DIcon,
  Intersect3DIcon,
  Measure3DIcon,
  MirrorAlign3DIcon,
  MoreShapes3DIcon,
  Move3DIcon,
  Repair3DIcon,
  Resize3DIcon,
  Rotate3DIcon,
  Settle3DIcon,
  Sphere3DIcon,
  Split3DIcon,
  Subtract3DIcon,
} from './BuilderIcons';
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
  { kind: 'torus', label: 'Torus (Ring)' },
  { kind: 'prism', label: 'Hex Prism' },
  { kind: 'pyramid', label: 'Pyramid' },
  { kind: 'wedge', label: 'Wedge / Ramp' },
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
  onAction,
}) => {
  const [morePrimsOpen, setMorePrimsOpen] = useState(false);
  const [moreMenuPos, setMoreMenuPos] = useState<{ left: number; top: number } | null>(null);
  const moreBtnRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!morePrimsOpen) return;
    const onDown = (e: MouseEvent) => {
      if (moreBtnRef.current && !moreBtnRef.current.contains(e.target as Node)) {
        setMorePrimsOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMorePrimsOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [morePrimsOpen]);

  const startPrimitiveDrag = (e: React.DragEvent, kind: PrimitiveKind) => {
    e.dataTransfer.setData('application/x-easy3d-primitive', kind);
    e.dataTransfer.effectAllowed = 'copy';
  };

  /**
   * 3D-Builder-inspired tactile 3D button tile: refined raised keycap surface with
   * top highlight, grounded bottom bevel, physical press feedback, large 22px isometric
   * icon, and an always-visible plain-English label.
   */
  const ToolTile: React.FC<{
    icon: React.ReactNode;
    label: string;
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
      className={`h-[48px] min-w-[46px] px-1.5 flex flex-col items-center justify-center gap-0.5 rounded-lg border transition-[transform,background-color,box-shadow] duration-150 whitespace-nowrap shrink-0 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer select-none ${
        active
          ? 'translate-y-[1px]'
          : disabled
          ? ''
          : 'hover:-translate-y-[1px] active:translate-y-[1px]'
      }`}
      style={{
        backgroundColor: active ? 'var(--e3d-accent)' : 'var(--e3d-surface)',
        borderColor: active ? 'var(--e3d-accent)' : 'var(--e3d-border)',
        color: active ? 'var(--e3d-accent-fg)' : 'var(--e3d-text)',
        boxShadow: disabled
          ? 'none'
          : active
          ? 'inset 0 2px 4px rgba(0,0,0,0.28), 0 0 0 1px var(--e3d-accent)'
          : 'inset 0 1px 0 rgba(255,255,255,0.12), 0 2px 0 rgba(0,0,0,0.26), 0 3px 5px rgba(0,0,0,0.14)',
      }}
      onMouseEnter={(e) => {
        if (!active && !disabled) {
          e.currentTarget.style.backgroundColor = 'var(--e3d-surface-hover)';
          e.currentTarget.style.boxShadow =
            'inset 0 1px 0 rgba(255,255,255,0.16), 0 3px 0 rgba(0,0,0,0.28), 0 5px 8px rgba(0,0,0,0.18)';
        }
      }}
      onMouseLeave={(e) => {
        if (!active && !disabled) {
          e.currentTarget.style.backgroundColor = 'var(--e3d-surface)';
          e.currentTarget.style.boxShadow =
            'inset 0 1px 0 rgba(255,255,255,0.12), 0 2px 0 rgba(0,0,0,0.26), 0 3px 5px rgba(0,0,0,0.14)';
        }
      }}
    >
      <span className="flex items-center justify-center leading-none">{icon}</span>
      <span
        className="text-[10px] leading-tight tracking-tight"
        style={{
          fontWeight: active ? 700 : 500,
          color: active ? 'var(--e3d-accent-fg)' : 'var(--e3d-text-muted)',
        }}
      >
        {label}
      </span>
    </button>
  );

  const Sep = () => (
    <div className="h-9 w-px mx-1.5 shrink-0" style={{ backgroundColor: 'var(--e3d-border)' }} />
  );

  const anyVisible = Object.values(visibility).some(Boolean);
  if (!anyVisible) return null;

  return (
    <div
      className="h-[62px] px-2.5 flex items-center gap-1 border-b overflow-x-auto shrink-0 relative z-20"
      style={{
        backgroundColor: 'var(--e3d-surface-2)',
        borderColor: 'var(--e3d-border)',
      }}
    >
      {/* Compact Stacked Tactile Undo / Redo */}
      <div className="flex flex-col gap-1 shrink-0">
        <button
          type="button"
          title="Undo (Ctrl+Z)"
          disabled={!canUndo}
          onClick={() => onAction('edit:undo')}
          className="h-[22px] px-2 flex items-center gap-1 rounded border text-[10px] font-medium transition-[transform,background-color] duration-150 whitespace-nowrap disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer active:translate-y-[1px]"
          style={{
            backgroundColor: 'var(--e3d-surface)',
            borderColor: 'var(--e3d-border)',
            color: 'var(--e3d-text)',
            boxShadow: canUndo ? 'inset 0 1px 0 rgba(255,255,255,0.1), 0 1.5px 0 rgba(0,0,0,0.24)' : 'none',
          }}
          onMouseEnter={(e) => {
            if (canUndo) e.currentTarget.style.backgroundColor = 'var(--e3d-surface-hover)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = 'var(--e3d-surface)';
          }}
        >
          <Undo2 className="w-3 h-3 shrink-0" />
          <span>Undo</span>
        </button>
        <button
          type="button"
          title="Redo (Ctrl+Y)"
          disabled={!canRedo}
          onClick={() => onAction('edit:redo')}
          className="h-[22px] px-2 flex items-center gap-1 rounded border text-[10px] font-medium transition-[transform,background-color] duration-150 whitespace-nowrap disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer active:translate-y-[1px]"
          style={{
            backgroundColor: 'var(--e3d-surface)',
            borderColor: 'var(--e3d-border)',
            color: 'var(--e3d-text)',
            boxShadow: canRedo ? 'inset 0 1px 0 rgba(255,255,255,0.1), 0 1.5px 0 rgba(0,0,0,0.24)' : 'none',
          }}
          onMouseEnter={(e) => {
            if (canRedo) e.currentTarget.style.backgroundColor = 'var(--e3d-surface-hover)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = 'var(--e3d-surface)';
          }}
        >
          <Redo2 className="w-3 h-3 shrink-0" />
          <span>Redo</span>
        </button>
      </div>

      {/* Transform, Direct Push/Pull & Snap */}
      {visibility.transform && (
        <>
          <Sep />
          <ToolTile
            icon={<DirectEditIcon />}
            label="Direct"
            title="Direct Edit — drag parts on bed, pull colored face pads, or resize corners (Q)"
            active={activeTool === 'select' && transformMode === 'direct'}
            onClick={() => onAction('transform:mode', 'direct')}
          />
          <ToolTile
            icon={<Move3DIcon />}
            label="Move"
            title="Move along X / Y / Z arrows (W)"
            active={activeTool === 'select' && transformMode === 'translate'}
            onClick={() => onAction('transform:mode', 'translate')}
          />
          <ToolTile
            icon={<Rotate3DIcon />}
            label="Rotate"
            title="Rotate part around X / Y / Z rings (E)"
            active={activeTool === 'select' && transformMode === 'rotate'}
            onClick={() => onAction('transform:mode', 'rotate')}
          />
          <ToolTile
            icon={<Resize3DIcon />}
            label="Resize"
            title="Resize & Type Exact Dimensions (R)"
            active={activeTool === 'select' && transformMode === 'scale'}
            onClick={() => onAction('transform:mode', 'scale')}
          />

          {/* Compact Stacked Snap Toggle + Increment Selector */}
          <div className="flex flex-col gap-1 ml-0.5 shrink-0">
            <button
              type="button"
              title={snapEnabled ? 'Grid Snap Enabled (click to disable)' : 'Enable Grid Snap'}
              onClick={() => onAction('snap:toggle')}
              className="h-[22px] px-2 flex items-center justify-center gap-1 rounded text-[10px] font-semibold transition-colors whitespace-nowrap cursor-pointer border"
              style={{
                backgroundColor: snapEnabled ? 'var(--e3d-accent)' : 'var(--e3d-surface)',
                borderColor: snapEnabled ? 'var(--e3d-accent)' : 'var(--e3d-border)',
                color: snapEnabled ? 'var(--e3d-accent-fg)' : 'var(--e3d-text-muted)',
              }}
            >
              <Magnet className="w-3 h-3 shrink-0" />
              <span>Snap</span>
            </button>
            <select
              aria-label="Grid Snap Increment"
              value={gridStepMm}
              onChange={(e) => onAction('snap:step', Number(e.target.value))}
              className="h-[21px] px-1 text-[10px] font-mono tabular-nums rounded border outline-none cursor-pointer shrink-0"
              style={{
                backgroundColor: 'var(--e3d-surface)',
                borderColor: 'var(--e3d-border)',
                color: 'var(--e3d-text)',
              }}
              title="Grid Snap Step Size"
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
          </div>
        </>
      )}

      {/* Insert Primitives (Click or Drag & Drop onto Build Plate!) */}
      {visibility.primitives && (
        <>
          <Sep />
          <ToolTile
            icon={<Cube3DIcon />}
            label="Cube"
            title="Add Cube (click or drag onto build plate)"
            draggablePrimitive="cube"
            onClick={() => onAction('add:primitive', 'cube')}
          />
          <ToolTile
            icon={<Sphere3DIcon />}
            label="Sphere"
            title="Add Sphere (click or drag onto build plate)"
            draggablePrimitive="sphere"
            onClick={() => onAction('add:primitive', 'sphere')}
          />
          <ToolTile
            icon={<Cylinder3DIcon />}
            label="Cylinder"
            title="Add Cylinder (click or drag onto build plate)"
            draggablePrimitive="cylinder"
            onClick={() => onAction('add:primitive', 'cylinder')}
          />
          <ToolTile
            icon={<Cone3DIcon />}
            label="Cone"
            title="Add Cone (click or drag onto build plate)"
            draggablePrimitive="cone"
            onClick={() => onAction('add:primitive', 'cone')}
          />
          <div ref={moreBtnRef} className="relative shrink-0">
            <ToolTile
              icon={<MoreShapes3DIcon />}
              label="More"
              title="More 3D Shapes — Torus, Prism, Pyramid, Wedge, Tube, Capsule, Gear"
              active={morePrimsOpen}
              onClick={() => {
                if (!morePrimsOpen && moreBtnRef.current) {
                  const r = moreBtnRef.current.getBoundingClientRect();
                  setMoreMenuPos({ left: r.left, top: r.bottom + 4 });
                }
                setMorePrimsOpen((v) => !v);
              }}
            />
            {morePrimsOpen && moreMenuPos && (
              <div
                className="fixed w-44 rounded-lg border p-1 shadow-xl z-50"
                style={{
                  left: `${moreMenuPos.left}px`,
                  top: `${moreMenuPos.top}px`,
                  backgroundColor: 'var(--e3d-surface)',
                  borderColor: 'var(--e3d-border)',
                }}
              >
                <div
                  className="px-2.5 py-1 text-[10px] font-medium"
                  style={{ color: 'var(--e3d-text-muted)' }}
                >
                  Click or drag to build plate
                </div>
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
          <ToolTile
            icon={<Subtract3DIcon />}
            label="Subtract"
            title="Subtract / Cut Hole — sink one shape into another to carve peg holes, pockets, or channels"
            active={activeTool === 'boolean' && booleanOp === 'subtract'}
            onClick={() => onAction('boolean:open', 'subtract')}
          />
          <ToolTile
            icon={<Combine3DIcon />}
            label="Combine"
            title="Combine / Merge — fuse overlapping shapes into one solid printable part"
            active={activeTool === 'boolean' && booleanOp === 'union'}
            onClick={() => onAction('boolean:open', 'union')}
          />
          <ToolTile
            icon={<Intersect3DIcon />}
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
          <ToolTile
            icon={<Split3DIcon />}
            label="Split"
            title="Split / Slice model with an adjustable cutting plane"
            active={activeTool === 'split'}
            disabled={!hasSelection && activeTool !== 'split'}
            onClick={() => onAction('tool:set', activeTool === 'split' ? 'select' : 'split')}
          />
          <ToolTile
            icon={<HollowCubeIcon className="w-[22px] h-[22px]" />}
            label="Hollow"
            title="Hollow out part & add optional resin drain holes"
            active={activeTool === 'hollow'}
            disabled={!hasSelection && activeTool !== 'hollow'}
            onClick={() => onAction('tool:set', activeTool === 'hollow' ? 'select' : 'hollow')}
          />
          <ToolTile
            icon={<Emboss3DIcon />}
            label="Emboss"
            title="Emboss, Engrave, or create standalone 3D Text & Stamps"
            active={activeTool === 'emboss'}
            onClick={() => onAction('tool:set', activeTool === 'emboss' ? 'select' : 'emboss')}
          />
          <ToolTile
            icon={<Fillet3DIcon />}
            label="Fillet"
            title="Round or Bevel Edges (Fillet, Chamfer, Smooth, Simplify)"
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
          <ToolTile
            icon={<Settle3DIcon />}
            label="Settle"
            title="Lay Flat on Build Plate (Settle)"
            disabled={!hasSelection}
            onClick={() => onAction('arrange:settle')}
          />
          <ToolTile
            icon={<MirrorAlign3DIcon />}
            label="Mirror"
            title="Mirror & Align Parts"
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
          <ToolTile
            icon={<Measure3DIcon />}
            label="Measure"
            title="Measure Point-to-Point Distance, Edge Length, or Face Area"
            active={activeTool === 'measure'}
            onClick={() => onAction('tool:set', activeTool === 'measure' ? 'select' : 'measure')}
          />
          <ToolTile
            icon={<Repair3DIcon />}
            label="Repair"
            title="Mesh Diagnostics & Auto-Repair for 3D Printing"
            active={activeTool === 'repair'}
            disabled={!hasSelection && activeTool !== 'repair'}
            onClick={() => onAction('tool:set', activeTool === 'repair' ? 'select' : 'repair')}
          />
          <ToolTile
            icon={<BuildGrid3DIcon />}
            label="Grid"
            title="Toggle Build Plate Grid"
            onClick={() => onAction('plate:toggle-grid')}
          />
        </>
      )}
    </div>
  );
};
