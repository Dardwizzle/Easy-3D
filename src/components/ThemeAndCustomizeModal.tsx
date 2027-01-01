import React from 'react';
import { Moon, RotateCcw, Sun, X } from 'lucide-react';
import {
  ACCENT_PRESETS,
  AccentPreset,
  ThemeConfig,
  ToolbarVisibility,
} from '../types/model';
import {
  DEFAULT_LIGHT_THEME, DEFAULT_THEME, DEFAULT_TOOLBAR,
  loadSavedThemes, saveThemes, switchThemeMode,
} from '../engine/storage';

interface ThemeAndCustomizeModalProps {
  mode: 'theme' | 'toolbars' | null;
  onClose: () => void;
  theme: ThemeConfig;
  onChangeTheme: (next: ThemeConfig) => void;
  toolbarVisibility: ToolbarVisibility;
  onChangeToolbar: (next: ToolbarVisibility) => void;
}

const TOOLBAR_LABELS: Array<{ key: keyof ToolbarVisibility; label: string; desc: string }> = [
  { key: 'transform', label: 'Transform & Direct Resize', desc: 'Direct Push/Pull, Move, Rotate, Scale gizmos and Grid Snap' },
  { key: 'primitives', label: 'Primitives', desc: 'Cube, Sphere, Cylinder, Cone, Torus, Gear & drag-and-drop shapes' },
  { key: 'booleans', label: 'Subtract, Combine & Intersect', desc: 'Cut holes, fuse overlapping solids, and keep shared overlaps' },
  { key: 'modify', label: 'Modify & Detail', desc: 'Split, Hollow / Resin, Emboss, Fillet & Chamfer' },
  { key: 'arrange', label: 'Arrange & Grounding', desc: 'Settle Flat, Mirror, and Align tools' },
  { key: 'inspect', label: 'Inspect & Repair', desc: 'Measuring tool, Mesh Repair, and Grid toggle' },
];

export const ThemeAndCustomizeModal: React.FC<ThemeAndCustomizeModalProps> = ({
  mode,
  onClose,
  theme,
  onChangeTheme,
  toolbarVisibility,
  onChangeToolbar,
}) => {
  const [savedThemes, setSavedThemes] = React.useState(loadSavedThemes);
  const [themeName, setThemeName] = React.useState('');
  const [message, setMessage] = React.useState('');
  const [pending, setPending] = React.useState<'replace' | 'delete' | null>(null);
  React.useEffect(() => {
    setMessage('');
    setPending(null);
    setThemeName('');
    if (mode === 'theme') setSavedThemes(loadSavedThemes());
  }, [mode]);

  if (!mode) return null;

  const name = themeName.trim();
  const existing = savedThemes.find(item => item.name.toLowerCase() === name.toLowerCase());
  const saveNamedTheme = (remove: boolean) => {
    if (!name) return;
    const next = savedThemes.filter(item => item !== existing);
    if (!remove) next.push({ name, theme: { ...theme } });
    if (!saveThemes(next)) {
      setMessage('Could not save changes. Check local storage.');
      return;
    }
    setSavedThemes(next);
    setPending(null);
    setMessage(remove ? 'Theme deleted.' : 'Theme saved on this computer.');
    if (remove) setThemeName('');
  };

  const setDarkOrLight = (targetMode: 'dark' | 'light') => {
    onChangeTheme(switchThemeMode(theme, targetMode));
  };

  const applyAccentPreset = (preset: Exclude<AccentPreset, 'custom'>) => {
    const colors = ACCENT_PRESETS[preset];
    onChangeTheme({
      ...theme,
      accentPreset: preset,
      primaryAccent: colors.primary,
      secondaryAccent: colors.secondary,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.55)' }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl border shadow-2xl overflow-hidden"
        style={{
          backgroundColor: 'var(--e3d-surface)',
          borderColor: 'var(--e3d-border)',
          color: 'var(--e3d-text)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-4 py-3 border-b flex items-center justify-between"
          style={{ borderColor: 'var(--e3d-border)' }}
        >
          <h2 className="text-sm font-semibold">
            {mode === 'theme' ? 'Theme & Color Editor' : 'Customize Toolbars'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:opacity-80 cursor-pointer"
            style={{ color: 'var(--e3d-text-muted)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-5 max-h-[75vh] overflow-y-auto">
          {mode === 'theme' ? (
            <>
              <div className="space-y-2 text-xs">
                <label className="block font-semibold" htmlFor="saved-theme">Saved Themes</label>
                <div className="flex gap-2">
                  <select
                    id="saved-theme"
                    className="min-w-0 flex-1 rounded border px-2 py-1.5"
                    style={{ backgroundColor: 'var(--e3d-surface-2)', borderColor: 'var(--e3d-border)' }}
                    value={existing?.name ?? ''}
                    onChange={event => {
                      setThemeName(event.target.value);
                      setPending(null);
                      setMessage('');
                    }}
                  >
                    <option value="">Choose a saved theme</option>
                    {savedThemes.map(item => <option key={item.name} value={item.name}>{item.name}</option>)}
                  </select>
                  <button type="button" disabled={!existing} className="px-2 cursor-pointer disabled:opacity-50"
                    onClick={() => {
                      if (!existing) return;
                      onChangeTheme({ ...existing.theme });
                      setPending(null);
                      setMessage('Theme loaded.');
                    }}>
                    Load
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    aria-label="Theme name"
                    placeholder="Theme name"
                    value={themeName}
                    maxLength={48}
                    className="min-w-0 flex-1 rounded border px-2 py-1.5"
                    style={{ backgroundColor: 'var(--e3d-bg)', borderColor: 'var(--e3d-border)' }}
                    onChange={event => {
                      setThemeName(event.target.value);
                      setPending(null);
                      setMessage('');
                    }}
                  />
                  <button type="button" disabled={!name} className="px-2 py-1.5 rounded cursor-pointer disabled:opacity-50"
                    style={{ backgroundColor: 'var(--e3d-accent)', color: 'var(--e3d-accent-fg)' }}
                    onClick={() => existing ? setPending('replace') : saveNamedTheme(false)}>
                    Save Theme
                  </button>
                  {existing && (
                    <button type="button" className="cursor-pointer px-1 py-1.5" onClick={() => setPending('delete')}>
                      Delete
                    </button>
                  )}
                </div>
                {pending && (
                  <div className="flex items-center gap-3">
                    <span className="flex-1 break-all">{pending === 'delete' ? 'Delete' : 'Replace'} “{existing?.name}”?</span>
                    <button type="button" className="underline cursor-pointer" onClick={() => saveNamedTheme(pending === 'delete')}>Confirm</button>
                    <button type="button" className="cursor-pointer" onClick={() => setPending(null)}>Cancel</button>
                  </div>
                )}
                <p role="status">{message}</p>
              </div>

              {/* Dark / Light Mode */}
              <div className="space-y-2">
                <span className="text-xs font-semibold block">Appearance Mode</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDarkOrLight('dark')}
                    className="py-2 px-3 rounded-lg border text-xs font-medium flex items-center justify-center gap-2 cursor-pointer"
                    style={{
                      backgroundColor: theme.mode === 'dark' ? 'var(--e3d-accent)' : 'var(--e3d-surface-2)',
                      borderColor: theme.mode === 'dark' ? 'var(--e3d-accent)' : 'var(--e3d-border)',
                      color: theme.mode === 'dark' ? 'var(--e3d-accent-fg)' : 'var(--e3d-text)',
                    }}
                  >
                    <Moon className="w-3.5 h-3.5" />
                    Dark Mode (Default)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDarkOrLight('light')}
                    className="py-2 px-3 rounded-lg border text-xs font-medium flex items-center justify-center gap-2 cursor-pointer"
                    style={{
                      backgroundColor: theme.mode === 'light' ? 'var(--e3d-accent)' : 'var(--e3d-surface-2)',
                      borderColor: theme.mode === 'light' ? 'var(--e3d-accent)' : 'var(--e3d-border)',
                      color: theme.mode === 'light' ? 'var(--e3d-accent-fg)' : 'var(--e3d-text)',
                    }}
                  >
                    <Sun className="w-3.5 h-3.5" />
                    Light Mode
                  </button>
                </div>
              </div>

              {/* 5 Accent Color Presets */}
              <div className="space-y-2">
                <span className="text-xs font-semibold block">Accent Color Presets</span>
                <div className="grid grid-cols-5 gap-2">
                  {(Object.keys(ACCENT_PRESETS) as Array<Exclude<AccentPreset, 'custom'>>).map((key) => {
                    const p = ACCENT_PRESETS[key];
                    const active = theme.accentPreset === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => applyAccentPreset(key)}
                        className="py-2 px-1 rounded-lg border flex flex-col items-center gap-1.5 text-[11px] font-medium cursor-pointer"
                        style={{
                          backgroundColor: active ? 'var(--e3d-surface-hover)' : 'var(--e3d-surface-2)',
                          borderColor: active ? p.primary : 'var(--e3d-border)',
                        }}
                      >
                        <span
                          className="w-5 h-5 rounded-full border border-white/25"
                          style={{ backgroundColor: p.primary }}
                        />
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Custom Fine-Grained Color Pickers */}
              <div className="space-y-2.5 pt-2 border-t" style={{ borderColor: 'var(--e3d-border)' }}>
                <span className="text-xs font-semibold block">Custom Theme Colors</span>
                {[
                  { label: 'Primary Accent', key: 'primaryAccent' as const },
                  { label: 'Secondary Accent', key: 'secondaryAccent' as const },
                  { label: 'UI Background', key: 'uiBg' as const },
                  { label: 'Panel Surface', key: 'uiSurface' as const },
                  { label: '3D Viewport Background', key: 'viewportBg' as const },
                  { label: 'Build Plate', key: 'plateColor' as const },
                  { label: 'Minor Grid Lines', key: 'minorGridColor' as const },
                  { label: 'Major Grid Lines', key: 'majorGridColor' as const },
                  { label: 'Measurement Lines & Markers', key: 'measurementColor' as const },
                ].map((item) => (
                  <div key={item.key} className="flex items-center justify-between text-xs">
                    <span style={{ color: 'var(--e3d-text-muted)' }}>{item.label}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] uppercase">{theme[item.key]}</span>
                      <input
                        type="color"
                        aria-label={item.label}
                        value={theme[item.key]}
                        onChange={(e) =>
                          onChangeTheme({
                            ...theme,
                            accentPreset:
                              item.key === 'primaryAccent' || item.key === 'secondaryAccent'
                                ? 'custom'
                                : theme.accentPreset,
                            [item.key]: e.target.value,
                          })
                        }
                        className="w-7 h-6 rounded border cursor-pointer bg-transparent"
                        style={{ borderColor: 'var(--e3d-border)' }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-between pt-2">
                <button
                  type="button"
                  onClick={() => onChangeTheme(theme.mode === 'dark' ? DEFAULT_THEME : DEFAULT_LIGHT_THEME)}
                  className="px-3 py-1.5 rounded-md border text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--e3d-surface-2)',
                    borderColor: 'var(--e3d-border)',
                  }}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Defaults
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
            </>
          ) : (
            <>
              <p className="text-xs" style={{ color: 'var(--e3d-text-muted)' }}>
                Choose which tool groups appear in your quick toolbar ribbon. All functions remain available in the 3D Functions menu.
              </p>

              <div className="space-y-2">
                {TOOLBAR_LABELS.map((item) => (
                  <label
                    key={item.key}
                    className="flex items-start justify-between gap-3 p-2.5 rounded-lg border cursor-pointer"
                    style={{
                      backgroundColor: 'var(--e3d-surface-2)',
                      borderColor: 'var(--e3d-border)',
                    }}
                  >
                    <div>
                      <div className="text-xs font-medium">{item.label}</div>
                      <div className="text-[11px]" style={{ color: 'var(--e3d-text-muted)' }}>
                        {item.desc}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={toolbarVisibility[item.key]}
                      onChange={(e) =>
                        onChangeToolbar({
                          ...toolbarVisibility,
                          [item.key]: e.target.checked,
                        })
                      }
                      className="mt-0.5 cursor-pointer"
                    />
                  </label>
                ))}
              </div>

              <div className="flex justify-between pt-2">
                <button
                  type="button"
                  onClick={() => onChangeToolbar(DEFAULT_TOOLBAR)}
                  className="px-3 py-1.5 rounded-md border text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--e3d-surface-2)',
                    borderColor: 'var(--e3d-border)',
                  }}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Show All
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
            </>
          )}
        </div>
      </div>
    </div>
  );
};
