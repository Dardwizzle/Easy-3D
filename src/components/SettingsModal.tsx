import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Eye,
  EyeOff,
  FileDown,
  Keyboard,
  Monitor,
  Palette,
  Play,
  Plug,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Settings,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import {
  ACCENT_PRESETS,
  AccentPreset,
  AppSettings,
  BUILD_PLATE_PRESETS,
  BuildPlateConfig,
  CustomPrinterProfile,
  ShadingMode,
  ThemeConfig,
  Units,
} from '../types/model';
import type { McpBridgeStatusResponse } from '../types/mcp';
import type { HelpGuideId } from '../data/helpGuides';
import { DEFAULT_APP_SETTINGS, DEFAULT_LIGHT_THEME, DEFAULT_THEME } from '../engine/storage';
import { downloadSupportDoc } from '../engine/fileIO';
import {
  CHAT_MCP_SERVICES, LOCAL_MCP_CLIENTS, getAntigravityCliCommand, getLocalMcpSetup,
  type ChatMcpService, type LocalMcpClient,
} from '../engine/mcpClientSetup';

interface AntigravityPluginStatus {
  installed: boolean;
  pluginDir: string;
  tokenMatches: boolean;
}

interface Easy3dDesktopBridge {
  getAntigravityPluginStatus?: () => Promise<AntigravityPluginStatus>;
  installAntigravityPlugin?: () => Promise<{ ok: boolean; pluginDir?: string; updated?: boolean; error?: string }>;
  rotateDesktopMcpToken?: () => Promise<{ ok: boolean; authToken?: string; persistent?: boolean; antigravitySynced?: boolean; error?: string }>;
}

function getDesktopBridge(): Easy3dDesktopBridge | undefined {
  return (window as Window & { easy3dDesktop?: Easy3dDesktopBridge }).easy3dDesktop;
}

export type SettingsTab = 'general' | 'printer' | 'viewport' | 'appearance' | 'shortcuts' | 'mcp';

interface SettingsModalProps {
  open: boolean;
  initialTab?: SettingsTab;
  onClose: () => void;
  settings: AppSettings;
  mcpApplyError: string | null;
  onRetryMcp: () => void;
  onChangeSettings: (next: AppSettings) => void;
  units: Units;
  onChangeUnits: (u: Units) => void;
  snapEnabled: boolean;
  onToggleSnap: () => void;
  gridStepMm: number;
  onChangeGridStep: (step: number) => void;
  buildPlate: BuildPlateConfig;
  onChangeBuildPlate: (next: BuildPlateConfig) => void;
  customPrinters: CustomPrinterProfile[];
  onSaveCustomPrinter: (printer: Omit<CustomPrinterProfile, 'presetId'>) => void;
  onDeleteCustomPrinter: (presetId: string) => void;
  shadingMode: ShadingMode;
  onChangeShadingMode: (s: ShadingMode) => void;
  isOrthographic: boolean;
  onToggleOrthographic: () => void;
  theme: ThemeConfig;
  onChangeTheme: (t: ThemeConfig) => void;
  onOpenThemeEditor: () => void;
  onOpenToolbarCustomizer: () => void;
  onOpenHelpGuide?: (guide: HelpGuideId) => void;
}

const SHORTCUT_LIST: Array<{ keys: string; desc: string }> = [
  { keys: 'Ctrl + N', desc: 'New empty project' },
  { keys: 'Ctrl + O', desc: 'Open project (.e3d)' },
  { keys: 'Ctrl + W', desc: 'Close current project' },
  { keys: 'Ctrl + S / Shift+S', desc: 'Save / Save Project As' },
  { keys: 'Ctrl + I', desc: 'Import STL / OBJ / 3MF' },
  { keys: 'Ctrl + E', desc: 'Export Binary STL' },
  { keys: 'Ctrl + Z / Ctrl + Y', desc: 'Undo / Redo' },
  { keys: 'Ctrl + C / Ctrl + V', desc: 'Copy / Paste parts' },
  { keys: 'Ctrl + D', desc: 'Duplicate selection' },
  { keys: 'Ctrl + A', desc: 'Select all visible parts' },
  { keys: 'Ctrl + G / Shift+G', desc: 'Group / Ungroup parts' },
  { keys: 'Ctrl + ,', desc: 'Open Settings' },
  { keys: 'Q', desc: 'Direct Edit (Face Push/Pull & Corner Volume)' },
  { keys: 'W / E / R', desc: 'Move / Rotate / Resize & Dimensions' },
  { keys: 'H', desc: 'Hide / Show selected part' },
  { keys: 'F', desc: 'Frame selection / Fit view' },
  { keys: '0 / 1 / 3 / 7', desc: 'Iso / Front / Right / Top camera views' },
  { keys: 'Del / Esc', desc: 'Delete selected / Exit active function' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  initialTab = 'general',
  onClose,
  settings,
  mcpApplyError,
  onRetryMcp,
  onChangeSettings,
  units,
  onChangeUnits,
  snapEnabled,
  onToggleSnap,
  gridStepMm,
  onChangeGridStep,
  buildPlate,
  onChangeBuildPlate,
  customPrinters,
  onSaveCustomPrinter,
  onDeleteCustomPrinter,
  shadingMode,
  onChangeShadingMode,
  isOrthographic,
  onToggleOrthographic,
  theme,
  onChangeTheme,
  onOpenThemeEditor,
  onOpenToolbarCustomizer,
  onOpenHelpGuide,
}) => {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [newPrinterName, setNewPrinterName] = useState('');
  const [newPrinterW, setNewPrinterW] = useState(250);
  const [newPrinterD, setNewPrinterD] = useState(250);
  const [newPrinterH, setNewPrinterH] = useState(250);

  // MCP Agent Bridge State
  const [mcpStatus, setMcpStatus] = useState<McpBridgeStatusResponse | null>(null);
  const [mcpLoading, setMcpLoading] = useState(false);
  const [mcpError, setMcpError] = useState<string | null>(null);
  const [showToken, setShowToken] = useState(false);
  const [mcpClientTab, setMcpClientTab] = useState<LocalMcpClient>('codex');
  const [mcpChatTab, setMcpChatTab] = useState<ChatMcpService>('chatgpt-chat');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [mcpTesting, setMcpTesting] = useState(false);
  const [mcpTestResult, setMcpTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [rotatingToken, setRotatingToken] = useState(false);
  const [tokenNotice, setTokenNotice] = useState<string | null>(null);
  const [antigravityStatus, setAntigravityStatus] = useState<AntigravityPluginStatus | null>(null);
  const [installingAntigravity, setInstallingAntigravity] = useState(false);
  const [antigravityNotice, setAntigravityNotice] = useState<string | null>(null);

  const desktopBridge = getDesktopBridge();

  const refreshAntigravityStatus = useCallback(async () => {
    if (!desktopBridge?.getAntigravityPluginStatus) {
      setAntigravityStatus(null);
      return;
    }
    try {
      const status = await desktopBridge.getAntigravityPluginStatus();
      setAntigravityStatus(status);
    } catch {
      setAntigravityStatus(null);
    }
  }, [desktopBridge]);

  const fetchMcpStatus = useCallback(async (quiet = false) => {
    if (!quiet) setMcpLoading(true);
    setMcpError(null);
    try {
      const resp = await fetch('/api/mcp/status', { cache: 'no-store' });
      if (!resp.ok) {
        throw new Error(`Status check returned HTTP ${resp.status}`);
      }
      const data = (await resp.json()) as McpBridgeStatusResponse;
      setMcpStatus(data);
    } catch (err) {
      setMcpError(err instanceof Error ? err.message : 'Unable to reach Easy 3D MCP server.');
    } finally {
      if (!quiet) setMcpLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  useEffect(() => {
    if (!open || tab !== 'mcp') return;
    setMcpStatus(null);
    setMcpTestResult(null);
    setTokenNotice(null);
    setAntigravityNotice(null);
    if (!settings.mcpEnabled) return;
    void fetchMcpStatus();
    void refreshAntigravityStatus();
    const timer = window.setInterval(() => void fetchMcpStatus(true), 2000);
    return () => window.clearInterval(timer);
  }, [open, tab, settings.mcpEnabled, fetchMcpStatus, refreshAntigravityStatus]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const copyText = (key: string, value: string) => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(value).catch(() => {});
    }
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1800);
  };

  const handleRotateToken = async () => {
    setRotatingToken(true);
    setMcpError(null);
    setTokenNotice(null);
    try {
      if (mcpStatus?.tokenSource === 'desktop' && desktopBridge?.rotateDesktopMcpToken) {
        const res = await desktopBridge.rotateDesktopMcpToken();
        if (!res.ok || !res.authToken) {
          throw new Error(res.error || 'Failed to rotate desktop token.');
        }
        setMcpStatus((prev) => (prev ? { ...prev, authToken: res.authToken! } : prev));
        await refreshAntigravityStatus();
        setTokenNotice(
          res.antigravitySynced
            ? 'Token rotated and synced to the Antigravity plugin.'
            : 'Token rotated. Update any connected AI clients with the new token.'
        );
        return;
      }
      const resp = await fetch('/api/mcp/token/rotate', {
        method: 'POST',
        headers: { 'X-Requested-With': 'Easy3D-Studio' },
      });
      const data = (await resp.json()) as { authToken?: string; error?: string };
      if (!resp.ok) {
        throw new Error(data.error || `Failed to rotate token (HTTP ${resp.status})`);
      }
      if (data.authToken) {
        setMcpStatus((prev) => (prev ? { ...prev, authToken: data.authToken! } : prev));
      }
    } catch (err) {
      setMcpError(err instanceof Error ? err.message : 'Could not rotate token.');
    } finally {
      setRotatingToken(false);
    }
  };

  const handleInstallAntigravityPlugin = async () => {
    if (!desktopBridge?.installAntigravityPlugin) return;
    setInstallingAntigravity(true);
    setMcpError(null);
    setAntigravityNotice(null);
    try {
      const res = await desktopBridge.installAntigravityPlugin();
      if (!res.ok) {
        throw new Error(res.error || 'Failed to install Antigravity plugin.');
      }
      await refreshAntigravityStatus();
      setAntigravityNotice(
        'Installed to ~/.gemini/config/plugins/easy-3d-studio. Ready in your next Antigravity chat (restart Antigravity to see it in the Plugins sidebar).'
      );
    } catch (err) {
      setMcpError(err instanceof Error ? err.message : 'Failed to install Antigravity plugin.');
    } finally {
      setInstallingAntigravity(false);
    }
  };

  const handleRunLiveMcpTest = async () => {
    setMcpTesting(true);
    setMcpTestResult(null);
    try {
      const resp = await fetch('/api/mcp/test-command', {
        method: 'POST',
        headers: { 'X-Requested-With': 'Easy3D-Studio' },
      });
      const data = (await resp.json()) as { ok?: boolean; message?: string; error?: string };
      if (!resp.ok || !data.ok) {
        setMcpTestResult({
          ok: false,
          text: data.error || data.message || 'MCP live test failed.',
        });
      } else {
        setMcpTestResult({
          ok: true,
          text: data.message || 'Live MCP build succeeded in viewport.',
        });
        fetchMcpStatus();
      }
    } catch (err) {
      setMcpTestResult({
        ok: false,
        text: err instanceof Error ? err.message : 'Could not run live MCP test.',
      });
    } finally {
      setMcpTesting(false);
    }
  };

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
    { id: 'general', label: 'General & Grid', icon: <Settings className="w-4 h-4" /> },
    { id: 'printer', label: 'Build Plate & Printer', icon: <Printer className="w-4 h-4" /> },
    { id: 'viewport', label: 'Viewport & Controls', icon: <Monitor className="w-4 h-4" /> },
    { id: 'appearance', label: 'Appearance', icon: <Palette className="w-4 h-4" /> },
    { id: 'mcp', label: 'MCP Agent Bridge', icon: <Plug className="w-4 h-4" /> },
    { id: 'shortcuts', label: 'Keyboard Shortcuts', icon: <Keyboard className="w-4 h-4" /> },
  ];

  const applyAccentPreset = (preset: Exclude<AccentPreset, 'custom'>) => {
    const p = ACCENT_PRESETS[preset];
    onChangeTheme({
      ...theme,
      accentPreset: preset,
      primaryAccent: p.primary,
      secondaryAccent: p.secondary,
    });
  };

  const applyMode = (nextMode: 'dark' | 'light') => {
    const base = nextMode === 'dark' ? DEFAULT_THEME : DEFAULT_LIGHT_THEME;
    onChangeTheme({
      ...base,
      accentPreset: theme.accentPreset,
      primaryAccent: theme.primaryAccent,
      secondaryAccent: theme.secondaryAccent,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.58)' }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl h-[540px] max-h-[86vh] rounded-xl border shadow-2xl flex flex-col overflow-hidden"
        style={{
          backgroundColor: 'var(--e3d-surface)',
          borderColor: 'var(--e3d-border)',
          color: 'var(--e3d-text)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="h-12 px-4 border-b flex items-center justify-between shrink-0"
          style={{ borderColor: 'var(--e3d-border)' }}
        >
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4" style={{ color: 'var(--e3d-accent)' }} />
            <h2 className="text-sm font-semibold">Settings</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md hover:opacity-80 cursor-pointer"
            style={{ color: 'var(--e3d-text-muted)' }}
            title="Close Settings (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Two-column Body */}
        <div className="flex-1 flex min-h-0">
          {/* Left Category Sidebar */}
          <nav
            className="w-52 border-r p-2 space-y-1 shrink-0 overflow-y-auto"
            style={{
              backgroundColor: 'var(--e3d-bg)',
              borderColor: 'var(--e3d-border)',
            }}
          >
            {tabs.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-left transition-colors cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--e3d-surface)' : 'transparent',
                    color: active ? 'var(--e3d-accent)' : 'var(--e3d-text)',
                    outline: active ? '1px solid var(--e3d-border)' : 'none',
                  }}
                >
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Content Pane */}
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {/* GENERAL & GRID */}
            {tab === 'general' && (
              <>
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--e3d-text-muted)' }}>
                    Units & Grid Snapping
                  </h3>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <span className="text-xs font-medium block">Measurement Units</span>
                      <div className="grid grid-cols-2 gap-1.5">
                        {([
                          { id: 'mm', label: 'Millimeters (mm)' },
                          { id: 'in', label: 'Inches (in)' },
                        ] as const).map((u) => (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => onChangeUnits(u.id)}
                            className="py-1.5 px-2 rounded-md border text-xs font-medium cursor-pointer"
                            style={{
                              backgroundColor: units === u.id ? 'var(--e3d-accent)' : 'var(--e3d-surface-2)',
                              borderColor: units === u.id ? 'var(--e3d-accent)' : 'var(--e3d-border)',
                              color: units === u.id ? 'var(--e3d-accent-fg)' : 'var(--e3d-text)',
                            }}
                          >
                            {u.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <span className="text-xs font-medium block">Grid Snap Increment</span>
                      <select
                        value={gridStepMm}
                        onChange={(e) => onChangeGridStep(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 text-xs rounded-md border outline-none cursor-pointer"
                        style={{
                          backgroundColor: 'var(--e3d-surface-2)',
                          borderColor: 'var(--e3d-border)',
                          color: 'var(--e3d-text)',
                        }}
                      >
                        <option value={0.5}>0.5 mm (Fine)</option>
                        <option value={1}>1 mm (Standard)</option>
                        <option value={2}>2 mm</option>
                        <option value={5}>5 mm</option>
                        <option value={10}>10 mm (Coarse)</option>
                      </select>
                    </div>
                  </div>

                  <label className="flex items-center justify-between p-2.5 rounded-lg border cursor-pointer" style={{ borderColor: 'var(--e3d-border)', backgroundColor: 'var(--e3d-surface-2)' }}>
                    <div>
                      <span className="text-xs font-medium block">Snap to Grid</span>
                      <span className="text-[11px]" style={{ color: 'var(--e3d-text-muted)' }}>
                        Align dragged parts, face push/pull, and corner scaling to grid increments.
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={snapEnabled}
                      onChange={onToggleSnap}
                      className="w-4 h-4 cursor-pointer"
                    />
                  </label>
                </div>

                <div className="space-y-3 pt-3 border-t" style={{ borderColor: 'var(--e3d-border)' }}>
                  <h3 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--e3d-text-muted)' }}>
                    Autosave, History & Startup
                  </h3>
                  <label className="flex items-center justify-between p-2.5 rounded-lg border cursor-pointer" style={{ borderColor: 'var(--e3d-border)', backgroundColor: 'var(--e3d-surface-2)' }}>
                    <div>
                      <span className="text-xs font-medium block">Automatic Crash-Recovery Backup</span>
                      <span className="text-[11px]" style={{ color: 'var(--e3d-text-muted)' }}>
                        Continuously saves your scene locally so work can be restored after a browser close.
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.autosaveEnabled}
                      onChange={(e) => onChangeSettings({ ...settings, autosaveEnabled: e.target.checked })}
                      className="w-4 h-4 cursor-pointer"
                    />
                  </label>

                  <div className="grid grid-cols-3 gap-3">
                    <label className="space-y-1">
                      <span className="text-xs font-medium block">Autosave Delay</span>
                      <select
                        disabled={!settings.autosaveEnabled}
                        value={settings.autosaveDelaySec}
                        onChange={(e) => onChangeSettings({ ...settings, autosaveDelaySec: Number(e.target.value) })}
                        className="w-full px-2.5 py-1.5 text-xs rounded-md border outline-none cursor-pointer disabled:opacity-40"
                        style={{
                          backgroundColor: 'var(--e3d-surface-2)',
                          borderColor: 'var(--e3d-border)',
                          color: 'var(--e3d-text)',
                        }}
                      >
                        <option value={2}>Instant (2 sec)</option>
                        <option value={10}>10 seconds</option>
                        <option value={30}>30 seconds</option>
                        <option value={60}>1 minute</option>
                      </select>
                    </label>

                    <label className="space-y-1">
                      <span className="text-xs font-medium block">Undo History Steps</span>
                      <select
                        value={settings.undoLimit}
                        onChange={(e) => onChangeSettings({ ...settings, undoLimit: Number(e.target.value) })}
                        className="w-full px-2.5 py-1.5 text-xs rounded-md border outline-none cursor-pointer"
                        style={{
                          backgroundColor: 'var(--e3d-surface-2)',
                          borderColor: 'var(--e3d-border)',
                          color: 'var(--e3d-text)',
                        }}
                      >
                        <option value={20}>20 steps</option>
                        <option value={40}>40 steps</option>
                        <option value={80}>80 steps</option>
                      </select>
                    </label>

                  </div>

                  <div className="pt-1 flex items-center justify-between">
                    <span className="text-xs" style={{ color: 'var(--e3d-text-muted)' }}>
                      Side panel widths: Left {Math.round(settings.leftPanelWidth)}px · Right {Math.round(settings.rightPanelWidth)}px
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeSettings({
                          ...settings,
                          leftPanelWidth: DEFAULT_APP_SETTINGS.leftPanelWidth,
                          rightPanelWidth: DEFAULT_APP_SETTINGS.rightPanelWidth,
                        })
                      }
                      className="px-2.5 py-1 rounded-md border text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                      style={{
                        backgroundColor: 'var(--e3d-surface-2)',
                        borderColor: 'var(--e3d-border)',
                      }}
                    >
                      <RotateCcw className="w-3 h-3" />
                      Reset Panel Sizes
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* BUILD PLATE & PRINTER */}
            {tab === 'printer' && (
              <div className="space-y-4">
                <div className="space-y-1">
                  <h3 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--e3d-text-muted)' }}>
                    Build Plate & 3D Printer Volume
                  </h3>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--e3d-text-muted)' }}>
                    Enable a fixed 3D printer build volume, or uncheck it to model freely with a build plate that automatically scales to your model&apos;s footprint.
                  </p>
                </div>

                {/* Optional 3D Printer Build Volume Checkbox */}
                <label
                  className="flex items-center justify-between p-3 rounded-lg border cursor-pointer"
                  style={{
                    borderColor: buildPlate.useBuildVolume ? 'var(--e3d-accent)' : 'var(--e3d-border)',
                    backgroundColor: 'var(--e3d-surface-2)',
                  }}
                >
                  <div>
                    <span className="text-xs font-semibold block">Use 3D Printer Build Volume</span>
                    <span className="text-[11px]" style={{ color: 'var(--e3d-text-muted)' }}>
                      {buildPlate.useBuildVolume
                        ? 'Build plate matches your chosen printer bed and flags parts outside the print volume.'
                        : 'Free modeling mode: build plate automatically resizes around your model with no print limits.'}
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={buildPlate.useBuildVolume}
                    onChange={(e) =>
                      onChangeBuildPlate({ ...buildPlate, useBuildVolume: e.target.checked })
                    }
                    className="w-4 h-4 cursor-pointer shrink-0 ml-3"
                  />
                </label>

                {buildPlate.useBuildVolume && (
                  <>
                    <label className="space-y-1 block">
                      <span className="text-xs font-medium block">Active Printer Preset</span>
                      <select
                        value={buildPlate.presetId}
                        onChange={(e) => {
                          const allPresets = [...BUILD_PLATE_PRESETS, ...customPrinters];
                          const preset = allPresets.find((p) => p.presetId === e.target.value);
                          if (preset) {
                            onChangeBuildPlate({ ...buildPlate, ...preset });
                          }
                        }}
                        className="w-full px-3 py-2 text-xs rounded-md border outline-none cursor-pointer"
                        style={{
                          backgroundColor: 'var(--e3d-surface-2)',
                          borderColor: 'var(--e3d-border)',
                          color: 'var(--e3d-text)',
                        }}
                      >
                        {customPrinters.length > 0 && (
                          <optgroup label="My Saved Printers">
                            {customPrinters.map((p) => (
                              <option key={p.presetId} value={p.presetId}>
                                {p.name} ({p.widthMm} × {p.depthMm} × {p.heightMm} mm)
                              </option>
                            ))}
                          </optgroup>
                        )}
                        <optgroup label="Built-in Printers">
                          {BUILD_PLATE_PRESETS.map((p) => (
                            <option key={p.presetId} value={p.presetId}>
                              {p.name} ({p.widthMm} × {p.depthMm} × {p.heightMm} mm)
                            </option>
                          ))}
                        </optgroup>
                      </select>
                    </label>

                    <div className="grid grid-cols-3 gap-3">
                      <label className="space-y-1">
                        <span className="text-xs font-medium block">Bed Width X (mm)</span>
                        <input
                          type="number"
                          min={60}
                          max={600}
                          value={buildPlate.widthMm}
                          onChange={(e) =>
                            onChangeBuildPlate({
                              ...buildPlate,
                              presetId: 'custom',
                              name: 'Custom Printer',
                              widthMm: Math.max(60, Math.min(600, Number(e.target.value) || 200)),
                            })
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-mono rounded-md border outline-none"
                          style={{
                            backgroundColor: 'var(--e3d-surface-2)',
                            borderColor: 'var(--e3d-border)',
                            color: 'var(--e3d-text)',
                          }}
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-xs font-medium block">Bed Depth Z (mm)</span>
                        <input
                          type="number"
                          min={60}
                          max={600}
                          value={buildPlate.depthMm}
                          onChange={(e) =>
                            onChangeBuildPlate({
                              ...buildPlate,
                              presetId: 'custom',
                              name: 'Custom Printer',
                              depthMm: Math.max(60, Math.min(600, Number(e.target.value) || 200)),
                            })
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-mono rounded-md border outline-none"
                          style={{
                            backgroundColor: 'var(--e3d-surface-2)',
                            borderColor: 'var(--e3d-border)',
                            color: 'var(--e3d-text)',
                          }}
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-xs font-medium block">Max Height Y (mm)</span>
                        <input
                          type="number"
                          min={60}
                          max={600}
                          value={buildPlate.heightMm}
                          onChange={(e) =>
                            onChangeBuildPlate({
                              ...buildPlate,
                              presetId: 'custom',
                              name: 'Custom Printer',
                              heightMm: Math.max(60, Math.min(600, Number(e.target.value) || 200)),
                            })
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-mono rounded-md border outline-none"
                          style={{
                            backgroundColor: 'var(--e3d-surface-2)',
                            borderColor: 'var(--e3d-border)',
                            color: 'var(--e3d-text)',
                          }}
                        />
                      </label>
                    </div>

                    {/* Add & Save Custom Printer for Future Use */}
                    <div
                      className="p-3 rounded-lg border space-y-2.5"
                      style={{
                        backgroundColor: 'var(--e3d-surface-2)',
                        borderColor: 'var(--e3d-border)',
                      }}
                    >
                      <span className="text-xs font-semibold block">Add & Save My Printer</span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={newPrinterName}
                          onChange={(e) => setNewPrinterName(e.target.value)}
                          placeholder="Printer name (e.g. Voron 2.4)"
                          className="sm:col-span-2 px-2.5 py-1.5 text-xs rounded-md border outline-none"
                          style={{
                            backgroundColor: 'var(--e3d-surface)',
                            borderColor: 'var(--e3d-border)',
                            color: 'var(--e3d-text)',
                          }}
                        />
                        <div className="sm:col-span-2 grid grid-cols-3 gap-2">
                          <label className="space-y-0.5">
                            <span className="text-[10px]" style={{ color: 'var(--e3d-text-muted)' }}>Width X (mm)</span>
                            <input
                              type="number"
                              min={40}
                              max={1000}
                              value={newPrinterW}
                              onChange={(e) => setNewPrinterW(Math.max(40, Number(e.target.value) || 200))}
                              className="w-full px-2 py-1 text-xs font-mono rounded border outline-none"
                              style={{ backgroundColor: 'var(--e3d-surface)', borderColor: 'var(--e3d-border)', color: 'var(--e3d-text)' }}
                            />
                          </label>
                          <label className="space-y-0.5">
                            <span className="text-[10px]" style={{ color: 'var(--e3d-text-muted)' }}>Depth Z (mm)</span>
                            <input
                              type="number"
                              min={40}
                              max={1000}
                              value={newPrinterD}
                              onChange={(e) => setNewPrinterD(Math.max(40, Number(e.target.value) || 200))}
                              className="w-full px-2 py-1 text-xs font-mono rounded border outline-none"
                              style={{ backgroundColor: 'var(--e3d-surface)', borderColor: 'var(--e3d-border)', color: 'var(--e3d-text)' }}
                            />
                          </label>
                          <label className="space-y-0.5">
                            <span className="text-[10px]" style={{ color: 'var(--e3d-text-muted)' }}>Height Y (mm)</span>
                            <input
                              type="number"
                              min={40}
                              max={1000}
                              value={newPrinterH}
                              onChange={(e) => setNewPrinterH(Math.max(40, Number(e.target.value) || 200))}
                              className="w-full px-2 py-1 text-xs font-mono rounded border outline-none"
                              style={{ backgroundColor: 'var(--e3d-surface)', borderColor: 'var(--e3d-border)', color: 'var(--e3d-text)' }}
                            />
                          </label>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const trimmed = newPrinterName.trim();
                          if (!trimmed) return;
                          onSaveCustomPrinter({
                            name: trimmed,
                            widthMm: newPrinterW,
                            depthMm: newPrinterD,
                            heightMm: newPrinterH,
                          });
                          setNewPrinterName('');
                        }}
                        disabled={!newPrinterName.trim()}
                        className="w-full py-1.5 px-3 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
                        style={{
                          backgroundColor: 'var(--e3d-accent)',
                          color: 'var(--e3d-accent-fg)',
                        }}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Save Printer Profile
                      </button>

                      {/* Saved Custom Printers List */}
                      {customPrinters.length > 0 && (
                        <div className="pt-2 border-t space-y-1" style={{ borderColor: 'var(--e3d-border)' }}>
                          <span className="text-[11px] font-medium block" style={{ color: 'var(--e3d-text-muted)' }}>
                            Saved Printers
                          </span>
                          {customPrinters.map((cp) => (
                            <div
                              key={cp.presetId}
                              className="flex items-center justify-between gap-2 px-2 py-1 rounded text-xs"
                              style={{
                                backgroundColor:
                                  buildPlate.presetId === cp.presetId ? 'var(--e3d-surface-hover)' : 'var(--e3d-surface)',
                              }}
                            >
                              <button
                                type="button"
                                onClick={() => onChangeBuildPlate({ ...buildPlate, ...cp })}
                                className="flex-1 text-left truncate cursor-pointer"
                              >
                                <span className="font-medium">{cp.name}</span>
                                <span className="ml-2 font-mono text-[11px]" style={{ color: 'var(--e3d-text-muted)' }}>
                                  {cp.widthMm}×{cp.depthMm}×{cp.heightMm}mm
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteCustomPrinter(cp.presetId)}
                                className="p-1 rounded text-red-500 hover:opacity-80 cursor-pointer"
                                title="Delete saved printer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                )}

                <div className="space-y-2 pt-1">
                  {[
                    {
                      key: 'showPlate' as const,
                      title: 'Show Build Plate Surface',
                      desc: 'Render the reference workplane underneath your model.',
                      show: true,
                    },
                    {
                      key: 'showGrid' as const,
                      title: 'Show 1-Unit Grid Squares (1 mm / 1 in)',
                      desc: 'Divides the build plate into exact 1 mm × 1 mm or 1 in × 1 in squares based on your selected units.',
                      show: true,
                    },
                    {
                      key: 'showVolumeBox' as const,
                      title: 'Show Printable Volume Wireframe Cage',
                      desc: 'Outline the maximum height and width boundaries of your active printer.',
                      show: buildPlate.useBuildVolume,
                    },
                  ]
                    .filter((item) => item.show)
                    .map((item) => (
                      <label
                        key={item.key}
                        className="flex items-center justify-between p-2.5 rounded-lg border cursor-pointer"
                        style={{ borderColor: 'var(--e3d-border)', backgroundColor: 'var(--e3d-surface-2)' }}
                      >
                        <div>
                          <span className="text-xs font-medium block">{item.title}</span>
                          <span className="text-[11px]" style={{ color: 'var(--e3d-text-muted)' }}>
                            {item.desc}
                          </span>
                        </div>
                        <input
                          type="checkbox"
                          checked={buildPlate[item.key]}
                          onChange={(e) => onChangeBuildPlate({ ...buildPlate, [item.key]: e.target.checked })}
                          className="w-4 h-4 cursor-pointer shrink-0 ml-3"
                        />
                      </label>
                    ))}
                </div>
              </div>
            )}

            {/* VIEWPORT & CONTROLS */}
            {tab === 'viewport' && (
              <div className="space-y-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--e3d-text-muted)' }}>
                  Camera, Axes & Shading
                </h3>

                <label className="flex items-center justify-between p-2.5 rounded-lg border cursor-pointer" style={{ borderColor: 'var(--e3d-border)', backgroundColor: 'var(--e3d-surface-2)' }}>
                  <div>
                    <span className="text-xs font-medium block">Show Viewport Coordinate Axes (Red X / Green Y / Blue Z)</span>
                    <span className="text-[11px]" style={{ color: 'var(--e3d-text-muted)' }}>
                      Displays the live 3D orientation arrows and expandable camera views menu in the top-right corner.
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.showAxisGizmo}
                    onChange={(e) => onChangeSettings({ ...settings, showAxisGizmo: e.target.checked })}
                    className="w-4 h-4 cursor-pointer shrink-0 ml-3"
                  />
                </label>

                <div className="space-y-1.5">
                  <span className="text-xs font-medium block">Shading Style</span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {([
                      { id: 'solid', label: 'Solid' },
                      { id: 'solid-edges', label: 'Solid + Edges' },
                      { id: 'wireframe', label: 'Wireframe' },
                      { id: 'xray', label: 'X-Ray' },
                    ] as Array<{ id: ShadingMode; label: string }>).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => onChangeShadingMode(s.id)}
                        className="py-1.5 px-2 rounded-md border text-xs font-medium cursor-pointer"
                        style={{
                          backgroundColor: shadingMode === s.id ? 'var(--e3d-accent)' : 'var(--e3d-surface-2)',
                          borderColor: shadingMode === s.id ? 'var(--e3d-accent)' : 'var(--e3d-border)',
                          color: shadingMode === s.id ? 'var(--e3d-accent-fg)' : 'var(--e3d-text)',
                        }}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center justify-between p-2.5 rounded-lg border cursor-pointer" style={{ borderColor: 'var(--e3d-border)', backgroundColor: 'var(--e3d-surface-2)' }}>
                  <div>
                    <span className="text-xs font-medium block">Orthographic Camera Projection</span>
                    <span className="text-[11px]" style={{ color: 'var(--e3d-text-muted)' }}>
                      Removes perspective foreshortening for precision CAD alignment.
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={isOrthographic}
                    onChange={onToggleOrthographic}
                    className="w-4 h-4 cursor-pointer"
                  />
                </label>

                <div className="space-y-1.5 pt-2">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium">Mouse Scroll Zoom Sensitivity</span>
                    <span className="font-mono tabular-nums">{settings.zoomSpeed.toFixed(1)}×</span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={2.4}
                    step={0.1}
                    value={settings.zoomSpeed}
                    onChange={(e) => onChangeSettings({ ...settings, zoomSpeed: Number(e.target.value) })}
                    className="w-full e3d-slider"
                  />
                </div>

                <label className="flex items-center justify-between p-2.5 rounded-lg border cursor-pointer" style={{ borderColor: 'var(--e3d-border)', backgroundColor: 'var(--e3d-surface-2)' }}>
                  <div>
                    <span className="text-xs font-medium block">Invert Mouse Wheel Zoom</span>
                    <span className="text-[11px]" style={{ color: 'var(--e3d-text-muted)' }}>
                      Reverses scroll-up and scroll-down zoom direction.
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.invertZoom}
                    onChange={(e) => onChangeSettings({ ...settings, invertZoom: e.target.checked })}
                    className="w-4 h-4 cursor-pointer"
                  />
                </label>
              </div>
            )}

            {/* APPEARANCE */}
            {tab === 'appearance' && (
              <div className="space-y-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--e3d-text-muted)' }}>
                  Theme & Workspace Styling
                </h3>

                <div className="grid grid-cols-2 gap-2">
                  {(['dark', 'light'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => applyMode(m)}
                      className="py-2 rounded-lg border text-xs font-semibold capitalize cursor-pointer"
                      style={{
                        backgroundColor: theme.mode === m ? 'var(--e3d-accent)' : 'var(--e3d-surface-2)',
                        borderColor: theme.mode === m ? 'var(--e3d-accent)' : 'var(--e3d-border)',
                        color: theme.mode === m ? 'var(--e3d-accent-fg)' : 'var(--e3d-text)',
                      }}
                    >
                      {m} Mode
                    </button>
                  ))}
                </div>

                <div className="space-y-1.5">
                  <span className="text-xs font-medium block">Accent Color Preset</span>
                  <div className="grid grid-cols-5 gap-2">
                    {(Object.keys(ACCENT_PRESETS) as Array<Exclude<AccentPreset, 'custom'>>).map((key) => {
                      const p = ACCENT_PRESETS[key];
                      const active = theme.accentPreset === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => applyAccentPreset(key)}
                          className="flex flex-col items-center gap-1.5 py-2 px-1 rounded-lg border text-[11px] font-medium cursor-pointer"
                          style={{
                            backgroundColor: active ? 'var(--e3d-surface-hover)' : 'var(--e3d-surface-2)',
                            borderColor: active ? p.primary : 'var(--e3d-border)',
                          }}
                        >
                          <span className="w-4 h-4 rounded-full" style={{ backgroundColor: p.primary }} />
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenThemeEditor();
                    }}
                    className="py-2 px-3 rounded-lg border text-xs font-medium flex items-center justify-center gap-2 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--e3d-surface-2)',
                      borderColor: 'var(--e3d-border)',
                    }}
                  >
                    <Palette className="w-3.5 h-3.5" style={{ color: 'var(--e3d-accent)' }} />
                    Full Theme & Color Editor...
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenToolbarCustomizer();
                    }}
                    className="py-2 px-3 rounded-lg border text-xs font-medium flex items-center justify-center gap-2 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--e3d-surface-2)',
                      borderColor: 'var(--e3d-border)',
                    }}
                  >
                    <Sliders className="w-3.5 h-3.5" style={{ color: 'var(--e3d-accent)' }} />
                    Customize Toolbars...
                  </button>
                </div>
              </div>
            )}

            {/* MCP AGENT BRIDGE */}
            {tab === 'mcp' && (() => {
              const snippet = getLocalMcpSetup(mcpClientTab, mcpStatus?.mcpEndpointUrl || window.location.origin + '/mcp', mcpStatus?.authToken || '<YOUR_MCP_TOKEN>', /Win/i.test(navigator.platform));
              const chatService = CHAT_MCP_SERVICES.find(service => service.id === mcpChatTab)!;
              const connectedCount = settings.mcpEnabled && mcpStatus?.enabled
                ? mcpStatus.viewportClientsConnected : 0;
              const maskedToken = mcpStatus?.authToken
                ? `${mcpStatus.authToken.slice(0, 6)}${'•'.repeat(24)}${mcpStatus.authToken.slice(-4)}`
                : 'Loading...';

              return (
                <div className="space-y-4">
                  <label className="flex items-center justify-between gap-4 rounded-lg border p-3" style={{borderColor:'var(--e3d-border)',backgroundColor:'var(--e3d-surface-2)'}}>
                    <span><strong className="block text-sm">Enable MCP bridge</strong><span className="text-xs" style={{color:'var(--e3d-text-muted)'}}>Allow external AI tools to read and modify the current scene.</span></span>
                    <input type="checkbox" role="switch" checked={settings.mcpEnabled} onChange={e=>onChangeSettings({...settings,mcpEnabled:e.target.checked})} className="h-5 w-5 shrink-0 cursor-pointer" />
                  </label>
                  {mcpApplyError && (
                    <div role="alert" className="flex items-center gap-2 text-xs" style={{ color: '#ef4444' }}>
                      {mcpApplyError}
                      <button type="button" onClick={onRetryMcp} className="underline cursor-pointer">Retry</button>
                    </div>
                  )}
                  {settings.mcpEnabled && <fieldset data-mcp-controls className="space-y-4 min-w-0">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <h3 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--e3d-text-muted)' }}>
                        Connect External AI Agents (MCP)
                      </h3>
                      <p className="text-xs leading-relaxed" style={{ color: 'var(--e3d-text-muted)' }}>
                        Connect Gemini CLI, Claude Desktop, Cursor, or any Streamable HTTP MCP client to build, carve, hollow, and edit 3D models live inside Easy 3D.
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {onOpenHelpGuide && (
                        <button
                          type="button"
                          onClick={() => onOpenHelpGuide('mcp-guide')}
                          className="px-2.5 py-1.5 rounded-md border text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                          style={{
                            backgroundColor: 'var(--e3d-surface-2)',
                            borderColor: 'var(--e3d-border)',
                            color: 'var(--e3d-text)',
                          }}
                          title="Read the searchable MCP Agent Setup Guide inside Easy 3D"
                        >
                          <BookOpen className="w-3.5 h-3.5" style={{ color: 'var(--e3d-accent)' }} />
                          Read Guide
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          downloadSupportDoc('Easy3D_MCP_Setup_Guide.docx').catch((err) => {
                            setMcpError(err instanceof Error ? err.message : 'Failed to download setup guide.');
                          });
                        }}
                        className="px-2.5 py-1.5 rounded-md border text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                        style={{
                          backgroundColor: 'var(--e3d-surface-2)',
                          borderColor: 'var(--e3d-border)',
                          color: 'var(--e3d-text)',
                        }}
                        title="Download the Easy 3D MCP Technical User Guide (.docx)"
                      >
                        <FileDown className="w-3.5 h-3.5" />
                        .docx
                      </button>
                      <button
                        type="button"
                        onClick={() => void fetchMcpStatus()}
                        disabled={mcpLoading}
                        className="px-2.5 py-1.5 rounded-md border text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        style={{
                          backgroundColor: 'var(--e3d-surface-2)',
                          borderColor: 'var(--e3d-border)',
                          color: 'var(--e3d-text)',
                        }}
                        title="Refresh MCP bridge status"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${mcpLoading ? 'animate-spin' : ''}`} />
                        Refresh
                      </button>
                    </div>
                  </div>

                  {mcpError && (
                    <div
                      className="p-2.5 rounded-lg border text-xs"
                      style={{
                        backgroundColor: 'rgba(239, 68, 68, 0.1)',
                        borderColor: '#ef4444',
                        color: '#ef4444',
                      }}
                    >
                      {mcpError}
                    </div>
                  )}

                  {/* Bridge Live State + Quick Test */}
                  <div
                    className="p-3 rounded-lg border flex flex-wrap items-center justify-between gap-3"
                    style={{
                      backgroundColor: 'var(--e3d-surface-2)',
                      borderColor: 'var(--e3d-border)',
                    }}
                  >
                    <div className="space-y-0.5">
                      <div role="status" className="flex items-center gap-2 text-xs font-semibold">
                        <span
                          className="w-2 h-2 rounded-full inline-block"
                          style={{
                            backgroundColor: !settings.mcpEnabled ? '#808080' : connectedCount > 0 ? '#22c55e' : '#f59e0b',
                          }}
                        />
                        {!settings.mcpEnabled ? 'MCP bridge is off' : connectedCount > 0
                          ? `Live Viewport Bridge Ready (${connectedCount} active tab${connectedCount > 1 ? 's' : ''})`
                          : 'Waiting for Live Viewport Bridge...'}
                      </div>
                      <p className="text-[11px]" style={{ color: 'var(--e3d-text-muted)' }}>
                        {!settings.mcpEnabled
                          ? 'Turn on the bridge to enable connection controls and the live test.'
                          : connectedCount === 0
                          ? 'Waiting for the local viewport to connect.'
                          : 'The viewport is connected. The live test adds a sample block to the current project.'}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={handleRunLiveMcpTest}
                      disabled={mcpTesting || connectedCount === 0}
                      className="px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                      style={{
                        backgroundColor: 'var(--e3d-accent)',
                        color: 'var(--e3d-accent-fg)',
                      }}
                    >
                      <Play className="w-3.5 h-3.5" />
                      {mcpTesting ? 'Building via MCP...' : 'Run Live MCP Test'}
                    </button>
                  </div>

                  {mcpTestResult && (
                    <div
                      className="p-2.5 rounded-lg border text-xs flex items-center justify-between gap-3"
                      style={{
                        backgroundColor: mcpTestResult.ok
                          ? 'rgba(34, 197, 94, 0.1)'
                          : 'rgba(239, 68, 68, 0.1)',
                        borderColor: mcpTestResult.ok ? '#22c55e' : '#ef4444',
                        color: mcpTestResult.ok ? '#22c55e' : '#ef4444',
                      }}
                    >
                      <span>{mcpTestResult.text}</span>
                      {mcpTestResult.ok && (
                        <button
                          type="button"
                          onClick={onClose}
                          className="px-2 py-1 rounded border text-[11px] font-semibold shrink-0 cursor-pointer"
                          style={{ borderColor: 'currentColor' }}
                        >
                          View Model
                        </button>
                      )}
                    </div>
                  )}

                  {/* Endpoint URL & Bearer Auth Token */}
                  <div className="space-y-2.5">
                    <div className="space-y-1">
                      <span className="text-xs font-medium block">MCP Endpoint URL</span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          readOnly
                          value={mcpStatus?.mcpEndpointUrl || `${window.location.origin}/mcp`}
                          className="flex-1 px-2.5 py-1.5 text-xs font-mono rounded-md border outline-none"
                          style={{
                            backgroundColor: 'var(--e3d-surface-2)',
                            borderColor: 'var(--e3d-border)',
                            color: 'var(--e3d-text)',
                          }}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            copyText('url', mcpStatus?.mcpEndpointUrl || `${window.location.origin}/mcp`)
                          }
                          className="px-2.5 py-1.5 rounded-md border text-xs font-medium flex items-center gap-1 cursor-pointer shrink-0"
                          style={{
                            backgroundColor: 'var(--e3d-surface-2)',
                            borderColor: 'var(--e3d-border)',
                            color: 'var(--e3d-text)',
                          }}
                        >
                          {copiedKey === 'url' ? <Check className="w-3.5 h-3.5 text-green-500" /> : <Copy className="w-3.5 h-3.5" />}
                          {copiedKey === 'url' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium">Bearer Auth Token</span>
                        <span className="text-[11px]" style={{ color: 'var(--e3d-text-muted)' }}>
                          {mcpStatus?.tokenSource === 'desktop' ? 'Stored securely on this computer'
                            : mcpStatus?.tokenSource === 'env' ? 'Managed by MCP_AUTH_TOKEN'
                            : mcpStatus?.tokenSource === 'session' ? 'Session token · reconnect after restarting Studio'
                            : 'Session token · configure MCP_AUTH_TOKEN for persistence'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          readOnly
                          value={showToken ? mcpStatus?.authToken || '' : maskedToken}
                          className="flex-1 px-2.5 py-1.5 text-xs font-mono rounded-md border outline-none"
                          style={{
                            backgroundColor: 'var(--e3d-surface-2)',
                            borderColor: 'var(--e3d-border)',
                            color: 'var(--e3d-text)',
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => setShowToken((v) => !v)}
                          className="p-1.5 rounded-md border cursor-pointer shrink-0"
                          style={{
                            backgroundColor: 'var(--e3d-surface-2)',
                            borderColor: 'var(--e3d-border)',
                            color: 'var(--e3d-text)',
                          }}
                          title={showToken ? 'Hide token' : 'Reveal token'}
                        >
                          {showToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          disabled={!mcpStatus?.authToken}
                          onClick={() => mcpStatus?.authToken && copyText('token', mcpStatus.authToken)}
                          className="px-2.5 py-1.5 rounded-md border text-xs font-medium flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-40"
                          style={{
                            backgroundColor: 'var(--e3d-surface-2)',
                            borderColor: 'var(--e3d-border)',
                            color: 'var(--e3d-text)',
                          }}
                          title="Copy raw Bearer token (without 'Bearer ' prefix)"
                        >
                          {copiedKey === 'token' ? <Check className="w-3.5 h-3.5 text-green-500" /> : <Copy className="w-3.5 h-3.5" />}
                          {copiedKey === 'token' ? 'Copied' : 'Copy'}
                        </button>
                        {(mcpStatus?.tokenSource === 'ephemeral' ||
                          (mcpStatus?.tokenSource === 'desktop' && Boolean(desktopBridge?.rotateDesktopMcpToken))) && (
                          <button
                            type="button"
                            disabled={rotatingToken}
                            onClick={handleRotateToken}
                            className="px-2.5 py-1.5 rounded-md border text-xs font-medium cursor-pointer shrink-0 disabled:opacity-40"
                            style={{
                              backgroundColor: 'var(--e3d-surface-2)',
                              borderColor: 'var(--e3d-border)',
                              color: 'var(--e3d-text)',
                            }}
                            title="Generate a fresh Bearer token (revokes the previous token)"
                          >
                            {rotatingToken ? '...' : 'Rotate'}
                          </button>
                        )}
                      </div>
                      {tokenNotice && (
                        <p className="text-[11px] text-green-500">{tokenNotice}</p>
                      )}
                    </div>
                  </div>

                  {/* Client Configuration Snippets */}
                  <div className="space-y-2">
                    <div className="space-y-1.5">
                      <span className="text-xs font-semibold">Local AI clients</span>
                      <div className="flex flex-wrap items-center gap-1">
                        {LOCAL_MCP_CLIENTS.map((client) => (
                          <button
                            key={client.id}
                            type="button"
                            aria-pressed={mcpClientTab === client.id}
                            onClick={() => setMcpClientTab(client.id)}
                            className="px-2 py-1 rounded text-[11px] font-medium border cursor-pointer"
                            style={{
                              backgroundColor:
                                mcpClientTab === client.id ? 'var(--e3d-accent)' : 'var(--e3d-surface-2)',
                              borderColor:
                                mcpClientTab === client.id ? 'var(--e3d-accent)' : 'var(--e3d-border)',
                              color:
                                mcpClientTab === client.id ? 'var(--e3d-accent-fg)' : 'var(--e3d-text)',
                            }}
                          >
                            {client.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--e3d-text-muted)' }}>
                      {snippet.instructions}
                    </p>

                    {mcpClientTab === 'antigravity' && (
                      <div className="space-y-2">
                        {desktopBridge?.installAntigravityPlugin && (
                          <div
                            className="rounded-lg border p-2.5 flex flex-wrap items-center justify-between gap-2"
                            style={{
                              backgroundColor: 'var(--e3d-surface-2)',
                              borderColor: 'var(--e3d-border)',
                            }}
                          >
                            <div className="space-y-0.5">
                              <div className="text-xs font-semibold">Antigravity Plugin (One-Click Setup)</div>
                              <div className="text-[11px]" style={{ color: 'var(--e3d-text-muted)' }}>
                                {antigravityStatus?.installed
                                  ? antigravityStatus.tokenMatches
                                    ? 'Installed & synced with your current token'
                                    : 'Installed — token out of date'
                                  : 'Not installed yet (~/.gemini/config/plugins/easy-3d-studio)'}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={installingAntigravity || !mcpStatus?.authToken}
                              onClick={handleInstallAntigravityPlugin}
                              className="px-2.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer shrink-0 disabled:opacity-40"
                              style={{
                                backgroundColor: 'var(--e3d-accent)',
                                color: 'var(--e3d-accent-fg)',
                              }}
                            >
                              {installingAntigravity
                                ? 'Installing...'
                                : antigravityStatus?.installed
                                  ? antigravityStatus.tokenMatches
                                    ? 'Reinstall Antigravity Plugin'
                                    : 'Sync Antigravity Token'
                                  : 'Install Antigravity Plugin'}
                            </button>
                            {antigravityNotice && (
                              <p className="w-full text-[11px] text-green-500 leading-relaxed">
                                {antigravityNotice}
                              </p>
                            )}
                          </div>
                        )}
                        <div
                          className="rounded-lg border px-3 py-2 flex items-center justify-between gap-2"
                          style={{
                            backgroundColor: 'var(--e3d-bg)',
                            borderColor: 'var(--e3d-border)',
                          }}
                        >
                          <code
                            className="text-[11px] font-mono truncate select-all"
                            style={{ color: 'var(--e3d-text)' }}
                          >
                            {getAntigravityCliCommand(
                              mcpStatus?.mcpEndpointUrl || `${window.location.origin}/mcp`,
                              mcpStatus?.authToken || '<YOUR_MCP_TOKEN>'
                            )}
                          </code>
                          <button
                            type="button"
                            disabled={!mcpStatus?.authToken}
                            onClick={() =>
                              mcpStatus?.authToken &&
                              copyText(
                                'agy-cli',
                                getAntigravityCliCommand(
                                  mcpStatus?.mcpEndpointUrl || `${window.location.origin}/mcp`,
                                  mcpStatus.authToken
                                )
                              )
                            }
                            className="flex items-center gap-1 text-[11px] font-medium cursor-pointer shrink-0 disabled:opacity-40"
                            style={{ color: 'var(--e3d-accent)' }}
                          >
                            {copiedKey === 'agy-cli' ? (
                              <>
                                <Check className="w-3 h-3" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                Copy CLI
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    )}

                    <div
                      className="rounded-lg border overflow-hidden"
                      style={{
                        backgroundColor: 'var(--e3d-bg)',
                        borderColor: 'var(--e3d-border)',
                      }}
                    >
                      <div
                        className="px-3 py-1.5 border-b flex items-center justify-between text-[11px]"
                        style={{
                          backgroundColor: 'var(--e3d-surface-2)',
                          borderColor: 'var(--e3d-border)',
                          color: 'var(--e3d-text-muted)',
                        }}
                      >
                        <span className="font-mono truncate">{snippet.filename}</span>
                        <button
                          type="button"
                          disabled={!mcpStatus?.authToken}
                          onClick={() => copyText('snippet', snippet.code)}
                          className="flex items-center gap-1 font-medium cursor-pointer shrink-0 ml-2"
                          style={{ color: 'var(--e3d-accent)' }}
                        >
                          {copiedKey === 'snippet' ? (
                            <>
                              <Check className="w-3 h-3" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              Copy Config
                            </>
                          )}
                        </button>
                      </div>
                      <pre
                        className="p-3 text-[11px] font-mono overflow-x-auto leading-relaxed select-all"
                        style={{ color: 'var(--e3d-text)' }}
                      >
                        {snippet.code}
                      </pre>
                    </div>
                  </div>

                  <div className="space-y-2 rounded-lg border p-3" style={{ borderColor: 'var(--e3d-border)' }}>
                    <span className="text-xs font-semibold">Chat services</span>
                    <div className="flex flex-wrap gap-1">
                      {CHAT_MCP_SERVICES.map(service => (
                        <button key={service.id} type="button" aria-pressed={mcpChatTab === service.id}
                          onClick={() => setMcpChatTab(service.id)}
                          className="px-2 py-1 rounded text-[11px] font-medium border cursor-pointer"
                          style={{ borderColor: 'var(--e3d-border)', backgroundColor: mcpChatTab === service.id ? 'var(--e3d-surface-hover)' : 'var(--e3d-surface-2)', color: 'var(--e3d-text)' }}>
                          {service.label}
                        </button>
                      ))}
                    </div>
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--e3d-text-muted)' }}>{chatService.text}</p>
                    <a href={chatService.url} target="_blank" rel="noreferrer" className="text-xs underline"
                      style={{ color: 'var(--e3d-accent)' }}>Connection guide</a>
                  </div>

                  {/* Available 3D Modeling Tools Catalog */}
                  <div className="space-y-1.5">
                    <span className="text-xs font-medium block">
                      Exposed 3D Modeling Tools ({mcpStatus?.tools.length ?? 18})
                    </span>
                    <div
                      className="rounded-lg border divide-y max-h-44 overflow-y-auto text-xs"
                      style={{
                        backgroundColor: 'var(--e3d-surface-2)',
                        borderColor: 'var(--e3d-border)',
                      }}
                    >
                      {(mcpStatus?.tools || []).map((t) => (
                        <div
                          key={t.name}
                          className="px-3 py-2 flex items-start justify-between gap-3"
                          style={{ borderColor: 'var(--e3d-border)' }}
                        >
                          <code
                            className="font-mono text-[11px] font-semibold shrink-0"
                            style={{ color: 'var(--e3d-accent)' }}
                          >
                            {t.name}
                          </code>
                          <span className="text-[11px] text-right" style={{ color: 'var(--e3d-text-muted)' }}>
                            {t.description}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                  </fieldset>}
                </div>
              );
            })()}

            {/* KEYBOARD SHORTCUTS */}
            {tab === 'shortcuts' && (
              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--e3d-text-muted)' }}>
                  Windows Keyboard Shortcuts
                </h3>
                <div
                  className="rounded-lg border divide-y text-xs"
                  style={{
                    backgroundColor: 'var(--e3d-surface-2)',
                    borderColor: 'var(--e3d-border)',
                  }}
                >
                  {SHORTCUT_LIST.map((row) => (
                    <div
                      key={row.keys}
                      className="px-3 py-2 flex items-center justify-between gap-4"
                      style={{ borderColor: 'var(--e3d-border)' }}
                    >
                      <span>{row.desc}</span>
                      <kbd
                        className="px-2 py-0.5 rounded border font-mono text-[11px] shrink-0"
                        style={{
                          backgroundColor: 'var(--e3d-surface)',
                          borderColor: 'var(--e3d-border)',
                          color: 'var(--e3d-accent)',
                        }}
                      >
                        {row.keys}
                      </kbd>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div
          className="px-4 py-2.5 border-t flex items-center justify-between shrink-0"
          style={{ borderColor: 'var(--e3d-border)' }}
        >
          <button
            type="button"
            onClick={() => onChangeSettings(DEFAULT_APP_SETTINGS)}
            className="text-xs hover:underline cursor-pointer"
            style={{ color: 'var(--e3d-text-muted)' }}
          >
            Reset Preferences to Defaults
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-md text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor: 'var(--e3d-accent)',
              color: 'var(--e3d-accent-fg)',
            }}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
