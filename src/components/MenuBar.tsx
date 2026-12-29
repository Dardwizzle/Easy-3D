import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  Copy,
  Download,
  FileText,
  FolderOpen,
  Heart,
  Minus,
  Moon,
  Palette,
  Save,
  Settings,
  SlidersHorizontal,
  Square,
  Sun,
  X,
  Undo2,
  Redo2,
} from 'lucide-react';
import {
  ActiveTool,
  BuildPlateConfig,
  CameraPreset,
  DetailOp,
  PrimitiveKind,
  ShadingMode,
  TransformMode,
  Units,
  ProjectSnapshot,
} from '../types/model';

interface MenuBarProps {
  recentProjects: ProjectSnapshot[];
  latestAutosave: ProjectSnapshot | null;
  projectName: string;
  hasUnsavedChanges?: boolean;
  onRenameProject: (name: string) => void;
  units: Units;
  onChangeUnits: (u: Units) => void;
  themeMode: 'dark' | 'light';
  onToggleThemeMode: () => void;
  canUndo: boolean;
  canRedo: boolean;
  hasSelection: boolean;
  selectionCount: number;
  hasClipboard: boolean;
  hasGroupedSelection: boolean;
  shadingMode: ShadingMode;
  isOrthographic: boolean;
  buildPlate: BuildPlateConfig;
  leftSidebarOpen: boolean;
  rightSidebarOpen: boolean;
  lastSavedText: string;
  isMaximized: boolean;
  onMinimizeWindow: () => void;
  onToggleMaximizeWindow: () => void;
  onCloseWindow: () => void;
  onAction: (action: string, payload?: unknown) => void;
}

type MenuId = 'file' | 'edit' | 'functions' | 'view' | 'customize' | 'help' | 'export' | null;

const PRIMITIVE_ITEMS: Array<{ kind: PrimitiveKind; label: string }> = [
  { kind: 'cube', label: 'Cube' },
  { kind: 'sphere', label: 'Sphere' },
  { kind: 'cylinder', label: 'Cylinder' },
  { kind: 'cone', label: 'Cone' },
  { kind: 'torus', label: 'Torus' },
  { kind: 'prism', label: 'Hexagonal Prism' },
  { kind: 'pyramid', label: 'Pyramid' },
  { kind: 'wedge', label: 'Wedge' },
  { kind: 'tube', label: 'Hollow Tube' },
  { kind: 'capsule', label: 'Capsule' },
  { kind: 'gear', label: 'Spur Gear' },
];

export const MenuBar: React.FC<MenuBarProps> = ({
  recentProjects,
  latestAutosave,
  projectName,
  hasUnsavedChanges = false,
  onRenameProject,
  units,
  onChangeUnits,
  themeMode,
  onToggleThemeMode,
  canUndo,
  canRedo,
  hasSelection,
  selectionCount,
  hasClipboard,
  hasGroupedSelection,
  shadingMode,
  isOrthographic,
  buildPlate,
  leftSidebarOpen,
  rightSidebarOpen,
  lastSavedText,
  isMaximized,
  onMinimizeWindow,
  onToggleMaximizeWindow,
  onCloseWindow,
  onAction,
}) => {
  const [openMenu, setOpenMenu] = useState<MenuId>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState(projectName);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDraftTitle(projectName);
  }, [projectName]);

  useEffect(() => {
    if (!openMenu) return;
    const onDown = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [openMenu]);

  const run = (action: string, payload?: unknown) => {
    setOpenMenu(null);
    onAction(action, payload);
  };

  const MenuItem: React.FC<{
    label: string;
    shortcut?: string;
    disabled?: boolean;
    checked?: boolean;
    onClick: () => void;
  }> = ({ label, shortcut, disabled, checked, onClick }) => (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="w-full flex items-center justify-between gap-6 px-3 py-1.5 text-left text-xs rounded transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
      style={{
        color: 'var(--e3d-text)',
      }}
      onMouseEnter={(e) => {
        if (!disabled) e.currentTarget.style.backgroundColor = 'var(--e3d-surface-hover)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.backgroundColor = 'transparent';
      }}
    >
      <span className="flex items-center gap-2 whitespace-nowrap">
        <span className="w-3 inline-block text-center" style={{ color: 'var(--e3d-accent)' }}>
          {checked ? '✓' : ''}
        </span>
        {label}
      </span>
      {shortcut && (
        <span className="text-[11px] font-mono shrink-0" style={{ color: 'var(--e3d-text-muted)' }}>
          {shortcut}
        </span>
      )}
    </button>
  );

  const MenuDivider = () => (
    <div className="my-1 h-px" style={{ backgroundColor: 'var(--e3d-border)' }} />
  );

  const MenuSectionLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <div
      className="px-3 pt-1.5 pb-0.5 text-[10px] font-semibold tracking-wide"
      style={{ color: 'var(--e3d-text-muted)' }}
    >
      {children}
    </div>
  );

  const topMenus: Array<{ id: Exclude<MenuId, null | 'export'>; label: string }> = [
    { id: 'file', label: 'File' },
    { id: 'edit', label: 'Edit' },
    { id: 'functions', label: '3D Functions' },
    { id: 'view', label: 'View' },
    { id: 'customize', label: 'Customize' },
    { id: 'help', label: 'Help' },
  ];

  return (
    <header
      ref={barRef}
      className="easy-menu min-h-11 pl-3 pr-2 pt-2 flex flex-wrap items-center justify-between gap-x-3 border-b shrink-0 relative z-30"
      style={{
        backgroundColor: 'var(--e3d-surface)',
        borderColor: 'var(--e3d-border)',
      }}
    >
      {/* Left: Brand Icon + Title + Classic Windows Menu Bar */}
      <div className="flex items-center gap-3 shrink-0">
        <div className="flex items-center gap-2 shrink-0 pr-1">
          <img
            src="/assets/aistudio/easy_3d_app_icon_1796963928611_c31caefd.jpg"
            alt="Easy 3D Studio application icon"
            referrerPolicy="no-referrer"
            className="w-6 h-6 rounded-md object-cover border"
            style={{ borderColor: 'var(--e3d-border)' }}
          />
          <span
            className="text-sm font-bold tracking-tight whitespace-nowrap"
            style={{ color: 'var(--e3d-text)' }}
          >
            Easy <span style={{ color: "var(--e3d-accent)" }}>3D</span> Studio
          </span>
        </div>

        <nav className="flex items-center gap-0.5" aria-label="Main application menu">
          {topMenus.map((m) => {
            const isOpen = openMenu === m.id;
            return (
              <div key={m.id} className="relative z-10">
                <button
                  type="button"
                  onClick={() => setOpenMenu(isOpen ? null : m.id)}
                  onMouseEnter={() => {
                    if (openMenu !== null) setOpenMenu(m.id);
                  }}
                  className="px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  style={{
                    backgroundColor: isOpen ? 'var(--e3d-surface-hover)' : 'transparent',
                    color: isOpen ? 'var(--e3d-accent)' : 'var(--e3d-text)',
                  }}
                >
                  {m.label}
                </button>

                {/* FILE MENU */}
                {isOpen && m.id === 'file' && (
                  <div
                    className="absolute left-0 top-full mt-1 w-80 max-h-[calc(100vh-110px)] overflow-y-auto rounded-lg border p-1.5 shadow-xl z-50"
                    style={{
                      backgroundColor: 'var(--e3d-surface)',
                      borderColor: 'var(--e3d-border)',
                    }}
                  >
                    <MenuItem label="New Project" shortcut="Ctrl+N" onClick={() => run('file:new')} />
                    <MenuItem label="Open Project (.e3d)..." shortcut="Ctrl+O" onClick={() => run('file:open')} />
                    <details className="recent-projects">
                      <summary className="px-3 py-1.5 text-xs cursor-pointer">Open Recent</summary>
                      <div className="max-h-64 overflow-y-auto pl-2">
                        <MenuSectionLabel>Latest autosave</MenuSectionLabel>
                        <MenuItem
                          label={latestAutosave ? `${latestAutosave.projectName} — ${new Date(latestAutosave.savedAt).toLocaleString()}` : 'No autosave available'}
                          disabled={!latestAutosave}
                          onClick={() => run('file:recent', { snapshot: latestAutosave, autosave: true })}
                        />
                        <MenuDivider />
                        <MenuSectionLabel>Recent projects · up to 10 local copies</MenuSectionLabel>
                        {recentProjects.length === 0 && <MenuItem label="No recent projects yet" disabled onClick={() => {}} />}
                        {recentProjects.map(project => (
                          <MenuItem key={project.projectName} label={project.projectName}
                            shortcut={new Date(project.savedAt).toLocaleDateString()}
                            onClick={() => run('file:recent', { snapshot: project, autosave: false })} />
                        ))}
                      </div>
                    </details>
                    <MenuItem label="Close" shortcut="Ctrl+W" onClick={() => run('file:close')} />
                    <MenuDivider />
                    <MenuItem label="Save Project" shortcut="Ctrl+S" onClick={() => run('file:save')} />
                    <MenuItem label="Save Project As..." shortcut="Ctrl+Shift+S" onClick={() => run('file:save-as')} />
                    <MenuDivider />
                    <MenuSectionLabel>Import 3D Model</MenuSectionLabel>
                    <MenuItem label="Import STL / OBJ / 3MF..." shortcut="Ctrl+I" onClick={() => run('file:import')} />
                    <MenuDivider />
                    <MenuSectionLabel>Export for 3D Printing</MenuSectionLabel>
                    <MenuItem label="Export as STL (Binary)" shortcut="Ctrl+E" onClick={() => run('file:export-stl')} />
                    <MenuItem label="Export as 3MF (Slicer Multi-Part)" onClick={() => run('file:export-3mf')} />
                    <MenuItem label="Export as OBJ" onClick={() => run('file:export-obj')} />
                    <MenuDivider />
                    <MenuItem label="Exit" shortcut="Alt+F4" onClick={() => run('file:exit')} />
                  </div>
                )}

                {/* EDIT MENU */}
                {isOpen && m.id === 'edit' && (
                  <div
                    className="absolute left-0 top-full mt-1 w-56 rounded-lg border p-1.5 shadow-xl z-50"
                    style={{
                      backgroundColor: 'var(--e3d-surface)',
                      borderColor: 'var(--e3d-border)',
                    }}
                  >
                    <MenuItem label="Undo" shortcut="Ctrl+Z" disabled={!canUndo} onClick={() => run('edit:undo')} />
                    <MenuItem label="Redo" shortcut="Ctrl+Y" disabled={!canRedo} onClick={() => run('edit:redo')} />
                    <MenuDivider />
                    <MenuItem label="Copy" shortcut="Ctrl+C" disabled={!hasSelection} onClick={() => run('edit:copy')} />
                    <MenuItem label="Paste" shortcut="Ctrl+V" disabled={!hasClipboard} onClick={() => run('edit:paste')} />
                    <MenuItem label="Duplicate" shortcut="Ctrl+D" disabled={!hasSelection} onClick={() => run('edit:duplicate')} />
                    <MenuItem label="Delete Selected" shortcut="Del" disabled={!hasSelection} onClick={() => run('edit:delete')} />
                    <MenuDivider />
                    <MenuItem label="Select All" shortcut="Ctrl+A" onClick={() => run('edit:select-all')} />
                    <MenuItem label="Group Parts" shortcut="Ctrl+G" disabled={selectionCount < 2} onClick={() => run('edit:group')} />
                    <MenuItem label="Ungroup Parts" shortcut="Ctrl+Shift+G" disabled={!hasGroupedSelection} onClick={() => run('edit:ungroup')} />
                    <MenuDivider />
                    <MenuItem label="Hide / Show Selected" shortcut="H" disabled={!hasSelection} onClick={() => run('edit:toggle-hide')} />
                    <MenuItem label="Show All Parts" onClick={() => run('edit:show-all')} />
                    <MenuDivider />
                    <MenuItem label="Connect AI Agent (MCP)..." onClick={() => run('ui:open-settings', 'mcp')} />
                    <MenuItem label="Settings..." shortcut="Ctrl+," onClick={() => run('ui:open-settings')} />
                  </div>
                )}

                {/* 3D FUNCTIONS MENU (Logically grouped multi-column studio menu!) */}
                {isOpen && m.id === 'functions' && (
                  <div
                    className="absolute left-0 top-full mt-1 w-[560px] max-w-[92vw] rounded-lg border p-2.5 shadow-xl z-50 grid grid-cols-2 gap-3"
                    style={{
                      backgroundColor: 'var(--e3d-surface)',
                      borderColor: 'var(--e3d-border)',
                    }}
                  >
                    <div>
                      <MenuSectionLabel>Insert Primitives</MenuSectionLabel>
                      <div className="grid grid-cols-2 gap-0.5 mb-2">
                        {PRIMITIVE_ITEMS.map((item) => (
                          <button
                            key={item.kind}
                            type="button"
                            onClick={() => run('add:primitive', item.kind)}
                            className="px-2.5 py-1.5 text-left text-xs rounded transition-colors cursor-pointer whitespace-nowrap"
                            style={{ color: 'var(--e3d-text)' }}
                            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--e3d-surface-hover)')}
                            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                      <MenuDivider />
                      <MenuSectionLabel>Transform & Dimensions</MenuSectionLabel>
                      <MenuItem label="Direct Push / Pull & Volume" shortcut="Q" onClick={() => run('transform:mode', 'direct' as TransformMode)} />
                      <MenuItem label="Resize / Dimensions (L × W × H)..." shortcut="R" onClick={() => run('transform:mode', 'scale' as TransformMode)} />
                      <MenuItem label="Move / Position (X, Y, Z)..." shortcut="W" onClick={() => run('transform:mode', 'translate' as TransformMode)} />
                      <MenuItem label="Rotate (Pitch, Yaw, Roll)..." shortcut="E" onClick={() => run('transform:mode', 'rotate' as TransformMode)} />
                      <MenuDivider />
                      <MenuSectionLabel>Text & Surface Stamps</MenuSectionLabel>
                      <MenuItem label="Emboss / Deboss & 3D Text..." onClick={() => run('tool:set', 'emboss' as ActiveTool)} />
                    </div>

                    <div className="border-l pl-3" style={{ borderColor: 'var(--e3d-border)' }}>
                      <MenuSectionLabel>Combine &amp; Carve Shapes</MenuSectionLabel>
                      <MenuItem
                        label="Subtract (Cut Hole / Carve)..."
                        onClick={() => run('boolean:open', 'subtract')}
                      />
                      <MenuItem
                        label="Combine (Fuse into One Solid)..."
                        onClick={() => run('boolean:open', 'union')}
                      />
                      <MenuItem
                        label="Intersect (Keep Overlap Only)..."
                        onClick={() => run('boolean:open', 'intersect')}
                      />
                      <MenuItem
                        label="Merge Selected into One Mesh"
                        disabled={selectionCount < 2}
                        onClick={() => run('csg:merge')}
                      />

                      <MenuDivider />
                      <MenuSectionLabel>Modify & Detail</MenuSectionLabel>
                      <MenuItem label="Split / Cut with Plane..." disabled={!hasSelection} onClick={() => run('tool:set', 'split' as ActiveTool)} />
                      <MenuItem label="Shell / Hollow (Resin Prep)..." disabled={!hasSelection} onClick={() => run('tool:set', 'hollow' as ActiveTool)} />
                      <MenuItem label="Fillet Edges..." disabled={!hasSelection} onClick={() => run('detail:open', 'fillet' as DetailOp)} />
                      <MenuItem label="Chamfer Edges..." disabled={!hasSelection} onClick={() => run('detail:open', 'chamfer' as DetailOp)} />
                      <MenuItem label="Smooth Mesh..." disabled={!hasSelection} onClick={() => run('detail:open', 'smooth' as DetailOp)} />
                      <MenuItem label="Simplify Mesh..." disabled={!hasSelection} onClick={() => run('detail:open', 'simplify' as DetailOp)} />

                      <MenuDivider />
                      <MenuSectionLabel>Arrange & Inspect</MenuSectionLabel>
                      <MenuItem label="Lay on Ground (Drop to Bed)" disabled={!hasSelection} onClick={() => run('arrange:drop')} />
                      <MenuItem label="Settle Flat (Auto-Orient)" disabled={!hasSelection} onClick={() => run('arrange:settle')} />
                      <MenuItem label="Mirror & Align Parts..." disabled={!hasSelection} onClick={() => run('tool:set', 'align' as ActiveTool)} />
                      <MenuItem label="Measure Edge / Face / Distance" onClick={() => run('tool:set', 'measure' as ActiveTool)} />
                      <MenuItem label="Mesh Diagnostics & Auto-Repair..." disabled={!hasSelection} onClick={() => run('tool:set', 'repair' as ActiveTool)} />
                    </div>
                  </div>
                )}

                {/* VIEW MENU */}
                {isOpen && m.id === 'view' && (
                  <div
                    className="absolute left-0 top-full mt-1 w-80 max-h-[calc(100vh-110px)] overflow-y-auto rounded-lg border p-1.5 shadow-xl z-50"
                    style={{
                      backgroundColor: 'var(--e3d-surface)',
                      borderColor: 'var(--e3d-border)',
                    }}
                  >
                    <MenuSectionLabel>Camera Angles</MenuSectionLabel>
                    <MenuItem label="Isometric Home" shortcut="0" onClick={() => run('view:camera', 'iso' as CameraPreset)} />
                    <MenuItem label="Frame Selected / Fit" shortcut="F" onClick={() => run('view:camera', 'fit' as CameraPreset)} />
                    <MenuItem label="Top View" shortcut="7" onClick={() => run('view:camera', 'top' as CameraPreset)} />
                    <MenuItem label="Front View" shortcut="1" onClick={() => run('view:camera', 'front' as CameraPreset)} />
                    <MenuItem label="Right View" shortcut="3" onClick={() => run('view:camera', 'right' as CameraPreset)} />
                    <MenuItem label="Orthographic Projection" checked={isOrthographic} onClick={() => run('view:toggle-ortho')} />
                    <MenuDivider />
                    <MenuSectionLabel>Shading</MenuSectionLabel>
                    <MenuItem label="Solid Shaded" checked={shadingMode === 'solid'} onClick={() => run('view:shading', 'solid')} />
                    <MenuItem label="Solid + Crisp Edges" checked={shadingMode === 'solid-edges'} onClick={() => run('view:shading', 'solid-edges')} />
                    <MenuItem label="Wireframe" checked={shadingMode === 'wireframe'} onClick={() => run('view:shading', 'wireframe')} />
                    <MenuItem label="X-Ray (Inspect Hollow)" checked={shadingMode === 'xray'} onClick={() => run('view:shading', 'xray')} />
                    <MenuDivider />
                    <MenuSectionLabel>Workspace</MenuSectionLabel>
                    <MenuItem label="Show Print Bed" checked={buildPlate.showPlate} onClick={() => run('plate:toggle-plate')} />
                    <MenuItem label="Show Print Volume Cage" checked={buildPlate.showVolumeBox} onClick={() => run('plate:toggle-volume')} />
                    <MenuItem label="Show Bed Grid" checked={buildPlate.showGrid} onClick={() => run('plate:toggle-grid')} />
                    <MenuItem label="Parts Outliner Panel" checked={leftSidebarOpen} onClick={() => run('ui:toggle-left')} />
                    <MenuItem label="Inspector Panel" checked={rightSidebarOpen} onClick={() => run('ui:toggle-right')} />
                  </div>
                )}

                {/* CUSTOMIZE MENU */}
                {isOpen && m.id === 'customize' && (
                  <div
                    className="absolute left-0 top-full mt-1 w-80 max-h-[calc(100vh-110px)] overflow-y-auto rounded-lg border p-1.5 shadow-xl z-50"
                    style={{
                      backgroundColor: 'var(--e3d-surface)',
                      borderColor: 'var(--e3d-border)',
                    }}
                  >
                    <MenuItem label="Theme & Color Editor..." onClick={() => run('ui:open-theme')} />
                    <MenuItem label="Customize Toolbars..." onClick={() => run('ui:open-toolbars')} />
                    <MenuDivider />
                    <MenuItem
                      label={themeMode === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                      onClick={() => {
                        setOpenMenu(null);
                        onToggleThemeMode();
                      }}
                    />
                    <MenuItem label="Units: Millimeters (mm)" checked={units === 'mm'} onClick={() => { setOpenMenu(null); onChangeUnits('mm'); }} />
                    <MenuItem label="Units: Inches (in)" checked={units === 'in'} onClick={() => { setOpenMenu(null); onChangeUnits('in'); }} />
                  </div>
                )}

                {/* HELP MENU */}
                {isOpen && m.id === 'help' && (
                  <div
                    className="absolute left-0 top-full mt-1 w-64 rounded-lg border p-1.5 shadow-xl z-50"
                    style={{
                      backgroundColor: 'var(--e3d-surface)',
                      borderColor: 'var(--e3d-border)',
                    }}
                  >
                    <MenuSectionLabel>Support Guides</MenuSectionLabel>
                    <button
                      type="button"
                      onClick={() => run('help:open-guide', 'user-guide')}
                      className="w-full flex items-center justify-between gap-4 px-3 py-1.5 text-left text-xs rounded transition-colors cursor-pointer"
                      style={{ color: 'var(--e3d-text)' }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--e3d-surface-hover)')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      <span className="flex items-center gap-2 whitespace-nowrap">
                        <BookOpen className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--e3d-accent)' }} />
                        Easy 3D Studio
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => run('help:open-guide', 'mcp-guide')}
                      className="w-full flex items-center justify-between gap-4 px-3 py-1.5 text-left text-xs rounded transition-colors cursor-pointer"
                      style={{ color: 'var(--e3d-text)' }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--e3d-surface-hover)')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      <span className="flex items-center gap-2 whitespace-nowrap">
                        <FileText className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--e3d-accent)' }} />
                        MCP Agent Setup Guide
                      </span>
                    </button>
                    <MenuDivider />
                    <MenuSectionLabel>Quick Access</MenuSectionLabel>
                    <MenuItem label="Keyboard Shortcuts..." onClick={() => run('ui:open-settings', 'shortcuts')} />
                    <MenuItem label="MCP Agent Bridge Setup..." onClick={() => run('ui:open-settings', 'mcp')} />
                    <MenuDivider />
                    <button
                      type="button"
                      onClick={() => run('help:donate')}
                      className="w-full flex items-center justify-between gap-4 px-3 py-1.5 text-left text-xs rounded transition-colors cursor-pointer"
                      style={{ color: 'var(--e3d-text)' }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--e3d-surface-hover)')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      <span className="flex items-center gap-2 whitespace-nowrap">
                        <Heart className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--e3d-accent)' }} />
                        Donate via PayPal...
                      </span>
                    </button>
                    <MenuItem label="About Easy 3D Studio..." onClick={() => run('help:open-about')} />
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      </div>

      {/* Project status stays beside the history controls. */}
      <div className="project-title flex items-center gap-3 min-w-0">
        <div className="flex items-center gap-1 shrink-0" aria-label="History controls">
          <button type="button" title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={() => run('edit:undo')}
            className="flex items-center gap-1 px-2 py-1 text-xs rounded border disabled:opacity-35 cursor-pointer"
            style={{ borderColor: 'var(--e3d-border)' }}><Undo2 className="w-3.5 h-3.5" />Undo</button>
          <button type="button" title="Redo (Ctrl+Y)" disabled={!canRedo} onClick={() => run('edit:redo')}
            className="flex items-center gap-1 px-2 py-1 text-xs rounded border disabled:opacity-35 cursor-pointer"
            style={{ borderColor: 'var(--e3d-border)' }}><Redo2 className="w-3.5 h-3.5" />Redo</button>
        </div>
        {editingTitle ? (
          <input
            type="text"
            value={draftTitle}
            autoFocus
            onChange={(e) => setDraftTitle(e.target.value)}
            onBlur={() => {
              setEditingTitle(false);
              onRenameProject(draftTitle.trim() || 'Untitled Model');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                setEditingTitle(false);
                onRenameProject(draftTitle.trim() || 'Untitled Model');
              } else if (e.key === 'Escape') {
                setDraftTitle(projectName);
                setEditingTitle(false);
              }
            }}
            className="px-2 py-0.5 text-xs font-medium rounded border outline-none min-w-0 w-44"
            style={{
              backgroundColor: 'var(--e3d-surface-2)',
              borderColor: 'var(--e3d-accent)',
              color: 'var(--e3d-text)',
            }}
          />
        ) : (
          <button
            type="button"
            onClick={() => setEditingTitle(true)}
            className="min-w-0 text-xs font-medium truncate max-w-[220px] px-2 py-1 rounded hover:opacity-80 cursor-pointer flex items-center gap-1"
            style={{ color: 'var(--e3d-text)' }}
            title={
              hasUnsavedChanges
                ? 'Unsaved changes — click to rename or press Ctrl+S to save'
                : `Click to rename project: ${projectName}`
            }
          >
            <span className="truncate">{projectName}</span>
            {hasUnsavedChanges && (
              <span
                className="font-bold shrink-0"
                style={{ color: 'var(--e3d-accent)' }}
                aria-label="Unsaved changes"
              >
                *
              </span>
            )}
          </button>
        )}
        <span role="status" className="save-time text-xs shrink-0 whitespace-nowrap" style={{ color: 'var(--e3d-text-muted)' }}>
          {lastSavedText}
        </span>
      </div>

      {/* Right: Units Segmented Switch, Quick Theme, Save & Export */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div
          className="hidden sm:flex items-center p-0.5 rounded-md border text-[11px] font-medium"
          style={{
            backgroundColor: 'var(--e3d-surface-2)',
            borderColor: 'var(--e3d-border)',
          }}
        >
          <button
            type="button"
            onClick={() => onChangeUnits('mm')}
            className="px-2 py-0.5 rounded transition-colors cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: units === 'mm' ? 'var(--e3d-accent)' : 'transparent',
              color: units === 'mm' ? 'var(--e3d-accent-fg)' : 'var(--e3d-text-muted)',
            }}
          >
            mm
          </button>
          <button
            type="button"
            onClick={() => onChangeUnits('in')}
            className="px-2 py-0.5 rounded transition-colors cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: units === 'in' ? 'var(--e3d-accent)' : 'transparent',
              color: units === 'in' ? 'var(--e3d-accent-fg)' : 'var(--e3d-text-muted)',
            }}
          >
            in
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleThemeMode}
          className="p-1.5 rounded-md transition-colors cursor-pointer"
          style={{ color: 'var(--e3d-text-muted)' }}
          title={themeMode === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        >
          {themeMode === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          onClick={() => onAction('ui:open-theme')}
          className="p-1.5 rounded-md transition-colors cursor-pointer"
          style={{ color: 'var(--e3d-text-muted)' }}
          title="Theme & Color Editor"
        >
          <Palette className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => onAction('ui:open-toolbars')}
          className="p-1.5 rounded-md transition-colors cursor-pointer"
          style={{ color: 'var(--e3d-text-muted)' }}
          title="Customize Toolbars"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => onAction('ui:open-settings')}
          className="p-1.5 rounded-md transition-colors cursor-pointer"
          style={{ color: 'var(--e3d-text-muted)' }}
          title="Settings (Ctrl+,)"
        >
          <Settings className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => onAction('file:import')}
          className="hidden xl:flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          style={{
            backgroundColor: 'var(--e3d-surface-2)',
            borderColor: 'var(--e3d-border)',
            color: 'var(--e3d-text)',
          }}
          title="Import STL, OBJ, 3MF or Project"
        >
          <FolderOpen className="w-3.5 h-3.5" />
          Import
        </button>

        <button
          type="button"
          onClick={() => onAction('file:save')}
          className="hidden lg:flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          style={{
            backgroundColor: 'var(--e3d-surface-2)',
            borderColor: 'var(--e3d-border)',
            color: 'var(--e3d-text)',
          }}
          title="Save Project (Ctrl+S)"
        >
          <Save className="w-3.5 h-3.5" />
          Save
        </button>

        {/* Split Export Button (1-click STL + dropdown for 3MF / OBJ / Project) */}
        <div className="relative flex items-stretch shrink-0">
          <button
            type="button"
            onClick={() => run('file:export-stl')}
            className="flex items-center gap-1.5 pl-3 pr-2.5 py-1.5 text-xs font-semibold rounded-l-md transition-opacity hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
            style={{
              backgroundColor: 'var(--e3d-accent)',
              color: 'var(--e3d-accent-fg)',
            }}
            title="Export STL for 3D Printing (Ctrl+E)"
          >
            <Download className="w-3.5 h-3.5" />
            Export STL
          </button>
          <button
            type="button"
            aria-label="More export formats"
            aria-expanded={openMenu === 'export'}
            onClick={() => setOpenMenu(openMenu === 'export' ? null : 'export')}
            className="px-1.5 py-1.5 rounded-r-md border-l transition-opacity hover:opacity-90 cursor-pointer flex items-center justify-center"
            style={{
              backgroundColor: 'var(--e3d-accent)',
              color: 'var(--e3d-accent-fg)',
              borderColor: 'rgba(255,255,255,0.22)',
            }}
            title="Choose Export Format (STL, 3MF, OBJ)"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>

          {openMenu === 'export' && (
            <div
              className="absolute right-0 top-full mt-1 w-80 max-h-[calc(100vh-110px)] overflow-y-auto rounded-lg border p-1.5 shadow-xl z-50"
              style={{
                backgroundColor: 'var(--e3d-surface)',
                borderColor: 'var(--e3d-border)',
              }}
            >
              <MenuSectionLabel>Export for 3D Printing</MenuSectionLabel>
              <MenuItem label="Export as STL (Binary)" shortcut="Ctrl+E" onClick={() => run('file:export-stl')} />
              <MenuItem label="Export as 3MF (Color + Units)" onClick={() => run('file:export-3mf')} />
              <MenuItem label="Export as OBJ Mesh" onClick={() => run('file:export-obj')} />
              <MenuDivider />
              <MenuItem label="Save Project (.e3d)" shortcut="Ctrl+S" onClick={() => run('file:save')} />
            </div>
          )}
        </div>

        {/* Standard Windows Title-Bar Controls: Minimize, Maximize / Restore, Close */}
        <div
          className="flex items-stretch h-11 ml-1 border-l shrink-0"
          style={{ borderColor: 'var(--e3d-border)' }}
          aria-label="Window controls"
        >
          <button
            type="button"
            onClick={onMinimizeWindow}
            className="w-10 h-full flex items-center justify-center transition-colors cursor-pointer"
            style={{ color: 'var(--e3d-text)' }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--e3d-surface-hover)')}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
            title="Minimize"
            aria-label="Minimize window"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggleMaximizeWindow}
            className="w-10 h-full flex items-center justify-center transition-colors cursor-pointer"
            style={{ color: 'var(--e3d-text)' }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--e3d-surface-hover)')}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
            title={isMaximized ? 'Restore Down' : 'Maximize'}
            aria-label={isMaximized ? 'Restore window' : 'Maximize window'}
          >
            {isMaximized ? <Copy className="w-3 h-3" /> : <Square className="w-3 h-3" />}
          </button>
          <button
            type="button"
            onClick={onCloseWindow}
            className="w-10 h-full flex items-center justify-center transition-colors cursor-pointer hover:bg-red-600 hover:text-white"
            style={{ color: 'var(--e3d-text)' }}
            title="Close (Ctrl+W)"
            aria-label="Close window"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
};
