import { startTransition, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useTranslation } from "react-i18next";
import { AppShell } from "./components/layout/AppShell";
import { ViewType } from "./components/layout/Sidebar";
import { ImportView } from "./components/views/ImportView";
import { LibraryView } from "./components/views/LibraryView";
import { ToolsView } from "./components/views/ToolsView";
import { SettingsView } from "./components/views/SettingsView";
import { HelpModal } from "./components/ui/HelpModal";
import { AboutModal } from "./components/ui/AboutModal";
import { UpdateNotificationModal } from "./components/ui/UpdateNotificationModal";
import { TextContextMenu } from "./components/ui/TextContextMenu";
import { ToastContainer } from "./components/ui/ToastContainer";
import { CacheMigrationNotice } from "./components/ui/CacheMigrationNotice";
import { DestructiveConfirmModal } from "./components/ui/DestructiveConfirmModal";
import { TourWelcomePrompt } from "./components/onboarding/TourWelcomePrompt";
import { TourOverlay } from "./components/onboarding/TourOverlay";
import { useOnboardingStore } from "./stores/onboardingStore";
import { useToastStore } from "./stores/toastStore";
import { useSettingsStore } from "./stores/settingsStore";
import { useUpdateStore } from "./stores/updateStore";
import { useNavigationStore } from "./stores/navigationStore";
import { CullingState, useLibraryStore, ArchiveScanProgress, ArchiveChunkPayload, LibraryImage } from "./stores/libraryStore";
import { useCollectionsStore } from "./stores/collectionsStore";
import { applyTheme } from "./utils/theme";
import { normalizePath } from "./utils/image";
import "./App.css";

// Apply the persisted theme before first render (window is shown only after mount)
applyTheme(useSettingsStore.getState().theme);

function App() {
  const { t, i18n } = useTranslation('settings');
  const startupView = useSettingsStore(state => state.startupView);
  const theme = useSettingsStore(state => state.theme);
  const { activeView, setActiveView } = useNavigationStore();

  useEffect(() => applyTheme(theme), [theme]);

  useEffect(() => {
    setActiveView(startupView);
    useCollectionsStore.getState().selectCollection(null);
    const sidecarMode = useSettingsStore.getState().sidecarMode;
    invoke("set_sidecar_mode_cmd", { mode: sidecarMode || "rrdata" }).catch(console.error);
    invoke("show_main_window").catch(() => {});
  }, []);

  useEffect(() => {
    const lang = i18n.resolvedLanguage || i18n.language || "en";
    invoke("set_app_language_cmd", { lang }).catch(() => {});
  }, [i18n.language, i18n.resolvedLanguage]);

  // Check for updates on startup after 3.5s (allowing splashscreen to dismiss first)
  useEffect(() => {
    const timer = setTimeout(() => {
      useUpdateStore.getState().checkNow(false);
    }, 3500);
    return () => clearTimeout(timer);
  }, []);

  // Check onboarding prompt eligibility after 1.5s
  useEffect(() => {
    const timer = setTimeout(() => {
      useOnboardingStore.getState().checkAndTriggerPrompt();
    }, 1500);
    return () => clearTimeout(timer);
  }, []);

  // Listen for native menu trigger to replay/start guided tour
  useEffect(() => {
    const unlistenPromise = listen("start-guided-tour", () => {
      useOnboardingStore.getState().startTour('replay');
    });

    return () => {
      unlistenPromise.then((unlisten) => unlisten());
    };
  }, []);

  // Listen for menu trigger to check for updates
  useEffect(() => {
    const unlistenPromise = listen("trigger-check-updates", async () => {
      const res = await useUpdateStore.getState().checkNow(true);
      if (!res.hasUpdate) {
        if (res.error) {
          useToastStore.getState().showError(
            t('updates.checkError', { error: res.error }),
            t('updates.title')
          );
        } else {
          useToastStore.getState().showSuccess(
            t('updates.upToDate', { version: res.currentVersion }),
            t('updates.title')
          );
        }
      }
    });

    return () => {
      unlistenPromise.then((unlisten) => unlisten());
    };
  }, [t]);

  // Listen for navigation view events from native menu
  useEffect(() => {
    const unlistenPromise = listen<ViewType>("navigate-view", (event) => {
      setActiveView(event.payload);
    });

    return () => {
      unlistenPromise.then((unlisten) => unlisten());
    };
  }, [setActiveView]);

  // Listen for native Edit -> Undo / Redo menu events (route to text undo inside inputs, otherwise culling undo)
  useEffect(() => {
    const isTextEditable = (el: Element | null): boolean => {
      if (!el) return false;
      const tag = el.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return true;
      return (el as HTMLElement).isContentEditable === true;
    };

    const unlistenUndo = listen("menu-undo", () => {
      if (isTextEditable(document.activeElement)) {
        document.execCommand("undo");
      } else {
        window.dispatchEvent(new CustomEvent("rapidready:culling-undo"));
      }
    });

    const unlistenRedo = listen("menu-redo", () => {
      if (isTextEditable(document.activeElement)) {
        document.execCommand("redo");
      } else {
        window.dispatchEvent(new CustomEvent("rapidready:culling-redo"));
      }
    });

    return () => {
      unlistenUndo.then((unlisten) => unlisten());
      unlistenRedo.then((unlisten) => unlisten());
    };
  }, []);

  // Global view switching keyboard shortcuts (Cmd+1, Cmd+2, Cmd+,)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey) {
        if (e.key === '1') {
          e.preventDefault();
          setActiveView('import');
        } else if (e.key === '2') {
          e.preventDefault();
          setActiveView('library');
        } else if (e.key === ',') {
          e.preventDefault();
          setActiveView('settings');
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setActiveView]);

  // Real-time synchronization for RapidRAW / external sidecar and file changes
  useEffect(() => {
    const unlistenPromise = listen<{ path: string; culling: CullingState }>(
      "sidecar-updated",
      (event) => {
        useLibraryStore.getState().updateImageCullingByPath(event.payload.path, event.payload.culling);
      }
    );

    const unlistenBatchPromise = listen<Array<{ path: string; culling: CullingState }>>(
      "sidecar-batch-updated",
      (event) => {
        if (event.payload && event.payload.length > 0) {
          const payload = event.payload;
          startTransition(() => {
            useLibraryStore.getState().updateImageCullings(payload);
          });
        }
      }
    );

    const unlistenExifBatchPromise = listen<Array<{
      path: string;
      camera?: string | null;
      lens?: string | null;
      iso?: string | null;
      aperture?: string | null;
      shutter?: string | null;
    }>>(
      "exif-batch-updated",
      (event) => {
        if (event.payload && event.payload.length > 0) {
          const payload = event.payload;
          startTransition(() => {
            useLibraryStore.getState().updateBatchExifMetadata(payload);
          });
        }
      }
    );

    const unlistenExifProgressPromise = listen<{
      root_path?: string;
      done: number;
      total: number;
      is_complete: boolean;
    }>(
      "exif-index-progress",
      (event) => {
        if (event.payload) {
          const payload = event.payload;
          const currentRoot = useLibraryStore.getState().rootPath;
          if (
            payload.root_path &&
            (!currentRoot || normalizePath(payload.root_path) !== normalizePath(currentRoot))
          ) {
            return;
          }
          startTransition(() => {
            useLibraryStore.getState().setExifIndexProgress(payload);
          });
        }
      }
    );

    const unlistenBatchProgressPromise = listen<{
      done: number;
      total: number;
      is_complete: boolean;
    }>("batch-culling-progress", (event) => {
      if (event.payload) {
        const p = event.payload;
        useLibraryStore
          .getState()
          .setBatchSaveProgress(p.is_complete ? null : { done: p.done, total: p.total });
      }
    });

    const unlistenFilesChanged = listen<{
      added: LibraryImage[];
      removed: string[];
      new_dirs: string[];
      removed_dirs?: string[];
    }>("archive-files-changed", (event) => {
      const store = useLibraryStore.getState();
      if (event.payload.removed_dirs && event.payload.removed_dirs.length > 0) {
        for (const dir of event.payload.removed_dirs) {
          store.removeFolder(dir);
        }
      }
      if ((event.payload.added && event.payload.added.length > 0) || (event.payload.new_dirs && event.payload.new_dirs.length > 0)) {
        store.addImages(event.payload.added || [], event.payload.new_dirs || []);
      }
      if (event.payload.removed && event.payload.removed.length > 0) {
        store.removeImages(event.payload.removed);
      }
    });

    const unlistenWatcherError = listen<string>(
      "sidecar-watcher-error",
      (event) => {
        console.warn("Sidecar watcher error:", event.payload);
        useToastStore.getState().showWarning(
          t('common:watcher.errorBody'),
          t('common:watcher.errorTitle')
        );
      }
    );

    // Immediate fallback when returning to the RapidReady window from RapidRAW
    const handleWindowFocus = async () => {
      const state = useLibraryStore.getState();
      const active = state.images[state.activeImageIndex];
      if (active) {
        try {
          const culling: CullingState = await invoke("get_culling_state", { path: active.path });
          state.updateImageCullingByPath(active.path, culling);
        } catch {}
      }
      // Reconcile active folder in background when window gains focus
      state.reconcileActiveFolder().catch(() => {});
    };
    window.addEventListener("focus", handleWindowFocus);

    return () => {
      unlistenPromise.then((unlisten) => unlisten());
      unlistenBatchPromise.then((unlisten) => unlisten());
      unlistenExifBatchPromise.then((unlisten) => unlisten());
      unlistenExifProgressPromise.then((unlisten) => unlisten());
      unlistenBatchProgressPromise.then((unlisten) => unlisten());
      unlistenFilesChanged.then((unlisten) => unlisten());
      unlistenWatcherError.then((unlisten) => unlisten());
      window.removeEventListener("focus", handleWindowFocus);
    };
  }, []);

  // Real-time synchronization for archive directory scanning (chunks & progress)
  useEffect(() => {
    let pendingFiles: LibraryImage[] = [];
    let pendingDirs: string[] = [];
    let flushTimer: ReturnType<typeof setTimeout> | null = null;
    let lastFlushTime = 0;

    const flushChunkBuffer = () => {
      if (flushTimer !== null) {
        clearTimeout(flushTimer);
        flushTimer = null;
      }
      if (pendingFiles.length === 0 && pendingDirs.length === 0) {
        return;
      }

      const filesToFlush = pendingFiles;
      const dirsToFlush = pendingDirs;
      pendingFiles = [];
      pendingDirs = [];
      lastFlushTime = Date.now();

      const store = useLibraryStore.getState();
      if (filesToFlush.length > 0 || dirsToFlush.length > 0) {
        store.appendImageChunk(filesToFlush, dirsToFlush);
      }
      if (store.scanState === 'connecting') {
        store.setScanState('scanning');
      }
    };

    const unlistenScanProgress = listen<ArchiveScanProgress>(
      "archive_scan_progress",
      (event) => {
        const store = useLibraryStore.getState();
        if (store.activeScanId !== null && event.payload.scan_id !== undefined && event.payload.scan_id !== store.activeScanId) {
          return;
        }
        if (event.payload.is_cancelled) {
          flushChunkBuffer();
          const currentCount = useLibraryStore.getState().images.length;
          const correctedPayload = {
            ...event.payload,
            files_found: Math.max(event.payload.files_found || 0, currentCount),
          };
          store.setScanProgress(correctedPayload);
          if (currentCount > 0 || correctedPayload.files_found > 0) {
            store.setScanState('stopped');
          } else {
            store.setScanState('idle');
          }
          store.setIsLoading(false);
          return;
        }
        if (store.scanState === 'stopped' && !event.payload.is_complete) {
          // Neuer Scan läuft trotz vorherigem 'stopped': Status reaktivieren
          store.setScanState('scanning');
        }
        store.setScanProgress(event.payload);
        if (event.payload.is_complete) {
          flushChunkBuffer();
          useLibraryStore.getState().setIsFullyIndexed(true);
          if (store.scanState === 'scanning') {
            store.setScanState('completed');
            store.setIsLoading(false);
            setTimeout(() => {
              if (useLibraryStore.getState().scanState === 'completed') {
                useLibraryStore.getState().setScanState('idle');
              }
            }, 1200);
          } else {
            store.setScanState('idle');
            store.setIsLoading(false);
          }
        } else if (event.payload.is_paused) {
          flushChunkBuffer();
          store.setScanState('paused');
        } else if (store.scanState === 'connecting' || store.scanState === 'idle') {
          store.setScanState('scanning');
        }
      }
    );

    const unlistenScanChunk = listen<ArchiveChunkPayload | LibraryImage[]>(
      "archive_scan_chunk",
      (event) => {
        const store = useLibraryStore.getState();
        const files = Array.isArray(event.payload) ? event.payload : event.payload.files;
        const dirs = Array.isArray(event.payload) ? [] : (event.payload.directories || []);
        const scanId = Array.isArray(event.payload) ? undefined : event.payload.scan_id;
        if (store.activeScanId !== null && scanId !== undefined && scanId !== store.activeScanId) {
          return;
        }

        if (files && files.length > 0) {
          pendingFiles.push(...files);
        }
        if (dirs && dirs.length > 0) {
          pendingDirs.push(...dirs);
        }

        if (store.scanState === 'connecting' || store.scanState === 'idle') {
          store.setScanState('scanning');
        }

        const now = Date.now();
        const currentCount = store.images.length;
        const flushInterval = currentCount >= 15000 ? 1200 : currentCount >= 8000 ? 800 : currentCount >= 3000 ? 400 : 200;
        const flushThreshold = currentCount >= 15000 ? 3500 : currentCount >= 8000 ? 2500 : 1500;
        // Pace flush to keep the main JS thread responsive and prevent event-loop stalls as image count grows
        if (now - lastFlushTime >= flushInterval || pendingFiles.length >= flushThreshold) {
          flushChunkBuffer();
        } else if (flushTimer === null) {
          const delay = Math.max(16, flushInterval - (now - lastFlushTime));
          flushTimer = setTimeout(() => {
            flushChunkBuffer();
          }, delay);
        }
      }
    );

    return () => {
      if (flushTimer !== null) {
        clearTimeout(flushTimer);
      }
      flushChunkBuffer();
      unlistenScanProgress.then((unlisten) => unlisten());
      unlistenScanChunk.then((unlisten) => unlisten());
    };
  }, []);

  // Global macOS Quit (Cmd + Q / Ctrl + Q) handler in capture phase
  useEffect(() => {
    const handleGlobalQuit = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && (e.key === 'q' || e.key === 'Q')) {
        invoke('quit_app').catch(() => {});
      }
    };
    window.addEventListener('keydown', handleGlobalQuit, { capture: true });
    return () => window.removeEventListener('keydown', handleGlobalQuit, { capture: true });
  }, []);

  const [textMenu, setTextMenu] = useState<{
    x: number;
    y: number;
    target: HTMLInputElement | HTMLTextAreaElement;
  } | null>(null);

  // Global context menu suppression (suppress browser context menu, custom text menu for inputs)
  useEffect(() => {
    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        setTextMenu({
          x: e.clientX,
          y: e.clientY,
          target: target as HTMLInputElement | HTMLTextAreaElement,
        });
      } else {
        setTextMenu(null);
      }
    };
    window.addEventListener('contextmenu', handleContextMenu);
    return () => window.removeEventListener('contextmenu', handleContextMenu);
  }, []);

  return (
    <AppShell activeView={activeView} onViewChange={setActiveView}>
      <div className={`flex-1 flex flex-col h-full min-h-0 ${activeView === "import" ? "" : "hidden"}`}>
        <ImportView />
      </div>
      <div className={`flex-1 flex flex-col h-full min-h-0 ${activeView === "library" ? "" : "hidden"}`}>
        <LibraryView />
      </div>
      <div className={`flex-1 flex flex-col h-full min-h-0 ${activeView === "tools" ? "" : "hidden"}`}>
        <ToolsView />
      </div>
      <div className={`flex-1 flex flex-col h-full min-h-0 ${activeView === "settings" ? "" : "hidden"}`}>
        <SettingsView isActive={activeView === "settings"} />
      </div>
      <HelpModal />
      <AboutModal />
      <UpdateNotificationModal />
      <ToastContainer />
      <CacheMigrationNotice />
      <DestructiveConfirmModal />
      <TourWelcomePrompt />
      <TourOverlay />
      {textMenu && (
        <TextContextMenu
          x={textMenu.x}
          y={textMenu.y}
          target={textMenu.target}
          onClose={() => setTextMenu(null)}
        />
      )}
    </AppShell>
  );
}

export default App;
