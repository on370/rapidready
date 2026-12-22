import { 
  Download, File, Terminal, CheckCircle2, Folder, 
  LayoutGrid, Rocket, RotateCcw, Zap, Bookmark, Copy, AlertTriangle
} from "lucide-react";
import { useState, useEffect, useRef, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { isGermanLang } from "../../../i18n";
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { useImportStore } from '../../../stores/importStore';
import { useLibraryStore, LibraryImage } from '../../../stores/libraryStore';
import { useLibraryUIStore } from '../../../stores/libraryUIStore';
import { useNavigationStore } from '../../../stores/navigationStore';
import { useSettingsStore, getRawDeveloperDisplayName, openInConfiguredRawDeveloper } from '../../../stores/settingsStore';
import { useCollectionsStore, findAlbumById } from '../../../stores/collectionsStore';
import { useThroughput } from '../../../utils/throughput';

interface ImportProgress {
  files_processed: number;
  total_files: number;
  bytes_processed: number;
  total_bytes: number;
  current_file: string;
  current_file_path: string;
  backup_warning?: string | null;
}

interface ImportExecutionResult {
  imported_paths: string[];
  backup_copied: number;
  backup_skipped_existing: number;
  backup_failed: number;
  backup_errors: string[];
}

interface ImportExecuteStepProps {
  onReset?: () => void;
}

export function ImportExecuteStep({ onReset }: ImportExecuteStepProps) {
  const { t, i18n } = useTranslation('import');
  const isEn = !isGermanLang(i18n);
  const { rawDeveloper, customRawDeveloperPath } = useSettingsStore();
  const devName = getRawDeveloperDisplayName(rawDeveloper, customRawDeveloperPath, isEn);
  const [isComplete, setIsComplete] = useState(false);
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [importedPaths, setImportedPaths] = useState<string[]>([]);
  const [backupResult, setBackupResult] = useState<Omit<ImportExecutionResult, 'imported_paths'> | null>(null);
  const [assignedAlbum, setAssignedAlbum] = useState<{ id: string; name: string } | null>(null);
  const [isOpeningRapidRaw, setIsOpeningRapidRaw] = useState(false);
  
  const hasStarted = useRef(false);
  const logScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = logScrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [logs]);
  
  const { scannedFiles, destinationDirectory, directoryTemplate, setScannedFiles, setSourceDirectory } = useImportStore();
  const { setActiveView } = useNavigationStore();
  
  const throughput = useThroughput(progress?.bytes_processed ?? 0, !isComplete && progress !== null);
  const selectedFiles = scannedFiles.filter(f => f.selected);

  useEffect(() => {
    if (hasStarted.current) return;
    
    if (!destinationDirectory) {
      setLogs([t('execute.noDestinationError')]);
      return;
    }
    
    hasStarted.current = true;

    if (selectedFiles.length === 0) {
      setIsComplete(true);
      return;
    }

    let unlisten: () => void;

    const startImport = async () => {
      unlisten = await listen<ImportProgress>('import_progress', (event) => {
        setProgress(event.payload);
        
        setLogs(prev => {
            const msg = `Copying ${event.payload.current_file}...`;
            const next = [...prev];
            if (next.length > 0 && next[next.length - 1] === msg) {
                if (event.payload.backup_warning) {
                    next[next.length - 1] = next[next.length - 1] + " OK";
                    next.push(`BACKUP WARNING: ${event.payload.backup_warning}`);
                }
                return next;
            }
            if (next.length > 0 && next[next.length - 1].endsWith('...')) {
                next[next.length - 1] = next[next.length - 1] + " OK";
            }
            next.push(msg);
            if (event.payload.backup_warning) {
                next[next.length - 1] = next[next.length - 1] + " OK";
                next.push(`BACKUP WARNING: ${event.payload.backup_warning}`);
            }
            return next;
        });
      });

      try {
        const { 
          importDateOverrideEnabled, 
          importDateOverride,
          importEditorialEnabled,
          importTitle,
          importDescription,
          importArtistOverride,
          importCopyrightOverride,
          importUsageTermsOverride,
          backupEnabled,
          backupDirectory,
          getEffectiveBackupTemplate,
        } = useImportStore.getState();

        const activeDateOverride = (importDateOverrideEnabled && importDateOverride.trim()) 
          ? importDateOverride.trim() 
          : null;

        const backupDestination =
          backupEnabled && backupDirectory
            ? {
                base_dir: backupDirectory,
                template: getEffectiveBackupTemplate(),
              }
            : null;

        const execResult = await invoke<ImportExecutionResult>('execute_import', {
          files: selectedFiles,
          destinationBase: destinationDirectory,
          template: directoryTemplate,
          dateOverride: activeDateOverride,
          backupDestination,
        });
        
        const imported = execResult?.imported_paths || [];
        setImportedPaths(imported);
        if (backupDestination && execResult) {
          setBackupResult({
            backup_copied: execResult.backup_copied,
            backup_skipped_existing: execResult.backup_skipped_existing,
            backup_failed: execResult.backup_failed,
            backup_errors: execResult.backup_errors || [],
          });
        }
        if (imported.length > 0) {
          useLibraryStore.getState().setLastImportPaths(imported);
        }

        // 1. Write Date Override sidecars if active
        if (activeDateOverride && imported.length > 0) {
          try {
            await invoke('set_date_override_batch', {
              paths: imported,
              dateOverride: activeDateOverride,
              timeShiftSeconds: null,
              resetOverride: false,
            });
          } catch (err) {
            console.error("Failed to write date override sidecars on import:", err);
          }
        }

        // 2. Write Editorial sidecars from Import Override or Settings Defaults
        const { defaultArtist, defaultCopyright, defaultUsageTerms, autoApplyEditorialOnImport } = useSettingsStore.getState();

        const artist = importEditorialEnabled && importArtistOverride.trim()
          ? importArtistOverride.trim()
          : (autoApplyEditorialOnImport ? defaultArtist.trim() : '');

        const copyright = importEditorialEnabled && importCopyrightOverride.trim()
          ? importCopyrightOverride.trim()
          : (autoApplyEditorialOnImport ? defaultCopyright.trim() : '');

        const usageTerms = importEditorialEnabled && importUsageTermsOverride.trim()
          ? importUsageTermsOverride.trim()
          : (autoApplyEditorialOnImport ? defaultUsageTerms.trim() : '');

        const title = importEditorialEnabled ? importTitle.trim() : '';
        const description = importEditorialEnabled ? importDescription.trim() : '';

        if (imported.length > 0 && (artist || copyright || usageTerms || title || description)) {
          try {
            await invoke('set_editorial_batch', {
              paths: imported,
              artist: artist || null,
              copyright: copyright || null,
              usageTerms: usageTerms || null,
              title: title || null,
              description: description || null,
            });
          } catch (err) {
            console.error("Failed to write editorial metadata sidecars on import:", err);
          }
        }

        // 3. Save last session override and clear active overrides for subsequent imports
        if (importDateOverrideEnabled || importEditorialEnabled) {
          useImportStore.getState().saveLastSessionOverride();
          useImportStore.getState().clearImportOverrides();
        }

        // Optional Collection Assignment
        const { targetCollectionId, newCollectionName } = useImportStore.getState();
        if (imported.length > 0) {
          try {
            if (targetCollectionId === '__new__' && newCollectionName.trim()) {
              const name = newCollectionName.trim();
              await useCollectionsStore.getState().createCollection(name, null, false);
              const tree = useCollectionsStore.getState().collectionsTree;
              const created = tree.find(i => i.type === 'album' && i.name === name);
              if (created) {
                await useCollectionsStore.getState().addToCollection(created.id, imported);
                setAssignedAlbum({ id: created.id, name: created.name });
              }
            } else if (targetCollectionId && targetCollectionId !== '__new__') {
              await useCollectionsStore.getState().addToCollection(targetCollectionId, imported);
              const tree = useCollectionsStore.getState().collectionsTree;
              const existing = findAlbumById(tree, targetCollectionId);
              if (existing) {
                setAssignedAlbum({ id: existing.id, name: existing.name });
              }
            }
          } catch (collErr) {
            console.error("Failed to assign imported files to collection:", collErr);
          }
        }

        setLogs(prev => {
            const next = [...prev];
            if (next.length > 0 && next[next.length - 1].endsWith('...')) {
                next[next.length - 1] = next[next.length - 1] + " OK";
            }
            if (backupDestination && execResult) {
              const totalOk = execResult.backup_copied + execResult.backup_skipped_existing;
              if (execResult.backup_failed > 0) {
                next.push(
                  `Backup summary: ${totalOk} backed up, ${execResult.backup_failed} failed (${execResult.backup_errors[0] || 'unknown error'})`
                );
              } else {
                next.push(`Backup summary: ${totalOk} files backed up to ${backupDestination.base_dir}`);
              }
            }
            return next;
        });
        
        setIsComplete(true);
      } catch (error) {
        console.error("Import failed:", error);
        setLogs(prev => [...prev, `ERROR: ${error}`]);
      }
    };

    startImport();

    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  const createdFolders = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of importedPaths) {
      const norm = p.replace(/\\/g, '/');
      const lastSlash = norm.lastIndexOf('/');
      const parent = lastSlash > 0 ? norm.substring(0, lastSlash) : norm;
      map.set(parent, (map.get(parent) || 0) + 1);
    }
    return Array.from(map.entries()).map(([path, count]) => ({ path, count }));
  }, [importedPaths]);

  const handleGoToLibrary = async () => {
    if (destinationDirectory) {
      const libStore = useLibraryStore.getState();
      libStore.setRootPath(destinationDirectory);
      libStore.setLastImportPaths(importedPaths);
      useLibraryUIStore.getState().setViewMode('grid');
      try {
        const scanResult = await invoke<{ files: LibraryImage[]; directories: string[] }>('scan_archive_directory', { path: destinationDirectory });
        const loadedImages: LibraryImage[] = scanResult.files || [];
        if (scanResult.directories) {
          libStore.addDiscoveredFolders(scanResult.directories);
        }
        libStore.setImages(loadedImages);
        libStore.setIsViewingLastImport(true);
        if (importedPaths.length > 0) {
          libStore.setActiveImageIndex(0);
          libStore.setSelectedPaths(new Set([importedPaths[0]]));
        }
      } catch (e) {
        console.error("Failed to scan library after import:", e);
      } finally {
        libStore.setScanState('idle');
        libStore.setIsLoading(false);
      }
      setActiveView('library');
    }
  };

  const handleGoToCollection = async () => {
    if (destinationDirectory) {
      const libStore = useLibraryStore.getState();
      libStore.setRootPath(destinationDirectory);
      libStore.setLastImportPaths(importedPaths);
      useLibraryUIStore.getState().setViewMode('grid');
      try {
        const scanResult = await invoke<{ files: LibraryImage[]; directories: string[] }>('scan_archive_directory', { path: destinationDirectory });
        const loadedImages: LibraryImage[] = scanResult.files || [];
        if (scanResult.directories) {
          libStore.addDiscoveredFolders(scanResult.directories);
        }
        libStore.setImages(loadedImages);
        if (loadedImages.length > 0) {
          libStore.setActiveImageIndex(0);
          libStore.setSelectedPaths(new Set([loadedImages[0].path]));
        }
      } catch (e) {
        console.error("Failed to scan library after import:", e);
      } finally {
        libStore.setScanState('idle');
        libStore.setIsLoading(false);
      }
    }
    if (assignedAlbum) {
      useCollectionsStore.getState().selectCollection(assignedAlbum.id, assignedAlbum.name);
    }
    setActiveView('library');
  };

  const handleOpenInRapidRaw = async () => {
    const targetToOpen = importedPaths[0] || createdFolders[0]?.path || destinationDirectory;
    if (targetToOpen) {
      setIsOpeningRapidRaw(true);
      try {
        await openInConfiguredRawDeveloper(targetToOpen);
      } catch (e) {
        console.error("Failed to open RAW developer:", e);
      } finally {
        setIsOpeningRapidRaw(false);
      }
    }
  };

  const handleNewImport = () => {
    setScannedFiles([]);
    setSourceDirectory(null);
    if (onReset) {
      onReset();
    }
  };

  const p_files = progress ? progress.files_processed : 0;
  const t_files = progress ? progress.total_files : selectedFiles.length;
  
  const p_bytes = progress ? progress.bytes_processed : 0;
  const t_bytes = progress ? progress.total_bytes : selectedFiles.reduce((acc, f) => acc + f.size, 0);

  const percent = t_bytes > 0 ? Math.round((p_bytes / t_bytes) * 100) : 0;

  return (
    <div className="flex-1 overflow-auto p-6 flex">
      <div className="flex-1 flex flex-col items-center max-w-2xl mx-auto w-full">
        
        {!isComplete ? (
          /* Progress State */
          <div className="w-full flex flex-col items-center gap-6">
            <div className="text-center">
              <div className="w-16 h-16 rounded-2xl bg-accent/10 flex items-center justify-center mx-auto mb-4">
                <Download className="w-8 h-8 text-accent animate-pulse" />
              </div>
              <h2 className="text-xl font-bold text-txt-primary mb-1">{t('execute.importing')}</h2>
              <p className="text-sm text-txt-secondary truncate max-w-md">{t('execute.copyingTo')} {destinationDirectory || 'Unknown'}</p>
            </div>

            {/* Main Progress Bar */}
            <div className="w-full">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-semibold text-txt-primary">{t('execute.filesProgress', { current: p_files, total: t_files })}</span>
                <span className="text-sm font-bold text-accent tabular-nums">{percent}%</span>
              </div>
              <div className="w-full h-3 bg-app-card rounded-full overflow-hidden border border-app-border">
                <div className="progress-fill h-full rounded-full transition-all duration-300" style={{ width: `${percent}%` }}></div>
              </div>
              <div className="flex items-center justify-between mt-2 text-xs text-txt-tertiary">
                <span>{t('execute.bytesProgress', { current: (p_bytes / (1024 * 1024 * 1024)).toFixed(2), total: (t_bytes / (1024 * 1024 * 1024)).toFixed(2) })}</span>
                {throughput.bytesPerSecond > 0 && (
                  <span 
                    className="font-mono text-accent flex items-center gap-1 font-medium cursor-help"
                    title={`${throughput.formattedBitrate} (${throughput.formattedSpeed})`}
                  >
                    <Zap className="w-3 h-3 text-accent" />
                    <span>{throughput.formattedSpeed}</span>
                    <span className="text-txt-tertiary text-[11px]">({throughput.formattedBitrate})</span>
                  </span>
                )}
              </div>
            </div>

            {/* Current File */}
            <div className="w-full bg-app-card border border-app-border rounded-xl p-3 flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-accent/10 flex items-center justify-center flex-shrink-0">
                <File className="w-4 h-4 text-accent animate-spin" style={{ animationDuration: '2s' }} />
              </div>
              <div className="min-w-0">
                <p className="text-sm text-txt-primary font-medium truncate">{progress ? progress.current_file : t('execute.starting')}</p>
                <p className="text-xs text-txt-tertiary truncate" title={progress ? progress.current_file_path : ''}>
                  {t('execute.copyingTo')} {progress ? progress.current_file_path : '...'}
                </p>
              </div>
            </div>

            {/* Log Area */}
            <div className="w-full h-60 flex-shrink-0 bg-app-card border border-app-border rounded-xl overflow-hidden flex flex-col">
              <div className="px-3 py-2 border-b border-app-border flex items-center gap-2 flex-shrink-0">
                <Terminal className="w-3.5 h-3.5 text-txt-tertiary" />
                <span className="text-xs font-medium text-txt-secondary">{t('execute.importLog')}</span>
              </div>
              <div
                ref={logScrollRef}
                className="flex-1 min-h-0 overflow-y-auto p-3 space-y-1 font-mono text-[11px] text-txt-tertiary flex flex-col"
              >
                {logs.map((log, i) => (
                  <div key={i} className={`log-entry ${i === logs.length - 1 && !log.endsWith('OK') ? 'text-txt-primary' : ''}`}>{log}</div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          /* Completion State */
          <div className="w-full flex flex-col items-center gap-6 mt-6">
            <div className="text-center">
              <div className="w-20 h-20 rounded-full bg-success/15 flex items-center justify-center mx-auto mb-4 bounce-in">
                <CheckCircle2 className="w-10 h-10 text-success" />
              </div>
              <h2 className="text-2xl font-bold text-txt-primary mb-2">{t('execute.importComplete')}</h2>
              <p className="text-sm text-txt-secondary">{importedPaths.length || t_files} {t('execute.filesImported')}</p>
              <p className="text-xs text-txt-tertiary mt-1">{(t_bytes / (1024 * 1024 * 1024)).toFixed(2)} GB {t('execute.copied')}.</p>
            </div>

            {/* Backup Destination Summary */}
            {backupResult && backupResult.backup_failed === 0 && (backupResult.backup_copied + backupResult.backup_skipped_existing) > 0 && (
              <div className="flex items-center gap-2 px-4 py-2 rounded-xl bg-success/15 border border-success/30 text-xs text-success font-medium">
                <Copy className="w-4 h-4 flex-shrink-0" />
                <span>
                  {t('backup.summarySuccess', {
                    count: backupResult.backup_copied + backupResult.backup_skipped_existing,
                    defaultValue: `Sicherungskopie: ${backupResult.backup_copied + backupResult.backup_skipped_existing} Dateien gesichert`,
                  })}
                </span>
              </div>
            )}

            {backupResult && backupResult.backup_failed > 0 && (
              <div className="w-full flex items-start gap-2.5 px-4 py-3 rounded-xl bg-warning/10 border border-warning/35 text-warning-fg text-xs">
                <AlertTriangle className="w-4 h-4 text-warning flex-shrink-0 mt-0.5" />
                <div className="min-w-0 space-y-0.5">
                  <p className="font-semibold">
                    {t('backup.summaryWarningTitle', {
                      count: backupResult.backup_failed,
                      defaultValue: `Primärer Import erfolgreich, aber ${backupResult.backup_failed} Sicherungskopien fehlgeschlagen`,
                    })}
                  </p>
                  {backupResult.backup_errors[0] && (
                    <p className="text-[11px] opacity-85 font-mono truncate" title={backupResult.backup_errors[0]}>
                      {backupResult.backup_errors[0]}
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Optional Collection Assignment Badge */}
            {assignedAlbum && (
              <div className="flex items-center gap-2 px-4 py-2 rounded-xl bg-accent/15 border border-accent/30 text-xs text-accent font-medium">
                <Bookmark className="w-4 h-4" />
                <span>
                  {t('execute.collectionAssigned', {
                    count: importedPaths.length,
                    name: assignedAlbum.name,
                    defaultValue: `${importedPaths.length} Fotos zu Sammlung „${assignedAlbum.name}“ hinzugefügt.`,
                  })}
                </span>
              </div>
            )}

            {/* Created Target Folders Card */}
            <div className="w-full bg-app-card border border-app-border rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-app-border">
                <span className="text-xs font-semibold text-txt-secondary uppercase tracking-wider">
                  {t('execute.targetFolders', { count: createdFolders.length || 1 })}
                </span>
                <span className="text-xs text-txt-tertiary">
                  {importedPaths.length || t_files} {t('destination.previewFiles')}
                </span>
              </div>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {createdFolders.length > 0 ? (
                  createdFolders.map(({ path, count }) => (
                    <div key={path} className="flex items-center justify-between text-xs py-1">
                      <div className="flex items-center gap-2 truncate pr-2">
                        <Folder className="w-4 h-4 text-warning/80 flex-shrink-0" />
                        <span className="font-mono text-txt-primary truncate" title={path}>
                          {path.replace(destinationDirectory || '', '') || path}
                        </span>
                      </div>
                      <span className="text-[11px] text-txt-tertiary flex-shrink-0 font-medium">
                        {count} {t('destination.previewFiles')}
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="flex items-center gap-2 text-xs py-1">
                    <Folder className="w-4 h-4 text-warning/80 flex-shrink-0" />
                    <span className="font-mono text-txt-primary truncate">{destinationDirectory}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Primary Action Buttons */}
            <div className="flex items-center gap-3 mt-2 flex-wrap justify-center">
              {assignedAlbum ? (
                <>
                  <button 
                    onClick={handleGoToCollection}
                    className="px-6 py-2.5 bg-accent hover:bg-accent-hover text-app-deepest font-semibold text-sm rounded-lg transition-all duration-150 flex items-center gap-2 shadow-lg shadow-accent/20 cursor-pointer"
                  >
                    <Bookmark className="w-4 h-4" />
                    <span>{t('execute.goToCollection', { defaultValue: 'Sammlung öffnen' })}</span>
                  </button>
                  <button 
                    onClick={handleGoToLibrary}
                    className="px-5 py-2.5 bg-app-card border border-app-border hover:border-app-border-hover text-txt-primary hover:bg-app-hover text-sm font-medium rounded-lg transition-all duration-150 flex items-center gap-2 cursor-pointer"
                  >
                    <LayoutGrid className="w-4 h-4 text-accent" />
                    <span>{t('execute.goToLibrary', { defaultValue: 'In Bibliothek anzeigen' })}</span>
                  </button>
                </>
              ) : (
                <button 
                  onClick={handleGoToLibrary}
                  className="px-6 py-2.5 bg-accent hover:bg-accent-hover text-app-deepest font-semibold text-sm rounded-lg transition-all duration-150 flex items-center gap-2 shadow-lg shadow-accent/20 cursor-pointer"
                >
                  <LayoutGrid className="w-4 h-4" />
                  <span>{t('execute.goToLibrary')}</span>
                </button>
              )}

              <button 
                onClick={handleOpenInRapidRaw}
                disabled={isOpeningRapidRaw}
                className="px-5 py-2.5 bg-app-card border border-app-border hover:border-app-border-hover text-txt-primary hover:bg-app-hover text-sm font-medium rounded-lg transition-all duration-150 flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Rocket className="w-4 h-4 text-accent" />
                <span>{isOpeningRapidRaw ? t('execute.starting') : (isEn ? `Open in ${devName}` : `In ${devName} öffnen`)}</span>
              </button>

              <button 
                onClick={handleNewImport}
                className="px-4 py-2.5 text-xs text-txt-tertiary hover:text-txt-primary transition-colors flex items-center gap-1.5 cursor-pointer ml-2"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('execute.newImport')}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

