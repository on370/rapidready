use anyhow::Result;
use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::SystemTime;
use tokio::fs;
use serde::{Serialize, Deserialize};

use crate::scanner::ScannedFile;
use crate::path_builder::build_target_path_for_file;
use crate::import_index::ImportIndex;
use chrono::{DateTime, NaiveDateTime, TimeZone};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImportProgress {
    pub files_processed: u32,
    pub total_files: u32,
    pub bytes_processed: u64,
    pub total_bytes: u64,
    pub current_file: String,
    pub current_file_path: String,
    #[serde(default)]
    pub backup_warning: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackupDestination {
    pub base_dir: String,
    /// Resolved template (same as primary, literal "Import YYYY-MM-DD", or custom token pattern)
    pub template: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct ImportExecutionResult {
    pub imported_paths: Vec<String>,
    pub backup_copied: usize,
    pub backup_skipped_existing: usize,
    pub backup_failed: usize,
    pub backup_errors: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum TargetAction {
    /// Target name is free: copy the file there.
    Copy,
    /// A byte-identical file already exists under this name (earlier or interrupted import).
    AlreadyPresent,
}

#[derive(Debug, Clone)]
struct PlannedTarget {
    path: PathBuf,
    action: TargetAction,
}

/// "DSC00001.ARW" -> ("DSC00001", Some("ARW")); names without extension or dot-files keep their name as stem.
fn split_name(name: &str) -> (&str, Option<&str>) {
    match name.rsplit_once('.') {
        Some((stem, ext)) if !stem.is_empty() => (stem, Some(ext)),
        _ => (name, None),
    }
}

/// `n == 0` keeps the original name, otherwise "DSC00001_<n>.ARW".
fn name_with_suffix(name: &str, n: u32) -> String {
    if n == 0 {
        return name.to_string();
    }
    match split_name(name) {
        (stem, Some(ext)) => format!("{}_{}.{}", stem, n, ext),
        (stem, None) => format!("{}_{}", stem, n),
    }
}

/// Key for names already handed out in this batch. Compared case-insensitively because
/// archive volumes are often case-insensitive (exFAT, APFS, NTFS).
fn claim_key(p: &Path) -> String {
    p.to_string_lossy().to_lowercase()
}

/// Byte-for-byte comparison; only used when a target name is already taken.
fn files_identical(a: &Path, b: &Path) -> std::io::Result<bool> {
    if std::fs::metadata(a)?.len() != std::fs::metadata(b)?.len() {
        return Ok(false);
    }
    let (mut fa, mut fb) = (File::open(a)?, File::open(b)?);
    let mut buf_a = vec![0u8; 1 << 20];
    let mut buf_b = vec![0u8; 1 << 20];
    loop {
        let n = fa.read(&mut buf_a)?;
        if n == 0 {
            // Same length and every byte so far matched.
            return Ok(true);
        }
        fb.read_exact(&mut buf_b[..n])?;
        if buf_a[..n] != buf_b[..n] {
            return Ok(false);
        }
    }
}

/// Plans a target path for every file of an import batch without ever overwriting a file.
///
/// Files that share source folder and stem (RAW+JPEG pairs, sidecar-like derivatives) form a
/// group and always receive the same suffix, so `DSC00001.ARW` / `DSC00001.JPG` from a second
/// body become `DSC00001_1.ARW` / `DSC00001_1.JPG` and still stack together.
/// A name whose existing file is byte-identical to the source counts as already imported.
fn plan_targets(files: &[ScannedFile], target_dirs: &[PathBuf]) -> Result<Vec<PlannedTarget>> {
    let mut group_order: Vec<(String, String, String)> = Vec::new();
    let mut groups: HashMap<(String, String, String), Vec<usize>> = HashMap::new();
    for (i, file) in files.iter().enumerate() {
        let source_dir = Path::new(&file.path)
            .parent()
            .map(|p| p.to_string_lossy().into_owned())
            .unwrap_or_default();
        let key = (
            claim_key(&target_dirs[i]),
            source_dir,
            split_name(&file.name).0.to_lowercase(),
        );
        groups
            .entry(key.clone())
            .or_insert_with(|| {
                group_order.push(key);
                Vec::new()
            })
            .push(i);
    }

    let mut claimed: HashSet<String> = HashSet::new();
    let mut plan: Vec<Option<PlannedTarget>> = vec![None; files.len()];

    for key in group_order {
        let members = &groups[&key];
        let mut n = 0u32;
        loop {
            let mut candidates = Vec::with_capacity(members.len());
            let mut fits = true;
            for &i in members {
                let candidate = target_dirs[i].join(name_with_suffix(&files[i].name, n));
                if claimed.contains(&claim_key(&candidate)) {
                    fits = false;
                    break;
                }
                if std::fs::symlink_metadata(&candidate).is_ok() {
                    // Taken: only usable if it already holds exactly this file.
                    match files_identical(Path::new(&files[i].path), &candidate) {
                        Ok(true) => candidates.push((i, candidate, TargetAction::AlreadyPresent)),
                        _ => {
                            fits = false;
                            break;
                        }
                    }
                } else {
                    candidates.push((i, candidate, TargetAction::Copy));
                }
            }
            if fits {
                for (i, path, action) in candidates {
                    claimed.insert(claim_key(&path));
                    plan[i] = Some(PlannedTarget { path, action });
                }
                break;
            }
            n += 1;
            if n > 9999 {
                return Err(anyhow::anyhow!(
                    "No free file name for {} in {:?}",
                    files[members[0]].name,
                    target_dirs[members[0]]
                ));
            }
        }
    }

    Ok(plan.into_iter().map(|p| p.expect("every file belongs to a group")).collect())
}

/// Converts a capture time (camera wall-clock time without zone, like EXIF) into an absolute
/// timestamp in `tz`. Ambiguous times at the end of DST use the earlier instant; times inside the
/// spring-forward gap do not exist locally and are moved forward by one hour.
fn local_capture_time_to_system_time<Tz: TimeZone>(naive: NaiveDateTime, tz: &Tz) -> Option<SystemTime> {
    tz.from_local_datetime(&naive)
        .earliest()
        .or_else(|| tz.from_local_datetime(&(naive + chrono::Duration::hours(1))).earliest())
        .map(SystemTime::from)
}

/// Reads `src` once with a 1 MB buffer and writes each chunk to `primary_dst` (if `Some`)
/// and `backup_dst` (if `Some`).
///
/// Errors on `backup_dst` are strictly isolated: any partial backup file is removed and the
/// error message is returned in `Ok(Some(err))` while the primary copy completes normally.
fn copy_single_read(
    src: &Path,
    primary_dst: Option<&Path>,
    backup_dst: Option<&Path>,
) -> Result<Option<String>> {
    let mut src_file = File::open(src)?;

    let mut primary_file = if let Some(p) = primary_dst {
        if let Some(parent) = p.parent() {
            if !parent.exists() {
                std::fs::create_dir_all(parent)?;
            }
        }
        if std::fs::symlink_metadata(p).is_ok() {
            return Err(anyhow::anyhow!(
                "Target appeared during import, not overwriting: {}",
                p.display()
            ));
        }
        Some(File::create(p)?)
    } else {
        None
    };

    let mut backup_err: Option<String> = None;
    let mut backup_file: Option<File> = if let Some(b) = backup_dst {
        let open_backup = || -> Result<File> {
            if let Some(parent) = b.parent() {
                if !parent.exists() {
                    std::fs::create_dir_all(parent)?;
                }
            }
            if std::fs::symlink_metadata(b).is_ok() {
                return Err(anyhow::anyhow!(
                    "Backup target appeared during import, not overwriting: {}",
                    b.display()
                ));
            }
            Ok(File::create(b)?)
        };
        match open_backup() {
            Ok(f) => Some(f),
            Err(e) => {
                backup_err = Some(e.to_string());
                None
            }
        }
    } else {
        None
    };
    let mut backup_created = backup_file.is_some();

    if primary_file.is_none() && backup_file.is_none() {
        return Ok(backup_err);
    }

    let mut buf = vec![0u8; 1 << 20];
    loop {
        let n = match src_file.read(&mut buf) {
            Ok(0) => break,
            Ok(n) => n,
            Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(e) => {
                drop(primary_file);
                drop(backup_file);
                if let Some(p) = primary_dst {
                    let _ = std::fs::remove_file(p);
                }
                if backup_created {
                    if let Some(b) = backup_dst {
                        let _ = std::fs::remove_file(b);
                    }
                }
                return Err(e.into());
            }
        };

        if let Some(ref mut pf) = primary_file {
            if let Err(e) = pf.write_all(&buf[..n]) {
                drop(primary_file);
                drop(backup_file);
                if let Some(p) = primary_dst {
                    let _ = std::fs::remove_file(p);
                }
                if backup_created {
                    if let Some(b) = backup_dst {
                        let _ = std::fs::remove_file(b);
                    }
                }
                return Err(e.into());
            }
        }

        if let Some(ref mut bf) = backup_file {
            if let Err(e) = bf.write_all(&buf[..n]) {
                drop(backup_file.take());
                if backup_created {
                    if let Some(b) = backup_dst {
                        let _ = std::fs::remove_file(b);
                    }
                    backup_created = false;
                }
                backup_err = Some(e.to_string());
            }
        }
    }

    if let Some(ref mut pf) = primary_file {
        if let Err(e) = pf.flush() {
            drop(primary_file);
            if let Some(p) = primary_dst {
                let _ = std::fs::remove_file(p);
            }
            return Err(e.into());
        }
    }

    if let Some(ref mut bf) = backup_file {
        if let Err(e) = bf.flush() {
            drop(backup_file.take());
            if backup_created {
                if let Some(b) = backup_dst {
                    let _ = std::fs::remove_file(b);
                }
            }
            backup_err = Some(e.to_string());
        }
    }

    Ok(backup_err)
}

fn apply_capture_mtime(path: &Path, effective_dt: Option<NaiveDateTime>) {
    if let Some(sys_time) = effective_dt
        .and_then(|naive_dt| local_capture_time_to_system_time(naive_dt, &chrono::Local))
    {
        let times = std::fs::FileTimes::new().set_modified(sys_time);
        if let Ok(f) = std::fs::OpenOptions::new().write(true).open(path) {
            let _ = f.set_times(times);
        }
    }
}

pub async fn execute_import<F>(
    files: Vec<ScannedFile>,
    destination_base: &str,
    template: &str,
    import_index: &ImportIndex,
    date_override: Option<String>,
    on_progress: F,
) -> Result<Vec<String>>
where
    F: FnMut(ImportProgress) + Send + 'static,
{
    let res = execute_import_with_backup(
        files,
        destination_base,
        template,
        import_index,
        date_override,
        None,
        on_progress,
    )
    .await?;
    Ok(res.imported_paths)
}

pub async fn execute_import_with_backup<F>(
    files: Vec<ScannedFile>,
    destination_base: &str,
    template: &str,
    import_index: &ImportIndex,
    date_override: Option<String>,
    backup: Option<BackupDestination>,
    mut on_progress: F,
) -> Result<ImportExecutionResult>
where
    F: FnMut(ImportProgress) + Send + 'static,
{
    const MAX_BACKUP_ERRORS: usize = 20;

    let total_files = files.len() as u32;
    let total_bytes: u64 = files.iter().map(|f| f.size).sum();
    let mut files_processed = 0;
    let mut bytes_processed = 0;
    let mut result = ImportExecutionResult {
        imported_paths: Vec::with_capacity(files.len()),
        ..Default::default()
    };

    let dest_base = Path::new(destination_base);

    let override_dt = date_override
        .as_deref()
        .and_then(crate::date_resolver::parse_flexible_datetime);

    let needs_camera = template.contains("{camera}")
        || backup
            .as_ref()
            .is_some_and(|b| b.template.contains("{camera}"));

    let mut target_dirs: Vec<PathBuf> = Vec::with_capacity(files.len());
    let mut backup_dirs_opt: Option<Vec<PathBuf>> = None;
    let mut backup_init_error: Option<String> = None;

    if let Some(ref b) = backup {
        let b_base = Path::new(&b.base_dir);
        if b.base_dir.trim().is_empty() || !b_base.is_dir() {
            backup_init_error = Some(format!(
                "Backup destination is not reachable: {}",
                b.base_dir
            ));
        } else {
            backup_dirs_opt = Some(Vec::with_capacity(files.len()));
        }
    }

    for file in &files {
        let date = override_dt.or(file.date).unwrap_or(DateTime::UNIX_EPOCH.naive_utc());
        let src_path = Path::new(&file.path);
        let camera = if needs_camera {
            crate::metadata_resolver::get_image_metadata(src_path).camera
        } else {
            None
        };
        let relative_dir = build_target_path_for_file(template, &date, Some(src_path), camera.as_deref());
        target_dirs.push(dest_base.join(relative_dir.trim_start_matches('/')));

        if let (Some(b), Some(b_dirs)) = (&backup, &mut backup_dirs_opt) {
            let b_rel = build_target_path_for_file(&b.template, &date, Some(src_path), camera.as_deref());
            b_dirs.push(Path::new(&b.base_dir).join(b_rel.trim_start_matches('/')));
        }
    }

    // Name planning touches the destination (stat calls, byte comparison on collisions),
    // so run it off the async executor.
    let (files, plan_res, backup_plan_res) = tokio::task::spawn_blocking(move || {
        let plan = plan_targets(&files, &target_dirs);
        let backup_plan = backup_dirs_opt.map(|b_dirs| plan_targets(&files, &b_dirs));
        (files, plan, backup_plan)
    })
    .await?;
    let plan = plan_res?;

    let backup_plan: Option<Vec<PlannedTarget>> = match backup_plan_res {
        Some(Ok(bp)) => Some(bp),
        Some(Err(e)) => {
            backup_init_error = Some(e.to_string());
            None
        }
        None => None,
    };

    if let Some(err_msg) = backup_init_error {
        result.backup_failed = files.len();
        result.backup_errors.push(err_msg);
    }

    for (idx, (file, target)) in files.into_iter().zip(plan).enumerate() {
        let target_path = target.path;
        let target_path_str = target_path.to_string_lossy().into_owned();
        let backup_target = backup_plan.as_ref().and_then(|bp| bp.get(idx)).cloned();

        // Notify progress before copy
        on_progress(ImportProgress {
            files_processed,
            total_files,
            bytes_processed,
            total_bytes,
            current_file: file.name.clone(),
            current_file_path: target_path_str.clone(),
            backup_warning: None,
        });

        let source_hash = if !file.hash.is_empty() {
            file.hash.clone()
        } else {
            crate::hasher::hash_file_head(Path::new(&file.path))?
        };

        let need_primary_copy = target.action == TargetAction::Copy;
        let need_backup_copy = backup_target
            .as_ref()
            .is_some_and(|bt| bt.action == TargetAction::Copy);
        let backup_overlaps_primary = need_backup_copy
            && backup_target
                .as_ref()
                .is_some_and(|bt| claim_key(&bt.path) == claim_key(&target_path));

        let mut step_backup_warning: Option<String> = None;

        if need_primary_copy || need_backup_copy {
            let src_for_copy = PathBuf::from(&file.path);
            let primary_for_copy = if need_primary_copy {
                Some(target_path.clone())
            } else {
                None
            };
            let backup_for_copy = if need_backup_copy && !backup_overlaps_primary {
                backup_target.as_ref().map(|bt| bt.path.clone())
            } else {
                None
            };

            let backup_err = if primary_for_copy.is_some() || backup_for_copy.is_some() {
                tokio::task::spawn_blocking(move || {
                    copy_single_read(
                        &src_for_copy,
                        primary_for_copy.as_deref(),
                        backup_for_copy.as_deref(),
                    )
                })
                .await??
            } else {
                None
            };

            let effective_dt = override_dt.or(file.date);
            let expected_source_len = fs::metadata(&file.path)
                .await
                .map(|m| m.len())
                .unwrap_or(file.size);

            if need_primary_copy {
                // VERIFY: size of the copy and hash of its head must match the original
                let target_len = fs::metadata(&target_path).await?.len();
                let target_hash = crate::hasher::hash_file_head(&target_path)?;
                if target_len != expected_source_len || target_hash != source_hash {
                    fs::remove_file(&target_path).await?;
                    return Err(anyhow::anyhow!("Verification failed after copy: {}", file.name));
                }

                // Set modification time (mtime) on destination file to the capture date.
                apply_capture_mtime(&target_path, effective_dt);
            }

            if need_backup_copy {
                if backup_overlaps_primary {
                    result.backup_failed += 1;
                    let formatted = format!(
                        "{}: Backup path resolves to the same file as primary destination",
                        file.name
                    );
                    if result.backup_errors.len() < MAX_BACKUP_ERRORS {
                        result.backup_errors.push(formatted.clone());
                    }
                    step_backup_warning = Some(formatted);
                } else if let Some(err) = backup_err {
                    result.backup_failed += 1;
                    let formatted = format!("{}: {}", file.name, err);
                    if result.backup_errors.len() < MAX_BACKUP_ERRORS {
                        result.backup_errors.push(formatted.clone());
                    }
                    step_backup_warning = Some(formatted);
                } else if let Some(ref bt) = backup_target {
                    let backup_len = fs::metadata(&bt.path).await.map(|m| m.len()).ok();
                    if backup_len != Some(expected_source_len) {
                        let _ = fs::remove_file(&bt.path).await;
                        result.backup_failed += 1;
                        let formatted = format!(
                            "{}: Backup verification failed after copy (size mismatch)",
                            file.name
                        );
                        if result.backup_errors.len() < MAX_BACKUP_ERRORS {
                            result.backup_errors.push(formatted.clone());
                        }
                        step_backup_warning = Some(formatted);
                    } else {
                        apply_capture_mtime(&bt.path, effective_dt);
                        result.backup_copied += 1;
                    }
                }
            }
        }

        if backup_target
            .as_ref()
            .is_some_and(|bt| bt.action == TargetAction::AlreadyPresent)
        {
            result.backup_skipped_existing += 1;
        }

        // Mark as imported
        let _ = import_index.mark_imported(
            &source_hash,
            file.size,
            &file.name,
            &target_path_str
        );

        // Update progress
        files_processed += 1;
        bytes_processed += file.size;
        result.imported_paths.push(target_path_str.clone());

        // Notify progress after copy
        on_progress(ImportProgress {
            files_processed,
            total_files,
            bytes_processed,
            total_bytes,
            current_file: file.name.clone(),
            current_file_path: target_path_str,
            backup_warning: step_backup_warning,
        });
    }

    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Fixture {
        root: PathBuf,
        dest: PathBuf,
        index: ImportIndex,
    }

    impl Drop for Fixture {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.root);
        }
    }

    fn fixture(name: &str) -> Fixture {
        let root = std::env::temp_dir().join(format!("rr_import_{}_{}", name, std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let dest = root.join("archive");
        std::fs::create_dir_all(&dest).unwrap();
        let index = ImportIndex::new(&root.join("app")).unwrap();
        Fixture { root, dest, index }
    }

    fn dt(s: &str) -> NaiveDateTime {
        NaiveDateTime::parse_from_str(s, "%Y-%m-%d %H:%M:%S").unwrap()
    }

    fn source_file(fx: &Fixture, rel: &str, content: &[u8], date: &str) -> ScannedFile {
        let p = fx.root.join("card").join(rel);
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(&p, content).unwrap();
        ScannedFile {
            path: p.to_string_lossy().into_owned(),
            name: p.file_name().unwrap().to_string_lossy().into_owned(),
            size: content.len() as u64,
            date: Some(dt(date)),
            formatted_date: None,
            hash: String::new(),
            already_imported: false,
        }
    }

    fn import(fx: &Fixture, files: Vec<ScannedFile>) -> Vec<String> {
        let rt = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
        rt.block_on(execute_import(
            files,
            &fx.dest.to_string_lossy(),
            "{year}/{month}-{day}",
            &fx.index,
            None,
            |_| {},
        ))
        .unwrap()
    }

    fn day_dir(fx: &Fixture) -> PathBuf {
        fx.dest.join("2026").join("05-01")
    }

    fn names_in(dir: &Path) -> Vec<String> {
        let mut v: Vec<String> = std::fs::read_dir(dir)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        v.sort();
        v
    }

    #[test]
    fn same_name_from_two_card_folders_is_not_overwritten() {
        // Counter rollover (100MSDCF / 101MSDCF) or two bodies of the same brand.
        let fx = fixture("two_folders");
        let a = source_file(&fx, "100MSDCF/DSC00001.ARW", &[b'A'; 4096], "2026-05-01 10:00:00");
        let b = source_file(&fx, "101MSDCF/DSC00001.ARW", &[b'B'; 4096], "2026-05-01 11:00:00");

        let out = import(&fx, vec![a, b]);

        assert_eq!(out.len(), 2);
        assert_ne!(out[0], out[1], "each imported file needs its own target path");
        assert_eq!(names_in(&day_dir(&fx)), vec!["DSC00001.ARW", "DSC00001_1.ARW"]);
        assert_eq!(std::fs::read(day_dir(&fx).join("DSC00001.ARW")).unwrap()[0], b'A');
        assert_eq!(std::fs::read(day_dir(&fx).join("DSC00001_1.ARW")).unwrap()[0], b'B');
    }

    #[test]
    fn existing_archive_file_with_same_name_is_kept() {
        let fx = fixture("existing");
        std::fs::create_dir_all(day_dir(&fx)).unwrap();
        std::fs::write(day_dir(&fx).join("DSC00001.ARW"), [b'X'; 4096]).unwrap();
        let a = source_file(&fx, "100MSDCF/DSC00001.ARW", &[b'A'; 4096], "2026-05-01 10:00:00");

        let out = import(&fx, vec![a]);

        assert_eq!(std::fs::read(day_dir(&fx).join("DSC00001.ARW")).unwrap()[0], b'X', "archived file must survive");
        assert!(out[0].ends_with("DSC00001_1.ARW"), "new file must get a free name, got {}", out[0]);
        assert_eq!(std::fs::read(&out[0]).unwrap()[0], b'A');
    }

    #[test]
    fn raw_jpeg_pair_keeps_matching_suffix() {
        // Body A left DSC00001.JPG in the archive; body B shot RAW+JPEG with the same counter.
        // Both files of B's pair must get the same suffix so RAW+JPEG stacking still pairs them.
        let fx = fixture("pair");
        std::fs::create_dir_all(day_dir(&fx)).unwrap();
        std::fs::write(day_dir(&fx).join("DSC00001.JPG"), [b'J'; 2048]).unwrap();
        let raw = source_file(&fx, "100MSDCF/DSC00001.ARW", &[b'R'; 4096], "2026-05-01 10:00:00");
        let jpg = source_file(&fx, "100MSDCF/DSC00001.JPG", &[b'K'; 2048], "2026-05-01 10:00:00");

        let out = import(&fx, vec![raw, jpg]);

        assert!(out[0].ends_with("DSC00001_1.ARW"), "got {}", out[0]);
        assert!(out[1].ends_with("DSC00001_1.JPG"), "got {}", out[1]);
        assert_eq!(std::fs::read(day_dir(&fx).join("DSC00001.JPG")).unwrap()[0], b'J');
    }

    #[test]
    fn identical_file_is_not_copied_twice() {
        let fx = fixture("identical");
        let a = source_file(&fx, "100MSDCF/DSC00001.ARW", &[b'A'; 4096], "2026-05-01 10:00:00");

        let first = import(&fx, vec![a.clone()]);
        let second = import(&fx, vec![a]);

        assert_eq!(first, second, "re-importing the same file must point to the existing copy");
        assert_eq!(names_in(&day_dir(&fx)), vec!["DSC00001.ARW"]);
    }

    #[test]
    fn suffix_keeps_extension() {
        assert_eq!(name_with_suffix("DSC00001.ARW", 0), "DSC00001.ARW");
        assert_eq!(name_with_suffix("DSC00001.ARW", 2), "DSC00001_2.ARW");
        assert_eq!(name_with_suffix("archive.tar.gz", 1), "archive.tar_1.gz");
        assert_eq!(name_with_suffix("NOEXT", 1), "NOEXT_1");
        assert_eq!(name_with_suffix(".hidden", 1), ".hidden_1");
    }

    #[test]
    fn capture_time_is_interpreted_in_the_given_zone() {
        let berlin_summer = chrono::FixedOffset::east_opt(2 * 3600).unwrap();
        let new_york = chrono::FixedOffset::west_opt(5 * 3600).unwrap();
        let t = local_capture_time_to_system_time(dt("2026-05-01 10:00:00"), &berlin_summer).unwrap();
        assert_eq!(chrono::DateTime::<chrono::Utc>::from(t).naive_utc(), dt("2026-05-01 08:00:00"));
        let t = local_capture_time_to_system_time(dt("2026-05-01 10:00:00"), &new_york).unwrap();
        assert_eq!(chrono::DateTime::<chrono::Utc>::from(t).naive_utc(), dt("2026-05-01 15:00:00"));
    }

    #[test]
    fn mtime_is_set_from_local_capture_time() {
        // Capture times are local wall-clock times. Run the suite with e.g. TZ=Europe/Berlin
        // to exercise a non-UTC zone; in UTC the old and new behaviour coincide.
        let fx = fixture("mtime");
        let a = source_file(&fx, "100MSDCF/C0001.MP4", &[b'V'; 4096], "2026-05-01 10:00:00");

        let out = import(&fx, vec![a]);

        let modified: chrono::DateTime<chrono::Local> =
            std::fs::metadata(&out[0]).unwrap().modified().unwrap().into();
        assert_eq!(modified.naive_local(), dt("2026-05-01 10:00:00"));
    }

    #[test]
    fn backup_destination_copies_identical_files_and_keeps_pair_suffixes() {
        let fx = fixture("backup_ok");
        let backup_root = fx.root.join("backup");
        std::fs::create_dir_all(&backup_root).unwrap();

        // Pre-populate an existing colliding JPG in the backup folder to verify pair suffix sync
        let backup_import_dir = backup_root.join("Import 2026-12-17");
        std::fs::create_dir_all(&backup_import_dir).unwrap();
        std::fs::write(backup_import_dir.join("DSC00001.JPG"), [b'X'; 1024]).unwrap();

        let raw = source_file(&fx, "100MSDCF/DSC00001.ARW", &[b'R'; 8192], "2026-05-01 10:00:00");
        let jpg = source_file(&fx, "100MSDCF/DSC00001.JPG", &[b'J'; 4096], "2026-05-01 10:00:00");

        let rt = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
        let res = rt
            .block_on(execute_import_with_backup(
                vec![raw, jpg],
                &fx.dest.to_string_lossy(),
                "{year}/{month}-{day}",
                &fx.index,
                None,
                Some(BackupDestination {
                    base_dir: backup_root.to_string_lossy().into_owned(),
                    template: "Import 2026-12-17".to_string(),
                }),
                |_| {},
            ))
            .unwrap();

        assert_eq!(res.imported_paths.len(), 2);
        assert_eq!(res.backup_copied, 2);
        assert_eq!(res.backup_skipped_existing, 0);
        assert_eq!(res.backup_failed, 0);
        assert!(res.backup_errors.is_empty());

        // Primary got un-suffixed names, backup got synchronized _1 suffix for RAW+JPEG pair
        assert_eq!(names_in(&day_dir(&fx)), vec!["DSC00001.ARW", "DSC00001.JPG"]);
        assert_eq!(
            names_in(&backup_import_dir),
            vec!["DSC00001.JPG", "DSC00001_1.ARW", "DSC00001_1.JPG"]
        );
        assert_eq!(
            std::fs::read(day_dir(&fx).join("DSC00001.ARW")).unwrap(),
            std::fs::read(backup_import_dir.join("DSC00001_1.ARW")).unwrap()
        );
        assert_eq!(
            std::fs::read(day_dir(&fx).join("DSC00001.JPG")).unwrap(),
            std::fs::read(backup_import_dir.join("DSC00001_1.JPG")).unwrap()
        );
    }

    #[test]
    fn backup_destination_failure_does_not_abort_primary_import() {
        let fx = fixture("backup_fail");
        let missing_backup = fx.root.join("nonexistent_drive_mount");

        let a = source_file(&fx, "100MSDCF/IMG_0001.CR3", &[b'A'; 4096], "2026-05-01 10:00:00");
        let b = source_file(&fx, "100MSDCF/IMG_0002.CR3", &[b'B'; 4096], "2026-05-01 10:05:00");

        let rt = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
        let res = rt
            .block_on(execute_import_with_backup(
                vec![a, b],
                &fx.dest.to_string_lossy(),
                "{year}/{month}-{day}",
                &fx.index,
                None,
                Some(BackupDestination {
                    base_dir: missing_backup.to_string_lossy().into_owned(),
                    template: "{year}/{month}-{day}".to_string(),
                }),
                |_| {},
            ))
            .unwrap();

        assert_eq!(res.imported_paths.len(), 2, "primary import must still succeed 100%");
        assert_eq!(res.backup_copied, 0);
        assert_eq!(res.backup_failed, 2);
        assert!(!res.backup_errors.is_empty());
        assert_eq!(names_in(&day_dir(&fx)), vec!["IMG_0001.CR3", "IMG_0002.CR3"]);
    }

    #[test]
    fn backup_destination_skips_already_present_files_on_reimport() {
        let fx = fixture("backup_idempotent");
        let backup_root = fx.root.join("backup");
        std::fs::create_dir_all(&backup_root).unwrap();

        let a = source_file(&fx, "100MSDCF/DSC00010.ARW", &[b'Q'; 4096], "2026-05-01 10:00:00");
        let backup_cfg = BackupDestination {
            base_dir: backup_root.to_string_lossy().into_owned(),
            template: "{year}/{month}-{day}".to_string(),
        };

        let rt = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
        let first = rt
            .block_on(execute_import_with_backup(
                vec![a.clone()],
                &fx.dest.to_string_lossy(),
                "{year}/{month}-{day}",
                &fx.index,
                None,
                Some(backup_cfg.clone()),
                |_| {},
            ))
            .unwrap();
        assert_eq!(first.backup_copied, 1);
        assert_eq!(first.backup_skipped_existing, 0);

        let second = rt
            .block_on(execute_import_with_backup(
                vec![a],
                &fx.dest.to_string_lossy(),
                "{year}/{month}-{day}",
                &fx.index,
                None,
                Some(backup_cfg),
                |_| {},
            ))
            .unwrap();
        assert_eq!(second.imported_paths.len(), 1);
        assert_eq!(second.backup_copied, 0);
        assert_eq!(second.backup_skipped_existing, 1);
        assert_eq!(second.backup_failed, 0);
    }

    #[test]
    fn copy_single_read_preserves_preexisting_backup_file_and_blocks_overlap() {
        let fx = fixture("backup_preserve_preexisting");
        let src = fx.root.join("src_single/DSC00099.ARW");
        std::fs::create_dir_all(src.parent().unwrap()).unwrap();
        std::fs::write(&src, &[b'Z'; 4096]).unwrap();

        let primary_dst = fx.dest.join("DSC00099.ARW");
        let backup_dst = fx.root.join("backup/DSC00099.ARW");
        std::fs::create_dir_all(backup_dst.parent().unwrap()).unwrap();
        let sentinel = b"PREEXISTING_BACKUP_DO_NOT_DELETE";
        std::fs::write(&backup_dst, sentinel).unwrap();

        // Preexisting backup file must not be overwritten or deleted when open_backup rejects it
        let backup_err = copy_single_read(&src, Some(&primary_dst), Some(&backup_dst)).unwrap();
        assert!(backup_err.is_some(), "expected error for preexisting backup target");
        assert_eq!(std::fs::read(&backup_dst).unwrap(), sentinel);
        assert_eq!(std::fs::read(&primary_dst).unwrap(), vec![b'Z'; 4096]);

        // Overlapping primary & backup destinations must be rejected cleanly without corrupting primary
        let a = source_file(&fx, "100MSDCF/DSC00100.ARW", &[b'M'; 2048], "2026-06-01 12:00:00");
        let overlap_cfg = BackupDestination {
            base_dir: fx.dest.to_string_lossy().into_owned(),
            template: "{year}/{month}-{day}".to_string(),
        };
        let rt = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
        let res = rt
            .block_on(execute_import_with_backup(
                vec![a],
                &fx.dest.to_string_lossy(),
                "{year}/{month}-{day}",
                &fx.index,
                None,
                Some(overlap_cfg),
                |_| {},
            ))
            .unwrap();
        assert_eq!(res.imported_paths.len(), 1);
        assert_eq!(res.backup_copied, 0);
        assert_eq!(res.backup_failed, 1);
        assert!(res.backup_errors.iter().any(|e| e.contains("same file as primary")));
        assert_eq!(std::fs::read(&res.imported_paths[0]).unwrap(), vec![b'M'; 2048]);
    }
}
