use sysinfo::Disks;
use serde::Serialize;
use std::path::PathBuf;

#[derive(Serialize)]
pub struct DriveInfo {
    pub name: String,
    pub path: PathBuf,
    pub total_space: u64,
    pub available_space: u64,
    pub is_removable: bool,
}

pub fn get_removable_drives() -> Vec<DriveInfo> {
    let disks = Disks::new_with_refreshed_list();
    let mut drives = Vec::new();
    
    for disk in &disks {
        // macOS typically mounts everything in /Volumes
        // we might also want to explicitly check is_removable, but sometimes SD cards aren't marked as removable
        // depending on the card reader. On macOS, any mount under /Volumes that isn't Macintosh HD is often an external drive.
        let mount_path = disk.mount_point();
        if !mount_path.exists() {
            continue;
        }
        
        // Heuristic: Camera SD cards almost always have a DCIM folder at the root.
        let has_dcim = mount_path.join("DCIM").exists() || mount_path.join("dcim").exists();

        #[cfg(target_os = "macos")]
        let is_external = {
            let path_str = mount_path.to_string_lossy();
            path_str.starts_with("/Volumes/") && !path_str.ends_with("Macintosh HD")
        };
        
        #[cfg(target_os = "windows")]
        let is_external = {
            let path_str = mount_path.to_string_lossy();
            !path_str.starts_with("C:") && (disk.is_removable() || has_dcim)
        };

        // Linux: many USB card readers report removable=0 in /sys/block/*/removable,
        // so also accept anything mounted by udisks / the desktop under the standard
        // user-media locations (/run/media/$USER/..., /media/$USER/..., /media/...).
        #[cfg(not(any(target_os = "macos", target_os = "windows")))]
        let is_external = disk.is_removable() || is_user_media_mount(mount_path);

        // We only show it as a quick-select "SD Card" if it's an external drive AND has a DCIM folder.
        // Otherwise, large external SSDs would clutter the UI.
        if is_external && has_dcim {
            drives.push(DriveInfo {
                name: disk.name().to_string_lossy().into_owned(),
                path: mount_path.to_path_buf(),
                total_space: disk.total_space(),
                available_space: disk.available_space(),
                is_removable: disk.is_removable(),
            });
        }
    }
    
    drives
}

/// Returns true if `mount_path` lives under a standard Linux removable-media
/// mount root (`/run/media`, `/media`, `/mnt`) and is not the root itself.
#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn is_user_media_mount(mount_path: &std::path::Path) -> bool {
    ["/run/media", "/media", "/mnt"].iter().any(|root| {
        mount_path.starts_with(root) && mount_path != std::path::Path::new(root)
    })
}

#[cfg(all(test, not(any(target_os = "macos", target_os = "windows"))))]
mod tests {
    use super::is_user_media_mount;
    use std::path::Path;

    #[test]
    fn user_media_mounts_are_detected() {
        assert!(is_user_media_mount(Path::new("/run/media/alice/EOS_DIGITAL")));
        assert!(is_user_media_mount(Path::new("/media/alice/NIKON D850")));
        assert!(is_user_media_mount(Path::new("/media/SDCARD")));
        assert!(is_user_media_mount(Path::new("/mnt/sd")));
    }

    #[test]
    fn system_mounts_are_not_user_media() {
        assert!(!is_user_media_mount(Path::new("/")));
        assert!(!is_user_media_mount(Path::new("/home")));
        assert!(!is_user_media_mount(Path::new("/media")));
        assert!(!is_user_media_mount(Path::new("/run/media")));
        assert!(!is_user_media_mount(Path::new("/mediafiles")));
    }
}

/// Free space on the volume that holds `path` (the mounted disk with the longest matching mount
/// point), or `None` when `path` does not exist (e.g. its drive is unplugged: it must not report the
/// free space of whichever volume happens to be mounted above it) or no mounted disk contains it.
pub fn available_space_for(path: &std::path::Path) -> Option<u64> {
    if !path.exists() {
        return None;
    }
    let disks = Disks::new_with_refreshed_list();
    let mounts: Vec<PathBuf> = disks.iter().map(|d| d.mount_point().to_path_buf()).collect();
    let i = best_mount(path, &mounts)?;
    disks.iter().nth(i).map(|d| d.available_space())
}

/// The mount point of the volume that holds `path`, or `None` when `path` does not exist.
pub fn mount_point_for(path: &std::path::Path) -> Option<PathBuf> {
    if !path.exists() {
        return None;
    }
    let disks = Disks::new_with_refreshed_list();
    let mounts: Vec<PathBuf> = disks.iter().map(|d| d.mount_point().to_path_buf()).collect();
    best_mount(path, &mounts).map(|i| mounts[i].clone())
}

/// Normalises a path for mount matching: forward/back slashes and the Windows verbatim prefix
/// (`\?\`) are unified, and on case-insensitive platforms (Windows, macOS) it is lowercased.
fn mount_key(p: &std::path::Path) -> PathBuf {
    let s = p.to_string_lossy();
    let s = s.strip_prefix(r"\\?\").or_else(|| s.strip_prefix(r"\?\")).unwrap_or(&s);
    let s = if cfg!(windows) { s.replace('/', "\\") } else { s.to_string() };
    let s = if cfg!(any(target_os = "windows", target_os = "macos")) { s.to_lowercase() } else { s };
    PathBuf::from(s)
}

/// Index of the mount point that contains `target`, preferring the deepest one. Matching is
/// component-wise (`Path::starts_with`), so `/Volumes/SSD2` is not inside `/Volumes/SSD`.
fn best_mount(target: &std::path::Path, mounts: &[PathBuf]) -> Option<usize> {
    let target = mount_key(target);
    mounts
        .iter()
        .enumerate()
        .filter(|(_, m)| target.starts_with(mount_key(m)))
        .max_by_key(|(_, m)| m.components().count())
        .map(|(i, _)| i)
}

#[cfg(test)]
mod mount_tests {
    use super::best_mount;
    use std::path::{Path, PathBuf};

    #[cfg(not(windows))]
    #[test]
    fn mount_matching_is_component_wise() {
        let mounts = vec![PathBuf::from("/"), PathBuf::from("/Volumes/SSD"), PathBuf::from("/Volumes/SSD2")];
        assert_eq!(best_mount(Path::new("/Volumes/SSD2/cache"), &mounts), Some(2));
        assert_eq!(best_mount(Path::new("/Volumes/SSD/cache"), &mounts), Some(1));
        assert_eq!(best_mount(Path::new("/Volumes/SSD"), &mounts), Some(1));
        assert_eq!(best_mount(Path::new("/Volumes/SSD3/cache"), &mounts), Some(0));
        assert_eq!(best_mount(Path::new("/Users/me"), &mounts), Some(0));
    }

    #[cfg(windows)]
    #[test]
    fn mount_matching_is_component_wise() {
        let mounts = vec![PathBuf::from(r"C:\"), PathBuf::from(r"D:\"), PathBuf::from(r"D:\Mounts\SSD")];
        assert_eq!(best_mount(Path::new(r"d:\mounts\ssd\cache"), &mounts), Some(2));
        assert_eq!(best_mount(Path::new(r"D:\Mounts\SSD2\cache"), &mounts), Some(1));
        assert_eq!(best_mount(Path::new(r"\?\C:\Users\me"), &mounts), Some(0));
        assert_eq!(best_mount(Path::new(r"\\?\C:\Users\me"), &mounts), Some(0));
        assert_eq!(best_mount(Path::new("C:/Users/me"), &mounts), Some(0));
        assert_eq!(best_mount(Path::new(r"E:\cache"), &mounts), None);
    }

    #[test]
    fn missing_paths_have_no_free_space() {
        let gone = std::env::temp_dir().join("rr_definitely_missing_drive_xyz").join("cache");
        assert_eq!(super::available_space_for(&gone), None);
        assert!(super::available_space_for(&std::env::temp_dir()).is_some());
    }
}
