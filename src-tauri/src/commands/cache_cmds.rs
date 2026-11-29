//! Settings → Disk cache: where the thumbnail/preview cache lives and how big it may get.

use crate::cache_settings::{self, CacheSettings, MigrationStatus, PendingMove, MIN_SIZE_LIMIT};
use crate::commands::ArchiveScanState;
use rapidready_core::chunk_cache::{get_global_chunk_cache, spawn_size_limit_pass, CacheStats};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CacheSettingsInfo {
    /// The cache folder in use now; `None` when the configured folder was not available at launch
    /// (or the cache is still being moved).
    pub active_dir: Option<String>,
    /// The app's default cache folder.
    pub default_dir: String,
    /// The folder the user chose (the cache is in its "RapidReady Cache" subfolder), `None` = default.
    pub location: Option<String>,
    /// The cache folder after the next launch (differs from `active_dir` while a change is pending).
    pub configured_dir: String,
    pub restart_required: bool,
    /// Whether a pending change moves the existing cache (true) or starts empty (false).
    pub pending_move_existing: Option<bool>,
    pub max_bytes: Option<u64>,
    /// A size-limit pass is running (the UI shows "trimming…" and refreshes when it ends).
    pub trimming: bool,
    /// Free space on the drive of the configured folder.
    pub free_bytes: Option<u64>,
    pub stats: CacheStats,
    pub last_move_error: Option<String>,
    pub last_move_warning: Option<String>,
    /// The background move of the cache started at this launch, if any.
    pub migration: Option<MigrationStatus>,
}

fn dirs(app: &AppHandle) -> Result<(PathBuf, PathBuf), String> {
    let app_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let default_dir = app
        .path()
        .app_cache_dir()
        .map_err(|e| e.to_string())?
        .join(cache_settings::DEFAULT_CACHE_SUBDIR);
    Ok((app_dir, default_dir))
}

/// The nearest ancestor of `p` (or `p` itself) that exists.
fn existing_ancestor(p: &Path) -> Option<&Path> {
    p.ancestors().find(|a| a.exists())
}

fn info(settings: &CacheSettings, default_dir: &Path) -> CacheSettingsInfo {
    let cache = get_global_chunk_cache();
    let active_dir = cache.as_ref().map(|c| c.cache_dir().to_path_buf());
    let configured_dir = settings.cache_dir(default_dir);
    // Free space where the cache will be: the chosen folder (the cache subfolder may not exist yet).
    // A chosen folder on an unplugged drive reports `None`, not the free space of another drive.
    let space_probe = settings.location.as_ref().map(PathBuf::from).unwrap_or_else(|| configured_dir.clone());
    CacheSettingsInfo {
        active_dir: active_dir.as_ref().map(|d| d.to_string_lossy().into_owned()),
        default_dir: default_dir.to_string_lossy().into_owned(),
        location: settings.location.clone(),
        configured_dir: configured_dir.to_string_lossy().into_owned(),
        restart_required: settings.pending.is_some(),
        pending_move_existing: settings.pending.as_ref().map(|p| p.move_existing),
        max_bytes: settings.max_bytes,
        trimming: cache.as_ref().is_some_and(|c| c.is_enforcing_size_limit()),
        free_bytes: rapidready_core::drives::available_space_for(&space_probe),
        stats: cache.and_then(|c| c.get_stats().ok()).unwrap_or_default(),
        last_move_error: settings.last_move_error.clone(),
        last_move_warning: settings.last_move_warning.clone(),
        migration: cache_settings::migration_status(),
    }
}

#[tauri::command]
pub async fn get_cache_settings(app: AppHandle) -> Result<CacheSettingsInfo, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (app_dir, default_dir) = dirs(&app)?;
        Ok(info(&CacheSettings::load(&app_dir), &default_dir))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// The state of the background cache move started at this launch (`None` = no move).
#[tauri::command]
pub fn get_cache_migration_status() -> Option<MigrationStatus> {
    cache_settings::migration_status()
}

/// Chooses where the cache lives (`None` = the default folder). Takes effect on the next launch,
/// which moves the existing cache there (`move_existing`) or deletes it and starts empty.
#[tauri::command]
pub async fn set_cache_location(
    app: AppHandle,
    location: Option<String>,
    move_existing: bool,
) -> Result<CacheSettingsInfo, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if cache_settings::is_migrating() {
            return Err("The cache is still being moved. Try again when that has finished.".to_string());
        }
        let (app_dir, default_dir) = dirs(&app)?;
        let mut settings = CacheSettings::load(&app_dir);
        let cache = get_global_chunk_cache();
        let active = cache.as_ref().map(|c| c.cache_dir().to_path_buf());
        if let Some(loc) = &location {
            cache_settings::validate_location(loc, active.as_deref())?;
        }
        let target = cache_settings::cache_dir_for(location.as_deref(), &default_dir);

        // A second change before restarting keeps the original source and fallback.
        let (from_dir, previous_location) = match settings.pending.take() {
            Some(p) => (PathBuf::from(p.from_dir), p.previous_location),
            None => (active.unwrap_or_else(|| settings.cache_dir(&default_dir)), settings.location.clone()),
        };

        // Moving to another drive copies the cache: refuse now if it can't fit, rather than
        // failing on the next launch.
        if move_existing && !cache_settings::same_dir(&from_dir, &target) && from_dir.exists() {
            if let Some(target_probe) = existing_ancestor(&target) {
                if !cache_settings::same_volume(&from_dir, target_probe) {
                    let needed = cache
                        .as_ref()
                        .and_then(|c| c.get_stats().ok())
                        .map(|s| s.chunk_bytes + s.preview_bytes)
                        .unwrap_or(0);
                    cache_settings::check_free_space(target_probe, needed).map_err(|e| {
                        format!("The cache can't be moved there: {e}. Free up space, choose another drive, or start with an empty cache.")
                    })?;
                }
            }
        }

        settings.location = location;
        settings.last_move_error = None;
        settings.last_move_warning = None;
        settings.pending = if cache_settings::same_dir(&from_dir, &target) {
            None // Back to the folder in use: nothing to do on restart.
        } else {
            Some(PendingMove {
                from_dir: from_dir.to_string_lossy().into_owned(),
                previous_location,
                move_existing,
            })
        };
        settings.save(&app_dir)?;
        Ok(info(&settings, &default_dir))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Sets the maximum cache size in bytes (`None` = unlimited). Applies immediately: when the cache
/// is over the new limit, the oldest previews (then the oldest thumbnails) are removed in the
/// background; `disk-cache-trimmed` is emitted when that is done.
#[tauri::command]
pub async fn set_cache_size_limit(app: AppHandle, max_bytes: Option<u64>) -> Result<CacheSettingsInfo, String> {
    if max_bytes.is_some_and(|b| b < MIN_SIZE_LIMIT) {
        return Err("The cache limit must be at least 1 GB.".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let (app_dir, default_dir) = dirs(&app)?;
        let mut settings = CacheSettings::load(&app_dir);
        settings.max_bytes = max_bytes;
        settings.save(&app_dir)?;
        if let Some(cache) = get_global_chunk_cache() {
            cache.set_size_limit(max_bytes);
            spawn_size_limit_pass();
        }
        Ok(info(&settings, &default_dir))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Restarts the app (to apply a new cache location). Background thumbnailing is cancelled and the
/// cache's file handles are closed first: on Windows the new process starts while this one is
/// still exiting, and open handles would make moving the cache folder fail with "Access denied".
#[tauri::command]
pub async fn restart_app(app: AppHandle) -> Result<(), String> {
    let scan = app.state::<ArchiveScanState>().current_scan.clone();
    tauri::async_runtime::spawn_blocking(move || {
        if let Some(active) = scan.lock().unwrap_or_else(|e| e.into_inner()).as_ref() {
            active.controller.cancel();
        }
        rapidready_core::thumbnail::cancel_warmup_cache();
        let deadline = Instant::now() + Duration::from_secs(3);
        while scan.lock().unwrap_or_else(|e| e.into_inner()).is_some() && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(50));
        }
        rapidready_core::chunk_cache::shutdown_global_chunk_cache(Duration::from_secs(3));
    })
    .await
    .map_err(|e| e.to_string())?;
    app.restart()
}
