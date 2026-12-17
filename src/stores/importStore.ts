import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { ImportPreset } from './settingsStore';
import { isRawFilename, isCompanionFilename } from '../utils/image';

export const normalizeDateFormat = (df?: string): string => {
  if (!df) return '{year}/{year}-{month}-{day}';
  if (df === 'YYYY/YYYY-MM-DD' || df === 'YYYY / YYYY-MM-DD') return '{year}/{year}-{month}-{day}';
  if (df === 'YYYY/MM/DD' || df === 'YYYY / MM / DD') return '{year}/{month}/{day}';
  if (df === 'YYYY-MM-DD') return '{year}-{month}-{day}';
  if (df === 'YYYY/MM' || df === 'YYYY / MM') return '{year}/{month}';
  return df;
};

export interface ScannedFile {
  path: string;
  name: string;
  size: number;
  date: string | null;
  formatted_date: string | null;
  hash: string;
  already_imported: boolean;
  selected: boolean;
}

export type StructureMode = 'date' | 'custom' | 'project' | 'flat';
export type BackupStructureMode = 'same' | 'import_date' | 'custom';

export const DATE_FORMAT_OPTIONS = [
  { id: '{year}/{year}-{month}-{day}', label: 'YYYY / YYYY-MM-DD' },
  { id: '{year}/{month}/{day}', label: 'YYYY / MM / DD' },
  { id: '{year}-{month}-{day}', label: 'YYYY-MM-DD' },
  { id: '{year}/{month}', label: 'YYYY / MM' },
];

export interface ScanProgress {
  current: number;
  total: number;
  percent: number;
  current_file: string;
}

export interface SessionImportOverride {
  dateOverrideEnabled: boolean;
  dateOverride: string;
  editorialEnabled: boolean;
  title: string;
  description: string;
  artist: string;
  copyright: string;
  usageTerms: string;
}

interface ImportState {
  sourceDirectory: string | null;
  isSourceDisconnected: boolean;
  destinationDirectory: string | null;
  selectedLocationId: string | null;
  structureMode: StructureMode;
  dateFormat: string;
  customPattern: string;
  projectName: string;
  activePresetId: string | null;
  isPresetModified: boolean;
  directoryTemplate: string;
  scannedFiles: ScannedFile[];
  isScanning: boolean;
  scanProgress: ScanProgress | null;
  hideImported: boolean;
  targetCollectionId: string | null;
  newCollectionName: string;

  // Optional second-copy backup destination (persisted, opt-in default false)
  backupEnabled: boolean;
  backupDirectory: string | null;
  backupStructureMode: BackupStructureMode;
  backupCustomPattern: string;
  setBackupEnabled: (enabled: boolean) => void;
  setBackupDirectory: (path: string | null) => void;
  setBackupStructureMode: (mode: BackupStructureMode) => void;
  setBackupCustomPattern: (pattern: string) => void;
  getEffectiveBackupTemplate: () => string;

  // Session-specific import overrides (non-persistent)
  importDateOverrideEnabled: boolean;
  importDateOverride: string;
  importEditorialEnabled: boolean;
  importTitle: string;
  importDescription: string;
  importArtistOverride: string;
  importCopyrightOverride: string;
  importUsageTermsOverride: string;
  lastSessionImportOverride: SessionImportOverride | null;

  setImportDateOverrideEnabled: (enabled: boolean) => void;
  setImportDateOverride: (date: string) => void;
  setImportEditorialEnabled: (enabled: boolean) => void;
  setImportTitle: (title: string) => void;
  setImportDescription: (desc: string) => void;
  setImportArtistOverride: (artist: string) => void;
  setImportCopyrightOverride: (copyright: string) => void;
  setImportUsageTermsOverride: (usageTerms: string) => void;
  saveLastSessionOverride: () => void;
  applyLastSessionOverride: () => void;
  clearImportOverrides: () => void;
  
  setSourceDirectory: (path: string | null) => void;
  setIsSourceDisconnected: (disconnected: boolean) => void;
  setDestinationDirectory: (path: string | null, locationId?: string | null, markModified?: boolean) => void;
  setStructureMode: (mode: StructureMode) => void;
  setDateFormat: (format: string) => void;
  setCustomPattern: (pattern: string) => void;
  setProjectName: (name: string) => void;
  setTargetCollectionId: (id: string | null) => void;
  setNewCollectionName: (name: string) => void;
  setDirectoryTemplate: (template: string) => void;
  setActivePreset: (presetId: string | null, isModified?: boolean) => void;
  setPresetModified: (modified: boolean) => void;
  applyPreset: (preset: ImportPreset, resolvedPath?: string | null, resolvedLocationId?: string | null) => void;
  setScannedFiles: (files: Omit<ScannedFile, 'selected'>[]) => void;
  setIsScanning: (scanning: boolean) => void;
  setScanProgress: (progress: ScanProgress | null) => void;
  setHideImported: (hide: boolean) => void;
  toggleFileSelection: (path: string) => void;
  toggleGroupSelection: (paths: string[], forceState?: boolean) => void;
  toggleFormatSelection: (formatType: 'raw' | 'companion', forceState?: boolean) => void;
  getEffectiveTemplate: () => string;
}

export const useImportStore = create<ImportState>()(
  persist(
    (set, get) => ({
      sourceDirectory: null,
      isSourceDisconnected: false,
      destinationDirectory: null,
      selectedLocationId: null,
      structureMode: 'date',
      dateFormat: '{year}/{year}-{month}-{day}',
      customPattern: '{year}/{year}-{month}-{day}',
      projectName: '',
      activePresetId: 'default-std',
      isPresetModified: false,
      directoryTemplate: '{year}/{year}-{month}-{day}',
      scannedFiles: [],
      isScanning: false,
      scanProgress: null,
      hideImported: true,
      targetCollectionId: null,
      newCollectionName: '',

      backupEnabled: false,
      backupDirectory: null,
      backupStructureMode: 'same',
      backupCustomPattern: '{year}/{year}-{month}-{day}',
      setBackupEnabled: (backupEnabled) => set({ backupEnabled }),
      setBackupDirectory: (backupDirectory) => set({ backupDirectory }),
      setBackupStructureMode: (backupStructureMode) => set({ backupStructureMode }),
      setBackupCustomPattern: (backupCustomPattern) => set({ backupCustomPattern }),
      getEffectiveBackupTemplate: () => {
        const state = get();
        if (state.backupStructureMode === 'same') {
          return state.getEffectiveTemplate();
        }
        if (state.backupStructureMode === 'import_date') {
          const now = new Date();
          const yyyy = now.getFullYear();
          const mm = String(now.getMonth() + 1).padStart(2, '0');
          const dd = String(now.getDate()).padStart(2, '0');
          return `Import ${yyyy}-${mm}-${dd}`;
        }
        return state.backupCustomPattern.trim() || '{year}/{year}-{month}-{day}';
      },

      importDateOverrideEnabled: false,
      importDateOverride: '',
      importEditorialEnabled: false,
      importTitle: '',
      importDescription: '',
      importArtistOverride: '',
      importCopyrightOverride: '',
      importUsageTermsOverride: '',
      lastSessionImportOverride: null,

      setImportDateOverrideEnabled: (importDateOverrideEnabled) => set({ importDateOverrideEnabled }),
      setImportDateOverride: (importDateOverride) => set({ importDateOverride }),
      setImportEditorialEnabled: (importEditorialEnabled) => set({ importEditorialEnabled }),
      setImportTitle: (importTitle) => set({ importTitle }),
      setImportDescription: (importDescription) => set({ importDescription }),
      setImportArtistOverride: (importArtistOverride) => set({ importArtistOverride }),
      setImportCopyrightOverride: (importCopyrightOverride) => set({ importCopyrightOverride }),
      setImportUsageTermsOverride: (importUsageTermsOverride) => set({ importUsageTermsOverride }),

      saveLastSessionOverride: () => {
        const s = get();
        if (s.importDateOverrideEnabled || s.importEditorialEnabled) {
          set({
            lastSessionImportOverride: {
              dateOverrideEnabled: s.importDateOverrideEnabled,
              dateOverride: s.importDateOverride,
              editorialEnabled: s.importEditorialEnabled,
              title: s.importTitle,
              description: s.importDescription,
              artist: s.importArtistOverride,
              copyright: s.importCopyrightOverride,
              usageTerms: s.importUsageTermsOverride,
            },
          });
        }
      },

      applyLastSessionOverride: () => {
        const last = get().lastSessionImportOverride;
        if (!last) return;
        set({
          importDateOverrideEnabled: last.dateOverrideEnabled,
          importDateOverride: last.dateOverride,
          importEditorialEnabled: last.editorialEnabled,
          importTitle: last.title,
          importDescription: last.description,
          importArtistOverride: last.artist,
          importCopyrightOverride: last.copyright,
          importUsageTermsOverride: last.usageTerms,
        });
      },

      clearImportOverrides: () => set({
        importDateOverrideEnabled: false,
        importEditorialEnabled: false,
      }),

      setSourceDirectory: (path) => {
        const current = get().sourceDirectory;
        const isNew = path !== current;
        set({
          sourceDirectory: path,
          isSourceDisconnected: false,
          ...(isNew ? {
            importDateOverrideEnabled: false,
            importDateOverride: '',
            importEditorialEnabled: false,
            importTitle: '',
            importDescription: '',
            importArtistOverride: '',
            importCopyrightOverride: '',
            importUsageTermsOverride: '',
          } : {}),
        });
      },
      setIsSourceDisconnected: (disconnected) => set({ isSourceDisconnected: disconnected }),
      setTargetCollectionId: (id) => set({ targetCollectionId: id }),
      setNewCollectionName: (name) => set({ newCollectionName: name }),
      setDestinationDirectory: (path, locationId = null, markModified = true) => {
        const current = get();
        if (current.destinationDirectory === path && current.selectedLocationId === locationId) return;
        set((state) => ({
          destinationDirectory: path,
          selectedLocationId: locationId,
          isPresetModified: markModified ? true : state.isPresetModified,
        }));
      },
      setStructureMode: (mode) => {
        if (get().structureMode === mode) return;
        set({ structureMode: mode, isPresetModified: true });
        const template = get().getEffectiveTemplate();
        set({ directoryTemplate: template });
      },
      setDateFormat: (format) => {
        if (get().dateFormat === format) return;
        set({ dateFormat: format, isPresetModified: true });
        if (get().structureMode === 'date') {
          set({ directoryTemplate: format });
        }
      },
      setCustomPattern: (pattern) => {
        if (get().customPattern === pattern) return;
        set({ customPattern: pattern, isPresetModified: true });
        if (get().structureMode === 'custom') {
          set({ directoryTemplate: pattern });
        }
      },
      setProjectName: (name) => {
        if (get().projectName === name) return;
        set({ projectName: name, isPresetModified: true });
        if (get().structureMode === 'project') {
          set({ directoryTemplate: name });
        }
      },
      setDirectoryTemplate: (template) => set({ directoryTemplate: template }),
      setActivePreset: (presetId, isModified = false) => set({ activePresetId: presetId, isPresetModified: isModified }),
      setPresetModified: (modified) => set({ isPresetModified: modified }),
      applyPreset: (preset, resolvedPath = null, resolvedLocationId = null) => {
        const normalizedDateFormat = normalizeDateFormat(preset.dateFormat);
        const normalizedCustomPattern = preset.customPattern || '{year}/{year}-{month}-{day}';
        const normalizedProjectName = preset.projectName || '';

        let template = normalizedDateFormat;
        if (preset.structureMode === 'custom') {
          template = normalizedCustomPattern;
        } else if (preset.structureMode === 'project') {
          template = normalizedProjectName.trim() || 'Project';
        } else if (preset.structureMode === 'flat') {
          template = '';
        }

        let newDest = get().destinationDirectory;
        let newLocId = get().selectedLocationId;

        if (resolvedLocationId !== null && resolvedPath !== null) {
          newDest = resolvedPath;
          newLocId = resolvedLocationId;
        } else if (resolvedPath !== null) {
          newDest = resolvedPath;
          newLocId = null;
        } else if (preset.locationId) {
          newLocId = preset.locationId;
          if (resolvedPath) newDest = resolvedPath;
        } else if (preset.destinationPath) {
          newDest = preset.destinationPath;
          newLocId = null;
        }

        set({
          activePresetId: preset.id,
          isPresetModified: false,
          structureMode: preset.structureMode,
          dateFormat: normalizedDateFormat,
          customPattern: normalizedCustomPattern,
          projectName: normalizedProjectName,
          destinationDirectory: newDest,
          selectedLocationId: newLocId,
          directoryTemplate: template,
        });
      },
      setScannedFiles: (files) => set({ 
        scannedFiles: files.map(f => ({ ...f, selected: !f.already_imported })) 
      }),
      setIsScanning: (scanning) => set({ isScanning: scanning }),
      setScanProgress: (progress) => set({ scanProgress: progress }),
      setHideImported: (hide) => set({ hideImported: hide }),
      toggleFileSelection: (path) => set((state) => ({
        scannedFiles: state.scannedFiles.map(f => 
          f.path === path ? { ...f, selected: !f.selected } : f
        )
      })),
      toggleGroupSelection: (paths, forceState) => set((state) => ({
        scannedFiles: state.scannedFiles.map(f => 
          paths.includes(f.path) 
            ? { ...f, selected: forceState !== undefined ? forceState : !f.selected } 
            : f
        )
      })),
      toggleFormatSelection: (formatType, forceState) => set((state) => {
        const isMatch = (name: string) => 
          formatType === 'raw' ? isRawFilename(name) : isCompanionFilename(name);

        const candidateFiles = state.hideImported 
          ? state.scannedFiles.filter(f => isMatch(f.name) && !f.already_imported)
          : state.scannedFiles.filter(f => isMatch(f.name));

        const allSelected = candidateFiles.length > 0 && candidateFiles.every(f => f.selected);
        const targetState = forceState !== undefined ? forceState : !allSelected;

        return {
          scannedFiles: state.scannedFiles.map(f => {
            if (isMatch(f.name)) {
              if (state.hideImported && f.already_imported) return f;
              return { ...f, selected: targetState };
            }
            return f;
          })
        };
      }),
      getEffectiveTemplate: () => {
        const state = get();
        switch (state.structureMode) {
          case 'date':
            return state.dateFormat;
          case 'custom':
            return state.customPattern;
          case 'project':
            return state.projectName.trim() || 'Project';
          case 'flat':
            return '';
        }
      }
    }),
    {
      name: 'rapidready-import-storage',
      partialize: (state) => ({
        destinationDirectory: state.destinationDirectory,
        selectedLocationId: state.selectedLocationId,
        structureMode: state.structureMode,
        dateFormat: state.dateFormat,
        customPattern: state.customPattern,
        projectName: state.projectName,
        directoryTemplate: state.directoryTemplate,
        activePresetId: state.activePresetId,
        hideImported: state.hideImported,
        backupEnabled: state.backupEnabled,
        backupDirectory: state.backupDirectory,
        backupStructureMode: state.backupStructureMode,
        backupCustomPattern: state.backupCustomPattern,
      }),
    }
  )
);
