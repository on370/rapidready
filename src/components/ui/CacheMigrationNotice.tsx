import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { HardDrive } from "lucide-react";
import { useToastStore } from "../../stores/toastStore";
import { useLibraryStore } from "../../stores/libraryStore";

/** Mirrors `cache_settings::MigrationStatus` (Rust). */
export interface CacheMigrationStatus {
  state: "running" | "done" | "failed";
  moveExisting: boolean;
  copiedBytes: number;
  totalBytes: number;
  error: string | null;
  warning: string | null;
}

export function formatCacheBytes(bytes: number): string {
  const GB = 1024 ** 3;
  if (bytes >= GB) return `${(bytes / GB).toFixed(bytes >= 100 * GB ? 0 : 1)} GB`;
  if (bytes >= 1024 ** 2) return `${Math.round(bytes / 1024 ** 2)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

/**
 * A new disk cache location is applied in the background after a restart (moving can copy many
 * gigabytes). While that runs, this small panel shows the progress; the app is usable meanwhile,
 * only without a disk cache. When it ends, a toast reports the result and archive thumbnailing
 * that could not start without a cache is resumed.
 */
export function CacheMigrationNotice() {
  const { t } = useTranslation("settings");
  const [status, setStatus] = useState<CacheMigrationStatus | null>(null);
  const seenRunning = useRef(false);
  const announcedFailure = useRef(false);

  useEffect(() => {
    const apply = (next: CacheMigrationStatus | null) => {
      if (!next) return;
      if (next.state === "running") {
        seenRunning.current = true;
        setStatus(next);
        return;
      }
      setStatus(null);
      const watched = seenRunning.current;
      seenRunning.current = false;
      const toasts = useToastStore.getState();
      if (next.state === "failed") {
        // Reported even if the move ended before the UI loaded: the old location is in use.
        if (!announcedFailure.current) {
          announcedFailure.current = true;
          toasts.showError(t("cache.moveFailed", { error: next.error ?? "" }), t("cache.title"), 0);
        }
        return;
      }
      if (next.warning) {
        toasts.showWarning(t("cache.moveWarning", { warning: next.warning }), t("cache.title"), 10000);
      } else if (watched) {
        toasts.showSuccess(t("cache.migration.done"), t("cache.title"));
      }
      // Thumbnailing that was refused while there was no cache can run now.
      const lib = useLibraryStore.getState();
      if (lib.rootPath && !lib.isFullyIndexed && lib.scanState === "idle") {
        lib.startThumbnailing();
      }
    };
    const unlisten = listen<CacheMigrationStatus>("disk-cache-migration", (e) => apply(e.payload));
    invoke<CacheMigrationStatus | null>("get_cache_migration_status").then(apply).catch(() => {});
    return () => {
      unlisten.then((u) => u());
    };
  }, [t]);

  if (!status) return null;
  const pct = status.totalBytes > 0 ? Math.min(100, Math.round((status.copiedBytes / status.totalBytes) * 100)) : null;

  return (
    <div
      className="fixed bottom-12 left-6 z-[390] w-80 rounded-lg border border-app-border bg-neutral-900/95 backdrop-blur-md shadow-2xl p-3 text-xs text-neutral-200"
      data-cache-migration
    >
      <div className="flex items-start gap-2">
        <HardDrive className="w-4 h-4 text-accent flex-shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <div className="font-semibold text-txt-primary">
            {status.moveExisting ? t("cache.migration.moving") : t("cache.migration.fresh")}
          </div>
          {status.totalBytes > 0 && (
            <div className="mt-0.5 text-txt-secondary">
              {t("cache.migration.progress", {
                done: formatCacheBytes(status.copiedBytes),
                total: formatCacheBytes(status.totalBytes),
              })}
            </div>
          )}
          <div className="mt-2 h-1.5 rounded bg-app-border overflow-hidden">
            <div
              className={`h-full bg-accent transition-all ${pct === null ? "w-1/3 animate-pulse" : ""}`}
              style={pct === null ? undefined : { width: `${pct}%` }}
            />
          </div>
          <div className="mt-2 text-txt-tertiary leading-relaxed">{t("cache.migration.hint")}</div>
        </div>
      </div>
    </div>
  );
}
