//! Where the disk cache (thumbnail chunks + screen previews) lives and how big it may get.
//!
//! Stored as `cache_settings.json` next to the archive catalog. The location is read once at
//! startup, because the cache is opened then and its index rows point into its chunk files; a new
//! location therefore takes effect on the next launch, when the old cache is moved there (or
//! deleted, if the user chose to start empty). That move runs in the background after the window
//! is shown (see [`run_migration`]); the app runs without a disk cache until it is done. The size
//! limit applies immediately.

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

const SETTINGS_FILE: &str = "cache_settings.json";
/// The cache folder inside the app's default cache directory.
pub const DEFAULT_CACHE_SUBDIR: &str = "disk_cache_v2";
/// The cache folder created inside a folder the user chose, so it never mixes with their files.
pub const CUSTOM_CACHE_SUBDIR: &str = "RapidReady Cache";
/// Smallest size limit accepted: below this the cache would churn constantly.
pub const MIN_SIZE_LIMIT: u64 = 1024 * 1024 * 1024; // 1 GB
/// Free space kept on the target drive on top of the cache itself when moving it there.
const MOVE_SPACE_MARGIN: u64 = 256 * 1024 * 1024; // 256 MB

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct CacheSettings {
    /// The folder the user chose; the cache lives in `<location>/RapidReady Cache`.
    /// `None` = the app's default cache directory.
    pub location: Option<String>,
    /// Maximum total cache size in bytes; `None` = unlimited.
    pub max_bytes: Option<u64>,
    /// A location change waiting for the next launch.
    pub pending: Option<PendingMove>,
    /// Why the last location change could not be applied, shown in Settings until the next change.
    pub last_move_error: Option<String>,
    /// The last change was applied, but the old folder could not be (fully) deleted.
    pub last_move_warning: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PendingMove {
    /// The cache folder in use when the change was made.
    pub from_dir: String,
    /// `location` before the change, restored if the move fails.
    pub previous_location: Option<String>,
    /// Move the existing cache to the new place (true) or start empty there (false).
    pub move_existing: bool,
}

impl CacheSettings {
    pub fn load(app_data_dir: &Path) -> Self {
        fs::read_to_string(app_data_dir.join(SETTINGS_FILE))
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default()
    }

    pub fn save(&self, app_data_dir: &Path) -> Result<(), String> {
        fs::create_dir_all(app_data_dir).map_err(|e| e.to_string())?;
        let json = serde_json::to_string_pretty(self).map_err(|e| e.to_string())?;
        let tmp = app_data_dir.join(format!("{SETTINGS_FILE}.tmp"));
        fs::write(&tmp, json).map_err(|e| e.to_string())?;
        fs::rename(&tmp, app_data_dir.join(SETTINGS_FILE)).map_err(|e| e.to_string())
    }

    /// The cache folder this configuration points at.
    pub fn cache_dir(&self, default_dir: &Path) -> PathBuf {
        cache_dir_for(self.location.as_deref(), default_dir)
    }
}

/// The cache folder for a chosen location (`None` = default).
pub fn cache_dir_for(location: Option<&str>, default_dir: &Path) -> PathBuf {
    match location {
        Some(loc) => Path::new(loc).join(CUSTOM_CACHE_SUBDIR),
        None => default_dir.to_path_buf(),
    }
}

/// What startup should do with the cache folder.
pub enum StartupPlan {
    /// Open this folder.
    Ready(PathBuf),
    /// The configured folder can't be used this session (e.g. its drive is not connected): run
    /// without a disk cache rather than writing to another folder, because the index rows point
    /// into the configured folder's chunk files.
    Unavailable,
    /// A location change is pending: run [`run_migration`] in the background, then open the
    /// folder it returns.
    Migrate(PendingMove),
}

pub struct StartupCache {
    pub plan: StartupPlan,
    pub settings: CacheSettings,
}

/// Decides what to do with the cache at startup. Cheap: it never moves or deletes anything.
pub fn prepare_startup(app_data_dir: &Path, default_dir: &Path) -> StartupCache {
    let settings = CacheSettings::load(app_data_dir);
    let plan = match settings.pending.clone() {
        Some(pending) => StartupPlan::Migrate(pending),
        None => match usable_dir(&settings, default_dir) {
            Some(dir) => StartupPlan::Ready(dir),
            None => StartupPlan::Unavailable,
        },
    };
    StartupCache { plan, settings }
}

/// The configured cache folder, created if needed, or `None` when it can't be used.
fn usable_dir(settings: &CacheSettings, default_dir: &Path) -> Option<PathBuf> {
    let dir = settings.cache_dir(default_dir);
    let usable = if settings.location.is_some() {
        // Only create the cache folder itself when its parent (the chosen folder) is still there.
        dir.parent().is_some_and(Path::is_dir) && fs::create_dir_all(&dir).is_ok()
    } else {
        fs::create_dir_all(&dir).is_ok()
    };
    if !usable {
        eprintln!("Disk cache folder {} is not available; running without a disk cache", dir.display());
    }
    usable.then_some(dir)
}

/// Progress of the background cache move, shown in the UI.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MigrationStatus {
    /// "running", "done" or "failed".
    pub state: &'static str,
    pub move_existing: bool,
    pub copied_bytes: u64,
    /// 0 while unknown (e.g. a same-drive rename, which is instant).
    pub total_bytes: u64,
    pub error: Option<String>,
    pub warning: Option<String>,
}

static MIGRATION_STATUS: Mutex<Option<MigrationStatus>> = Mutex::new(None);

pub fn migration_status() -> Option<MigrationStatus> {
    MIGRATION_STATUS.lock().unwrap_or_else(|e| e.into_inner()).clone()
}

pub fn set_migration_status(status: MigrationStatus) {
    *MIGRATION_STATUS.lock().unwrap_or_else(|e| e.into_inner()) = Some(status);
}

pub fn is_migrating() -> bool {
    migration_status().is_some_and(|s| s.state == "running")
}

/// What [`run_migration`] did.
#[derive(Debug)]
pub struct MigrationOutcome {
    /// The folder to open now (the new one, or the old one after a failure); `None` = no usable
    /// folder this session.
    pub dir: Option<PathBuf>,
    pub error: Option<String>,
    pub warning: Option<String>,
}

/// Applies a pending location change. Runs off the startup path (it can copy gigabytes).
///
/// Ordering guarantees:
/// - Nothing is deleted before the new folder exists and the settings point at it, so any failure
///   (or a crash) leaves the old cache intact and in use.
/// - "Start empty": `prepare_fresh` (open the new folder and clear the index rows and the
///   catalog's "fully indexed" flags) runs before the settings are committed and before the old
///   folder is deleted, so no index row ever points into deleted chunk files.
/// - "Move": the copy goes to a staging folder that is renamed into place, the settings are
///   committed, and only then is the old folder deleted, best-effort (a failure is a warning).
pub fn run_migration(
    app_data_dir: &Path,
    default_dir: &Path,
    pending: PendingMove,
    mut progress: impl FnMut(u64, u64),
    prepare_fresh: impl FnOnce(&Path) -> Result<(), String>,
) -> MigrationOutcome {
    let mut settings = CacheSettings::load(app_data_dir);
    let from = PathBuf::from(&pending.from_dir);
    let to = settings.cache_dir(default_dir);

    let result: Result<Option<PathBuf>, String> = (|| {
        if same_dir(&from, &to) {
            return Ok(None);
        }
        if settings.location.is_some() && !to.parent().is_some_and(Path::is_dir) {
            return Err(format!(
                "the folder {} is not available (is its drive connected?)",
                to.parent().unwrap_or(&to).display()
            ));
        }
        if pending.move_existing && from.exists() {
            move_dir(&from, &to, &mut progress)?;
            Ok(Some(from.clone())) // copied (or renamed): the old folder is cleaned up below
        } else if pending.move_existing && !from.exists() && to.join("chunks").is_dir() {
            Ok(None) // a move that completed before the app quit without committing the settings
        } else {
            // Start empty (or nothing to move): new folder first, then forget the old index rows.
            fs::create_dir_all(&to).map_err(|e| format!("could not create {}: {e}", to.display()))?;
            prepare_fresh(&to)?;
            Ok(Some(from.clone()))
        }
    })();

    match result {
        Ok(cleanup) => {
            settings.pending = None;
            settings.last_move_error = None;
            settings.last_move_warning = None;
            if let Err(e) = settings.save(app_data_dir) {
                // Not committed: keep the old folder; the next launch retries (and finds the move done).
                eprintln!("Could not save the disk cache settings: {e}");
                return MigrationOutcome { dir: Some(to), error: None, warning: Some(e) };
            }
            let warning = cleanup.filter(|old| old.exists()).and_then(|old| match fs::remove_dir_all(&old) {
                Ok(()) => None,
                Err(e) => {
                    let w = format!("the old cache folder {} could not be fully deleted: {e}", old.display());
                    eprintln!("Disk cache: {w}");
                    Some(w)
                }
            });
            if warning.is_some() {
                settings.last_move_warning = warning.clone();
                let _ = settings.save(app_data_dir);
            }
            MigrationOutcome { dir: Some(to), error: None, warning }
        }
        Err(e) => {
            eprintln!("Could not move the disk cache to {}: {e}", to.display());
            settings.location = pending.previous_location;
            settings.pending = None;
            settings.last_move_error = Some(e.clone());
            settings.last_move_warning = None;
            let _ = settings.save(app_data_dir);
            MigrationOutcome { dir: usable_dir(&settings, default_dir), error: Some(e), warning: None }
        }
    }
}

/// Checks that `location` can hold the cache, before it is saved. Returns the cache folder.
pub fn validate_location(location: &str, current_dir: Option<&Path>) -> Result<PathBuf, String> {
    let chosen = Path::new(location);
    // Checked first: probing an unreachable NAS share with `is_dir` can hang for a long time.
    if crate::metadata_resolver::is_network_or_remote_path(chosen) {
        return Err(format!(
            "{location} is on a network drive. The cache must be on a drive of this computer, ideally a fast internal SSD."
        ));
    }
    if !chosen.is_dir() {
        return Err(format!("The folder {location} does not exist."));
    }
    let target = chosen.join(CUSTOM_CACHE_SUBDIR);
    if let Some(current) = current_dir {
        if same_dir(&target, current) {
            return Ok(target);
        }
        if is_inside(&target, current) || is_inside(current, &target) {
            return Err("The new cache folder can't be inside the current one (or the other way round).".into());
        }
    }
    if target.exists() && fs::read_dir(&target).map(|mut d| d.next().is_some()).unwrap_or(true) {
        return Err(format!(
            "{} already exists and is not empty. Choose another folder or empty it first.",
            target.display()
        ));
    }
    let probe = chosen.join(".rapidready-write-test");
    fs::write(&probe, b"").map_err(|e| format!("RapidReady can't write to {location}: {e}"))?;
    let _ = fs::remove_file(probe);
    Ok(target)
}

/// Checks that the drive of `target_parent` has room for `needed` bytes (plus a margin).
/// `None` free space (unknown) is not treated as an error.
pub fn check_free_space(target_parent: &Path, needed: u64) -> Result<(), String> {
    match crate::drives::available_space_for(target_parent) {
        Some(free) if free < needed.saturating_add(MOVE_SPACE_MARGIN) => Err(format!(
            "not enough free space on the target drive: the cache needs {}, but only {} is free",
            format_gb(needed),
            format_gb(free)
        )),
        _ => Ok(()),
    }
}

fn format_gb(bytes: u64) -> String {
    format!("{:.1} GB", bytes as f64 / (1024.0 * 1024.0 * 1024.0))
}

/// Whether `a` and `b` are on the same volume (`false` when unknown).
pub fn same_volume(a: &Path, b: &Path) -> bool {
    match (crate::drives::mount_point_for(a), crate::drives::mount_point_for(b)) {
        (Some(x), Some(y)) => same_dir(&x, &y),
        _ => false,
    }
}

/// Moves a folder to `to` (which must not exist or be empty): a rename on the same volume,
/// otherwise a copy into `<to>.partial` that is renamed into place once complete. The source is
/// left in place after a copy; the caller deletes it once the new location is committed. A
/// failure removes the partial copy and leaves the source untouched.
pub fn move_dir(from: &Path, to: &Path, progress: &mut dyn FnMut(u64, u64)) -> Result<(), String> {
    if let Some(parent) = to.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    // An empty leftover target (e.g. created by a previous launch) would block the rename.
    if to.exists() {
        let _ = fs::remove_dir(to);
        if to.exists() {
            return Err(format!("{} already exists and is not empty", to.display()));
        }
    }
    // Same volume: a rename. Retried briefly, since right after a restart the previous process
    // may still be releasing its file handles (Windows refuses to rename open files).
    for attempt in 0..6 {
        match fs::rename(from, to) {
            Ok(()) => return Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::CrossesDevices => break,
            Err(_) if attempt < 5 => std::thread::sleep(std::time::Duration::from_millis(400)),
            Err(_) => break,
        }
    }

    copy_via_staging(from, to, progress)
}

/// Copies `from` into `<to>.partial` and renames that to `to` once complete, after checking the
/// target drive has room. A failure removes the partial copy; the source is never modified.
fn copy_via_staging(from: &Path, to: &Path, progress: &mut dyn FnMut(u64, u64)) -> Result<(), String> {
    let total = dir_size(from);
    check_free_space(to.parent().unwrap_or(to), total)?;
    let staging = staging_dir(to);
    let _ = fs::remove_dir_all(&staging);
    let mut copied = 0u64;
    progress(0, total);
    if let Err(e) = copy_dir(from, &staging, &mut |n| {
        copied += n;
        progress(copied, total);
    }) {
        let _ = fs::remove_dir_all(&staging);
        return Err(format!("copying the cache failed: {e}"));
    }
    if let Err(e) = fs::rename(&staging, to) {
        let _ = fs::remove_dir_all(&staging);
        return Err(format!("could not finish moving the cache into {}: {e}", to.display()));
    }
    Ok(())
}

fn staging_dir(to: &Path) -> PathBuf {
    let name = to.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| "cache".into());
    to.with_file_name(format!("{name}.partial"))
}

fn dir_size(dir: &Path) -> u64 {
    let Ok(entries) = fs::read_dir(dir) else { return 0 };
    entries
        .flatten()
        .map(|e| match e.file_type() {
            Ok(t) if t.is_dir() => dir_size(&e.path()),
            Ok(_) => fs::metadata(e.path()).map(|m| m.len()).unwrap_or(0),
            Err(_) => 0,
        })
        .sum()
}

fn copy_dir(from: &Path, to: &Path, copied: &mut dyn FnMut(u64)) -> std::io::Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let dest = to.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy_dir(&entry.path(), &dest, copied)?;
        } else {
            copied(fs::copy(entry.path(), dest)?);
        }
    }
    Ok(())
}

fn key(p: &Path) -> String {
    let s = p.to_string_lossy().replace('\\', "/");
    let s = s.trim_end_matches('/').to_string();
    if cfg!(any(target_os = "windows", target_os = "macos")) { s.to_lowercase() } else { s }
}

pub fn same_dir(a: &Path, b: &Path) -> bool {
    key(a) == key(b)
}

fn is_inside(child: &Path, parent: &Path) -> bool {
    key(child).starts_with(&format!("{}/", key(parent)))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    fn temp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("rr_cache_settings_{name}_{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    struct Setup {
        root: PathBuf,
        app: PathBuf,
        default_dir: PathBuf,
        chosen: PathBuf,
    }

    /// A default cache with one chunk file and a pending change to `<root>/elsewhere`.
    fn setup(name: &str, move_existing: bool) -> Setup {
        let root = temp(name);
        let app = root.join("app");
        let default_dir = root.join("default/disk_cache_v2");
        fs::create_dir_all(default_dir.join("chunks")).unwrap();
        fs::write(default_dir.join("chunks/chunk_0001.bin"), b"thumbs").unwrap();
        let chosen = root.join("elsewhere");
        fs::create_dir_all(&chosen).unwrap();
        CacheSettings {
            location: Some(chosen.to_string_lossy().into()),
            pending: Some(PendingMove {
                from_dir: default_dir.to_string_lossy().into(),
                previous_location: None,
                move_existing,
            }),
            ..Default::default()
        }
        .save(&app)
        .unwrap();
        Setup { root, app, default_dir, chosen }
    }

    fn pending_of(s: &Setup) -> PendingMove {
        match prepare_startup(&s.app, &s.default_dir).plan {
            StartupPlan::Migrate(p) => p,
            _ => panic!("expected a pending migration"),
        }
    }

    #[test]
    fn pending_move_moves_the_cache_and_clears_pending() {
        let s = setup("move", true);
        let pending = pending_of(&s);
        let out = run_migration(&s.app, &s.default_dir, pending, |_, _| {}, |_| panic!("not a fresh start"));
        let new_dir = s.chosen.join(CUSTOM_CACHE_SUBDIR);
        assert_eq!(out.dir.as_deref(), Some(new_dir.as_path()));
        assert!(out.error.is_none() && out.warning.is_none());
        assert_eq!(fs::read(new_dir.join("chunks/chunk_0001.bin")).unwrap(), b"thumbs");
        assert!(!s.default_dir.exists());
        assert!(!staging_dir(&new_dir).exists());
        let saved = CacheSettings::load(&s.app);
        assert!(saved.pending.is_none());
        assert!(matches!(prepare_startup(&s.app, &s.default_dir).plan, StartupPlan::Ready(d) if d == new_dir));
        let _ = fs::remove_dir_all(s.root);
    }

    #[test]
    fn copy_goes_through_staging_and_keeps_the_source() {
        let root = temp("copy");
        let from = root.join("from");
        fs::create_dir_all(from.join("previews/ab/cd")).unwrap();
        fs::write(from.join("previews/ab/cd/x.jpg"), vec![7u8; 1000]).unwrap();
        fs::write(from.join("chunk"), vec![1u8; 500]).unwrap();
        let to = root.join("to/RapidReady Cache");
        fs::create_dir_all(staging_dir(&to)).unwrap(); // a leftover from an interrupted move
        fs::write(staging_dir(&to).join("junk"), b"x").unwrap();
        let mut last = (0, 0);
        copy_via_staging(&from, &to, &mut |done, total| last = (done, total)).unwrap();
        assert_eq!(last, (1500, 1500));
        assert!(from.join("chunk").exists(), "the source is only deleted after the commit");
        assert_eq!(fs::read(to.join("previews/ab/cd/x.jpg")).unwrap().len(), 1000);
        assert!(!to.join("junk").exists());
        assert!(!staging_dir(&to).exists());
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn move_refuses_a_non_empty_target() {
        let root = temp("busy_target");
        let from = root.join("from");
        fs::create_dir_all(&from).unwrap();
        fs::write(from.join("f"), b"x").unwrap();
        let to = root.join("to");
        fs::create_dir_all(&to).unwrap();
        fs::write(to.join("other"), b"y").unwrap();
        assert!(move_dir(&from, &to, &mut |_, _| {}).is_err());
        assert!(from.join("f").exists() && to.join("other").exists());
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn start_empty_prepares_the_new_folder_before_deleting_the_old_one() {
        let s = setup("fresh", false);
        let pending = pending_of(&s);
        let new_dir = s.chosen.join(CUSTOM_CACHE_SUBDIR);
        let seen = RefCell::new(None);
        let out = run_migration(&s.app, &s.default_dir, pending, |_, _| {}, |dir| {
            // The index rows are cleared while the old cache still exists and the new folder does.
            *seen.borrow_mut() = Some((dir.to_path_buf(), s.default_dir.exists(), dir.is_dir()));
            Ok(())
        });
        assert_eq!(seen.into_inner(), Some((new_dir.clone(), true, true)));
        assert_eq!(out.dir.as_deref(), Some(new_dir.as_path()));
        assert!(!s.default_dir.exists());
        assert!(CacheSettings::load(&s.app).pending.is_none());
        let _ = fs::remove_dir_all(s.root);
    }

    #[test]
    fn failed_fresh_start_keeps_the_old_cache_and_location() {
        let s = setup("fresh_fail", false);
        let pending = pending_of(&s);
        let out = run_migration(&s.app, &s.default_dir, pending, |_, _| {}, |_| Err("db locked".into()));
        assert_eq!(out.error.as_deref(), Some("db locked"));
        assert_eq!(out.dir.as_deref(), Some(s.default_dir.as_path()));
        assert_eq!(fs::read(s.default_dir.join("chunks/chunk_0001.bin")).unwrap(), b"thumbs");
        let saved = CacheSettings::load(&s.app);
        assert!(saved.location.is_none() && saved.pending.is_none());
        assert_eq!(saved.last_move_error.as_deref(), Some("db locked"));
        let _ = fs::remove_dir_all(s.root);
    }

    #[test]
    fn unavailable_target_keeps_the_old_cache() {
        let s = setup("target_gone", true);
        let pending = pending_of(&s);
        fs::remove_dir_all(&s.chosen).unwrap(); // the target drive was unplugged
        let out = run_migration(&s.app, &s.default_dir, pending, |_, _| {}, |_| Ok(()));
        assert!(out.error.is_some());
        assert_eq!(out.dir.as_deref(), Some(s.default_dir.as_path()));
        assert!(s.default_dir.join("chunks/chunk_0001.bin").exists());
        assert!(!s.chosen.exists(), "must not create the chosen folder itself");
        let _ = fs::remove_dir_all(s.root);
    }

    #[test]
    fn missing_custom_folder_runs_without_cache_and_keeps_setting() {
        let root = temp("missing");
        let app = root.join("app");
        let default_dir = root.join("default/disk_cache_v2");
        let gone = root.join("unplugged-drive");
        CacheSettings { location: Some(gone.to_string_lossy().into()), ..Default::default() }
            .save(&app)
            .unwrap();
        let s = prepare_startup(&app, &default_dir);
        assert!(matches!(s.plan, StartupPlan::Unavailable));
        assert!(!gone.exists(), "must not create the chosen folder itself");
        assert_eq!(CacheSettings::load(&app).location, Some(gone.to_string_lossy().into()));
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn free_space_check_refuses_when_the_drive_is_too_small() {
        let dir = std::env::temp_dir();
        assert!(check_free_space(&dir, 1024).is_ok());
        let err = check_free_space(&dir, u64::MAX / 2).unwrap_err();
        assert!(err.contains("not enough free space"), "{err}");
        // Unknown free space (e.g. path not mounted) is not an error by itself.
        assert!(check_free_space(&dir.join("rr_missing_xyz/sub"), u64::MAX / 2).is_ok());
    }

    #[test]
    fn validation_rejects_non_empty_targets_and_nesting() {
        let root = temp("validate");
        let current = root.join("current");
        fs::create_dir_all(&current).unwrap();
        assert!(validate_location(&root.join("nope").to_string_lossy(), Some(&current)).is_err());
        assert!(validate_location(&current.to_string_lossy(), Some(&current)).is_err(), "inside current");
        let busy = root.join("busy");
        fs::create_dir_all(busy.join(CUSTOM_CACHE_SUBDIR)).unwrap();
        fs::write(busy.join(CUSTOM_CACHE_SUBDIR).join("f"), b"x").unwrap();
        assert!(validate_location(&busy.to_string_lossy(), Some(&current)).is_err());
        let ok = root.join("ok");
        fs::create_dir_all(&ok).unwrap();
        assert_eq!(validate_location(&ok.to_string_lossy(), Some(&current)).unwrap(), ok.join(CUSTOM_CACHE_SUBDIR));
        let _ = fs::remove_dir_all(root);
    }

    #[cfg(windows)]
    #[test]
    fn validation_rejects_network_paths() {
        for unc in [r"\\nas\photos", "//nas/photos"] {
            let err = validate_location(unc, None).unwrap_err();
            assert!(err.contains("network drive"), "{unc}: {err}");
        }
    }
}
