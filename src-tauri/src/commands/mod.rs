pub mod import_cmds;
pub mod archive_cmds;
pub mod culling_cmds;
pub mod collection_cmds;
pub mod system_cmds;
pub mod cache_cmds;

pub use import_cmds::*;
pub use cache_cmds::*;
pub use archive_cmds::*;
pub use culling_cmds::*;
pub use collection_cmds::*;
pub use system_cmds::*;

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    #[test]
    fn test_is_network_or_remote_path_local() {
        let current = std::env::current_dir().unwrap();
        assert!(!is_network_or_remote_path(&current));
    }

    #[test]
    fn test_is_network_or_remote_path_real() {
        if Path::new("/Volumes/Media").exists() {
            assert!(is_network_or_remote_path(Path::new("/Volumes/Media")));
            assert!(is_network_path("/Volumes/Media".to_string()));
            assert!(is_network_path("/Volumes/Media/".to_string()));
            assert!(are_any_network_paths(vec!["/Volumes/Media".to_string()]));
            assert!(are_any_network_paths(vec!["/Volumes/Media/".to_string()]));
            assert!(are_any_network_paths(vec!["/some/local/path".to_string(), "/Volumes/Media".to_string()]));
        }
    }

    #[test]
    fn test_is_system_critical_path() {
        assert!(is_system_critical_path(Path::new("/")));
        assert!(is_system_critical_path(Path::new("/bin")));
        assert!(is_system_critical_path(Path::new("/usr/bin")));
        assert!(is_system_critical_path(Path::new("C:\\")));
        assert!(is_system_critical_path(Path::new("c:/windows/system32")));
        assert!(is_system_critical_path(Path::new("D:")));
        assert!(is_system_critical_path(Path::new("")));

        // Valid user photo directories should NOT be system critical
        assert!(!is_system_critical_path(Path::new("/Volumes/Storage/Photos/2024/09_Iceland")));
        assert!(!is_system_critical_path(Path::new("/Users/john/Pictures/Archive/2025")));
        assert!(!is_system_critical_path(Path::new("D:\\Photos\\ClientShoots\\2025-01-10")));
    }

    /// macOS and Windows compare paths case-insensitively, so mixed-case spellings must match too.
    #[cfg(any(target_os = "macos", target_os = "windows"))]
    #[test]
    fn test_is_system_critical_path_case_insensitive() {
        assert!(is_system_critical_path(Path::new("/Users")));
        assert!(is_system_critical_path(Path::new("/System")));
        assert!(is_system_critical_path(Path::new("/Applications")));
        assert!(is_system_critical_path(Path::new("C:\\Windows")));
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    #[test]
    fn test_is_system_critical_path_linux() {
        for p in ["/home", "/var/home", "/opt", "/boot", "/mnt", "/media", "/run/media", "/usr/share"] {
            assert!(is_system_critical_path(Path::new(p)), "{} must be critical", p);
        }
        // Per-user removable media roots hold every mounted card / drive
        assert!(is_system_critical_path(Path::new("/run/media/alice")));
        assert!(is_system_critical_path(Path::new("/media/alice/")));

        // Linux paths are case-sensitive: "/Home" is an ordinary folder name
        assert!(!is_system_critical_path(Path::new("/Home/alice/Photos")));
        // Folders on a card / drive and below mount roots stay deletable
        assert!(!is_system_critical_path(Path::new("/run/media/alice/EOS_DIGITAL/DCIM/100CANON")));
        assert!(!is_system_critical_path(Path::new("/mnt/nas/Photos/2024")));
        assert!(!is_system_critical_path(Path::new("/var/home/alice/Pictures/2025")));
    }

    #[cfg(unix)]
    #[test]
    fn test_home_directory_is_critical() {
        if let Some(home) = std::env::var_os("HOME").filter(|h| !h.is_empty()) {
            let home = Path::new(&home);
            assert!(is_system_critical_path(home));
            assert!(!is_system_critical_path(&home.join("Pictures").join("Archive")));
        }
    }

    #[test]
    fn test_is_strictly_inside_root() {
        let root = Path::new("/Volumes/Archive/Photos");
        
        // Valid children
        assert!(is_strictly_inside_root(Path::new("/Volumes/Archive/Photos/2024"), root));
        assert!(is_strictly_inside_root(Path::new("/Volumes/Archive/Photos/2024/01_Trip"), root));
        assert!(is_strictly_inside_root(Path::new("/Volumes/Archive/Photos/image.cr3"), root));

        // Root itself must NOT be inside root (cannot delete root!)
        assert!(!is_strictly_inside_root(root, root));

        // Outside paths
        assert!(!is_strictly_inside_root(Path::new("/Volumes/Archive/OtherFolder"), root));
        assert!(!is_strictly_inside_root(Path::new("/Volumes/Archive"), root));
        assert!(!is_strictly_inside_root(Path::new("/Users/john/Pictures"), root));

        // Partial prefix false-positive prevention (Photos_Backup is not Photos!)
        assert!(!is_strictly_inside_root(Path::new("/Volumes/Archive/Photos_Backup/2024"), root));

        // Relative path traversal tricks
        assert!(!is_strictly_inside_root(Path::new("/Volumes/Archive/Photos/../etc/passwd"), root));
    }

    #[test]
    fn test_delete_folder_guardrails() {
        tauri::async_runtime::block_on(async {
            let temp_dir = std::env::temp_dir().join(format!("rapidready_safety_test_{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&temp_dir);
            std::fs::create_dir_all(temp_dir.join("subfolder")).unwrap();

            let root_str = temp_dir.to_string_lossy().to_string();
            let sub_str = temp_dir.join("subfolder").to_string_lossy().to_string();

            // 1. Refuse deleting root itself
            let err_root = delete_folder_impl(None, root_str.clone(), true, root_str.clone()).await;
            assert!(err_root.is_err());
            assert!(err_root.unwrap_err().contains("not inside the active archive root"));

            // 2. Refuse deleting outside root
            let outside = std::env::temp_dir().to_string_lossy().to_string();
            let err_outside = delete_folder_impl(None, outside, true, root_str.clone()).await;
            assert!(err_outside.is_err());

            // 3. Deleting valid subfolder with to_trash: false on local storage triggers safety override without error
            let ok_sub = delete_folder_impl(None, sub_str.clone(), false, root_str.clone()).await;
            assert!(ok_sub.is_ok());
            assert!(!Path::new(&sub_str).exists());

            let _ = std::fs::remove_dir_all(&temp_dir);
        });
    }

    #[test]
    fn test_delete_files_guardrails() {
        tauri::async_runtime::block_on(async {
            let temp_dir = std::env::temp_dir().join(format!("rapidready_files_safety_test_{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&temp_dir);
            std::fs::create_dir_all(temp_dir.join("subdir")).unwrap();
            std::fs::write(temp_dir.join("photo1.jpg"), b"test").unwrap();
            std::fs::write(temp_dir.join("photo1.jpg.rrdata"), b"test sidecar").unwrap();

            let root_str = temp_dir.to_string_lossy().to_string();
            let photo_str = temp_dir.join("photo1.jpg").to_string_lossy().to_string();
            let subdir_str = temp_dir.join("subdir").to_string_lossy().to_string();

            // 1. delete_files must reject directories
            let res_dir = delete_files_impl(None, vec![subdir_str], false, Some(root_str.clone())).await.unwrap();
            assert_eq!(res_dir.deleted.len(), 0);
            assert_eq!(res_dir.failed.len(), 1);
            assert!(res_dir.failed[0].1.contains("directory"));

            // 2. delete_files on local path with to_trash: false safely deletes file and sidecar via safety override
            let res_photo = delete_files_impl(None, vec![photo_str.clone()], false, Some(root_str.clone())).await.unwrap();
            assert_eq!(res_photo.deleted.len(), 1);
            assert_eq!(res_photo.failed.len(), 0);
            assert!(!Path::new(&photo_str).exists());
            assert!(!temp_dir.join("photo1.jpg.rrdata").exists());

            let _ = std::fs::remove_dir_all(&temp_dir);
        });
    }

    #[test]
    fn test_date_detection_and_structure() {
        assert!(is_yyyy_mm_dd("2024-05-12"));
        assert!(!is_yyyy_mm_dd("2024-05"));
        assert!(!is_yyyy_mm_dd("invalid"));

        assert!(is_yyyy_mm("2024-05"));
        assert!(!is_yyyy_mm("2024-05-12"));
        assert!(!is_yyyy_mm("2024"));

        let temp_dir = std::env::temp_dir().join(format!("rapidready_detect_test_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&temp_dir);

        // Empty dir defaults to true (YYYY-MM-DD)
        std::fs::create_dir_all(&temp_dir).unwrap();
        assert!(detect_archive_date_structure(&temp_dir));

        // Adding a month folder -> returns false
        std::fs::create_dir_all(temp_dir.join("2024").join("2024-05")).unwrap();
        assert!(!detect_archive_date_structure(&temp_dir));

        // Adding a day folder -> returns true
        std::fs::create_dir_all(temp_dir.join("2024").join("2024-05-12")).unwrap();
        assert!(detect_archive_date_structure(&temp_dir));

        let _ = std::fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn test_execute_import_with_date_override() {
        tauri::async_runtime::block_on(async {
            let temp_dir = std::env::temp_dir().join(format!("rapidready_importer_test_{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&temp_dir);
            let src_dir = temp_dir.join("source");
            let dest_dir = temp_dir.join("dest");
            std::fs::create_dir_all(&src_dir).unwrap();
            std::fs::create_dir_all(&dest_dir).unwrap();

            let src_file = src_dir.join("scan01.jpg");
            std::fs::write(&src_file, b"test content").unwrap();

            let index = rapidready_core::import_index::ImportIndex::new(&temp_dir).unwrap();

            let scanned = vec![rapidready_core::scanner::ScannedFile {
                path: src_file.to_string_lossy().to_string(),
                name: "scan01.jpg".to_string(),
                size: 12,
                date: None,
                formatted_date: None,
                hash: "".to_string(),
                already_imported: false,
            }];

            let imported = rapidready_core::importer::execute_import(
                scanned,
                &dest_dir.to_string_lossy(),
                "{year}/{year}-{month}",
                &index,
                Some("1985-07".to_string()),
                |_| {},
            )
            .await
            .unwrap();

            assert_eq!(imported.len(), 1);
            let target_path = Path::new(&imported[0]);
            assert!(target_path.exists());
            let norm = target_path.to_string_lossy().replace('\\', "/");
            assert!(norm.contains("1985/1985-07/scan01.jpg"));

            let _ = std::fs::remove_dir_all(&temp_dir);
        });
    }
}
