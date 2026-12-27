import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { invoke } from '@tauri-apps/api/core';
import { normalizePath } from '../utils/image';
import { ThemeMode } from '../utils/theme';
import { useLibraryStore } from './libraryStore';
import { resolveRapidRawList } from '../utils/rapidrawListSource';
import { isRapidRawDeveloper } from '../utils/rapidrawList';

export type RawDeveloperId = 'rapidraw' | 'darktable' | 'lightroom' | 'system' | 'custom';

export function getRawDeveloperDisplayName(
  rawDeveloper: RawDeveloperId,
  customPath: string | null,
  isEn = true
): string {
  switch (rawDeveloper) {
    case 'rapidraw':
      return 'RapidRAW';
    case 'darktable':
      return 'darktable';
    case 'lightroom':
      return 'Lightroom';
    case 'system':
      return isEn ? 'System Default' : 'System-Standard';
    case 'custom': {
      if (customPath) {
        const norm = customPath.replace(/\\/g, '/');
        const filename = norm.split('/').pop() || customPath;
        return filename.replace(/\.(app|exe)$/i, '');
      }
      return isEn ? 'Custom App' : 'Eigene App';
    }
    default:
      return 'RapidRAW';
  }
}

export async function openInConfiguredRawDeveloper(path: string): Promise<void> {
  const { rawDeveloper, customRawDeveloperPath, sendListToRapidRaw } = useSettingsStore.getState();

  // Experimental (opt-in): hand RapidRAW the whole visible list so its filmstrip matches the grid.
  // Falls back to the plain open below if there is no list or RapidRAW cannot be launched.
  if (sendListToRapidRaw && isRapidRawDeveloper(rawDeveloper, customRawDeveloperPath)) {
    const list = resolveRapidRawList(path);
    if (list) {
      try {
        await invoke('open_list_in_rapidraw', {
          paths: list.paths,
          active: list.active,
          title: list.title,
          developer: rawDeveloper,
          customPath: customRawDeveloperPath,
        });
        return;
      } catch (err) {
        console.warn('[RapidRAW list] Falling back to single-file open:', err);
      }
    }
  }

  await invoke('open_in_rapidraw', {
    path,
    developer: rawDeveloper,
    customPath: customRawDeveloperPath,
  });
}

export interface ArchiveLocation {
  id: string;
  name: string;
  path: string;
}

export interface ImportPreset {
  id: string;
  name: string;
  locationId: string | null;
  destinationPath?: string | null;
  structureMode: 'date' | 'custom' | 'project' | 'flat';
  dateFormat: string;
  customPattern: string;
  projectName: string;
}

interface SettingsState {
  autoDetect: boolean;
  verifyCopy: boolean;
  deleteSource: boolean;
  launchSystem: boolean;
  openRapidRaw: boolean;
  startupView: 'import' | 'library';
  rememberLastFolder: boolean;
  lastActiveFolder: { rootPath: string; folderPath: string } | null;
  lastActiveImagePath: { rootPath: string; path: string } | null;
  rememberLastViewMode: boolean;
  lastLibraryViewMode: 'grid' | 'loupe' | 'fullscreen';
  lastLibraryPath: string | null;
  gpsMapProvider: 'google' | 'osm';
  locations: ArchiveLocation[];
  recentPaths: string[];
  presets: ImportPreset[];
  checkForUpdates: boolean;
  includeBetaUpdates: boolean;
  dismissedUpdateVersion: string | null;
  dismissDefaultPicturesWarning: boolean;
  shortcutPreset: 'lightroom' | 'darktable';
  stackDefaultMaster: 'raw' | 'jpeg';
  enableFolderDeletion: boolean;
  allowDirectFolderDeletion: boolean;
  sidecarMode: 'rrdata' | 'dual' | 'xmp';
  xmpNaming: 'standard' | 'darktable';
  rawDeveloper: RawDeveloperId;
  customRawDeveloperPath: string | null;
  sendListToRapidRaw: boolean;
  defaultArtist: string;
  defaultCopyright: string;
  defaultUsageTerms: string;
  autoApplyEditorialOnImport: boolean;
  sidebarExpanded: boolean;
  theme: ThemeMode;

  setTheme: (theme: ThemeMode) => void;
  setSidebarExpanded: (expanded: boolean) => void;
  setDefaultArtist: (val: string) => void;
  setDefaultCopyright: (val: string) => void;
  setDefaultUsageTerms: (val: string) => void;
  setAutoApplyEditorialOnImport: (val: boolean) => void;
  setSidecarMode: (mode: 'rrdata' | 'dual' | 'xmp') => void;
  setXmpNaming: (mode: 'standard' | 'darktable') => void;
  setRawDeveloper: (dev: RawDeveloperId) => void;
  setCustomRawDeveloperPath: (path: string | null) => void;
  setSendListToRapidRaw: (val: boolean) => void;
  setAutoDetect: (val: boolean) => void;
  setDismissDefaultPicturesWarning: (val: boolean) => void;
  setVerifyCopy: (val: boolean) => void;
  setDeleteSource: (val: boolean) => void;
  setLaunchSystem: (val: boolean) => void;
  setOpenRapidRaw: (val: boolean) => void;
  setStartupView: (val: 'import' | 'library') => void;
  setRememberLastFolder: (val: boolean) => void;
  setLastActiveFolder: (val: { rootPath: string; folderPath: string } | null) => void;
  setLastActiveImagePath: (val: { rootPath: string; path: string } | null) => void;
  setRememberLastViewMode: (val: boolean) => void;
  setLastLibraryViewMode: (val: 'grid' | 'loupe' | 'fullscreen') => void;
  setLastLibraryPath: (val: string | null) => void;
  setGpsMapProvider: (val: 'google' | 'osm') => void;
  setShortcutPreset: (val: 'lightroom' | 'darktable') => void;
  setStackDefaultMaster: (val: 'raw' | 'jpeg') => void;
  setEnableFolderDeletion: (val: boolean) => void;
  setAllowDirectFolderDeletion: (val: boolean) => void;
  setCheckForUpdates: (val: boolean) => void;
  setIncludeBetaUpdates: (val: boolean) => void;
  setDismissedUpdateVersion: (val: string | null) => void;
  addLocation: (location: ArchiveLocation) => void;
  removeLocation: (id: string) => void;
  updateLocation: (id: string, name: string, path?: string) => void;
  addRecentPath: (path: string) => void;
  addPreset: (preset: ImportPreset) => void;
  removePreset: (id: string) => void;
  updatePreset: (id: string, updates: Partial<ImportPreset>) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set, get) => ({
      autoDetect: true,
      verifyCopy: true,
      deleteSource: false,
      launchSystem: false,
      openRapidRaw: false,
      startupView: 'library',
      rememberLastFolder: false,
      lastActiveFolder: null,
      lastActiveImagePath: null,
      rememberLastViewMode: false,
      lastLibraryViewMode: 'grid',
      lastLibraryPath: null,
      gpsMapProvider: 'google',
      locations: [],
      recentPaths: [],
      checkForUpdates: true,
      includeBetaUpdates: true,
      dismissedUpdateVersion: null,
      shortcutPreset: 'lightroom',
      stackDefaultMaster: 'raw',
      enableFolderDeletion: false,
      allowDirectFolderDeletion: false,
      sidecarMode: 'rrdata',
      xmpNaming: 'standard',
      rawDeveloper: 'rapidraw',
      customRawDeveloperPath: null,
      sendListToRapidRaw: false,
      defaultArtist: '',
      defaultCopyright: '',
      defaultUsageTerms: '',
      autoApplyEditorialOnImport: true,
      sidebarExpanded: true,
      theme: 'dark',
      presets: [
        {
          id: 'default-std',
          name: 'Standard',
          locationId: null,
          structureMode: 'date',
          dateFormat: '{year}/{year}-{month}-{day}',
          customPattern: '{year}/{year}-{month}-{day}',
          projectName: '',
        }
      ],
      
      setAutoDetect: (autoDetect) => set({ autoDetect }),
      setVerifyCopy: (verifyCopy) => set({ verifyCopy }),
      setDeleteSource: (deleteSource) => set({ deleteSource }),
      setLaunchSystem: (launchSystem) => set({ launchSystem }),
      setOpenRapidRaw: (openRapidRaw) => set({ openRapidRaw }),
      setStartupView: (startupView) => set({ startupView }),
      setRememberLastFolder: (rememberLastFolder) => set({ rememberLastFolder }),
      setLastActiveFolder: (lastActiveFolder) => set({ lastActiveFolder }),
      setLastActiveImagePath: (lastActiveImagePath) => set({ lastActiveImagePath }),
      setRememberLastViewMode: (rememberLastViewMode) => set({ rememberLastViewMode }),
      setLastLibraryViewMode: (lastLibraryViewMode) => set({ lastLibraryViewMode }),
      setTheme: (theme) => set({ theme }),
      setSidebarExpanded: (sidebarExpanded) => set({ sidebarExpanded }),
      setLastLibraryPath: (lastLibraryPath) => set({ lastLibraryPath }),
      setGpsMapProvider: (gpsMapProvider) => set({ gpsMapProvider }),
      setShortcutPreset: (shortcutPreset) => set({ shortcutPreset }),
      setStackDefaultMaster: (stackDefaultMaster) => set({ stackDefaultMaster }),
      setSidecarMode: (sidecarMode) => {
        set({ sidecarMode });
        invoke('set_sidecar_mode_cmd', { mode: sidecarMode }).catch(console.error);
      },
      setXmpNaming: (xmpNaming) => {
        set({ xmpNaming });
        invoke('set_xmp_naming_mode_cmd', { mode: xmpNaming }).catch(console.error);
      },
      setRawDeveloper: (rawDeveloper) => set({ rawDeveloper }),
      setCustomRawDeveloperPath: (customRawDeveloperPath) => set({ customRawDeveloperPath }),
      setSendListToRapidRaw: (sendListToRapidRaw) => set({ sendListToRapidRaw }),
      setDefaultArtist: (defaultArtist) => set({ defaultArtist }),
      setDefaultCopyright: (defaultCopyright) => set({ defaultCopyright }),
      setDefaultUsageTerms: (defaultUsageTerms) => set({ defaultUsageTerms }),
      setAutoApplyEditorialOnImport: (autoApplyEditorialOnImport) => set({ autoApplyEditorialOnImport }),
      setEnableFolderDeletion: (enableFolderDeletion) => set((state) => ({
        enableFolderDeletion,
        allowDirectFolderDeletion: enableFolderDeletion ? state.allowDirectFolderDeletion : false,
      })),
      setAllowDirectFolderDeletion: (allowDirectFolderDeletion) => set({ allowDirectFolderDeletion }),
      setCheckForUpdates: (checkForUpdates) => set((state) => ({
        checkForUpdates,
        // When checking for updates is turned off, also switch off includeBetaUpdates
        includeBetaUpdates: checkForUpdates ? state.includeBetaUpdates : false,
      })),
      setIncludeBetaUpdates: (includeBetaUpdates) => set({ includeBetaUpdates }),
      setDismissedUpdateVersion: (dismissedUpdateVersion) => set({ dismissedUpdateVersion }),
      dismissDefaultPicturesWarning: false,
      setDismissDefaultPicturesWarning: (dismissDefaultPicturesWarning) => set({ dismissDefaultPicturesWarning }),
      addLocation: (location) => set((state) => {
        if (state.locations.some(l => l.id === location.id || normalizePath(l.path) === normalizePath(location.path))) {
          return state;
        }
        return { locations: [...state.locations, location] };
      }),
      removeLocation: (id) => {
        const state = get();
        const target = state.locations.find((l) => l.id === id);
        const nextLocations = state.locations.filter((l) => l.id !== id);

        if (!target) {
          set({ locations: nextLocations });
          return;
        }

        const normTarget = normalizePath(target.path);

        const nextRecent = state.recentPaths.filter((p) => {
          const normP = normalizePath(p);
          return normP !== normTarget && !normP.startsWith(normTarget + '/');
        });

        let nextLastLibraryPath = state.lastLibraryPath;
        if (nextLastLibraryPath) {
          const normLast = normalizePath(nextLastLibraryPath);
          if (normLast === normTarget || normLast.startsWith(normTarget + '/')) {
            nextLastLibraryPath = nextLocations[0]?.path ?? null;
          }
        }

        set({
          locations: nextLocations,
          recentPaths: nextRecent,
          lastLibraryPath: nextLastLibraryPath,
        });

        useLibraryStore.getState().closeArchiveRoot(target.path, nextLocations[0]?.path ?? null);
      },
      updateLocation: (id, name, path) => set((state) => ({
        locations: state.locations.map(l => l.id === id ? { ...l, name, ...(path ? { path } : {}) } : l)
      })),
      addRecentPath: (path) => set((state) => {
        const filtered = state.recentPaths.filter(p => p !== path);
        return { recentPaths: [path, ...filtered].slice(0, 5) };
      }),
      addPreset: (preset) => set((state) => ({ presets: [...state.presets, preset] })),
      removePreset: (id) => set((state) => ({ presets: state.presets.filter(p => p.id !== id) })),
      updatePreset: (id, updates) => set((state) => ({
        presets: state.presets.map(p => p.id === id ? { ...p, ...updates } : p)
      })),
    }),
    {
      name: 'rapidready-settings',
      onRehydrateStorage: () => (state) => {
        if (state?.sidecarMode) {
          invoke('set_sidecar_mode_cmd', { mode: state.sidecarMode }).catch(console.error);
        }
        if (state?.xmpNaming) {
          invoke('set_xmp_naming_mode_cmd', { mode: state.xmpNaming }).catch(console.error);
        }
      },
    }
  )
);
