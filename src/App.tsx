import { rebuildFeature } from './engine/featureHistory';
import { localResizeFactors } from './engine/dimensionResize';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Box, Eye, Layers, Maximize2, Printer, RotateCcw, X } from 'lucide-react';
import {
  ActiveTool,
  AppSettings,
  BooleanOp,
  BUILD_PLATE_PRESETS,
  BuildPlateConfig,
  CameraPreset,
  CustomPrinterProfile,
  DetailOp,
  DimensionAnchor,
  FaceSide,
  MeasureState,
  PartGroup,
  PrimitiveKind,
  ProjectSnapshot,
  ScenePart,
  SelectableEdge,
  ShadingMode,
  SplitPlaneConfig,
  ThemeConfig,
  ToolbarVisibility,
  TransformMode,
  Units,
} from './types/model';
import {
  alignSelectedParts,
  applyDetailOperation,
  applyEmbossOperation,
  createPrimitivePart,
  dropPartToGround,
  EmbossFace,
  generateId,
  getPartWorldBoundingBox,
  getPartWorldDimensions,
  hollowPartForPrinting,
  mergePartsGeometry,
  mirrorPartGeometry,
  performBooleanOperation,
  repairPartMesh,
  settlePartFlatOnBed,
  splitPartByPlane,
} from './engine/geometryKernel';
import {
  downloadSupportDoc,
  exportPartsTo3MF,
  exportPartsToOBJ,
  exportPartsToSTL,
  exportProjectFile,
  importModelFile,
} from './engine/fileIO';
import {
  DEFAULT_APP_SETTINGS,
  DEFAULT_LIGHT_THEME,
  DEFAULT_THEME,
  loadAppSettings,
  loadAutosaveSnapshot,
  loadRecentProjects,
  rememberRecentProject,
  loadCustomPrinters,
  loadThemeConfig,
  loadToolbarConfig,
  saveAppSettings,
  saveAutosaveSnapshot,
  saveCustomPrinters,
  saveThemeConfig,
  saveToolbarConfig,
} from './engine/storage';
import { MenuBar } from './components/MenuBar';
import { QuickToolbar } from './components/QuickToolbar';
import { OutlinerPanel } from './components/OutlinerPanel';
import { InspectorPanel } from './components/InspectorPanel';
import { Viewport3D } from './components/Viewport3D';
import { ThemeAndCustomizeModal } from './components/ThemeAndCustomizeModal';
import { SettingsModal, SettingsTab } from './components/SettingsModal';
import { HelpGuideModal } from './components/HelpGuideModal';
import { AboutModal, PAYPAL_DONATE_URL } from './components/AboutModal';
import type { HelpGuideId } from './data/helpGuides';
import { StampShapeKind } from './engine/vectorFont';
import { buildMcpSceneSummary, executeMcpCommand } from './engine/mcpBridgeClient';
import type {
  McpCommandRequestMessage,
  McpCommandResponseMessage,
  McpSceneSyncMessage,
} from './types/mcp';

interface HistoryEntry {
  parts: ScenePart[];
  groups: PartGroup[];
  selectedIds: string[];
}

function getContrastingForeground(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#ffffff';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#0f172a' : '#ffffff';
}

function adjustSurfaceShade(hex: string, delta: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const clamp = (n: number) => Math.max(0, Math.min(255, n));
  const r = clamp(parseInt(clean.slice(0, 2), 16) + delta);
  const g = clamp(parseInt(clean.slice(2, 4), 16) + delta);
  const b = clamp(parseInt(clean.slice(4, 6), 16) + delta);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export default function App() {
  // Persisted App Settings (loaded first so startupScene & panel widths apply immediately)
  const [appSettings, setAppSettings] = useState<AppSettings>(() => loadAppSettings());

  // Core Scene State
  const [projectName, setProjectName] = useState('Untitled Model');
  const [parts, setParts] = useState<ScenePart[]>([]);
  const [aiBusy, setAiBusy] = useState(false);
  const aiPending = useRef(0);
  const aiSession = useRef(false);
  const aiUnlockTimer = useRef<number | null>(null);
  useEffect(() => {
    if (!aiBusy) return;
    const block = (event: KeyboardEvent) => { event.preventDefault(); event.stopImmediatePropagation(); };
    window.addEventListener('keydown', block, true);
    window.addEventListener('keyup', block, true);
    return () => {
      window.removeEventListener('keydown', block, true);
      window.removeEventListener('keyup', block, true);
    };
  }, [aiBusy]);
  const [groups, setGroups] = useState<PartGroup[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>(() => []);
  const [selectedEdges, setSelectedEdges] = useState<SelectableEdge[]>([]);
  const [clipboard, setClipboard] = useState<ScenePart[]>([]);

  // Undo / Redo Stacks
  const [past, setPast] = useState<HistoryEntry[]>([]);
  const [future, setFuture] = useState<HistoryEntry[]>([]);

  // Tools & Workspace Settings
  const [activeTool, setActiveTool] = useState<ActiveTool>('select');
  const [transformMode, setTransformMode] = useState<TransformMode>('direct');
  const [dimAnchor, setDimAnchor] = useState<DimensionAnchor>('bottom');
  const [activeDetailOp, setActiveDetailOp] = useState<DetailOp>('fillet');
  const [booleanOp, setBooleanOp] = useState<BooleanOp>('subtract');
  const [booleanBaseId, setBooleanBaseId] = useState<string | null>(null);
  const [booleanCutterId, setBooleanCutterId] = useState<string | null>(null);
  const [shadingMode, setShadingMode] = useState<ShadingMode>('solid-edges');
  const [isOrthographic, setIsOrthographic] = useState(false);
  const [units, setUnits] = useState<Units>('mm');
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [gridStepMm, setGridStepMm] = useState(1);

  const [buildPlate, setBuildPlate] = useState<BuildPlateConfig>({
    ...BUILD_PLATE_PRESETS[2], // Creality Ender-3 220x220x250 default
    useBuildVolume: true,
    showPlate: true,
    showVolumeBox: true,
    showGrid: true,
  });
  const [customPrinters, setCustomPrinters] = useState<CustomPrinterProfile[]>(() =>
    loadCustomPrinters()
  );

  // Active Tool State
  const [splitConfig, setSplitConfig] = useState<SplitPlaneConfig>({
    axis: 'y',
    offsetMm: 0,
    pitchDeg: 0,
    rollDeg: 0,
    keep: 'both',
    separationMm: 4,
  });

  const [measureState, setMeasureState] = useState<MeasureState>({
    mode: 'distance',
    pointA: null,
    pointB: null,
  });

  const [cameraRequest, setCameraRequest] = useState<{ preset: CameraPreset; seq: number } | null>(null);

  // Panels, Window State, Theme & Customization
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [isWindowMinimized, setIsWindowMinimized] = useState(false);
  const [isWindowMaximized, setIsWindowMaximized] = useState(true);
  const [pendingProjectAction, setPendingProjectAction] = useState<'new' | 'open' | 'close' | 'recent' | null>(null);
  const [recentProjects, setRecentProjects] = useState<ProjectSnapshot[]>([]);
  const [latestAutosave, setLatestAutosave] = useState<ProjectSnapshot | null>(null);
  const pendingStoredProject = useRef<{ snapshot: ProjectSnapshot; autosave: boolean } | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [previousExitWasClean] = useState(() => {
    try {
      return localStorage.getItem('easy3d_clean_exit_v1') === 'true';
    } catch {
      return false;
    }
  });
  const [resizingSide, setResizingSide] = useState<'left' | 'right' | null>(null);
  const [theme, setTheme] = useState<ThemeConfig>(() => loadThemeConfig());
  const [toolbarVisibility, setToolbarVisibility] = useState<ToolbarVisibility>(() => loadToolbarConfig());
  const [customizeModal, setCustomizeModal] = useState<'theme' | 'toolbars' | null>(null);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>('general');
  const [helpModalOpen, setHelpModalOpen] = useState(false);
  const [helpInitialGuide, setHelpInitialGuide] = useState<HelpGuideId>('user-guide');
  const [aboutModalOpen, setAboutModalOpen] = useState(false);

  // Autosave, Crash Recovery, Save As Prompt, & Toast Notifications
  const [recoverySnapshot, setRecoverySnapshot] = useState<ProjectSnapshot | null>(null);
  const [lastSavedText, setLastSavedText] = useState('Autosave ready');
  const [toast, setToast] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);
  const [saveAsModalOpen, setSaveAsModalOpen] = useState(false);
  const [saveAsName, setSaveAsName] = useState('');
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const openProjectInputRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number | null>(null);
  const hasModifiedRef = useRef(false);

  const notify = useCallback((text: string, tone: 'info' | 'error' = 'info') => {
    setToast({ text, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3800);
  }, []);

  // ============================================================================
  // Theme Sync to CSS Variables & <html>.dark
  // ============================================================================
  useEffect(() => {
    saveThemeConfig(theme);
    const root = document.documentElement;
    if (theme.mode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }

    const isDark = theme.mode === 'dark';
    root.style.setProperty('--e3d-bg', theme.uiBg);
    root.style.setProperty('--e3d-surface', theme.uiSurface);
    root.style.setProperty('--e3d-surface-2', adjustSurfaceShade(theme.uiSurface, isDark ? 8 : -9));
    root.style.setProperty('--e3d-surface-hover', adjustSurfaceShade(theme.uiSurface, isDark ? 16 : -18));
    root.style.setProperty('--e3d-border', adjustSurfaceShade(theme.uiSurface, isDark ? 24 : -34));
    root.style.setProperty('--e3d-text', isDark ? '#f5f5f5' : '#111827');
    root.style.setProperty('--e3d-text-muted', isDark ? '#b2b2b2' : '#526071');
    root.style.setProperty('--e3d-accent', theme.primaryAccent);
    root.style.setProperty('--e3d-accent-secondary', theme.secondaryAccent);
    root.style.setProperty('--e3d-accent-fg', getContrastingForeground(theme.primaryAccent));
    root.style.setProperty('--e3d-viewport-bg', theme.viewportBg);
  }, [theme]);

  useEffect(() => {
    saveToolbarConfig(toolbarVisibility);
  }, [toolbarVisibility]);

  useEffect(() => {
    saveAppSettings(appSettings);
  }, [appSettings]);

  useEffect(() => {
    saveCustomPrinters(customPrinters);
  }, [customPrinters]);

  const handleSaveCustomPrinter = useCallback(
    (printer: Omit<CustomPrinterProfile, 'presetId'>) => {
      const created: CustomPrinterProfile = {
        ...printer,
        presetId: generateId('printer'),
      };
      setCustomPrinters((prev) => [...prev, created]);
      setBuildPlate((prev) => ({
        ...prev,
        ...created,
        useBuildVolume: true,
      }));
      notify(`Saved printer "${created.name}" (${created.widthMm}×${created.depthMm}×${created.heightMm} mm).`);
    },
    [notify]
  );

  const handleDeleteCustomPrinter = useCallback(
    (presetId: string) => {
      const removed = customPrinters.find((p) => p.presetId === presetId);
      setCustomPrinters((prev) => prev.filter((p) => p.presetId !== presetId));
      setBuildPlate((prev) =>
        prev.presetId === presetId ? { ...prev, ...BUILD_PLATE_PRESETS[2] } : prev
      );
      if (removed) {
        notify(`Removed saved printer "${removed.name}".`);
      }
    },
    [customPrinters, notify]
  );

  // ============================================================================
  // Resizable Left & Right Side Panels Drag Handler
  // ============================================================================
  const startPanelResize = useCallback(
    (side: 'left' | 'right', startClientX: number) => {
      const startWidth = side === 'left' ? appSettings.leftPanelWidth : appSettings.rightPanelWidth;
      setResizingSide(side);

      const onMove = (ev: PointerEvent) => {
        const delta = ev.clientX - startClientX;
        if (side === 'left') {
          const next = Math.max(180, Math.min(460, startWidth + delta));
          setAppSettings((prev) => ({ ...prev, leftPanelWidth: next }));
        } else {
          const next = Math.max(248, Math.min(540, startWidth - delta));
          setAppSettings((prev) => ({ ...prev, rightPanelWidth: next }));
        }
      };

      const onUp = () => {
        setResizingSide(null);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [appSettings.leftPanelWidth, appSettings.rightPanelWidth]
  );

  // Standard Windows Maximize / Restore handler (uses Fullscreen API if permitted, plus windowed frame toggle)
  const handleToggleMaximizeWindow = useCallback(() => {
    setIsWindowMaximized((prev) => {
      const next = !prev;
      try {
        if (next && !document.fullscreenElement && document.documentElement.requestFullscreen) {
          document.documentElement.requestFullscreen().catch(() => {
            // Gracefully stay in full-bleed viewport if iframe blocks browser fullscreen
          });
        } else if (!next && document.fullscreenElement && document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        }
      } catch {
        // Ignore fullscreen API errors inside sandboxed frames
      }
      return next;
    });
  }, []);

  // ============================================================================
  // Crash Recovery Check on Launch + Debounced Autosave
  // ============================================================================
  useEffect(() => {
    let active = true;
    try {
      localStorage.removeItem('easy3d_clean_exit_v1');
    } catch {
      // Storage may be unavailable. Preserve recovery in that case.
    }
    loadRecentProjects().then(projects => { if (active) setRecentProjects(projects); }).catch(() => {});
    loadAutosaveSnapshot().then((snap) => {
      if (active) setLatestAutosave(snap);
      if (active && !previousExitWasClean && snap && Array.isArray(snap.parts) && snap.parts.length > 0) {
        setRecoverySnapshot(snap);
      }
    });
    return () => {
      active = false;
    };
  }, [previousExitWasClean]);

  const buildSnapshot = useCallback(
    (overrideName?: string): ProjectSnapshot => ({
      version: 1,
      projectName: overrideName || projectName,
      savedAt: Date.now(),
      units,
      snapEnabled,
      gridStepMm,
      buildPlate,
      parts,
      groups,
    }),
    [projectName, units, snapEnabled, gridStepMm, buildPlate, parts, groups]
  );

  useEffect(() => {
    if (!hasModifiedRef.current || !appSettings.autosaveEnabled) return;
    const delayMs = Math.max(1500, appSettings.autosaveDelaySec * 1000);
    const timer = window.setTimeout(() => {
      const snap = buildSnapshot();
      saveAutosaveSnapshot(snap).then(saved => {
        if (!saved) {
          setLastSavedText('Autosave failed — use Save Project');
          return;
        }
        setLatestAutosave(snap);
        const t = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        setLastSavedText(`Autosaved ${t}`);
      });
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [parts, groups, projectName, buildPlate, units, buildSnapshot, appSettings.autosaveEnabled, appSettings.autosaveDelaySec]);

  // Warn before accidentally closing or refreshing the browser tab when unsaved changes exist
  useEffect(() => {
    const desktop = (window as Window & {
      easy3dDesktop?: { setUnsavedChanges(dirty: boolean): void };
    }).easy3dDesktop;
    desktop?.setUnsavedChanges(hasUnsavedChanges && parts.length > 0);
    if (!hasUnsavedChanges || parts.length === 0) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasUnsavedChanges, parts.length]);

  // ============================================================================
  // History Helpers (Undo / Redo)
  // ============================================================================
  const pushHistory = useCallback(() => {
    hasModifiedRef.current = true;
    setHasUnsavedChanges(true);
    const limit = Math.max(10, appSettings.undoLimit);
    setPast((prev) => [
      ...prev.slice(-(limit - 1)),
      {
        parts: parts.map((p) => ({
          ...p,
          position: [...p.position] as [number, number, number],
          rotation: [...p.rotation] as [number, number, number],
          scale: [...p.scale] as [number, number, number],
        })),
        groups: groups.map((g) => ({ ...g })),
        selectedIds: [...selectedIds],
      },
    ]);
    setFuture([]);
  }, [parts, groups, selectedIds, appSettings.undoLimit]);

  const handleUndo = useCallback(() => {
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    setFuture((f) => [{ parts, groups, selectedIds }, ...f.slice(0, 39)]);
    setPast((p) => p.slice(0, -1));
    setParts(previous.parts);
    setGroups(previous.groups);
    setSelectedIds(previous.selectedIds);
    hasModifiedRef.current = true;
    setHasUnsavedChanges(true);
  }, [past, parts, groups, selectedIds]);

  const handleRedo = useCallback(() => {
    if (future.length === 0) return;
    const next = future[0];
    setPast((p) => [...p.slice(-39), { parts, groups, selectedIds }]);
    setFuture((f) => f.slice(1));
    setParts(next.parts);
    setGroups(next.groups);
    setSelectedIds(next.selectedIds);
    hasModifiedRef.current = true;
    setHasUnsavedChanges(true);
  }, [future, parts, groups, selectedIds]);

  // ============================================================================
  // Selection, Editing & Part Updates
  // ============================================================================
  const handleSelectPart = useCallback(
    (id: string | null, additive: boolean, clickedFace?: FaceSide) => {
      setSelectedEdges([]);
      if (id === null) {
        setSelectedIds([]);
        return;
      }
      if (clickedFace) {
        setDimAnchor(clickedFace);
        if (!additive) {
          setActiveTool('select');
          setTransformMode('direct');
          setRightOpen(true);
        }
      }
      // If part belongs to a group and not additive, select whole group cleanly!
      const clicked = parts.find((p) => p.id === id);
      if (clicked?.groupId && !additive) {
        const grpMembers = parts.filter((p) => p.groupId === clicked.groupId).map((p) => p.id);
        setSelectedIds(grpMembers);
        return;
      }
      if (additive) {
        setSelectedIds((prev) =>
          prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
        );
      } else {
        setSelectedIds([id]);
      }
    },
    [parts]
  );

  const handleSelectEdge = useCallback(
    (edge: SelectableEdge | null, additive: boolean) => {
      if (!edge) {
        setSelectedEdges([]);
        return;
      }
      setSelectedIds([edge.partId]);
      setSelectedEdges((prev) => {
        if (!additive) {
          // Clicking an already-solely-selected edge keeps it focused cleanly
          return [edge];
        }
        // Keep edge multi-selection scoped to the active part so per-edge beveling stays unambiguous
        const samePart = prev.filter((e) => e.partId === edge.partId);
        const exists = samePart.some((e) => e.id === edge.id);
        return exists ? samePart.filter((e) => e.id !== edge.id) : [...samePart, edge];
      });
    },
    []
  );

  // Automatically clear stale edge selection whenever parts geometry/transforms change
  useEffect(() => {
    setSelectedEdges((prev) => (prev.length > 0 ? [] : prev));
  }, [parts]);

  const handleTransformCommit = useCallback(
    (
      updates: Array<{
        id: string;
        position: [number, number, number];
        rotation: [number, number, number];
        scale: [number, number, number];
      }>
    ) => {
      pushHistory();
      const map = new Map(updates.map((u) => [u.id, u]));
      setParts((prev) =>
        prev.map((p) => {
          const u = map.get(p.id);
          return u ? { ...p, position: u.position, rotation: u.rotation, scale: u.scale } : p;
        })
      );
    },
    [pushHistory]
  );

  const handleUpdatePart = useCallback(
    (id: string, patch: Partial<ScenePart>, recordHistory = true) => {
      if (recordHistory) pushHistory();
      else {
        hasModifiedRef.current = true;
        setHasUnsavedChanges(true);
      }
      setParts((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
    },
    [pushHistory]
  );

  const handleRebuildFeature = useCallback((id: string, index: number, dims: [number,number,number]) => {
    const part=parts.find(p=>p.id===id);
    if(!part || part.locked) return;
    try {
      const rebuilt=rebuildFeature(part,index,dims);
      pushHistory();
      setParts(prev=>prev.map(p=>p.id===id?rebuilt:p));
      notify('Feature rebuilt successfully.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Feature rebuild failed.', 'error');
    }
  },[parts,pushHistory,notify]);

  const handleResizePartDimensions = useCallback(
    (id: string, nextDimsMm: [number, number, number], anchor: DimensionAnchor = 'bottom') => {
      const part = parts.find((p) => p.id === id);
      if (!part) return;
      const curDims = getPartWorldDimensions(part);
      const sx = curDims[0] > 0 ? nextDimsMm[0] / curDims[0] : 1;
      const sy = curDims[1] > 0 ? nextDimsMm[1] / curDims[1] : 1;
      const sz = curDims[2] > 0 ? nextDimsMm[2] / curDims[2] : 1;

      const factors = localResizeFactors(part.rotation, [sx, sy, sz]);
      if (!factors) {
        notify('For angled parts, use uniform scaling or align the part to a 90° axis before resizing individual dimensions.', 'error');
        return;
      }
      const dx = nextDimsMm[0] - curDims[0];
      const dy = nextDimsMm[1] - curDims[1];
      const dz = nextDimsMm[2] - curDims[2];

      pushHistory();
      setParts((prev) =>
        prev.map((p) => {
          if (p.id !== id) return p;
          const pos: [number, number, number] = [...p.position];
          if (anchor === 'left') pos[0] += dx * 0.5;
          else if (anchor === 'right') pos[0] -= dx * 0.5;
          else if (anchor === 'front') pos[2] -= dz * 0.5;
          else if (anchor === 'back') pos[2] += dz * 0.5;
          else if (anchor === 'bottom') pos[1] += dy * 0.5;
          else if (anchor === 'top') pos[1] -= dy * 0.5;

          const updated: ScenePart = {
            ...p,
            position: pos,
            scale: [p.scale[0] * factors[0], p.scale[1] * factors[1], p.scale[2] * factors[2]],
          };
          return anchor === 'bottom' ? dropPartToGround(updated) : updated;
        })
      );
    },
    [parts, pushHistory]
  );

  // ============================================================================
  // File Import Handler (Button or Drag & Drop)
  // ============================================================================
  const rememberProject = useCallback((snapshot: ProjectSnapshot) => {
    void rememberRecentProject(snapshot).then(setRecentProjects).catch(() => {
      notify('Could not update Recent Projects. Save an .e3d file to keep your work.', 'error');
    });
  }, [notify]);

  const handleImportedFiles = useCallback(
    async (files: FileList | File[] | null) => {
      if (!files || files.length === 0) return;
      const file = files[0];
      try {
        const result = await importModelFile(file, parts.length);
        if (result.type === 'project') {
          const snap = result.snapshot;
          pushHistory();
          setProjectName(snap.projectName || 'Loaded Project');
          setParts(snap.parts || []);
          setGroups(snap.groups || []);
          setUnits(snap.units || 'mm');
          if (snap.buildPlate) {
            setBuildPlate({
              ...snap.buildPlate,
              useBuildVolume: snap.buildPlate.useBuildVolume ?? true,
            });
          }
          setSelectedIds(snap.parts[0] ? [snap.parts[0].id] : []);
          setCameraRequest((prev) => ({ preset: 'fit', seq: (prev?.seq ?? 0) + 1 }));
          hasModifiedRef.current = false;
          setHasUnsavedChanges(false);
          setLastSavedText('Loaded project');
          rememberProject(snap);
          notify(`Opened project "${snap.projectName}" (${snap.parts.length} parts).`);
        } else {
          pushHistory();
          setParts((prev) => [...prev, ...result.parts]);
          setSelectedIds(result.parts.map((p) => p.id));
          setCameraRequest((prev) => ({ preset: 'fit', seq: (prev?.seq ?? 0) + 1 }));
          notify(`Imported ${result.parts.length} part${result.parts.length > 1 ? 's' : ''} from ${file.name}.`);
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to import file.', 'error');
      }
    },
    [parts.length, pushHistory, notify, rememberProject]
  );

  const openStoredProject = useCallback(async (stored: { snapshot: ProjectSnapshot; autosave: boolean }) => {
    await handleImportedFiles([new File([JSON.stringify(stored.snapshot)], 'recent.e3d')]);
    if (stored.autosave) {
      hasModifiedRef.current = true;
      setHasUnsavedChanges(true);
      setLastSavedText('Restored autosave — save project to keep a file');
    }
    setRecoverySnapshot(null);
  }, [handleImportedFiles]);

  // ============================================================================
  const openedReview = useRef(false);
  useEffect(() => {
    if (openedReview.current || parts.length || location.search !== '?review=plate') return;
    openedReview.current = true;
    fetch('/Review-Plate.e3d').then(r => {
      if (!r.ok) throw Error('Could not load the review plate');
      return r.blob();
    }).then(b => {
      if (window.confirm('Open the Easy 3D test plate in this review window?')) {
        void handleImportedFiles([new File([b],'Review-Plate.e3d')]);
      }
    }).catch(err => notify(err.message, 'error'));
  }, [handleImportedFiles, parts.length, notify]);

  // 3D Operations (Booleans, Split, Hollow, Extrude, Revolve, Emboss, Detail, Repair)
  // ============================================================================
  const runBoolean = useCallback(
    (op: 'union' | 'subtract' | 'intersect' | 'merge') => {
      const sel = selectedIds
        .map((id) => parts.find((p) => p.id === id))
        .filter((p): p is ScenePart => Boolean(p));
      if (sel.length < 2) {
        notify('Select at least 2 parts first (Shift+Click to multi-select).', 'error');
        return;
      }
      try {
        const combined = op === 'merge' ? mergePartsGeometry(sel) : performBooleanOperation(sel, op);
        pushHistory();
        const removeSet = new Set(sel.map((p) => p.id));
        setParts((prev) => [...prev.filter((p) => !removeSet.has(p.id)), combined]);
        setSelectedIds([combined.id]);
        notify(
          op === 'merge'
            ? `Merged ${sel.length} parts into "${combined.name}".`
            : `Completed Boolean ${op} on ${sel.length} parts.`
        );
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Boolean operation failed.', 'error');
      }
    },
    [selectedIds, parts, pushHistory, notify]
  );

  const runBooleanTargeted = useCallback(
    (op: BooleanOp, baseId: string, cutterId: string, keepCutter: boolean) => {
      const basePart = parts.find((p) => p.id === baseId);
      const cutterPart = parts.find((p) => p.id === cutterId);
      if (!basePart || !cutterPart || baseId === cutterId) {
        notify('Choose two different parts to combine or subtract.', 'error');
        return;
      }
      try {
        const result = performBooleanOperation([basePart, cutterPart], op);
        pushHistory();
        const removeIds = new Set<string>([basePart.id]);
        if (!keepCutter || op !== 'subtract') {
          removeIds.add(cutterPart.id);
        }
        setParts((prev) => [...prev.filter((p) => !removeIds.has(p.id)), result]);
        setSelectedIds([result.id]);
        if (keepCutter && op === 'subtract') {
          setBooleanBaseId(result.id);
          setBooleanCutterId(cutterPart.id);
          notify(`Carved "${cutterPart.name}" out of "${basePart.name}" (kept cutter for reuse).`);
        } else {
          setActiveTool('select');
          setBooleanBaseId(null);
          setBooleanCutterId(null);
          notify(
            op === 'subtract'
              ? `Subtracted "${cutterPart.name}" from "${basePart.name}".`
              : op === 'union'
              ? `Combined "${basePart.name}" and "${cutterPart.name}" into one solid.`
              : `Kept shared overlap of "${basePart.name}" and "${cutterPart.name}".`
          );
        }
      } catch (err) {
        notify(
          err instanceof Error
            ? err.message
            : 'Operation failed. Make sure the two shapes overlap.',
          'error'
        );
      }
    },
    [parts, pushHistory, notify]
  );

  const runSplit = useCallback(() => {
    const target = parts.find((p) => p.id === selectedIds[0]);
    if (!target) return;
    try {
      const pieces = splitPartByPlane(target, splitConfig);
      pushHistory();
      setParts((prev) => [...prev.filter((p) => p.id !== target.id), ...pieces]);
      setSelectedIds(pieces.map((p) => p.id));
      setActiveTool('select');
      notify(`Split "${target.name}" into ${pieces.length} piece${pieces.length > 1 ? 's' : ''}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Split failed.', 'error');
    }
  }, [parts, selectedIds, splitConfig, pushHistory, notify]);

  const runHollow = useCallback(
    (opts: {
      wallThicknessMm: number;
      addDrainHoles: boolean;
      drainHoleDiameterMm: number;
      drainHoleCount: 1 | 2;
    }) => {
      const target = parts.find((p) => p.id === selectedIds[0]);
      if (!target) return;
      try {
        const hollowed = hollowPartForPrinting(target, opts);
        pushHistory();
        setParts((prev) => prev.map((p) => (p.id === target.id ? hollowed : p)));
        setSelectedIds([hollowed.id]);
        notify(
          `Hollowed "${target.name}" with ${opts.wallThicknessMm.toFixed(1)}mm walls${
            opts.addDrainHoles ? ` and ${opts.drainHoleCount} drain hole${opts.drainHoleCount > 1 ? 's' : ''}` : ''
          }.`
        );
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Hollowing failed.', 'error');
      }
    },
    [parts, selectedIds, pushHistory, notify]
  );

  const handleDropPrimitive = useCallback(
    (kind: PrimitiveKind, worldXZ: [number, number]) => {
      const created = createPrimitivePart(kind, parts.length, [worldXZ[0], 0, worldXZ[1]]);
      pushHistory();
      setParts((prev) => [...prev, created]);
      setSelectedIds([created.id]);
      setActiveTool('select');
      setTransformMode('direct');
      notify(`Placed ${created.name} on build plate.`);
    },
    [parts.length, pushHistory, notify]
  );

  const runEmboss = useCallback(
    (opts: {
      mode: 'emboss' | 'deboss' | 'standalone';
      kind: 'text' | 'stamp';
      text: string;
      stampShape: StampShapeKind;
      face: EmbossFace;
      sizeMm: number;
      depthMm: number;
      bevelMm: number;
    }) => {
      const target = parts.find((p) => p.id === selectedIds[0]) ?? null;
      try {
        const result = applyEmbossOperation({
          ...opts,
          targetPart: target,
          existingCount: parts.length,
          existingParts: parts,
        });
        pushHistory();
        if (opts.mode === 'standalone' || !target) {
          setParts((prev) => [...prev, result]);
        } else {
          setParts((prev) => prev.map((p) => (p.id === target.id ? result : p)));
        }
        setSelectedIds([result.id]);
        setSelectedEdges([]);
        setActiveTool('select');
        notify(
          opts.mode === 'standalone'
            ? `Created standalone ${opts.kind === 'text' ? '3D Text' : '3D Stamp'} "${result.name}" on the build plate.`
            : `Applied ${opts.mode === 'emboss' ? 'emboss' : 'engrave'} cleanly.`
        );
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Emboss failed.', 'error');
      }
    },
    [parts, selectedIds, pushHistory, notify]
  );

  const runDetail = useCallback(
    (op: 'fillet' | 'chamfer' | 'smooth' | 'simplify', strength: number) => {
      const target = parts.find((p) => p.id === selectedIds[0]);
      if (!target) return;
      try {
        const targetEdges =
          op === 'fillet' || op === 'chamfer'
            ? selectedEdges.filter((e) => e.partId === target.id)
            : [];
        const updated = applyDetailOperation(
          target,
          op,
          strength,
          targetEdges.length > 0 ? targetEdges : undefined
        );
        pushHistory();
        setParts((prev) => prev.map((p) => (p.id === target.id ? updated : p)));
        setSelectedIds([updated.id]);
        setSelectedEdges([]);
        setActiveTool('select');
        notify(
          targetEdges.length > 0
            ? `Applied ${op} to ${targetEdges.length} selected edge${targetEdges.length === 1 ? '' : 's'} on "${target.name}".`
            : `Applied ${op} to "${target.name}".`
        );
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Detail edit failed.', 'error');
      }
    },
    [parts, selectedIds, selectedEdges, pushHistory, notify]
  );

  const runMirror = useCallback(
    (axis: 'x' | 'y' | 'z') => {
      if (selectedIds.length === 0) return;
      pushHistory();
      setParts((prev) =>
        prev.map((p) => (selectedIds.includes(p.id) ? mirrorPartGeometry(p, axis) : p))
      );
      notify(`Mirrored selection across ${axis.toUpperCase()} axis.`);
    },
    [selectedIds, pushHistory, notify]
  );

  const runAlign = useCallback(
    (axis: 'x' | 'y' | 'z', mode: 'min' | 'center' | 'max' | 'bed-center' | 'distribute') => {
      const sel = parts.filter((p) => selectedIds.includes(p.id));
      if (sel.length === 0) return;
      const updates = alignSelectedParts(sel, axis, mode);
      pushHistory();
      setParts((prev) =>
        prev.map((p) => {
          const nextPos = updates.get(p.id);
          return nextPos ? { ...p, position: nextPos } : p;
        })
      );
      notify(`Aligned ${sel.length} part${sel.length > 1 ? 's' : ''} on ${axis.toUpperCase()}.`);
    },
    [parts, selectedIds, pushHistory, notify]
  );

  const runRepair = useCallback(() => {
    const target = parts.find((p) => p.id === selectedIds[0]);
    if (!target) return;
    try {
      const { part: repaired, summary } = repairPartMesh(target);
      pushHistory();
      setParts((prev) => prev.map((p) => (p.id === target.id ? repaired : p)));
      notify(summary);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Mesh repair failed.', 'error');
    }
  }, [parts, selectedIds, pushHistory, notify]);

  // ============================================================================
  // Unified Action Dispatcher (Menus, Toolbar, Shortcuts)
  // ============================================================================
  const handleAction = useCallback(
    (action: string, payload?: unknown) => {
      switch (action) {
        // FILE
        case 'file:exit': {
          const desktop = (window as Window & { easy3dDesktop?: { exit(): void } }).easy3dDesktop;
          if (desktop) desktop.exit();
          else window.close();
          break;
        }
        case 'file:recent': {
          const stored = payload as { snapshot: ProjectSnapshot; autosave: boolean };
          if (hasUnsavedChanges && parts.length > 0) {
            pendingStoredProject.current = stored;
            setPendingProjectAction('recent');
          } else {
            void openStoredProject(stored);
          }
          break;
        }
        case 'file:new':
          if (hasUnsavedChanges && parts.length > 0) {
            setPendingProjectAction('new');
          } else {
            hasModifiedRef.current = false;
            setHasUnsavedChanges(false);
            setProjectName('Untitled Model');
            setParts([]);
            setGroups([]);
            setSelectedIds([]);
            setActiveTool('select');
            setLastSavedText('Autosave ready');
            notify('Started a new empty project.');
          }
          break;
        case 'file:close':
          if (parts.length > 0 && hasUnsavedChanges) {
            setPendingProjectAction('close');
          } else {
            hasModifiedRef.current = false;
            setHasUnsavedChanges(false);
            setProjectName('Untitled Model');
            setParts([]);
            setGroups([]);
            setSelectedIds([]);
            setActiveTool('select');

            setLastSavedText('Autosave ready');
            notify('Closed current project.');
          }
          break;
        case 'file:open':
          if (hasUnsavedChanges && parts.length > 0) {
            setPendingProjectAction('open');
          } else {
            openProjectInputRef.current?.click();
          }
          break;
        case 'file:import':
          fileInputRef.current?.click();
          break;
        case 'file:save': {
          const snap = buildSnapshot();
          exportProjectFile(snap);
          rememberProject(snap);
          void saveAutosaveSnapshot(snap).then(saved => { if (saved) setLatestAutosave(snap); });
          setHasUnsavedChanges(false);
          setLastSavedText('Saved project');
          notify(`Saved "${projectName}.e3d".`);
          break;
        }
        case 'file:save-as':
          setSaveAsName(projectName);
          setSaveAsModalOpen(true);
          break;
        case 'file:export-stl':
          try {
            exportPartsToSTL(parts, projectName, true);
            notify(`Exported "${projectName}.stl" (3D-printer Z-up binary STL).`);
          } catch (e) {
            notify(e instanceof Error ? e.message : 'STL export failed.', 'error');
          }
          break;
        case 'file:export-obj':
          try {
            exportPartsToOBJ(parts, projectName);
            notify(`Exported "${projectName}.obj".`);
          } catch (e) {
            notify(e instanceof Error ? e.message : 'OBJ export failed.', 'error');
          }
          break;
        case 'file:export-3mf':
          exportPartsTo3MF(parts, projectName)
            .then(() => notify(`Exported "${projectName}.3mf" (multi-part slicer package).`))
            .catch((e) => notify(e instanceof Error ? e.message : '3MF export failed.', 'error'));
          break;

        // EDIT
        case 'edit:undo':
          handleUndo();
          break;
        case 'edit:redo':
          handleRedo();
          break;
        case 'edit:copy': {
          const sel = parts.filter((p) => selectedIds.includes(p.id));
          if (sel.length > 0) {
            setClipboard(sel.map((p) => ({ ...p, position: [...p.position], rotation: [...p.rotation], scale: [...p.scale] })));
            notify(`Copied ${sel.length} part${sel.length > 1 ? 's' : ''}.`);
          }
          break;
        }
        case 'edit:paste':
          if (clipboard.length > 0) {
            pushHistory();
            const pasted = clipboard.map((p) => ({
              ...p,
              id: generateId('paste'),
              name: `${p.name} Copy`,
              groupId: null,
              position: [p.position[0] + 12, p.position[1], p.position[2] + 12] as [number, number, number],
            }));
            setParts((prev) => [...prev, ...pasted]);
            setSelectedIds(pasted.map((p) => p.id));
            notify(`Pasted ${pasted.length} part${pasted.length > 1 ? 's' : ''}.`);
          }
          break;
        case 'edit:duplicate': {
          const sel = parts.filter((p) => selectedIds.includes(p.id));
          if (sel.length > 0) {
            pushHistory();
            const dupes = sel.map((p) => ({
              ...p,
              id: generateId('dup'),
              name: `${p.name} Copy`,
              groupId: null,
              position: [p.position[0] + 12, p.position[1], p.position[2] + 12] as [number, number, number],
            }));
            setParts((prev) => [...prev, ...dupes]);
            setSelectedIds(dupes.map((p) => p.id));
            notify(`Duplicated ${dupes.length} part${dupes.length > 1 ? 's' : ''}.`);
          }
          break;
        }
        case 'edit:delete':
          if (selectedIds.length > 0) {
            pushHistory();
            const delSet = new Set(selectedIds);
            setParts((prev) => prev.filter((p) => !delSet.has(p.id)));
            setSelectedIds([]);
          }
          break;
        case 'edit:select-all':
          setSelectedIds(parts.filter((p) => p.visible).map((p) => p.id));
          break;
        case 'edit:group':
          if (selectedIds.length >= 2) {
            pushHistory();
            const grpId = generateId('grp');
            const grp: PartGroup = { id: grpId, name: `Group ${groups.length + 1}`, collapsed: false };
            setGroups((prev) => [...prev, grp]);
            setParts((prev) =>
              prev.map((p) => (selectedIds.includes(p.id) ? { ...p, groupId: grpId } : p))
            );
            notify(`Grouped ${selectedIds.length} parts into "${grp.name}".`);
          }
          break;
        case 'edit:ungroup': {
          const affectedGroupIds = new Set(
            parts.filter((p) => selectedIds.includes(p.id) && p.groupId).map((p) => p.groupId!)
          );
          if (affectedGroupIds.size > 0) {
            pushHistory();
            setParts((prev) =>
              prev.map((p) => (p.groupId && affectedGroupIds.has(p.groupId) ? { ...p, groupId: null } : p))
            );
            setGroups((prev) => prev.filter((g) => !affectedGroupIds.has(g.id)));
            notify('Ungrouped selected parts.');
          }
          break;
        }
        case 'edit:toggle-hide':
          if (selectedIds.length > 0) {
            pushHistory();
            const anyVisible = parts.some((p) => selectedIds.includes(p.id) && p.visible);
            setParts((prev) =>
              prev.map((p) => (selectedIds.includes(p.id) ? { ...p, visible: !anyVisible } : p))
            );
          }
          break;
        case 'edit:show-all':
          pushHistory();
          setParts((prev) => prev.map((p) => ({ ...p, visible: true })));
          break;

        // PRIMITIVES & TOOLS
        case 'add:primitive': {
          const kind = payload as PrimitiveKind;
          const offsetStep = (parts.length % 5) * 6;
          const created = createPrimitivePart(kind, parts.length, [offsetStep - 12, 0, offsetStep - 12]);
          pushHistory();
          setParts((prev) => [...prev, created]);
          setSelectedIds([created.id]);
          setActiveTool('select');
          notify(`Added ${created.name}.`);
          break;
        }
        case 'tool:set': {
          const nextTool = payload as ActiveTool;
          setActiveTool(nextTool);
          if (nextTool !== 'select') setRightOpen(true);
          break;
        }
        case 'detail:open': {
          setActiveDetailOp(payload as DetailOp);
          setActiveTool('detail');
          setRightOpen(true);
          break;
        }
        case 'transform:mode':
          setActiveTool('select');
          setTransformMode(payload as TransformMode);
          setRightOpen(true);
          break;
        case 'snap:toggle':
          setSnapEnabled((v) => !v);
          break;
        case 'snap:step':
          setGridStepMm(Number(payload));
          break;

        case 'boolean:open': {
          const nextOp = (payload as BooleanOp) || 'subtract';
          if (activeTool === 'boolean' && booleanOp === nextOp) {
            setActiveTool('select');
            break;
          }
          const visibleParts = parts.filter((p) => p.visible);
          let nextBase: string | null = null;
          let nextCutter: string | null = null;
          if (selectedIds.length >= 2) {
            nextBase = selectedIds[0];
            nextCutter = selectedIds[1];
          } else if (visibleParts.length >= 2) {
            const selId = selectedIds[0];
            if (selId && visibleParts.some((p) => p.id === selId)) {
              const selIdx = visibleParts.findIndex((p) => p.id === selId);
              if (nextOp === 'subtract' && selIdx === visibleParts.length - 1) {
                // Common workflow: user built base first, added cutter second, positioned cutter, then clicked Subtract
                nextBase = visibleParts[0].id;
                nextCutter = selId;
              } else {
                nextBase = selId;
                nextCutter = visibleParts.find((p) => p.id !== selId)?.id ?? null;
              }
            } else {
              nextBase = visibleParts[0].id;
              nextCutter = visibleParts[1].id;
            }
          } else if (visibleParts.length === 1) {
            nextBase = visibleParts[0].id;
            nextCutter = null;
          }
          setBooleanOp(nextOp);
          setBooleanBaseId(nextBase);
          setBooleanCutterId(nextCutter);
          setActiveTool('boolean');
          setRightOpen(true);
          break;
        }
        case 'boolean:add-cutter': {
          const kind = (payload as PrimitiveKind) || 'cylinder';
          const visibleParts = parts.filter((p) => p.visible);
          const base =
            visibleParts.find((p) => p.id === booleanBaseId) ??
            visibleParts.find((p) => selectedIds.includes(p.id)) ??
            visibleParts[0] ??
            null;
          let created = createPrimitivePart(kind, parts.length, [0, 0, 0]);
          if (base) {
            const baseBox = getPartWorldBoundingBox(base);
            const baseCenter = [
              (baseBox.min.x + baseBox.max.x) * 0.5,
              (baseBox.min.y + baseBox.max.y) * 0.5,
              (baseBox.min.z + baseBox.max.z) * 0.5,
            ];
            const baseW = Math.max(8, baseBox.max.x - baseBox.min.x);
            const baseH = Math.max(8, baseBox.max.y - baseBox.min.y);
            const baseD = Math.max(8, baseBox.max.z - baseBox.min.z);
            const cutterDims = getPartWorldDimensions(created);
            const targetDia = Math.max(6, Math.min(baseW, baseD) * 0.45);
            const targetH = Math.max(10, baseH * 0.85);
            const sx = cutterDims[0] > 0.01 ? targetDia / cutterDims[0] : 1;
            const sy = cutterDims[1] > 0.01 ? targetH / cutterDims[1] : 1;
            const sz = cutterDims[2] > 0.01 ? targetDia / cutterDims[2] : 1;
            // Position centered in X/Z and sunk halfway down into the base's top face
            const targetBottomY = baseBox.max.y - baseH * 0.5;
            created = {
              ...created,
              name: `${kind === 'cylinder' ? 'Hole Cylinder' : 'Box Cutter'} ${parts.length + 1}`,
              scale: [created.scale[0] * sx, created.scale[1] * sy, created.scale[2] * sz],
              position: [baseCenter[0], targetBottomY + targetH * 0.5, baseCenter[2]],
            };
          }
          pushHistory();
          setParts((prev) => [...prev, created]);
          if (base) setBooleanBaseId(base.id);
          setBooleanCutterId(created.id);
          setSelectedIds([created.id]);
          setActiveTool('boolean');
          setRightOpen(true);
          notify(`Placed "${created.name}" — adjust depth and click Subtract.`);
          break;
        }

        // BOOLEANS & ARRANGE
        case 'csg:union':
          runBoolean('union');
          break;
        case 'csg:subtract':
          runBoolean('subtract');
          break;
        case 'csg:intersect':
          runBoolean('intersect');
          break;
        case 'csg:merge':
          runBoolean('merge');
          break;
        case 'arrange:drop':
          if (selectedIds.length > 0) {
            pushHistory();
            setParts((prev) =>
              prev.map((p) => (selectedIds.includes(p.id) ? dropPartToGround(p) : p))
            );
            notify('Dropped selection onto the build plate (Y = 0).');
          }
          break;
        case 'arrange:settle':
          if (selectedIds.length > 0) {
            pushHistory();
            setParts((prev) =>
              prev.map((p) => (selectedIds.includes(p.id) ? settlePartFlatOnBed(p) : p))
            );
            notify('Settled flattest face flush against the build plate.');
          }
          break;

        // VIEW & PLATE
        case 'view:camera':
          setCameraRequest((prev) => ({ preset: payload as CameraPreset, seq: (prev?.seq ?? 0) + 1 }));
          break;
        case 'view:toggle-ortho':
          setIsOrthographic((v) => !v);
          break;
        case 'view:shading':
          setShadingMode(payload as ShadingMode);
          break;
        case 'plate:toggle-plate':
          setBuildPlate((b) => ({ ...b, showPlate: !b.showPlate }));
          break;
        case 'plate:toggle-volume':
          setBuildPlate((b) => ({ ...b, showVolumeBox: !b.showVolumeBox }));
          break;
        case 'plate:toggle-grid':
          setBuildPlate((b) => ({ ...b, showGrid: !b.showGrid }));
          break;

        // UI & CUSTOMIZE
        case 'ui:toggle-left':
          setLeftOpen((v) => !v);
          break;
        case 'ui:toggle-right':
          setRightOpen((v) => !v);
          break;
        case 'ui:open-theme':
          setCustomizeModal('theme');
          break;
        case 'ui:open-toolbars':
          setCustomizeModal('toolbars');
          break;
        case 'ui:open-settings':
          setSettingsInitialTab((payload as SettingsTab) || 'general');
          setSettingsModalOpen(true);
          break;
        case 'help:open-guide':
          setHelpInitialGuide(payload === 'mcp-guide' ? 'mcp-guide' : 'user-guide');
          setHelpModalOpen(true);
          break;
        case 'help:open-about':
          setAboutModalOpen(true);
          break;
        case 'help:donate':
          window.open(PAYPAL_DONATE_URL, '_blank', 'noopener,noreferrer');
          break;
        case 'help:download-guide':
          if (typeof payload === 'string' && payload.trim()) {
            downloadSupportDoc(payload)
              .then(() => notify(`Downloaded ${payload}.`))
              .catch((err) =>
                notify(err instanceof Error ? err.message : 'Download failed.', 'error')
              );
          }
          break;
        case 'ui:notify':
          if (typeof payload === 'string' && payload.trim()) {
            notify(payload);
          }
          break;
      }
    },
    [
      parts,
      groups,
      selectedIds,
      clipboard,
      projectName,
      hasUnsavedChanges,
      activeTool,
      booleanOp,
      booleanBaseId,
      pushHistory,
      buildSnapshot,
      handleUndo,
      handleRedo,
      runBoolean,
      notify,
      rememberProject,
      openStoredProject,
    ]
  );

  // ============================================================================
  // Classic Windows Keyboard Shortcuts
  // ============================================================================
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);

      const ctrl = e.ctrlKey || e.metaKey;

      if (ctrl) {
        const k = e.key.toLowerCase();
        if (k === 'z' && !e.shiftKey) {
          e.preventDefault();
          handleAction('edit:undo');
          return;
        }
        if (k === 'y' || (k === 'z' && e.shiftKey)) {
          e.preventDefault();
          handleAction('edit:redo');
          return;
        }
        if (k === 's') {
          e.preventDefault();
          handleAction(e.shiftKey ? 'file:save-as' : 'file:save');
          return;
        }
        if (k === 'o') {
          e.preventDefault();
          handleAction('file:open');
          return;
        }
        if (k === 'i') {
          e.preventDefault();
          handleAction('file:import');
          return;
        }
        if (k === 'e') {
          e.preventDefault();
          handleAction('file:export-stl');
          return;
        }
        if (k === 'n') {
          e.preventDefault();
          handleAction('file:new');
          return;
        }
        if (k === 'w') {
          e.preventDefault();
          handleAction('file:close');
          return;
        }
        if (k === ',') {
          e.preventDefault();
          handleAction('ui:open-settings');
          return;
        }
        if (!inInput) {
          if (k === 'c') {
            e.preventDefault();
            handleAction('edit:copy');
            return;
          }
          if (k === 'v') {
            e.preventDefault();
            handleAction('edit:paste');
            return;
          }
          if (k === 'd') {
            e.preventDefault();
            handleAction('edit:duplicate');
            return;
          }
          if (k === 'a') {
            e.preventDefault();
            handleAction('edit:select-all');
            return;
          }
          if (k === 'g') {
            e.preventDefault();
            handleAction(e.shiftKey ? 'edit:ungroup' : 'edit:group');
            return;
          }
        }
      }

      if (inInput) return;

      switch (e.key) {
        case 'Delete':
        case 'Backspace':
          e.preventDefault();
          handleAction('edit:delete');
          break;
        case 'Escape':
          if (selectedEdges.length > 0) {
            setSelectedEdges([]);
          } else {
            setActiveTool('select');
          }
          break;
        case 'q':
        case 'Q':
          handleAction('transform:mode', 'direct');
          break;
        case 'w':
        case 'W':
          handleAction('transform:mode', 'translate');
          break;
        case 'e':
        case 'E':
          handleAction('transform:mode', 'rotate');
          break;
        case 'r':
        case 'R':
          handleAction('transform:mode', 'scale');
          break;
        case 'h':
        case 'H':
          handleAction('edit:toggle-hide');
          break;
        case 'f':
        case 'F':
          handleAction('view:camera', 'fit');
          break;
        case '0':
          handleAction('view:camera', 'iso');
          break;
        case '1':
          handleAction('view:camera', 'front');
          break;
        case '3':
          handleAction('view:camera', 'right');
          break;
        case '7':
          handleAction('view:camera', 'top');
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleAction, selectedEdges.length]);

  // ============================================================================
  // Live MCP Agent WebSocket Bridge (/ws/mcp-bridge)
  // ============================================================================
  const mcpWsRef = useRef<WebSocket | null>(null);
  const mcpPartsRef = useRef(parts);
  const mcpSelectedIdsRef = useRef(selectedIds);
  const mcpProjectNameRef = useRef(projectName);
  const mcpUnitsRef = useRef(units);
  const mcpBuildPlateRef = useRef(buildPlate);
  const mcpPushHistoryRef = useRef(pushHistory);
  const mcpNotifyRef = useRef(notify);

  mcpPartsRef.current = parts;
  mcpSelectedIdsRef.current = selectedIds;
  mcpProjectNameRef.current = projectName;
  mcpUnitsRef.current = units;
  mcpBuildPlateRef.current = buildPlate;
  mcpPushHistoryRef.current = pushHistory;
  mcpNotifyRef.current = notify;

  const sendMcpSceneSync = useCallback((ws: WebSocket | null) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      const msg: McpSceneSyncMessage = {
        kind: 'mcp:scene_sync',
        scene: buildMcpSceneSummary({
          projectName: mcpProjectNameRef.current,
          units: mcpUnitsRef.current,
          buildPlate: mcpBuildPlateRef.current,
          parts: mcpPartsRef.current,
          selectedIds: mcpSelectedIdsRef.current,
        }),
      };
      ws.send(JSON.stringify(msg));
    } catch {
      // Ignore transient socket close
    }
  }, []);

  const [mcpReady, setMcpReady] = useState(false);
  const [mcpApplyError, setMcpApplyError] = useState<string | null>(null);
  const [mcpApplyAttempt, setMcpApplyAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setMcpReady(false);
    setMcpApplyError(null);
    fetch('/api/mcp/enabled', {
      method:'POST', headers:{'Content-Type':'application/json','X-Requested-With':'Easy3D-Studio'},
      body:JSON.stringify({enabled:appSettings.mcpEnabled})
    }).then(async response => {
      if (!response.ok) throw Error('MCP setting could not be applied.');
      if (!cancelled) setMcpReady(appSettings.mcpEnabled);
    }).catch(() => {
      if (!cancelled) {
        setMcpReady(false);
        setMcpApplyError('Could not apply the MCP setting to the local service.');
      }
    });
    return () => { cancelled = true; };
  }, [appSettings.mcpEnabled, mcpApplyAttempt]);

  useEffect(() => {
    if (!mcpReady) return;
    let disposed = false;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let reconnectDelayMs = 1000;
    const processedRequestIds = new Set<string>();

    const connect = () => {
      if (disposed) return;
      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${wsProto}//${window.location.host}/ws/mcp-bridge`;

      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        reconnectTimer = window.setTimeout(connect, reconnectDelayMs);
        reconnectDelayMs = Math.min(8000, reconnectDelayMs * 2);
        return;
      }

      mcpWsRef.current = ws;

      ws.onopen = () => {
        reconnectDelayMs = 1000;
        sendMcpSceneSync(ws);
        if (pingTimer) window.clearInterval(pingTimer);
        pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            try {
              ws.send(JSON.stringify({ kind: 'ping' }));
            } catch {
              // Ignore ping failure
            }
          }
        }, 25000);
      };

      ws.onmessage = async (ev) => {
        let parsed: McpCommandRequestMessage | { kind: string; active?: boolean };
        try {
          parsed = JSON.parse(String(ev.data)) as McpCommandRequestMessage | { kind: string; active?: boolean };
        } catch {
          return;
        }
        if (parsed.kind === 'mcp:activity') {
          aiSession.current = 'active' in parsed && parsed.active === true;
          if (aiUnlockTimer.current !== null) window.clearTimeout(aiUnlockTimer.current);
          setAiBusy(aiSession.current || aiPending.current > 0);
          return;
        }
        if (parsed.kind !== 'mcp:command') return;

        const cmd = parsed as McpCommandRequestMessage;
        if (!cmd.requestId || !cmd.payload) return;

        // Idempotency guard against duplicate command delivery
        if (processedRequestIds.has(cmd.requestId)) return;
        processedRequestIds.add(cmd.requestId);
        aiPending.current++;
        if (aiUnlockTimer.current !== null) window.clearTimeout(aiUnlockTimer.current);
        setAiBusy(true);
        // Let the overlay paint before a potentially expensive geometry operation,
        // without blocking if the window is minimized or occluded in the background.
        await new Promise<void>(resolve => {
          let settled = false;
          const done = () => {
            if (settled) return;
            settled = true;
            window.clearTimeout(fallbackTimer);
            resolve();
          };
          const fallbackTimer = window.setTimeout(done, 50);
          if (!document.hidden) {
            window.requestAnimationFrame(() => window.requestAnimationFrame(done));
          }
        });
        if (processedRequestIds.size > 200) {
          const oldest = processedRequestIds.values().next().value;
          if (oldest) processedRequestIds.delete(oldest);
        }

        let response: McpCommandResponseMessage;
        try {
          const result = executeMcpCommand(cmd.payload, mcpPartsRef.current);

          if (result.ok) {
            if (result.mutatedScene) {
              mcpPushHistoryRef.current();
            }
            if (result.nextParts !== undefined) {
              // Update ref synchronously so back-to-back MCP tool calls see the new geometry immediately
              mcpPartsRef.current = result.nextParts;
              setParts(result.nextParts);
              if (cmd.payload.type === 'clear_scene') {
                setGroups([]);
                setActiveTool('select');
              }
            }
            if (result.nextSelectedIds !== undefined) {
              mcpSelectedIdsRef.current = result.nextSelectedIds;
              setSelectedIds(result.nextSelectedIds);
            }
            if (result.nextProjectName !== undefined) {
              mcpProjectNameRef.current = result.nextProjectName;
              setProjectName(result.nextProjectName);
            }
            if (result.cameraPreset) {
              setCameraRequest((prev) => ({
                preset: result.cameraPreset!,
                seq: (prev?.seq ?? 0) + 1,
              }));
            }
            mcpNotifyRef.current(`MCP Agent: ${result.message}`);
          }

          response = {
            kind: 'mcp:result',
            requestId: cmd.requestId,
            ok: result.ok,
            message: result.message,
            data: result.data,
            scene: buildMcpSceneSummary({
              projectName: mcpProjectNameRef.current,
              units: mcpUnitsRef.current,
              buildPlate: mcpBuildPlateRef.current,
              parts: mcpPartsRef.current,
              selectedIds: mcpSelectedIdsRef.current,
            }),
          };
        } catch (err) {
          response = {
            kind: 'mcp:result',
            requestId: cmd.requestId,
            ok: false,
            message: err instanceof Error ? err.message : 'Failed to execute MCP command.',
            scene: buildMcpSceneSummary({
              projectName: mcpProjectNameRef.current,
              units: mcpUnitsRef.current,
              buildPlate: mcpBuildPlateRef.current,
              parts: mcpPartsRef.current,
              selectedIds: mcpSelectedIdsRef.current,
            }),
          };
        }

        if (ws.readyState === WebSocket.OPEN) {
          try {
            ws.send(JSON.stringify(response));
          } catch {
            // Ignore send failure on closing socket
          }
        }
        aiPending.current--;
        if (aiPending.current === 0 && !aiSession.current) {
          aiUnlockTimer.current = window.setTimeout(() => setAiBusy(false), 1500);
        }
      };

      ws.onclose = () => {
        aiSession.current = false;
        if (aiUnlockTimer.current !== null) window.clearTimeout(aiUnlockTimer.current);
        setAiBusy(false);
        if (pingTimer) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (mcpWsRef.current === ws) {
          mcpWsRef.current = null;
        }
        if (!disposed) {
          reconnectTimer = window.setTimeout(connect, reconnectDelayMs);
          reconnectDelayMs = Math.min(8000, reconnectDelayMs * 2);
        }
      };

      ws.onerror = () => {
        // Close will trigger clean backoff reconnect
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (pingTimer) window.clearInterval(pingTimer);
      if (mcpWsRef.current) {
        try {
          mcpWsRef.current.close();
        } catch {
          // Ignore
        }
        mcpWsRef.current = null;
      }
    };
  }, [sendMcpSceneSync, mcpReady]);

  // Keep the MCP server's scene state snapshot synced whenever the user edits manually
  useEffect(() => {
    sendMcpSceneSync(mcpWsRef.current);
  }, [parts, selectedIds, projectName, units, buildPlate, sendMcpSceneSync]);

  const hasGroupedSelection = parts.some((p) => selectedIds.includes(p.id) && p.groupId !== null);

  const executePendingProjectAction = useCallback(
    (saveFirst: boolean) => {
      const action = pendingProjectAction;
      if (!action) return;

      if (saveFirst) {
        const snap = buildSnapshot();
        exportProjectFile(snap);
        rememberProject(snap);
        void saveAutosaveSnapshot(snap).then(saved => { if (saved) setLatestAutosave(snap); });
      }

      setPendingProjectAction(null);

      if (action === 'recent') {
        const stored = pendingStoredProject.current;
        pendingStoredProject.current = null;
        if (stored) void openStoredProject(stored);
        return;
      }

      if (action === 'open') {
        if (saveFirst) {
          setHasUnsavedChanges(false);
          setLastSavedText('Saved project');
          notify(`Saved "${projectName}.e3d". Choose a project to open.`);
        }
        // Trigger file chooser cleanly on next tick after modal closes
        window.setTimeout(() => openProjectInputRef.current?.click(), 0);
        return;
      }

      hasModifiedRef.current = false;
      setHasUnsavedChanges(false);
      setProjectName('Untitled Model');
      setParts([]);
      setGroups([]);
      setSelectedIds([]);
      setActiveTool('select');
      setLastSavedText('Autosave ready');

      if (action === 'close') {

        notify(saveFirst ? `Saved "${projectName}.e3d" and closed project.` : 'Closed project.');
      } else {

        notify(saveFirst ? `Saved "${projectName}.e3d" and started a new project.` : 'Started a new empty project.');
      }
    },
    [pendingProjectAction, buildSnapshot, projectName, notify, rememberProject, openStoredProject]
  );

  // Minimized Windows Taskbar State
  if (isWindowMinimized) {
    return (
      <div
        className="h-screen w-screen flex items-end justify-center pb-8 px-4 select-none"
        style={{ backgroundColor: 'var(--e3d-bg)', color: 'var(--e3d-text)' }}
      >
        <div
          className="flex items-center gap-4 px-4 py-2.5 rounded-xl border shadow-2xl"
          style={{
            backgroundColor: 'var(--e3d-surface)',
            borderColor: 'var(--e3d-border)',
          }}
        >
          <img
            src="/assets/aistudio/easy_3d_app_icon_1796963928611_c31caefd.jpg"
            alt="Easy 3D"
            referrerPolicy="no-referrer"
            className="w-7 h-7 rounded-md object-cover border"
            style={{ borderColor: 'var(--e3d-border)' }}
          />
          <div className="pr-4">
            <div className="text-xs font-semibold">Easy 3D — {projectName}</div>
            <div className="text-[11px]" style={{ color: 'var(--e3d-text-muted)' }}>
              Window minimized · {parts.length} part{parts.length === 1 ? '' : 's'} active
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsWindowMinimized(false)}
            className="px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--e3d-accent)',
              color: 'var(--e3d-accent-fg)',
            }}
          >
            <Maximize2 className="w-3.5 h-3.5" />
            Restore Easy 3D
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
    <div
      inert={aiBusy}
      className={`h-screen w-screen flex flex-col overflow-hidden ${isWindowMaximized ? '' : 'p-4'}`}
      style={{
        backgroundColor: isWindowMaximized ? 'var(--e3d-bg)' : 'rgba(6, 8, 12, 0.92)',
        color: 'var(--e3d-text)',
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setIsDraggingFile(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingFile(false);
      }}
      onDrop={(e) => {
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          e.preventDefault();
          setIsDraggingFile(false);
          handleImportedFiles(e.dataTransfer.files);
        } else {
          setIsDraggingFile(false);
        }
      }}
    >
      <div
        className={`flex-1 flex flex-col min-h-0 overflow-hidden ${
          isWindowMaximized ? '' : 'rounded-xl border shadow-2xl'
        }`}
        style={{
          backgroundColor: 'var(--e3d-bg)',
          borderColor: 'var(--e3d-border)',
        }}
      >
      {/* Hidden File Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".stl,.obj,.3mf,.e3d,.json"
        className="hidden"
        onChange={(e) => {
          handleImportedFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={openProjectInputRef}
        type="file"
        accept=".e3d,.json"
        className="hidden"
        onChange={(e) => {
          handleImportedFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Top Classic Windows Menu Bar + Window Controls */}
      <MenuBar
        recentProjects={recentProjects}
        latestAutosave={latestAutosave}
        projectName={projectName}
        hasUnsavedChanges={hasUnsavedChanges}
        onRenameProject={(n) => {
          hasModifiedRef.current = true;
          setHasUnsavedChanges(true);
          setProjectName(n);
        }}
        units={units}
        onChangeUnits={setUnits}
        themeMode={theme.mode}
        onToggleThemeMode={() => {
          const nextMode = theme.mode === 'dark' ? 'light' : 'dark';
          const base = nextMode === 'dark' ? DEFAULT_THEME : DEFAULT_LIGHT_THEME;
          setTheme({
            ...base,
            accentPreset: theme.accentPreset,
            primaryAccent: theme.primaryAccent,
            secondaryAccent: theme.secondaryAccent,
          });
        }}
        canUndo={past.length > 0}
        canRedo={future.length > 0}
        hasSelection={selectedIds.length > 0}
        selectionCount={selectedIds.length}
        hasClipboard={clipboard.length > 0}
        hasGroupedSelection={hasGroupedSelection}
        shadingMode={shadingMode}
        isOrthographic={isOrthographic}
        buildPlate={buildPlate}
        leftSidebarOpen={leftOpen}
        rightSidebarOpen={rightOpen}
        lastSavedText={lastSavedText}
        isMaximized={isWindowMaximized}
        onMinimizeWindow={() => setIsWindowMinimized(true)}
        onToggleMaximizeWindow={handleToggleMaximizeWindow}
        onCloseWindow={() => handleAction('file:close')}
        onAction={handleAction}
      />

      {/* Customizable Quick Toolbar Ribbon */}
      <QuickToolbar
        visibility={toolbarVisibility}
        activeTool={activeTool}
        booleanOp={booleanOp}
        transformMode={transformMode}
        snapEnabled={snapEnabled}
        gridStepMm={gridStepMm}
        units={units}
        hasSelection={selectedIds.length > 0}
        selectionCount={selectedIds.length}
        onAction={handleAction}
      />

      {/* Crash Recovery Banner (Only appears if a previous autosaved session exists) */}
      {recoverySnapshot && (
        <div
          className="px-4 py-2 border-b flex items-center justify-between gap-3 text-xs shrink-0"
          style={{
            backgroundColor: 'var(--e3d-surface)',
            borderColor: 'var(--e3d-accent)',
          }}
        >
          <div className="flex items-center gap-2">
            <RotateCcw className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--e3d-accent)' }} />
            <span>
              Crash recovery available for <strong>{recoverySnapshot.projectName}</strong> (
              {recoverySnapshot.parts.length} parts · saved{' '}
              {new Date(recoverySnapshot.savedAt).toLocaleString([], {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
              ).
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setProjectName(recoverySnapshot.projectName);
                setParts(recoverySnapshot.parts);
                setGroups(recoverySnapshot.groups || []);
                setUnits(recoverySnapshot.units || 'mm');
                if (recoverySnapshot.buildPlate) {
                  setBuildPlate({
                    ...recoverySnapshot.buildPlate,
                    useBuildVolume: recoverySnapshot.buildPlate.useBuildVolume ?? true,
                  });
                }
                setSelectedIds([]);
                setRecoverySnapshot(null);
                hasModifiedRef.current = true;
                setHasUnsavedChanges(true);
                notify(`Restored "${recoverySnapshot.projectName}".`);
              }}
              className="px-2.5 py-1 rounded font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--e3d-accent)',
                color: 'var(--e3d-accent-fg)',
              }}
            >
              Restore Session
            </button>
            <button
              type="button"
              onClick={() => {
                setRecoverySnapshot(null);
              }}
              className="px-2.5 py-1 rounded border cursor-pointer"
              style={{
                borderColor: 'var(--e3d-border)',
                color: 'var(--e3d-text-muted)',
              }}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main Studio Workspace: Resizable Left Outliner | 3D Viewport | Resizable Right Inspector */}
      <main className={`flex-1 flex min-h-0 relative ${resizingSide ? 'cursor-col-resize select-none' : ''}`}>
        <OutlinerPanel
          open={leftOpen}
          width={appSettings.leftPanelWidth}
          onToggleOpen={() => setLeftOpen((v) => !v)}
          parts={parts}
          groups={groups}
          selectedIds={selectedIds}
          onSelectPart={(id, additive) => handleSelectPart(id, additive)}
          onSelectGroup={(groupId) => {
            const ids = parts.filter((p) => p.groupId === groupId).map((p) => p.id);
            setSelectedIds(ids);
          }}
          onToggleVisible={(id) => {
            const p = parts.find((x) => x.id === id);
            if (p) handleUpdatePart(id, { visible: !p.visible }, true);
          }}
          onToggleLock={(id) => {
            const p = parts.find((x) => x.id === id);
            if (p) handleUpdatePart(id, { locked: !p.locked }, false);
          }}
          onRenamePart={(id, name) => handleUpdatePart(id, { name }, true)}
          onToggleGroupCollapse={(groupId) =>
            setGroups((prev) =>
              prev.map((g) => (g.id === groupId ? { ...g, collapsed: !g.collapsed } : g))
            )
          }
          onAction={handleAction}
        />

        {/* Left Panel Drag-Resize Handle */}
        {leftOpen && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize scene parts panel"
            title="Drag to resize left panel (double-click to reset)"
            onPointerDown={(e) => {
              e.preventDefault();
              startPanelResize('left', e.clientX);
            }}
            onDoubleClick={() =>
              setAppSettings((prev) => ({ ...prev, leftPanelWidth: DEFAULT_APP_SETTINGS.leftPanelWidth }))
            }
            className="w-1.5 -mx-0.5 z-20 cursor-col-resize shrink-0 relative group"
          >
            <div
              className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[2px] transition-colors"
              style={{
                backgroundColor: resizingSide === 'left' ? 'var(--e3d-accent)' : 'transparent',
              }}
            />
            <div
              className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[2px] opacity-0 group-hover:opacity-100 transition-opacity"
              style={{ backgroundColor: 'var(--e3d-accent)' }}
            />
          </div>
        )}

        {/* Center 3D Viewport + Compact Bottom Workspace Bar */}
        <section className="flex-1 flex flex-col min-w-0 relative">
          <div className="flex-1 min-h-0 relative">
            <Viewport3D
              parts={parts}
              selectedIds={selectedIds}
              selectedEdges={selectedEdges}
              activeTool={activeTool}
              transformMode={transformMode}
              shadingMode={shadingMode}
              units={units}
              snapEnabled={snapEnabled}
              gridStepMm={gridStepMm}
              buildPlate={buildPlate}
              theme={theme}
              isOrthographic={isOrthographic}
              showAxisGizmo={appSettings.showAxisGizmo}
              booleanOp={booleanOp}
              booleanBaseId={booleanBaseId}
              booleanCutterId={booleanCutterId}
              zoomSpeed={appSettings.zoomSpeed}
              invertZoom={appSettings.invertZoom}
              splitConfig={splitConfig}
              measureState={measureState}
              cameraRequest={cameraRequest}
              onSelectPart={handleSelectPart}
              onSelectEdge={handleSelectEdge}
              onDropPrimitive={handleDropPrimitive}
              onTransformCommit={handleTransformCommit}
              onMeasureUpdate={setMeasureState}
              onCameraPreset={(preset) => handleAction('view:camera', preset)}
            />

            {/* Drag-and-Drop Overlay */}
            {isDraggingFile && (
              <div
                className="absolute inset-3 z-40 rounded-xl border-2 border-dashed flex flex-col items-center justify-center gap-2 pointer-events-none"
                style={{
                  backgroundColor: 'rgba(15, 18, 23, 0.78)',
                  borderColor: 'var(--e3d-accent)',
                  color: '#ffffff',
                }}
              >
                <Box className="w-8 h-8" style={{ color: 'var(--e3d-accent)' }} />
                <p className="text-sm font-semibold">Drop STL, OBJ, 3MF, or Easy 3D (.e3d) file to import</p>
              </div>
            )}

            {/* Transient Action Toast */}
            {toast && (
              <div
                className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 px-3.5 py-2 rounded-lg border shadow-lg text-xs font-medium whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--e3d-surface)',
                  borderColor: toast.tone === 'error' ? '#ef4444' : 'var(--e3d-accent)',
                  color: toast.tone === 'error' ? '#ef4444' : 'var(--e3d-text)',
                }}
              >
                {toast.text}
              </div>
            )}
          </div>

          {/* Compact Bottom Viewport Controls Strip */}
          <div
            className="h-9 px-3 border-t flex items-center justify-between gap-3 text-[11px] shrink-0 overflow-x-auto"
            style={{
              backgroundColor: 'var(--e3d-surface)',
              borderColor: 'var(--e3d-border)',
            }}
          >
            {/* Quick Build Plate Size Link (opens Edit > Settings > Build Plate) */}
            <button
              type="button"
              onClick={() => handleAction('ui:open-settings', 'printer')}
              className="flex items-center gap-1.5 px-2 py-1 rounded border text-[11px] hover:opacity-85 cursor-pointer shrink-0 whitespace-nowrap"
              style={{
                backgroundColor: 'var(--e3d-surface-2)',
                borderColor: 'var(--e3d-border)',
                color: 'var(--e3d-text-muted)',
              }}
              title="Configure Build Plate & Printer in Settings"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>
                {buildPlate.useBuildVolume
                  ? units === 'in'
                    ? `Bed: ${(buildPlate.widthMm / 25.4).toFixed(1)}×${(buildPlate.depthMm / 25.4).toFixed(1)}×${(buildPlate.heightMm / 25.4).toFixed(1)} in`
                    : `Bed: ${buildPlate.widthMm}×${buildPlate.depthMm}×${buildPlate.heightMm} mm`
                  : 'Auto Plate (Free Mode)'}
              </span>
            </button>

            {/* Shading Mode & Projection Switcher */}
            <div className="flex items-center gap-2 shrink-0">
              <div
                className="flex items-center p-0.5 rounded border"
                style={{
                  backgroundColor: 'var(--e3d-surface-2)',
                  borderColor: 'var(--e3d-border)',
                }}
              >
                {([
                  { id: 'solid', label: 'Solid', title: 'Solid shaded view' },
                  { id: 'solid-edges', label: 'Edges', title: 'Show edges & click any individual edge to select (Shift+Click for multiple)' },
                  { id: 'wireframe', label: 'Wire', title: 'Wireframe view' },
                  { id: 'xray', label: 'X-Ray', title: 'Translucent X-Ray view' },
                ] as Array<{ id: ShadingMode; label: string; title: string }>).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setShadingMode(s.id)}
                    title={s.title}
                    className="px-2 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: shadingMode === s.id ? 'var(--e3d-accent)' : 'transparent',
                      color: shadingMode === s.id ? 'var(--e3d-accent-fg)' : 'var(--e3d-text-muted)',
                    }}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setIsOrthographic((v) => !v)}
                className="px-2 py-1 rounded border text-[11px] font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--e3d-surface-2)',
                  borderColor: 'var(--e3d-border)',
                  color: 'var(--e3d-text)',
                }}
                title="Switch between Perspective and Orthographic projection"
              >
                <Eye className="w-3 h-3" />
                {isOrthographic ? 'Ortho' : 'Persp'}
              </button>

              {buildPlate.useBuildVolume && (
                <button
                  type="button"
                  onClick={() => setBuildPlate((b) => ({ ...b, showVolumeBox: !b.showVolumeBox }))}
                  className="px-2 py-1 rounded border text-[11px] font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  style={{
                    backgroundColor: buildPlate.showVolumeBox ? 'var(--e3d-surface-hover)' : 'var(--e3d-surface-2)',
                    borderColor: buildPlate.showVolumeBox ? 'var(--e3d-accent)' : 'var(--e3d-border)',
                    color: 'var(--e3d-text)',
                  }}
                  title="Toggle Build Volume Cage"
                >
                  <Layers className="w-3 h-3" />
                  Volume
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Right Panel Drag-Resize Handle */}
        {rightOpen && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize function properties panel"
            title="Drag to resize right panel (double-click to reset)"
            onPointerDown={(e) => {
              e.preventDefault();
              startPanelResize('right', e.clientX);
            }}
            onDoubleClick={() =>
              setAppSettings((prev) => ({ ...prev, rightPanelWidth: DEFAULT_APP_SETTINGS.rightPanelWidth }))
            }
            className="w-1.5 -mx-0.5 z-20 cursor-col-resize shrink-0 relative group"
          >
            <div
              className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[2px] transition-colors"
              style={{
                backgroundColor: resizingSide === 'right' ? 'var(--e3d-accent)' : 'transparent',
              }}
            />
            <div
              className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[2px] opacity-0 group-hover:opacity-100 transition-opacity"
              style={{ backgroundColor: 'var(--e3d-accent)' }}
            />
          </div>
        )}

        {/* Resizable Right Function & Properties Inspector */}
        <InspectorPanel
          open={rightOpen}
          width={appSettings.rightPanelWidth}
          onToggleOpen={() => setRightOpen((v) => !v)}
          activeTool={activeTool}
          onSetTool={setActiveTool}
          transformMode={transformMode}
          onSetTransformMode={(m) => {
            setActiveTool('select');
            setTransformMode(m);
          }}
          activeDetailOp={activeDetailOp}
          onChangeDetailOp={setActiveDetailOp}
          booleanOp={booleanOp}
          onChangeBooleanOp={setBooleanOp}
          booleanBaseId={booleanBaseId}
          onChangeBooleanBaseId={setBooleanBaseId}
          booleanCutterId={booleanCutterId}
          onChangeBooleanCutterId={setBooleanCutterId}
          onRunBooleanTargeted={runBooleanTargeted}
          parts={parts}
          selectedIds={selectedIds}
          selectedEdges={selectedEdges}
          onClearSelectedEdges={() => setSelectedEdges([])}
          units={units}
          buildPlate={buildPlate}
          shadingMode={shadingMode}
          splitConfig={splitConfig}
          onChangeSplitConfig={setSplitConfig}
          measureState={measureState}
          onChangeMeasureState={setMeasureState}
          onUpdatePart={handleUpdatePart}
          dimAnchor={dimAnchor}
          onChangeDimAnchor={setDimAnchor}
          onResizePartDimensions={handleResizePartDimensions}
          onRebuildFeature={handleRebuildFeature}
          onRunSplit={runSplit}
          onRunHollow={runHollow}
          onRunEmboss={runEmboss}
          onRunDetail={runDetail}
          onRunMirror={runMirror}
          onRunAlign={runAlign}
          onRunRepair={runRepair}
          onAction={handleAction}
        />
      </main>
      </div>

      {/* Edit > Settings Modal */}
      <SettingsModal
        open={settingsModalOpen}
        initialTab={settingsInitialTab}
        onClose={() => setSettingsModalOpen(false)}
        settings={appSettings}
        mcpApplyError={mcpApplyError}
        onRetryMcp={() => setMcpApplyAttempt(n => n + 1)}
        onChangeSettings={setAppSettings}
        units={units}
        onChangeUnits={setUnits}
        snapEnabled={snapEnabled}
        onToggleSnap={() => setSnapEnabled((v) => !v)}
        gridStepMm={gridStepMm}
        onChangeGridStep={setGridStepMm}
        buildPlate={buildPlate}
        onChangeBuildPlate={setBuildPlate}
        customPrinters={customPrinters}
        onSaveCustomPrinter={handleSaveCustomPrinter}
        onDeleteCustomPrinter={handleDeleteCustomPrinter}
        shadingMode={shadingMode}
        onChangeShadingMode={setShadingMode}
        isOrthographic={isOrthographic}
        onToggleOrthographic={() => setIsOrthographic((v) => !v)}
        theme={theme}
        onChangeTheme={setTheme}
        onOpenThemeEditor={() => setCustomizeModal('theme')}
        onOpenToolbarCustomizer={() => setCustomizeModal('toolbars')}
        onOpenHelpGuide={(guide) => {
          setSettingsModalOpen(false);
          setHelpInitialGuide(guide);
          setHelpModalOpen(true);
        }}
      />

      {/* Searchable In-App Help & Support Guides Window */}
      <HelpGuideModal
        open={helpModalOpen}
        initialGuide={helpInitialGuide}
        onClose={() => setHelpModalOpen(false)}
        onNotify={notify}
      />

      {/* Help -> About & GitHub Update Check Dialog */}
      <AboutModal
        open={aboutModalOpen}
        onClose={() => setAboutModalOpen(false)}
      />

      {/* Theme Editor & Toolbar Customization Modal */}
      <ThemeAndCustomizeModal
        mode={customizeModal}
        onClose={() => setCustomizeModal(null)}
        theme={theme}
        onChangeTheme={setTheme}
        toolbarVisibility={toolbarVisibility}
        onChangeToolbar={setToolbarVisibility}
      />

      {/* Unsaved Changes Protection Dialog for New / Open / Close (no window.confirm!) */}
      {pendingProjectAction && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(0,0,0,0.58)' }}
          onClick={() => setPendingProjectAction(null)}
        >
          <div
            className="w-full max-w-md rounded-xl border p-4 shadow-2xl space-y-3"
            style={{
              backgroundColor: 'var(--e3d-surface)',
              borderColor: 'var(--e3d-border)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">
                {pendingProjectAction === 'new'
                  ? 'Save Before Starting a New Project?'
                  : (pendingProjectAction === 'open' || pendingProjectAction === 'recent')
                  ? 'Save Before Opening Another Project?'
                  : 'Save Changes Before Closing?'}
              </h2>
              <button
                type="button"
                onClick={() => setPendingProjectAction(null)}
                className="p-1 rounded cursor-pointer"
                style={{ color: 'var(--e3d-text-muted)' }}
                title="Cancel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--e3d-text-muted)' }}>
              You have unsaved changes in{' '}
              <strong style={{ color: 'var(--e3d-text)' }}>{projectName}</strong> ({parts.length}{' '}
              part{parts.length === 1 ? '' : 's'}). Would you like to save a{' '}
              <code className="font-mono">.e3d</code> copy to your computer before{' '}
              {pendingProjectAction === 'new'
                ? 'starting a new empty project'
                : (pendingProjectAction === 'open' || pendingProjectAction === 'recent')
                ? 'opening another project'
                : 'closing'}
              ?
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingProjectAction(null)}
                className="px-3 py-1.5 text-xs rounded-md border cursor-pointer"
                style={{ borderColor: 'var(--e3d-border)', color: 'var(--e3d-text-muted)' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => executePendingProjectAction(false)}
                className="px-3 py-1.5 text-xs rounded-md border cursor-pointer"
                style={{
                  backgroundColor: 'var(--e3d-surface-2)',
                  borderColor: 'var(--e3d-border)',
                  color: 'var(--e3d-text)',
                }}
              >
                Don&apos;t Save
              </button>
              <button
                type="button"
                onClick={() => executePendingProjectAction(true)}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer"
                style={{ backgroundColor: 'var(--e3d-accent)', color: 'var(--e3d-accent-fg)' }}
              >
                {pendingProjectAction === 'new'
                  ? 'Save & Start New'
                  : (pendingProjectAction === 'open' || pendingProjectAction === 'recent')
                  ? 'Save & Open...'
                  : 'Save & Close'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Save As Dialog (no window.prompt!) */}
      {saveAsModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(0,0,0,0.55)' }}
          onClick={() => setSaveAsModalOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-xl border p-4 shadow-2xl space-y-3"
            style={{
              backgroundColor: 'var(--e3d-surface)',
              borderColor: 'var(--e3d-border)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-sm font-semibold">Save Project As</h2>
            <input
              type="text"
              autoFocus
              value={saveAsName}
              onChange={(e) => setSaveAsName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const finalName = saveAsName.trim() || 'Easy3D_Project';
                  const snap = buildSnapshot(finalName);
                  setProjectName(finalName);
                  exportProjectFile(snap, finalName);
                  rememberProject(snap);
                  void saveAutosaveSnapshot(snap).then(saved => { if (saved) setLatestAutosave(snap); });
                  setHasUnsavedChanges(false);
                  setLastSavedText('Saved project');
                  setSaveAsModalOpen(false);
                  notify(`Saved "${finalName}.e3d".`);
                }
              }}
              className="w-full px-3 py-2 text-xs rounded-md border outline-none"
              style={{
                backgroundColor: 'var(--e3d-surface-2)',
                borderColor: 'var(--e3d-accent)',
                color: 'var(--e3d-text)',
              }}
              placeholder="Project filename"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSaveAsModalOpen(false)}
                className="px-3 py-1.5 text-xs rounded-md border cursor-pointer"
                style={{ borderColor: 'var(--e3d-border)', color: 'var(--e3d-text-muted)' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const finalName = saveAsName.trim() || 'Easy3D_Project';
                  const snap = buildSnapshot(finalName);
                  setProjectName(finalName);
                  exportProjectFile(snap, finalName);
                  rememberProject(snap);
                  void saveAutosaveSnapshot(snap).then(saved => { if (saved) setLatestAutosave(snap); });
                  setHasUnsavedChanges(false);
                  setLastSavedText('Saved project');
                  setSaveAsModalOpen(false);
                  notify(`Saved "${finalName}.e3d".`);
                }}
                className="px-4 py-1.5 text-xs font-semibold rounded-md cursor-pointer"
                style={{ backgroundColor: 'var(--e3d-accent)', color: 'var(--e3d-accent-fg)' }}
              >
                Save .e3d
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
    {aiBusy && <div role="alert" aria-live="assertive" className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/65">
      <div className="rounded-xl border px-8 py-6 text-center shadow-2xl" style={{ background: 'var(--e3d-surface)', borderColor: 'var(--e3d-border)' }}>
        <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-4 border-t-transparent" style={{ borderColor: 'var(--e3d-accent)', borderTopColor: 'transparent' }} />
        <strong className="block text-lg">AI Generating Model</strong>
        <span className="text-sm">Please wait while Studio applies the AI changes.</span>
      </div>
    </div>}
    </>
  );
}
