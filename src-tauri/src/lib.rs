

pub use rapidready_core::cache_settings;
pub mod commands;
pub mod menu;

use tauri::http::Response;
use tauri::Emitter;

#[cfg(target_os = "macos")]
unsafe extern "C" {
    fn set_macos_dock_icon(bytes: *const u8, length: usize);
}

fn extract_query_param<T: std::str::FromStr>(query: &str, full_str: &str, key: &str) -> Option<T> {
    if !query.is_empty() {
        for part in query.split('&') {
            if let Some(val) = part.strip_prefix(key).and_then(|p| p.strip_prefix('=')) {
                if let Ok(v) = val.parse::<T>() {
                    return Some(v);
                }
            }
        }
    }
    let needle = format!("{}=", key);
    if let Some(idx) = full_str.find(&needle) {
        let sub = &full_str[idx + needle.len()..];
        let val_str: String = sub
            .chars()
            .take_while(|c| *c != '&' && *c != '%' && *c != '?' && *c != '#' && !c.is_whitespace())
            .collect();
        if let Ok(v) = val_str.parse::<T>() {
            return Some(v);
        }
    }
    None
}

#[tauri::command]
fn set_app_language_cmd(app: tauri::AppHandle, lang: String) -> Result<(), String> {
    let menu = menu::build_menu(&app, &lang).map_err(|e| e.to_string())?;
    app.set_menu(menu).map_err(|e| e.to_string())?;
    Ok(())
}

/// Opens the disk cache in `cache_dir` as the global cache and applies the size limit.
fn open_disk_cache(
    cache_dir: &std::path::Path,
    app_dir: &std::path::Path,
    max_bytes: Option<u64>,
) -> Option<std::sync::Arc<rapidready_core::chunk_cache::ChunkCache>> {
    match rapidready_core::chunk_cache::init_global_chunk_cache(cache_dir, &app_dir.join("archive_catalog.db")) {
        Ok(cache) => {
            cache.set_size_limit(max_bytes);
            rapidready_core::chunk_cache::spawn_size_limit_pass();
            Some(cache)
        }
        Err(e) => {
            eprintln!("Could not open the disk cache in {}: {e:#}", cache_dir.display());
            None
        }
    }
}

/// Applies a pending cache location change on a background thread (see
/// `cache_settings::run_migration`), emitting `disk-cache-migration` with a
/// `cache_settings::MigrationStatus` as it goes, then opens the resulting cache folder.
fn start_cache_migration(
    app: tauri::AppHandle,
    app_dir: std::path::PathBuf,
    default_dir: std::path::PathBuf,
    pending: cache_settings::PendingMove,
    catalog: std::sync::Arc<rapidready_core::archive_catalog::ArchiveCatalog>,
    max_bytes: Option<u64>,
) {
    let move_existing = pending.move_existing;
    let publish = move |status: cache_settings::MigrationStatus| {
        cache_settings::set_migration_status(status.clone());
        let _ = app.emit("disk-cache-migration", status);
    };
    let status = move |state: &'static str, copied: u64, total: u64| cache_settings::MigrationStatus {
        state,
        move_existing,
        copied_bytes: copied,
        total_bytes: total,
        error: None,
        warning: None,
    };
    publish(status("running", 0, 0));
    let spawned = std::thread::Builder::new().name("rr-cache-migration".into()).spawn(move || {
        let mut last_emit = std::time::Instant::now();
        let progress = |copied: u64, total: u64| {
            if last_emit.elapsed() >= std::time::Duration::from_millis(250) || copied == total {
                last_emit = std::time::Instant::now();
                publish(status("running", copied, total));
            }
        };
        let fresh_app_dir = app_dir.clone();
        let fresh_catalog = catalog.clone();
        let outcome = cache_settings::run_migration(&app_dir, &default_dir, pending, progress, |new_dir| {
            // Start empty: open the new folder and forget the old cache's index rows (and the
            // archives' "fully indexed" flags) before the old folder is deleted.
            let cache = rapidready_core::chunk_cache::init_global_chunk_cache(new_dir, &fresh_app_dir.join("archive_catalog.db"))
                .map_err(|e| format!("could not open the new cache folder: {e:#}"))?;
            cache.clear_cache().map_err(|e| format!("could not reset the cache index: {e:#}"))?;
            fresh_catalog
                .reset_all_fully_indexed_flags()
                .map_err(|e| format!("could not reset the catalog: {e:#}"))?;
            Ok(())
        });
        // A fresh start opened the new folder already; a failed one may have too, so make sure the
        // global cache is the folder the outcome says to use.
        let current = rapidready_core::chunk_cache::get_global_chunk_cache();
        let opened = match (&outcome.dir, current) {
            (Some(dir), Some(c)) if cache_settings::same_dir(c.cache_dir(), dir) => {
                c.set_size_limit(max_bytes);
                rapidready_core::chunk_cache::spawn_size_limit_pass();
                true
            }
            (Some(dir), _) => open_disk_cache(dir, &app_dir, max_bytes).is_some(),
            (None, _) => false,
        };
        if !opened {
            rapidready_core::chunk_cache::shutdown_global_chunk_cache(std::time::Duration::ZERO);
        }
        let mut done = status(if outcome.error.is_some() { "failed" } else { "done" }, 0, 0);
        done.error = outcome.error;
        done.warning = outcome.warning;
        publish(done);
    });
    if let Err(e) = spawned {
        eprintln!("Could not start moving the disk cache: {e}");
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .manage(commands::SidecarWatcherState::default())
        .manage(commands::ArchiveScanState::default())
        .manage(commands::CollectionExportState::default())
        .manage(commands::SourceScanState::default())
        .on_window_event(|_window, _event| {
            #[cfg(target_os = "windows")]
            if let tauri::WindowEvent::Resized(_) = _event {
                if let Ok(is_fs) = _window.is_fullscreen() {
                    if is_fs {
                        if _window.is_menu_visible().unwrap_or(false) {
                            let _ = _window.hide_menu();
                        }
                    } else {
                        if !_window.is_menu_visible().unwrap_or(true) {
                            let _ = _window.show_menu();
                        }
                    }
                }
            }
        })
        .setup(|app| {
            #[cfg(target_os = "macos")]
            {
                const ICON_BYTES: &[u8] = include_bytes!("../icons/icon.png");
                unsafe {
                    set_macos_dock_icon(ICON_BYTES.as_ptr(), ICON_BYTES.len());
                }
            }

            use tauri::Manager;
            let app_dir = app.path().app_data_dir()?;
            let default_cache_dir = app.path().app_cache_dir()?.join(cache_settings::DEFAULT_CACHE_SUBDIR);
            let startup_cache = cache_settings::prepare_startup(&app_dir, &default_cache_dir);
            let catalog = std::sync::Arc::new(rapidready_core::archive_catalog::ArchiveCatalog::new(&app_dir)?);
            rapidready_core::archive_catalog::init_global_catalog(catalog.clone());
            {
                let handle = app.handle().clone();
                rapidready_core::chunk_cache::set_size_limit_listener(move || {
                    let _ = handle.emit("disk-cache-trimmed", ());
                });
            }
            let max_bytes = startup_cache.settings.max_bytes;
            match startup_cache.plan {
                cache_settings::StartupPlan::Ready(cache_dir) => {
                    open_disk_cache(&cache_dir, &app_dir, max_bytes);
                }
                cache_settings::StartupPlan::Unavailable => {}
                cache_settings::StartupPlan::Migrate(pending) => {
                    // A location change made in Settings since the last launch. Moving can copy
                    // gigabytes, so it runs in the background while the window is already usable;
                    // until it is done there is no disk cache (thumbnails are decoded from the
                    // originals and not stored). Progress is reported via `disk-cache-migration`.
                    start_cache_migration(
                        app.handle().clone(),
                        app_dir.clone(),
                        default_cache_dir.clone(),
                        pending,
                        catalog.clone(),
                        max_bytes,
                    );
                }
            }
            app.manage(commands::ArchiveCatalogState {
                catalog,
            });
            app.manage(commands::SidecarSyncState::default());

            if let Some(window) = app.get_webview_window("main") {
                // Follow the OS theme by default; the frontend pushes the app theme
                // (dark/light/system) via the `set_window_theme` command once loaded,
                // so the native titlebar no longer stays dark in Light Mode.
                let _ = window.set_theme(None);
            }
            let handle = app.handle();
            if let Ok(menu) = menu::build_menu(handle, "en") {
                app.set_menu(menu)?;
            }

            // Linux: GTK draws the menu bar inside the window, so (like on Windows) it would stay
            // visible in fullscreen. Follow the real GDK window state instead of the Resized event:
            // Tauri's is_fullscreen() only tracks fullscreen requested through its own API on Linux,
            // not fullscreen toggled by the window manager (e.g. a desktop keyboard shortcut).
            #[cfg(target_os = "linux")]
            if let Some(main_window) = app.get_webview_window("main") {
                if let Ok(gtk_window) = main_window.gtk_window() {
                    use gtk::prelude::*;
                    let menu_window = main_window.clone();
                    gtk_window.connect_window_state_event(move |_, event| {
                        if event.changed_mask().contains(gtk::gdk::WindowState::FULLSCREEN) {
                            if event.new_window_state().contains(gtk::gdk::WindowState::FULLSCREEN) {
                                let _ = menu_window.hide_menu();
                            } else {
                                let _ = menu_window.show_menu();
                            }
                        }
                        gtk::glib::Propagation::Proceed
                    });
                }
            }
            app.on_menu_event(move |app, event| {
                if event.id() == "open_help" {
                    let _ = app.emit("toggle-help-modal", ());
                } else if event.id() == "start_guided_tour" {
                    let _ = app.emit("start-guided-tour", ());
                } else if event.id() == "open_about" || event.id() == "open_about_help" {
                    let _ = app.emit("toggle-about-modal", ());
                } else if event.id() == "check_updates" || event.id() == "check_updates_help" {
                    let _ = app.emit("trigger-check-updates", ());
                } else if event.id() == "view_import" {
                    let _ = app.emit("navigate-view", "import");
                } else if event.id() == "view_library" {
                    let _ = app.emit("navigate-view", "library");
                } else if event.id() == "view_settings" {
                    let _ = app.emit("navigate-view", "settings");
                } else if event.id() == "edit_undo" {
                    let _ = app.emit("menu-undo", ());
                } else if event.id() == "edit_redo" {
                    let _ = app.emit("menu-redo", ());
                } else if event.id() == "quit_app" {
                    rapidready_core::chunk_cache::shutdown_global_chunk_cache(
                        std::time::Duration::from_millis(500),
                    );
                    app.exit(0);
                }
            });
            Ok(())
        })
        .register_asynchronous_uri_scheme_protocol("rr-image", |_app, request, responder| {
            tauri::async_runtime::spawn(async move {
                let uri_obj = request.uri();
                let uri_path = uri_obj.path();
                let query = uri_obj.query().unwrap_or("");
                let full_uri_str = uri_obj.to_string();
                
                let is_fullres = query.contains("fullres=true")
                    || uri_path.ends_with("%3Ffullres=true")
                    || uri_path.ends_with("?fullres=true")
                    || full_uri_str.contains("fullres=true");
                
                let orient_param: Option<u32> = extract_query_param(query, &full_uri_str, "orient");
                let size_param: Option<u64> = extract_query_param(query, &full_uri_str, "size");
                let mtime_param: Option<i64> = extract_query_param(query, &full_uri_str, "mtime");
                let scale: u32 = extract_query_param(query, &full_uri_str, "scale").unwrap_or(1);

                let path_str = uri_path;
                let path_str = if path_str.starts_with("rr-image://localhost") {
                    path_str.strip_prefix("rr-image://localhost").unwrap_or(path_str)
                } else if path_str.starts_with("rr-image://") {
                    path_str.strip_prefix("rr-image://").unwrap_or(path_str)
                } else {
                    path_str
                };
                
                let path_str = if let Some(idx) = path_str.find("%3F") {
                    &path_str[..idx]
                } else if let Some(idx) = path_str.find('?') {
                    &path_str[..idx]
                } else {
                    path_str
                };
                
                #[allow(unused_mut)]
                let mut decoded_path = match urlencoding::decode(path_str) {
                    Ok(p) => p.into_owned(),
                    Err(_) => path_str.to_string(),
                };

                #[cfg(target_os = "windows")]
                {
                    decoded_path = decoded_path.replace('/', "\\");
                    if decoded_path.starts_with('\\') && decoded_path.chars().nth(2) == Some(':') {
                        decoded_path.remove(0);
                    } else if decoded_path.starts_with(r"\\\") {
                        while decoded_path.starts_with(r"\\\") {
                            decoded_path.remove(0);
                        }
                    }
                }

                #[cfg(not(target_os = "windows"))]
                {
                    while decoded_path.starts_with("//") {
                        decoded_path.remove(0);
                    }
                }

                let path = std::path::PathBuf::from(decoded_path);

                // FAST PATH: If not fullres, check L1 RAM cache and L2 local NVMe chunk cache.
                // Resolves in < 0.05 ms without spawning blocking threads or touching SMB/NAS!
                if !is_fullres {
                    if let Some(bytes) = rapidready_core::thumbnail::get_cached_preview_jpeg_fast(
                        &path,
                        scale,
                        orient_param,
                        size_param,
                        mtime_param,
                    ) {
                        let res = Response::builder()
                            .header("Content-Type", "image/jpeg")
                            .header("Access-Control-Allow-Origin", "*")
                            .header("Cache-Control", "public, max-age=86400, immutable")
                            .body(bytes)
                            .unwrap();
                        responder.respond(res);
                        return;
                    }
                }

                // SLOW PATH: Cache miss on NAS or fullres decode.
                static SLOW_DECODE_SEMAPHORE: std::sync::OnceLock<tokio::sync::Semaphore> = std::sync::OnceLock::new();
                static FULLRES_SEMAPHORE: std::sync::OnceLock<tokio::sync::Semaphore> = std::sync::OnceLock::new();
                static SLOW_REQ_SEQ: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

                let _vp_guard = rapidready_core::thumbnail::register_viewport_request();

                let my_seq = if !is_fullres {
                    SLOW_REQ_SEQ.fetch_add(1, std::sync::atomic::Ordering::Relaxed) + 1
                } else {
                    0
                };

                let sem = if is_fullres {
                    // Dedicated lane for Loupe full-res requests so they NEVER wait behind grid thumbnails!
                    FULLRES_SEMAPHORE.get_or_init(|| tokio::sync::Semaphore::new(2))
                } else {
                    SLOW_DECODE_SEMAPHORE.get_or_init(|| tokio::sync::Semaphore::new(8))
                };

                // Pre-acquire stale check: if > 64 newer thumbnail requests already arrived,
                // drop immediately before waiting on the semaphore so background workers stay unblocked.
                if !is_fullres && SLOW_REQ_SEQ.load(std::sync::atomic::Ordering::Relaxed).saturating_sub(my_seq) > 64 {
                    drop(_vp_guard);
                    responder.respond(Response::builder().status(499).body(Vec::new()).unwrap());
                    return;
                }

                let permit = match sem.acquire().await {
                    Ok(p) => p,
                    Err(_) => {
                        responder.respond(Response::builder().status(500).body(Vec::new()).unwrap());
                        return;
                    }
                };

                // Re-check fast cache after acquiring permit: if another parallel request
                // or the background thumbnailer already cached this image while we were waiting,
                // respond immediately without touching the NAS / slow decode!
                if !is_fullres {
                    if let Some(bytes) = rapidready_core::thumbnail::get_cached_preview_jpeg_fast(
                        &path,
                        scale,
                        orient_param,
                        size_param,
                        mtime_param,
                    ) {
                        drop(permit);
                        let res = Response::builder()
                            .header("Content-Type", "image/jpeg")
                            .header("Access-Control-Allow-Origin", "*")
                            .header("Cache-Control", "public, max-age=86400, immutable")
                            .body(bytes)
                            .unwrap();
                        responder.respond(res);
                        return;
                    }
                }

                // If more than 64 newer thumbnail requests arrived while this request was waiting
                // for a semaphore permit, the user has already scrolled past this row:
                // drop immediately in 0ms without touching the NAS!
                if !is_fullres && SLOW_REQ_SEQ.load(std::sync::atomic::Ordering::Relaxed).saturating_sub(my_seq) > 64 {
                    drop(permit);
                    drop(_vp_guard);
                    responder.respond(Response::builder().status(499).body(Vec::new()).unwrap());
                    return;
                }

                let res = tauri::async_runtime::spawn_blocking(move || {
                    let _permit = permit;
                    let _vp_guard = _vp_guard;
                    let path = &path;
                    if is_fullres {
                        let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
                        
                        // Video extensions must stay in sync with archive.rs VIDEO list; otherwise the generic else-branch would read the whole video file.
                        if ["cr2", "cr3", "arw", "nef", "dng", "orf", "raf", "rw2", "pef", "3fr", "x3f", "nrw", "heic", "heif", "hif", "mp4", "mov", "m4v", "avi", "mkv", "mts", "m2ts", "wmv", "webm", "flv"].contains(&ext.as_str()) {
                            match rapidready_core::thumbnail::get_max_preview_jpeg_with_orient_and_hints(path, orient_param, size_param, mtime_param) {
                                Ok(bytes) => {
                                    return Response::builder()
                                        .header("Content-Type", "image/jpeg")
                                        .header("Access-Control-Allow-Origin", "*")
                                        .header("Cache-Control", "public, max-age=86400, immutable")
                                        .body(bytes)
                                        .unwrap();
                                }
                                Err(_) => {}
                            }
                        } else {
                            let sidecar_state = rapidready_core::culling::read_sidecar(path);
                            let eff_orient = orient_param.or(sidecar_state.orientation);
                            if let Ok(bytes) = std::fs::read(path) {
                                let content_type = if ext == "png" { "image/png" } else { "image/jpeg" };
                                let final_bytes = if ext == "jpg" || ext == "jpeg" {
                                    let needs_sanitize = rapidready_core::thumbnail::jpeg_needs_orientation_sanitization(&bytes);
                                    if let Some(o) = eff_orient {
                                        if o != 1 || rapidready_core::thumbnail::parse_header_orientation(&bytes).unwrap_or(1) != 1 || needs_sanitize {
                                            rapidready_core::thumbnail::inject_orientation_into_jpeg(&bytes, o as u16)
                                        } else {
                                            bytes
                                        }
                                    } else if needs_sanitize {
                                        rapidready_core::thumbnail::inject_orientation_into_jpeg(&bytes, 1)
                                    } else {
                                        bytes
                                    }
                                } else {
                                    bytes
                                };
                                return Response::builder()
                                    .header("Content-Type", content_type)
                                    .header("Access-Control-Allow-Origin", "*")
                                    .header("Cache-Control", "public, max-age=86400, immutable")
                                    .body(final_bytes)
                                    .unwrap();
                            }
                        }
                    }
                    
                    match rapidready_core::thumbnail::get_preview_jpeg_with_orient_and_hints(path, scale, orient_param, size_param, mtime_param) {
                        Ok(bytes) => {
                            Response::builder()
                                .header("Content-Type", "image/jpeg")
                                .header("Access-Control-Allow-Origin", "*")
                                .header("Cache-Control", "public, max-age=86400, immutable")
                                .body(bytes)
                                .unwrap()
                        }
                        Err(_) => {
                            let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
                            if ["jpg", "jpeg", "png", "heic", "heif", "hif", "webp", "avif"].contains(&ext.as_str()) {
                                if let Ok(bytes) = std::fs::read(path) {
                                    let content_type = if ext == "png" {
                                        "image/png"
                                    } else if ext == "webp" {
                                        "image/webp"
                                    } else if ext == "avif" {
                                        "image/avif"
                                    } else if ext == "heic" || ext == "heif" || ext == "hif" {
                                        "image/heic"
                                    } else {
                                        "image/jpeg"
                                    };
                                    Response::builder()
                                        .header("Content-Type", content_type)
                                        .header("Access-Control-Allow-Origin", "*")
                                        .header("Cache-Control", "public, max-age=86400, immutable")
                                        .body(bytes)
                                        .unwrap()
                                } else {
                                    Response::builder().status(404).body(Vec::new()).unwrap()
                                }
                            } else {
                                Response::builder().status(404).body(Vec::new()).unwrap()
                            }
                        }
                    }
                }).await.unwrap_or_else(|_| Response::builder().status(500).body(Vec::new()).unwrap());

                responder.respond(res);
            });
        })
        .invoke_handler(tauri::generate_handler![
            commands::scan_source_directory,
            commands::cancel_source_scan,
            commands::execute_import,
            commands::get_removable_drives,
            commands::scan_archive_directory,
            commands::pause_archive_scan,
            commands::resume_archive_scan,
            commands::cancel_archive_scan,
            commands::set_culling_state,
            commands::set_culling_state_batch,
            commands::set_gps_batch,
            commands::set_editorial_batch,
            commands::set_date_override_batch,
            commands::rotate_images,
            commands::get_culling_state,
            commands::start_watching_directory,
            commands::stop_watching_directory,
            commands::reconcile_folder,
            commands::delete_files,
            commands::delete_folder,
            commands::delete_folders,
            commands::create_folder,
            commands::rename_folder,
            commands::relocate_images_by_date,
            commands::is_network_path,
            commands::are_any_network_paths,
            commands::open_in_rapidraw,
            commands::show_in_finder,
            commands::show_in_finder_batch,
            commands::check_path_exists,
            commands::quit_app,
            commands::close_window,
            commands::minimize_window,
            commands::toggle_maximize_window,
            commands::get_image_metadata,
            commands::get_default_pictures_dir,
            commands::show_main_window,
            commands::set_window_theme,
            commands::get_collections,
            commands::save_collections,
            commands::add_to_collection,
            commands::remove_from_collection,
            commands::reorder_collection_images,
            commands::create_collection_item,
            commands::rename_collection_item,
            commands::delete_collection_item,
            commands::sort_collection_by_exif,
            commands::prune_from_all_collections,
            commands::prune_collections_by_library,
            commands::export_collection,
            commands::export_photos,
            commands::get_rapidraw_export_support,
            commands::cancel_collection_export,
            commands::warm_thumbnail_cache,
            commands::cancel_warmup_cache,
            commands::get_cached_archive_files,
            commands::get_cached_archive_count,
            commands::reconcile_archive_delta,
            commands::rebuild_archive_catalog,
            commands::get_disk_cache_stats,
            commands::clear_disk_cache,
            commands::get_cache_settings,
            commands::set_cache_location,
            commands::set_cache_size_limit,
            commands::restart_app,
            commands::get_cache_migration_status,
            commands::set_sidecar_mode_cmd,
            commands::set_xmp_naming_mode_cmd,
            commands::sync_archive_sidecars,
            commands::pause_sidecar_sync,
            commands::resume_sidecar_sync,
            commands::cancel_sidecar_sync,
            commands::set_active_viewport_folder,
            commands::set_active_viewport_paths,
            commands::start_archive_thumbnailing,
            commands::get_af_points,
            set_app_language_cmd
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
