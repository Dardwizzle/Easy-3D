import {
  ACCENT_PRESETS,
  AppSettings,
  CustomPrinterProfile,
  ProjectSnapshot,
  ThemeConfig,
  ToolbarVisibility,
} from '../types/model';

const DB_NAME = 'easy3d_studio_db';
const DB_VERSION = 1;
const STORE_NAME = 'autosaves';
const AUTOSAVE_KEY = 'latest_session';
const RECENT_PROJECTS_KEY = 'recent_projects';

export async function loadRecentProjects(): Promise<ProjectSnapshot[]> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const request = tx.objectStore(STORE_NAME).get(RECENT_PROJECTS_KEY);
      request.onsuccess = () => resolve(Array.isArray(request.result) ? request.result : []);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function rememberRecentProject(snapshot: ProjectSnapshot): Promise<ProjectSnapshot[]> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const request = store.get(RECENT_PROJECTS_KEY);
      let projects: ProjectSnapshot[] = [];
      request.onsuccess = () => {
        const previous: ProjectSnapshot[] = Array.isArray(request.result) ? request.result : [];
        projects = [snapshot, ...previous.filter(project => project.projectName !== snapshot.projectName)].slice(0, 10);
        store.put(projects, RECENT_PROJECTS_KEY);
      };
      tx.oncomplete = () => resolve(projects);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
const THEME_STORAGE_KEY = 'easy3d_theme_v1';
const SAVED_THEMES_KEY = 'easy3d_saved_themes_v1';
const TOOLBAR_STORAGE_KEY = 'easy3d_toolbar_v1';
const SETTINGS_STORAGE_KEY = 'easy3d_settings_v1';
const CUSTOM_PRINTERS_STORAGE_KEY = 'easy3d_custom_printers_v1';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveAutosaveSnapshot(snapshot: ProjectSnapshot): Promise<boolean> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(snapshot, AUTOSAVE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}

export async function loadAutosaveSnapshot(): Promise<ProjectSnapshot | null> {
  try {
    const db = await openDatabase();
    const result = await new Promise<ProjectSnapshot | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(AUTOSAVE_KEY);
      req.onsuccess = () => resolve((req.result as ProjectSnapshot) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function clearAutosaveSnapshot(): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(AUTOSAVE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore
  }
}

export const DEFAULT_THEME: ThemeConfig = {
  mode: 'dark',
  accentPreset: 'orange',
  primaryAccent: '#f97316',
  secondaryAccent: '#fbbf24',
  uiBg: '#121212',
  uiSurface: '#202020',
  viewportBg: '#191919',
  plateColor: '#272727',
  minorGridColor: '#4c5d7a',
  majorGridColor: '#98aac0',
  measurementColor: '#facc15',
};

export const DEFAULT_LIGHT_THEME: ThemeConfig = {
  mode: 'light',
  accentPreset: 'blue',
  primaryAccent: '#2563eb',
  secondaryAccent: '#0ea5e9',
  uiBg: '#eef1f5',
  uiSurface: '#ffffff',
  viewportBg: '#dde3ec',
  plateColor: '#e4eaf2',
  minorGridColor: '#101724',
  majorGridColor: '#03060b',
  measurementColor: '#facc15',
};

export const DEFAULT_TOOLBAR: ToolbarVisibility = {
  transform: true,
  primitives: true,
  booleans: true,
  modify: true,
  arrange: true,
  inspect: true,
};

export const DEFAULT_APP_SETTINGS: AppSettings = {
  mcpEnabled: false,
  autosaveEnabled: true,
  autosaveDelaySec: 2,
  undoLimit: 40,
  startupScene: 'empty',
  zoomSpeed: 1.0,
  invertZoom: false,
  showAxisGizmo: true,
  leftPanelWidth: 248,
  rightPanelWidth: 312,
};

export function switchThemeMode(theme: ThemeConfig, mode: ThemeConfig['mode']): ThemeConfig {
  if (theme.mode === mode) return theme;
  const previous = theme.mode === 'dark' ? DEFAULT_THEME : DEFAULT_LIGHT_THEME;
  const next = mode === 'dark' ? DEFAULT_THEME : DEFAULT_LIGHT_THEME;
  return {
    ...next,
    accentPreset: theme.accentPreset,
    primaryAccent: theme.primaryAccent,
    secondaryAccent: theme.secondaryAccent,
    measurementColor: theme.measurementColor,
    plateColor: theme.plateColor === previous.plateColor ? next.plateColor : theme.plateColor,
    minorGridColor: theme.minorGridColor === previous.minorGridColor ? next.minorGridColor : theme.minorGridColor,
    majorGridColor: theme.majorGridColor === previous.majorGridColor ? next.majorGridColor : theme.majorGridColor,
  };
}

export interface SavedTheme {
  name: string;
  theme: ThemeConfig;
}

export function loadSavedThemes(): SavedTheme[] {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVED_THEMES_KEY) ?? '[]');
    if (!Array.isArray(saved)) return [];
    return saved.filter((entry) => {
      if (typeof entry?.name !== 'string' || !entry.name.trim() || !entry.theme) return false;
      const { mode, accentPreset, ...colors } = entry.theme;
      return (mode === 'light' || mode === 'dark') &&
        (accentPreset === 'custom' || Object.hasOwn(ACCENT_PRESETS, accentPreset)) &&
        Object.keys(DEFAULT_THEME).every(key =>
          key === 'mode' || key === 'accentPreset' || /^#[0-9a-f]{6}$/i.test(colors[key])
        );
    });
  } catch {
    return [];
  }
}

export function saveThemes(themes: SavedTheme[]): boolean {
  try {
    localStorage.setItem(SAVED_THEMES_KEY, JSON.stringify(themes));
    return true;
  } catch {
    return false;
  }
}

export function loadThemeConfig(): ThemeConfig {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) return DEFAULT_THEME;
    const saved = JSON.parse(raw);
    // Upgrade only the previous stock dark surfaces, retaining custom choices.
    if (saved.mode === 'dark' && saved.uiBg === '#0f1217' &&
        saved.uiSurface === '#171b22' && saved.viewportBg === '#131720') {
      saved.uiBg = DEFAULT_THEME.uiBg;
      saved.uiSurface = DEFAULT_THEME.uiSurface;
      saved.viewportBg = DEFAULT_THEME.viewportBg;
      if (saved.accentPreset === 'blue' && saved.primaryAccent === '#3b82f6' &&
          saved.secondaryAccent === '#38bdf8') return DEFAULT_THEME;
    }
    const defaults = saved.mode === 'light' ? DEFAULT_LIGHT_THEME : DEFAULT_THEME;
    return { ...defaults, ...saved };
  } catch {
    return DEFAULT_THEME;
  }
}

export function saveThemeConfig(theme: ThemeConfig): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(theme));
  } catch {
    // Ignore
  }
}

export function loadToolbarConfig(): ToolbarVisibility {
  try {
    const raw = localStorage.getItem(TOOLBAR_STORAGE_KEY);
    if (!raw) return DEFAULT_TOOLBAR;
    return { ...DEFAULT_TOOLBAR, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_TOOLBAR;
  }
}

export function saveToolbarConfig(config: ToolbarVisibility): void {
  try {
    localStorage.setItem(TOOLBAR_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore
  }
}

export function loadAppSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_APP_SETTINGS;
    // Always start with MCP bridge off on launch so it never stays enabled across restarts or reinstalls.
    return { ...DEFAULT_APP_SETTINGS, ...JSON.parse(raw), mcpEnabled: false };
  } catch {
    return DEFAULT_APP_SETTINGS;
  }
}

export function saveAppSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ ...settings, mcpEnabled: false }));
  } catch {
    // Ignore
  }
}

export function loadCustomPrinters(): CustomPrinterProfile[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PRINTERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomPrinters(printers: CustomPrinterProfile[]): void {
  try {
    localStorage.setItem(CUSTOM_PRINTERS_STORAGE_KEY, JSON.stringify(printers));
  } catch {
    // Ignore
  }
}
