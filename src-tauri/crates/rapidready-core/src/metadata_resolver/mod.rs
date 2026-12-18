use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;
use chrono::NaiveDateTime;
use serde::{Deserialize, Serialize};

pub(crate) mod cr3_exif;
mod formatters;
mod linux_mounts;
mod monochrome;

pub use formatters::*;
pub use monochrome::*;

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct BasicExifInfo {
    pub camera: Option<String>,
    pub lens: Option<String>,
    pub iso: Option<String>,
    pub aperture: Option<String>,
    pub shutter: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ImageMetadata {
    pub date: Option<NaiveDateTime>,
    pub date_modified: Option<NaiveDateTime>,
    pub camera: Option<String>,
    pub lens: Option<String>,
    pub iso: Option<String>,
    pub aperture: Option<String>,
    pub shutter: Option<String>,
    pub focal_length: Option<String>,
    pub exposure_bias: Option<String>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub is_raw: bool,
    #[serde(default)]
    pub is_video: bool,
    pub is_monochrome_sensor: bool,
    pub is_monochrome_preview: bool,
    #[serde(default)]
    pub latitude: Option<f64>,
    #[serde(default)]
    pub longitude: Option<f64>,
    #[serde(default)]
    pub altitude: Option<f64>,
    #[serde(default)]
    pub focal_length_35mm: Option<String>,
    #[serde(default)]
    pub exposure_program: Option<String>,
    #[serde(default)]
    pub metering_mode: Option<String>,
    #[serde(default)]
    pub white_balance: Option<String>,
    #[serde(default)]
    pub flash: Option<String>,
    #[serde(default)]
    pub color_space: Option<String>,
    #[serde(default)]
    pub subject_distance: Option<String>,
    #[serde(default)]
    pub digital_zoom: Option<String>,
    #[serde(default)]
    pub software: Option<String>,
    #[serde(default)]
    pub body_serial: Option<String>,
    #[serde(default)]
    pub lens_serial: Option<String>,
    #[serde(default)]
    pub subsec_time: Option<String>,
    #[serde(default)]
    pub original_date: Option<NaiveDateTime>,
    #[serde(default)]
    pub date_override: Option<String>,
    #[serde(default)]
    pub time_shift_seconds: Option<i64>,
    #[serde(default)]
    pub artist: Option<String>,
    #[serde(default)]
    pub copyright: Option<String>,
    #[serde(default)]
    pub usage_terms: Option<String>,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub exif_artist: Option<String>,
    #[serde(default)]
    pub exif_copyright: Option<String>,
    #[serde(default)]
    pub exif_description: Option<String>,
}

pub fn is_video_path(path: &Path) -> bool {
    let video_exts = [
        "mp4", "mov", "m4v", "avi", "mkv", "mts", "m2ts", "wmv", "webm", "flv",
        "3gp", "3g2", "mpg", "mpeg", "m2v", "mod", "tod", "vob",
    ];
    path.extension()
        .and_then(|s| s.to_str())
        .map(|ext| video_exts.contains(&ext.to_lowercase().as_str()))
        .unwrap_or(false)
}

pub fn is_raw_path(path: &Path) -> bool {
    let raw_exts = [
        "cr2", "cr3", "arw", "nef", "dng", "orf", "raf", "rw2", "pef", "3fr", "x3f", "nrw",
        "rwl", "fff", "iiq", "crw", "erf", "sr2", "srf", "mrw", "dcr", "kdc", "mef", "mos",
        "srw", "gpr", "raw", "bay", "cap", "eip", "dcs", "drf", "k25",
    ];
    path.extension()
        .and_then(|s| s.to_str())
        .map(|ext| raw_exts.contains(&ext.to_lowercase().as_str()))
        .unwrap_or(false)
}

pub fn is_network_or_remote_path(path: &Path) -> bool {
    #[cfg(target_os = "windows")]
    {
        let path_str = path.to_string_lossy();
        // 1. UNC network path: starts with \\ or // or \??\UNC
        if path_str.starts_with(r"\\") || path_str.starts_with("//") || path_str.starts_with(r"\??\UNC") {
            return true;
        }

        // 2. Mapped drive: check drive root e.g. "Z:\" with GetDriveTypeW (DRIVE_REMOTE = 4)
        use std::os::windows::ffi::OsStrExt;
        if let Some(component) = path.components().next() {
            let mut drive: Vec<u16> = component.as_os_str().encode_wide().collect();
            if !drive.ends_with(&[b'\\' as u16]) {
                drive.push(b'\\' as u16);
            }
            drive.push(0);

            unsafe extern "system" {
                fn GetDriveTypeW(lpRootPathName: *const u16) -> u32;
            }
            unsafe {
                if GetDriveTypeW(drive.as_ptr()) == 4 {
                    return true;
                }
            }
        }
        false
    }

    #[cfg(target_os = "macos")]
    {
        use std::ffi::CString;
        use std::os::unix::ffi::OsStrExt;

        let existing_path = path.ancestors().find(|a| a.exists()).unwrap_or(path);

        if let Ok(c_path) = CString::new(existing_path.as_os_str().as_bytes()) {
            let mut stat: libc::statfs = unsafe { std::mem::zeroed() };
            if unsafe { libc::statfs(c_path.as_ptr(), &mut stat) } == 0 {
                // MNT_LOCAL = 0x00001000 in macOS sys/mount.h
                const MNT_LOCAL: u32 = 0x00001000;
                if (stat.f_flags & MNT_LOCAL) == 0 {
                    return true;
                }
                let fstype = unsafe {
                    std::ffi::CStr::from_ptr(stat.f_fstypename.as_ptr()).to_string_lossy()
                };
                if fstype == "smbfs" || fstype == "nfs" || fstype == "afpfs" || fstype == "cifs" || fstype == "webdav" {
                    return true;
                }
            }
        }
        false
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        use std::ffi::CString;
        use std::os::unix::ffi::OsStrExt;

        // Primary: the mount table knows the real filesystem type, including SMB2/3,
        // NFS4 and FUSE-based network mounts (gvfs, kio-fuse, sshfs, rclone).
        if let Some(is_remote) = linux_mounts::is_remote_mount(path) {
            return is_remote;
        }

        // Fallback (no /proc, e.g. restricted sandboxes): statfs magic numbers.
        const NFS_SUPER_MAGIC: u32 = 0x6969;
        const SMB_SUPER_MAGIC: u32 = 0x517B;
        const CIFS_SUPER_MAGIC: u32 = 0xFF53_4D42;
        const SMB2_SUPER_MAGIC: u32 = 0xFE53_4D42;
        const CEPH_SUPER_MAGIC: u32 = 0x00C3_6400;

        let existing_path = path.ancestors().find(|a| a.exists()).unwrap_or(path);

        if let Ok(c_path) = CString::new(existing_path.as_os_str().as_bytes()) {
            let mut stat: libc::statfs = unsafe { std::mem::zeroed() };
            if unsafe { libc::statfs(c_path.as_ptr(), &mut stat) } == 0 {
                // f_type is a signed word whose width depends on the target; the magic
                // numbers are 32-bit, so compare the low 32 bits (correct on 32-bit ARM too).
                let f_type = stat.f_type as u32;
                if matches!(
                    f_type,
                    NFS_SUPER_MAGIC | SMB_SUPER_MAGIC | CIFS_SUPER_MAGIC | SMB2_SUPER_MAGIC | CEPH_SUPER_MAGIC
                ) {
                    return true;
                }
            }
        }
        false
    }
}

pub use get_image_metadata as resolve_image_metadata;

fn read_up_to(file: &mut File, max_bytes: usize) -> std::io::Result<Vec<u8>> {
    let mut buf = vec![0u8; max_bytes];
    let mut total = 0;
    while total < max_bytes {
        match file.read(&mut buf[total..]) {
            Ok(0) => break,
            Ok(n) => total += n,
            Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(e) => return Err(e),
        }
    }
    buf.truncate(total);
    Ok(buf)
}

fn read_exif_blocks_bounded(file: &mut File, allow_large_fallback: bool) -> Vec<exif::Exif> {
    let mut magic16 = [0u8; 16];
    let mut target_offset = 0u64;
    if file.read_exact(&mut magic16).is_ok() && &magic16 == b"FUJIFILMCCD-RAW " {
        let mut dir = [0u8; 92];
        if file.seek(SeekFrom::Start(0)).is_ok() && file.read_exact(&mut dir).is_ok() {
            let jpeg_offset = u32::from_be_bytes([dir[84], dir[85], dir[86], dir[87]]) as u64;
            if jpeg_offset > 0 {
                target_offset = jpeg_offset;
            }
        }
    }

    if cr3_exif::is_cr3_magic(&magic16) {
        cr3_exif::read_cr3_exif_blocks(file)
    } else if &magic16[0..2] == b"II" || &magic16[0..2] == b"MM" {
        // TIFF-based container (CR2, ARW, NEF, DNG, ORF, RW2, etc.):
        // Read via read_raw on 256 KB slice to avoid reading entire multi-MB file over SMB
        let _ = file.seek(SeekFrom::Start(target_offset));
        let read_res = read_up_to(file, 256 * 1024).ok();

        let exif_opt = read_res.and_then(|mut buf| {
            if buf.len() < 8 {
                return None;
            }
            crate::thumbnail::header_parser::normalize_tiff_magic_for_exif(&mut buf);
            let parse_slice = |slice_buf: Vec<u8>| -> Option<exif::Exif> {
                let mut r = exif::Reader::new();
                r.continue_on_error(true);
                match r.read_raw(slice_buf) {
                    Ok(exif) if exif.fields().next().is_some() => Some(exif),
                    Err(exif::Error::PartialResult(pr)) => {
                        let (exif, _) = pr.into_inner();
                        if exif.fields().next().is_some() {
                            Some(exif)
                        } else {
                            None
                        }
                    }
                    _ => None,
                }
            };

            let first = parse_slice(buf);
            if first.is_some() || !allow_large_fallback {
                return first;
            }

            // 2 MB fallback buffer
            let _ = file.seek(SeekFrom::Start(target_offset));
            let mut large_buf = read_up_to(file, 2 * 1024 * 1024).ok()?;
            crate::thumbnail::header_parser::normalize_tiff_magic_for_exif(&mut large_buf);
            parse_slice(large_buf).or_else(|| {
                // Reverse-layout TIFF/DNG fallback (IFD0 near EOF > 2 MB, e.g. Capture One DNG exports)
                if file.seek(SeekFrom::Start(target_offset)).is_ok() {
                    let mut bufreader = std::io::BufReader::new(&*file);
                    let mut reader3 = exif::Reader::new();
                    reader3.continue_on_error(true);
                    match reader3.read_from_container(&mut bufreader) {
                        Ok(exif) => Some(exif),
                        Err(exif::Error::PartialResult(pr)) => Some(pr.into_inner().0),
                        Err(_) => None,
                    }
                } else {
                    None
                }
            })
        });
        exif_opt.into_iter().collect()
    } else {
        let _ = file.seek(SeekFrom::Start(target_offset));
        let mut bufreader = std::io::BufReader::new(file);
        let exifreader = exif::Reader::new();
        exifreader.read_from_container(&mut bufreader).ok().into_iter().collect()
    }
}

fn extract_ascii_exif_field(f: &exif::Field) -> String {
    match &f.value {
        exif::Value::Ascii(vec) => vec
            .iter()
            .find_map(|bytes| {
                std::str::from_utf8(bytes)
                    .ok()
                    .map(|s| s.trim().trim_matches('"').trim())
                    .filter(|s| !s.is_empty())
            })
            .unwrap_or("")
            .to_string(),
        _ => f.display_value().to_string(),
    }
}

fn extract_basic_exif_from_blocks(exif_blocks: &[exif::Exif]) -> BasicExifInfo {
    let mut info = BasicExifInfo::default();
    if exif_blocks.is_empty() {
        return info;
    }

    let find_field = |pred: &dyn Fn(&exif::Field) -> bool| -> Option<&exif::Field> {
        exif_blocks.iter().find_map(|e| e.fields().find(|f| pred(f)))
    };

    // Camera Make & Model
    let raw_make = find_field(&|f| f.tag == exif::Tag::Make).map(extract_ascii_exif_field);
    let raw_model = find_field(&|f| f.tag == exif::Tag::Model).map(extract_ascii_exif_field);
    info.camera = combine_camera_make_and_model(raw_make.as_deref(), raw_model.as_deref());

    // Lens Model & Fallback via LensSpecification (0xA432)
    if let Some(field) = find_field(&|f| {
        f.tag == exif::Tag::LensModel || f.tag == exif::Tag(exif::Context::Tiff, 0xA434)
    }) {
        let raw = extract_ascii_exif_field(field);
        info.lens = clean_lens_model(&raw);
    }

    if info.lens.is_none() {
        let lens_spec_field = find_field(&|f| {
            f.tag == exif::Tag::LensSpecification
                || f.tag == exif::Tag(exif::Context::Exif, 0xA432)
                || f.tag == exif::Tag(exif::Context::Tiff, 0xA432)
        });
        if let Some(field) = lens_spec_field {
            if let exif::Value::Rational(ref vec) = field.value {
                if vec.len() >= 4 {
                    let min_fl = rational_to_f64(&vec[0]).unwrap_or(0.0);
                    let max_fl = rational_to_f64(&vec[1]).unwrap_or(0.0);
                    let min_ap = rational_to_f64(&vec[2]).unwrap_or(0.0);
                    let max_ap = rational_to_f64(&vec[3]).unwrap_or(0.0);

                    if min_fl > 0.0 {
                        let fl_str = if (min_fl - max_fl).abs() < 0.1 || max_fl <= 0.0 {
                            if (min_fl - min_fl.round()).abs() < 0.05 {
                                format!("{} mm", min_fl.round() as i64)
                            } else {
                                format!("{:.1} mm", min_fl)
                            }
                        } else {
                            let min_s = if (min_fl - min_fl.round()).abs() < 0.05 {
                                format!("{}", min_fl.round() as i64)
                            } else {
                                format!("{:.1}", min_fl)
                            };
                            let max_s = if (max_fl - max_fl.round()).abs() < 0.05 {
                                format!("{}", max_fl.round() as i64)
                            } else {
                                format!("{:.1}", max_fl)
                            };
                            format!("{}-{} mm", min_s, max_s)
                        };

                        let ap_str = if min_ap > 0.0 {
                            if (min_ap - max_ap).abs() < 0.05 || max_ap <= 0.0 {
                                let s = if (min_ap - min_ap.round()).abs() < 0.05 {
                                    format!("{}", min_ap.round() as i64)
                                } else {
                                    format!("{:.1}", min_ap)
                                };
                                format!(" f/{}", s)
                            } else {
                                let min_s = if (min_ap - min_ap.round()).abs() < 0.05 {
                                    format!("{}", min_ap.round() as i64)
                                } else {
                                    format!("{:.1}", min_ap)
                                };
                                let max_s = if (max_ap - max_ap.round()).abs() < 0.05 {
                                    format!("{}", max_ap.round() as i64)
                                } else {
                                    format!("{:.1}", max_ap)
                                };
                                format!(" f/{}-{}", min_s, max_s)
                            }
                        } else {
                            String::new()
                        };

                        let combined = format!("{}{}", fl_str, ap_str);
                        info.lens = clean_lens_model(&combined);
                    }
                }
            }
        }
    }

    // ISO
    let iso_tag = find_field(&|f| f.tag == exif::Tag::PhotographicSensitivity)
        .or_else(|| find_field(&|f| f.tag == exif::Tag::ISOSpeed));
    if let Some(field) = iso_tag {
        let iso = field.display_value().to_string().trim().to_string();
        if !iso.is_empty() {
            info.iso = Some(clean_iso(&iso));
        }
    }

    // Aperture (FNumber)
    if let Some(field) = find_field(&|f| f.tag == exif::Tag::FNumber) {
        let f_str = field.display_value().to_string().trim().to_string();
        if !f_str.is_empty() {
            info.aperture = Some(clean_aperture(&f_str));
        }
    }

    // Shutter Speed (ExposureTime)
    if let Some(field) = find_field(&|f| f.tag == exif::Tag::ExposureTime) {
        let exp_str = field.display_value().to_string().trim().to_string();
        if !exp_str.is_empty() {
            info.shutter = Some(clean_shutter_speed(&exp_str));
        }
    }

    info
}

/// Fast, header-bounded EXIF extractor for one-time catalog search indexing.
/// Skips videos (0 file opens), monochrome checks, sidecars, and 2-MB/EOF fallbacks.
pub fn extract_basic_exif_for_index(path: &Path) -> BasicExifInfo {
    if is_video_path(path) {
        return BasicExifInfo::default();
    }
    let Ok(mut file) = File::open(path) else {
        return BasicExifInfo::default();
    };
    let exif_blocks = read_exif_blocks_bounded(&mut file, false);
    extract_basic_exif_from_blocks(&exif_blocks)
}

pub fn get_image_metadata(path: &Path) -> ImageMetadata {
    let mut meta = ImageMetadata::default();

    // Single-pass: Open file ONCE and extract date + EXIF tags simultaneously
    let mut exif_capture_date = None;
    let mut exif_modify_date = None;
    if let Ok(mut file) = File::open(path) {
        let exif_blocks = read_exif_blocks_bounded(&mut file, true);

        if !exif_blocks.is_empty() {
            let find_field_with_exif = |pred: &dyn Fn(&exif::Field) -> bool| -> Option<(&exif::Exif, &exif::Field)> {
                exif_blocks.iter().find_map(|e| e.fields().find(|f| pred(f)).map(|f| (e, f)))
            };
            let find_field = |pred: &dyn Fn(&exif::Field) -> bool| -> Option<&exif::Field> {
                exif_blocks.iter().find_map(|e| e.fields().find(|f| pred(f)))
            };
            let find_primary_or_any = |tag: exif::Tag| -> Option<&exif::Field> {
                exif_blocks
                    .iter()
                    .find_map(|e| e.get_field(tag, exif::In::PRIMARY))
                    .or_else(|| exif_blocks.iter().find_map(|e| e.fields().find(|f| f.tag == tag)))
            };

            let parse_date_str = |dt_str: &str| -> Option<NaiveDateTime> {
                let trimmed = dt_str.trim();
                NaiveDateTime::parse_from_str(trimmed, "%Y:%m:%d %H:%M:%S")
                    .or_else(|_| NaiveDateTime::parse_from_str(trimmed, "%Y-%m-%d %H:%M:%S"))
                    .or_else(|_| NaiveDateTime::parse_from_str(trimmed, "%Y:%m:%d %H:%M"))
                    .ok()
            };
            let parse_field_date = |f: &exif::Field| -> Option<NaiveDateTime> {
                if let exif::Value::Ascii(ref vec) = f.value {
                    if let Some(val) = vec.first() {
                        if let Ok(s) = std::str::from_utf8(val) {
                            return parse_date_str(s);
                        }
                    }
                }
                None
            };

            // 1. Capture Date (DateTimeOriginal / DateTimeDigitized)
            for tag in [exif::Tag::DateTimeOriginal, exif::Tag::DateTimeDigitized] {
                if let Some(f) = find_primary_or_any(tag) {
                    if let Some(dt) = parse_field_date(f) {
                        exif_capture_date = Some(dt);
                        break;
                    }
                }
            }

            // 2. Modify Date (DateTime tag 0x0132)
            if let Some(f) = find_primary_or_any(exif::Tag::DateTime) {
                exif_modify_date = parse_field_date(f);
            }

            let extract_ascii_field = extract_ascii_exif_field;

            // 3–7. Basic EXIF fields (shared with extract_basic_exif_for_index)
            let basic = extract_basic_exif_from_blocks(&exif_blocks);
            meta.camera = basic.camera;
            meta.lens = basic.lens;
            meta.iso = basic.iso;
            meta.aperture = basic.aperture;
            meta.shutter = basic.shutter;

            // 8. Exposure Bias Value (Exposure compensation in EV)
            if let Some(field) = find_field(&|f| f.tag == exif::Tag::ExposureBiasValue) {
                let ev_num = match field.value {
                    exif::Value::SRational(ref vec) => {
                        vec.first().and_then(|r| if r.denom != 0 { Some(r.num as f64 / r.denom as f64) } else { None })
                    }
                    exif::Value::Rational(ref vec) => {
                        vec.first().and_then(|r| if r.denom != 0 { Some(r.num as f64 / r.denom as f64) } else { None })
                    }
                    _ => None,
                };
                if let Some(ev) = ev_num {
                    meta.exposure_bias = Some(clean_exposure_bias(&format!("{:.4}", ev)));
                } else {
                    let disp = field.display_value().to_string();
                    if !disp.is_empty() {
                        meta.exposure_bias = Some(clean_exposure_bias(&disp));
                    }
                }
            }

            // 9. Focal Length
            if let Some((exif_ctx, field)) = find_field_with_exif(&|f| f.tag == exif::Tag::FocalLength) {
                let fl = field.display_value().with_unit(exif_ctx).to_string();
                if !fl.is_empty() {
                    meta.focal_length = Some(clean_focal_length(&fl));
                }
            }

            // 10. Dimensions (PixelXDimension / PixelYDimension or ImageWidth / ImageLength)
            let max_w = exif_blocks
                .iter()
                .flat_map(|e| e.fields())
                .filter(|f| f.tag == exif::Tag::PixelXDimension || f.tag == exif::Tag::ImageWidth)
                .filter_map(|f| f.value.get_uint(0))
                .max();
            let max_h = exif_blocks
                .iter()
                .flat_map(|e| e.fields())
                .filter(|f| f.tag == exif::Tag::PixelYDimension || f.tag == exif::Tag::ImageLength)
                .filter_map(|f| f.value.get_uint(0))
                .max();

            let mut width = max_w;
            let mut height = max_h;

            if width.is_none() || height.is_none() || width.unwrap_or(0) < 300 {
                if let Some((img_w, img_h)) = get_dimensions_without_exif(path) {
                    width = Some(img_w);
                    height = Some(img_h);
                }
            }

            meta.width = width;
            meta.height = height;

            // 11. Monochrome Sensor Check via EXIF PhotometricInterpretation & CFAPattern
            if let Some(field) = find_field(&|f| f.tag == exif::Tag::PhotometricInterpretation) {
                if let Some(val) = field.value.get_uint(0) {
                    // 0 = WhiteIsZero, 1 = BlackIsZero (Standard Grayscale/Monochrome sensor)
                    // 32803 = CFA (Color Filter Array)
                    let has_cfa = exif_blocks.iter().any(|e| e.fields().any(|f| f.tag == exif::Tag::CFAPattern));
                    if (val == 0 || val == 1) && !has_cfa {
                        meta.is_monochrome_sensor = true;
                    }
                }
            }

            // 9. GPS Coordinates (Latitude, Longitude, Altitude) from EXIF
            let lat_field = find_field(&|f| f.tag == exif::Tag::GPSLatitude);
            let lat_ref = find_field(&|f| f.tag == exif::Tag::GPSLatitudeRef);
            if let Some(f) = lat_field {
                meta.latitude = parse_gps_coord(f, lat_ref);
            }

            let lon_field = find_field(&|f| f.tag == exif::Tag::GPSLongitude);
            let lon_ref = find_field(&|f| f.tag == exif::Tag::GPSLongitudeRef);
            if let Some(f) = lon_field {
                meta.longitude = parse_gps_coord(f, lon_ref);
            }

            let alt_field = find_field(&|f| f.tag == exif::Tag::GPSAltitude);
            let alt_ref = find_field(&|f| f.tag == exif::Tag::GPSAltitudeRef);
            if let Some(f) = alt_field {
                if let exif::Value::Rational(ref vec) = f.value {
                    if let Some(first) = vec.first() {
                        if let Some(mut alt) = rational_to_f64(first) {
                            if let Some(r) = alt_ref {
                                if let Some(ref_byte) = r.value.get_uint(0) {
                                    if ref_byte == 1 {
                                        alt = -alt;
                                    }
                                }
                            }
                            meta.altitude = Some(alt);
                        }
                    }
                }
            }

            // 12. Focal Length in 35mm Film (Tag 0xA405)
            let fl35_field = find_field(&|f| {
                f.tag == exif::Tag::FocalLengthIn35mmFilm || f.tag == exif::Tag(exif::Context::Exif, 0xA405)
            });
            if let Some(field) = fl35_field {
                if let Some(val) = field.value.get_uint(0) {
                    if val > 0 {
                        meta.focal_length_35mm = Some(clean_focal_length(&format!("{} mm", val)));
                    }
                }
            }

            // 13. Exposure Program (Tag 0x8822) & Exposure Mode / Bracket (Tag 0xA402)
            let prog_field = find_field(&|f| f.tag == exif::Tag::ExposureProgram || f.tag == exif::Tag(exif::Context::Exif, 0x8822));
            let mut prog_str = prog_field.and_then(|f| f.value.get_uint(0)).and_then(|val| {
                match val {
                    1 => Some("Manual (M)".to_string()),
                    2 => Some("Program (P)".to_string()),
                    3 => Some("Aperture Priority (A)".to_string()),
                    4 => Some("Shutter Priority (S)".to_string()),
                    5 => Some("Creative".to_string()),
                    6 => Some("Action".to_string()),
                    7 => Some("Portrait".to_string()),
                    8 => Some("Landscape".to_string()),
                    _ => None,
                }
            });

            let mode_field = find_field(&|f| f.tag == exif::Tag::ExposureMode || f.tag == exif::Tag(exif::Context::Exif, 0xA402));
            let is_bracket = mode_field.and_then(|f| f.value.get_uint(0)).map(|v| v == 2).unwrap_or(false);
            if is_bracket {
                if let Some(ref mut s) = prog_str {
                    s.push_str(" · Bracket");
                } else {
                    prog_str = Some("Auto Bracket".to_string());
                }
            }
            meta.exposure_program = prog_str;

            // 14. Metering Mode (Tag 0x9207)
            let meter_field = find_field(&|f| f.tag == exif::Tag::MeteringMode || f.tag == exif::Tag(exif::Context::Exif, 0x9207));
            if let Some(field) = meter_field {
                if let Some(val) = field.value.get_uint(0) {
                    meta.metering_mode = match val {
                        1 => Some("Average".to_string()),
                        2 => Some("Center-Weighted".to_string()),
                        3 => Some("Spot".to_string()),
                        4 => Some("Multi-Spot".to_string()),
                        5 => Some("Multi-Segment".to_string()),
                        6 => Some("Partial".to_string()),
                        _ => None,
                    };
                }
            }

            // 15. White Balance (Tag 0xA403) + Light Source (Tag 0x9208)
            let wb_field = find_field(&|f| f.tag == exif::Tag::WhiteBalance || f.tag == exif::Tag(exif::Context::Exif, 0xA403));
            let wb_val = wb_field.and_then(|f| f.value.get_uint(0));

            let light_field = find_field(&|f| f.tag == exif::Tag::LightSource || f.tag == exif::Tag(exif::Context::Exif, 0x9208));
            let light_val = light_field.and_then(|f| f.value.get_uint(0)).filter(|&v| v != 0);

            let light_name = light_val.and_then(|v| match v {
                1 => Some("Daylight"),
                2 => Some("Fluorescent"),
                3 => Some("Tungsten"),
                4 => Some("Flash"),
                9 => Some("Fine Weather"),
                10 => Some("Cloudy"),
                11 => Some("Shade"),
                12..=15 => Some("Fluorescent"),
                24 => Some("Studio Tungsten"),
                _ => None,
            });

            meta.white_balance = match (wb_val, light_name) {
                (Some(0), Some(l)) => Some(format!("Auto WB ({})", l)),
                (Some(0), None) => Some("Auto WB".to_string()),
                (Some(1), Some(l)) => Some(format!("Manual WB ({})", l)),
                (Some(1), None) => Some("Manual WB".to_string()),
                (None, Some(l)) => Some(l.to_string()),
                _ => None,
            };

            // 16. Flash (Tag 0x9209)
            let flash_field = find_field(&|f| f.tag == exif::Tag::Flash || f.tag == exif::Tag(exif::Context::Exif, 0x9209));
            if let Some(field) = flash_field {
                if let Some(val) = field.value.get_uint(0) {
                    let fired = (val & 1) != 0;
                    if !fired {
                        meta.flash = Some("Off".to_string());
                    } else {
                        let mode = (val >> 3) & 0x03;
                        let red_eye = (val & 0x40) != 0;
                        let desc = match (mode, red_eye) {
                            (1, true) => "Fired (Fill, Red-Eye)",
                            (1, false) => "Fired (Fill)",
                            (3, true) => "Fired (Auto, Red-Eye)",
                            (3, false) => "Fired (Auto)",
                            (_, true) => "Fired (Red-Eye)",
                            _ => "Fired",
                        };
                        meta.flash = Some(desc.to_string());
                    }
                }
            }

            // 17. Color Space (Tag 0xA001)
            let cs_field = find_field(&|f| f.tag == exif::Tag::ColorSpace || f.tag == exif::Tag(exif::Context::Exif, 0xA001));
            if let Some(field) = cs_field {
                if let Some(val) = field.value.get_uint(0) {
                    if val == 1 {
                        meta.color_space = Some("sRGB".to_string());
                    } else if val == 2 {
                        meta.color_space = Some("Adobe RGB".to_string());
                    } else if val == 65535 || val == 0xFFFF {
                        let interop_field = find_field(&|f| {
                            f.tag == exif::Tag::InteroperabilityIndex || f.tag == exif::Tag(exif::Context::Exif, 0x0001) || f.tag == exif::Tag(exif::Context::Tiff, 0x0001)
                        });
                        let is_adobe = interop_field.map(|f| extract_ascii_field(f).contains("R03")).unwrap_or(false);
                        if is_adobe {
                            meta.color_space = Some("Adobe RGB".to_string());
                        } else {
                            meta.color_space = Some("Uncalibrated".to_string());
                        }
                    }
                }
            }

            // 18. Subject Distance (Tag 0x9206)
            let dist_field = find_field(&|f| f.tag == exif::Tag::SubjectDistance || f.tag == exif::Tag(exif::Context::Exif, 0x9206));
            if let Some(field) = dist_field {
                if let exif::Value::Rational(ref vec) = field.value {
                    if let Some(r) = vec.first() {
                        if r.denom == 0 || r.num == 0xFFFFFFFF {
                            meta.subject_distance = Some("∞".to_string());
                        } else {
                            let val = r.num as f64 / r.denom as f64;
                            if val > 0.0 && val < 10000.0 {
                                if val >= 2.0 {
                                    meta.subject_distance = Some(format!("{:.1} m", val));
                                } else {
                                    meta.subject_distance = Some(format!("{:.2} m", val));
                                }
                            }
                        }
                    }
                }
            }

            // 19. Digital Zoom Ratio (Tag 0xA404)
            let zoom_field = find_field(&|f| f.tag == exif::Tag::DigitalZoomRatio || f.tag == exif::Tag(exif::Context::Exif, 0xA404));
            if let Some(field) = zoom_field {
                if let exif::Value::Rational(ref vec) = field.value {
                    if let Some(r) = vec.first() {
                        if r.denom != 0 {
                            let val = r.num as f64 / r.denom as f64;
                            if val > 1.01 {
                                meta.digital_zoom = Some(format!("{:.1}x", val));
                            }
                        }
                    }
                }
            }

            // 20. Software (Tag 0x0131)
            let sw_field = find_field(&|f| f.tag == exif::Tag::Software || f.tag == exif::Tag(exif::Context::Tiff, 0x0131));
            if let Some(field) = sw_field {
                let raw = extract_ascii_field(field);
                meta.software = clean_camera_model(&raw);
            }

            // 21. Body Serial Number (Tag 0xA431)
            let bs_field = find_field(&|f| f.tag == exif::Tag::BodySerialNumber || f.tag == exif::Tag(exif::Context::Exif, 0xA431));
            if let Some(field) = bs_field {
                let raw = extract_ascii_field(field);
                meta.body_serial = clean_camera_model(&raw);
            }

            // 22. Lens Serial Number (Tag 0xA435)
            let ls_field = find_field(&|f| f.tag == exif::Tag::LensSerialNumber || f.tag == exif::Tag(exif::Context::Exif, 0xA435));
            if let Some(field) = ls_field {
                let raw = extract_ascii_field(field);
                meta.lens_serial = clean_camera_model(&raw);
            }

            // 23. SubSecTimeOriginal (Tag 0x9291) / SubSecTime (Tag 0x9290)
            let subsec_field = find_field(&|f| f.tag == exif::Tag::SubSecTimeOriginal || f.tag == exif::Tag(exif::Context::Exif, 0x9291))
                .or_else(|| find_field(&|f| f.tag == exif::Tag::SubSecTime || f.tag == exif::Tag(exif::Context::Exif, 0x9290)));
            if let Some(field) = subsec_field {
                let raw = extract_ascii_field(field);
                let digits: String = raw.chars().filter(|c| c.is_ascii_digit()).collect();
                if !digits.is_empty() {
                    meta.subsec_time = Some(digits);
                }
            }

            // 24. Artist (Tag 0x013B)
            if let Some(field) = find_field(&|f| f.tag == exif::Tag::Artist) {
                let s = extract_ascii_field(field);
                if !s.is_empty() {
                    meta.exif_artist = Some(s);
                }
            }

            // 25. Copyright (Tag 0x8298)
            if let Some(field) = find_field(&|f| f.tag == exif::Tag::Copyright) {
                let s = extract_ascii_field(field);
                if !s.is_empty() {
                    meta.exif_copyright = Some(s);
                }
            }

            // 26. ImageDescription (Tag 0x010E)
            if let Some(field) = find_field(&|f| f.tag == exif::Tag::ImageDescription) {
                let s = extract_ascii_field(field);
                if !s.is_empty() {
                    meta.exif_description = Some(s);
                }
            }
        }
    }

    // Precedence: Check if sidecar (.rrdata or .xmp via mtime SSoT) has manual GPS overrides
    if let Some((lat, lon, alt)) = crate::culling::read_sidecar_gps(path) {
        if lat.is_none() && lon.is_none() {
            // Explicit removal/clearing of GPS overrides camera EXIF
            meta.latitude = None;
            meta.longitude = None;
            meta.altitude = None;
        } else if lat.is_some() || lon.is_some() {
            meta.latitude = lat;
            meta.longitude = lon;
            meta.altitude = alt;
        }
    }

    // Camera model-based monochrome sensor detection (Leica Monochrom, Pentax K-3 Monochrome, Phase One Achromatic)
    if !meta.is_monochrome_sensor {
        if let Some(ref model) = meta.camera {
            if is_monochrome_camera_model(model) {
                meta.is_monochrome_sensor = true;
            }
        }
    }

    meta.is_raw = is_raw_path(path);
    meta.is_video = is_video_path(path);

    // If it's a RAW file and not already a physical monochrome sensor, check if the in-camera preview is monochrome
    if meta.is_raw && !meta.is_monochrome_sensor {
        meta.is_monochrome_preview = is_embedded_preview_monochrome(path);
    } else if meta.is_monochrome_sensor {
        meta.is_monochrome_preview = true;
    }

    let fs_modified = std::fs::metadata(path).ok().and_then(|m| m.modified().ok()).map(|sys_time| {
        let dt: chrono::DateTime<chrono::Local> = sys_time.into();
        dt.naive_local()
    });

    let orig_date = if let Some(d) = exif_capture_date {
        Some(d)
    } else if let Some(m_date) = exif_modify_date {
        Some(m_date)
    } else {
        crate::date_resolver::get_creation_date(path).ok()
    };
    meta.original_date = orig_date;

    let sidecar = crate::culling::read_sidecar(path);
    meta.artist = sidecar.artist.clone().filter(|s| !s.is_empty()).or_else(|| meta.exif_artist.clone());
    meta.copyright = sidecar.copyright.clone().filter(|s| !s.is_empty()).or_else(|| meta.exif_copyright.clone());
    meta.usage_terms = sidecar.usage_terms.clone().filter(|s| !s.is_empty());
    meta.title = sidecar.title.clone().filter(|s| !s.is_empty());
    meta.description = sidecar.description.clone().filter(|s| !s.is_empty()).or_else(|| meta.exif_description.clone());
    meta.date_override = sidecar.date_override.clone();
    meta.time_shift_seconds = sidecar.time_shift_seconds;

    // Calculate effective date:
    // If sidecar.date_override yields a NaiveDateTime, use it (+ optional time_shift_seconds).
    // Otherwise match get_fast_creation_date order (EXIF ModifyDate, then Capture Date, then fallback)
    // so inspector lazy-load does not overwrite archive_catalog.db with a divergent timestamp.
    let catalog_base_date = exif_modify_date
        .or(exif_capture_date)
        .or(orig_date);
    let mut effective_date = if let Some(ref d_str) = sidecar.date_override {
        crate::date_resolver::parse_flexible_datetime(d_str).or(catalog_base_date)
    } else {
        catalog_base_date
    };

    if let (Some(dt), Some(shift)) = (&mut effective_date, sidecar.time_shift_seconds) {
        if shift != 0 {
            *dt += chrono::Duration::seconds(shift);
        }
    }

    meta.date = effective_date;
    meta.date_modified = exif_modify_date.or(fs_modified);

    meta
}

fn rational_to_f64(r: &exif::Rational) -> Option<f64> {
    if r.denom == 0 {
        None
    } else {
        Some(r.num as f64 / r.denom as f64)
    }
}

fn parse_gps_coord(coord_field: &exif::Field, ref_field: Option<&exif::Field>) -> Option<f64> {
    if let exif::Value::Rational(ref vec) = coord_field.value {
        if vec.len() >= 3 {
            let deg = rational_to_f64(&vec[0])?;
            let min = rational_to_f64(&vec[1])?;
            let sec = rational_to_f64(&vec[2])?;
            let mut val = deg + (min / 60.0) + (sec / 3600.0);
            if let Some(r) = ref_field {
                let ref_str = r.display_value().to_string();
                if ref_str.contains('S') || ref_str.contains('s') || ref_str.contains('W') || ref_str.contains('w') {
                    val = -val;
                }
            }
            return Some(val);
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    #[test]
    fn test_is_raw_path() {
        assert!(is_raw_path(Path::new("photo.CR2")));
        assert!(is_raw_path(Path::new("photo.cr3")));
        assert!(is_raw_path(Path::new("photo.ARW")));
        assert!(is_raw_path(Path::new("photo.nef")));
        assert!(is_raw_path(Path::new("photo.DNG")));
        assert!(is_raw_path(Path::new("photo.raf")));
        assert!(is_raw_path(Path::new("photo.rw2")));
        assert!(is_raw_path(Path::new("photo.rwl")));
        assert!(is_raw_path(Path::new("photo.fff")));
        assert!(is_raw_path(Path::new("photo.iiq")));
        assert!(is_raw_path(Path::new("photo.crw")));
        assert!(is_raw_path(Path::new("photo.erf")));
        assert!(!is_raw_path(Path::new("photo.jpg")));
        assert!(!is_raw_path(Path::new("photo.jpeg")));
        assert!(!is_raw_path(Path::new("photo.png")));
    }

    #[test]
    fn test_real_raw_metadata_and_monochrome_detection() {
        let arw_path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../../../testdata/dest/2023/2023-09-24/DSC02268.ARW");
        if arw_path.exists() {
            let meta = get_image_metadata(&arw_path);
            assert!(meta.is_raw, "DSC02268.ARW must be detected as RAW");
            assert!(!meta.is_monochrome_sensor, "Sony ILCE-7RM4 is not a monochrome sensor");
            assert!(!meta.is_monochrome_preview, "DSC02268 preview is a color photo");
            assert_eq!(meta.camera.as_deref(), Some("Sony ILCE-7RM4"));
        }

        let cr2_path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../../../testdata/dest/2014/2014-05-01/IMG_2978.CR2");
        if cr2_path.exists() {
            let meta = get_image_metadata(&cr2_path);
            assert!(meta.is_raw, "IMG_2978.CR2 must be detected as RAW");
            assert!(!meta.is_monochrome_sensor, "Canon 6D is not a monochrome sensor");
            assert!(!meta.is_monochrome_preview, "IMG_2978 preview is a color photo");
        }

        let dng_path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../../../testdata/dest/2024/2024-01-13/R0002005.DNG");
        if dng_path.exists() {
            let meta = get_image_metadata(&dng_path);
            assert!(meta.is_raw, "R0002005.DNG must be detected as RAW");
            assert!(!meta.is_monochrome_sensor, "RICOH GR III is not a monochrome sensor");
            assert!(!meta.is_monochrome_preview, "R0002005 preview is a color photo");
        }

        let raf_path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../../../testdata/dest/Fuji-RAW/DSCF8792.RAF");
        if raf_path.exists() {
            let meta = get_image_metadata(&raf_path);
            assert!(meta.is_raw, "DSCF8792.RAF must be detected as RAW");
            assert!(!meta.is_monochrome_sensor, "Fujifilm X-E4 is not a monochrome sensor");
            assert_eq!(meta.camera.as_deref(), Some("Fujifilm X-E4"));
        }
    }

    #[test]
    fn test_monochrome_camera_model_detection() {
        let models = [
            ("Leica M Monochrom", true),
            ("LEICA M10 MONOCHROM", true),
            ("Leica Q2 Monochrom", true),
            ("PENTAX K-3 Mark III Monochrome", true),
            ("Phase One IQ4 150MP Achromatic", true),
            ("Sony ILCE-7M4", false),
            ("Canon EOS R5", false),
            ("FUJIFILM X-T5", false),
        ];

        for (model, expected) in models {
            let is_mono = is_monochrome_camera_model(model);
            assert_eq!(is_mono, expected, "Model: {}", model);
        }
    }

    #[test]
    fn test_gps_metadata_extraction() {
        let ios_path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../../../testdata/dest/2022/2022-01-22-gaga/20220122_122303000_iOS.jpg");
        if ios_path.exists() {
            let meta = get_image_metadata(&ios_path);
            assert!(meta.latitude.is_some(), "iOS photo should have latitude: {:?}", meta.latitude);
            assert!(meta.longitude.is_some(), "iOS photo should have longitude: {:?}", meta.longitude);
            let lat = meta.latitude.unwrap();
            let lon = meta.longitude.unwrap();
            assert!(lat > -90.0 && lat < 90.0, "Latitude out of range: {}", lat);
            assert!(lon > -180.0 && lon < 180.0, "Longitude out of range: {}", lon);
        }
    }

    #[test]
    fn test_gps_sidecar_override() {
        let temp_dir = std::env::temp_dir().join(format!("rr_gps_test_{}", std::process::id()));
        let _ = std::fs::create_dir_all(&temp_dir);
        let dummy_img = temp_dir.join("test_img.jpg");
        let _ = std::fs::write(&dummy_img, b"fake jpeg data");
        let sidecar = temp_dir.join("test_img.jpg.rrdata");
        let sidecar_json = r#"{
            "version": 1,
            "rating": 5,
            "gps": {
                "latitude": 48.13715,
                "longitude": 11.57542,
                "altitude": 520.0
            }
        }"#;
        let _ = std::fs::write(&sidecar, sidecar_json);

        let meta = get_image_metadata(&dummy_img);
        assert_eq!(meta.latitude, Some(48.13715));
        assert_eq!(meta.longitude, Some(11.57542));
        assert_eq!(meta.altitude, Some(520.0));

        let _ = std::fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn test_clean_shutter_speed() {
        assert_eq!(clean_shutter_speed("1/513.765947654489709870987"), "1/514s");
        assert_eq!(clean_shutter_speed("1/513.765947654489709870987s"), "1/514s");
        assert_eq!(clean_shutter_speed("1/500"), "1/500s");
        assert_eq!(clean_shutter_speed("1/500s"), "1/500s");
        assert_eq!(clean_shutter_speed("1/2.5"), "1/2.5s");
        assert_eq!(clean_shutter_speed("1/4"), "1/4s");
        assert_eq!(clean_shutter_speed("0.002"), "1/500s");
        assert_eq!(clean_shutter_speed("0.5"), "1/2s");
        assert_eq!(clean_shutter_speed("1"), "1s");
        assert_eq!(clean_shutter_speed("2.5"), "2.5s");
        assert_eq!(clean_shutter_speed("30"), "30s");
    }

    #[test]
    fn test_clean_aperture() {
        assert_eq!(clean_aperture("2.80000001"), "f/2.8");
        assert_eq!(clean_aperture("f/2.80000001"), "f/2.8");
        assert_eq!(clean_aperture("f/1.4"), "f/1.4");
        assert_eq!(clean_aperture("4.0"), "f/4");
        assert_eq!(clean_aperture("f/11.0"), "f/11");
        assert_eq!(clean_aperture("22"), "f/22");
    }

    #[test]
    fn test_clean_focal_length() {
        assert_eq!(clean_focal_length("24.0 mm"), "24 mm");
        assert_eq!(clean_focal_length("24.12345 mm"), "24.1 mm");
        assert_eq!(clean_focal_length("50mm"), "50 mm");
    }

    #[test]
    fn test_clean_iso() {
        assert_eq!(clean_iso("100"), "100");
        assert_eq!(clean_iso("100.0"), "100");
        assert_eq!(clean_iso("ISO 400"), "400");
    }

    #[test]
    fn test_clean_exposure_bias() {
        assert_eq!(clean_exposure_bias("0"), "±0.0 EV");
        assert_eq!(clean_exposure_bias("0.0"), "±0.0 EV");
        assert_eq!(clean_exposure_bias("-0.0"), "±0.0 EV");
        assert_eq!(clean_exposure_bias("0/1"), "±0.0 EV");
        assert_eq!(clean_exposure_bias("0/6"), "±0.0 EV");
        assert_eq!(clean_exposure_bias("±0.0 EV"), "±0.0 EV");
        assert_eq!(clean_exposure_bias("+/- 0.0 EV"), "±0.0 EV");
        assert_eq!(clean_exposure_bias("2/3"), "+0.7 EV");
        assert_eq!(clean_exposure_bias("+1.7 EV"), "+1.7 EV");
        assert_eq!(clean_exposure_bias("5/3"), "+1.7 EV");
        assert_eq!(clean_exposure_bias("-1/3"), "-0.3 EV");
        assert_eq!(clean_exposure_bias("1/2"), "+0.5 EV");
        assert_eq!(clean_exposure_bias("-4/3"), "-1.3 EV");
        assert_eq!(clean_exposure_bias("-5/3"), "-1.7 EV");
        assert_eq!(clean_exposure_bias("-1.7 EV"), "-1.7 EV");
        assert_eq!(clean_exposure_bias("1"), "+1.0 EV");
        assert_eq!(clean_exposure_bias("-1"), "-1.0 EV");
        assert_eq!(clean_exposure_bias("-2"), "-2.0 EV");
        assert_eq!(clean_exposure_bias("+0.67 EV"), "+0.7 EV");
    }

    #[test]
    fn test_clean_camera_model() {
        // NUL-padding fragments from kamadak-exif display_value
        assert_eq!(
            clean_camera_model(r#""Canon DIGITAL IXUS", "", "", "", "", "", "", "", """#),
            Some("Canon DIGITAL IXUS".to_string())
        );
        assert_eq!(
            clean_camera_model(r#"Canon DIGITAL IXUS", "", "", "", "", "", "", "", """#),
            Some("Canon DIGITAL IXUS".to_string())
        );
        assert_eq!(
            clean_camera_model("Canon DIGITAL IXUS\0\0\0\0"),
            Some("Canon DIGITAL IXUS".to_string())
        );

        // Duplicate manufacturer prefix
        assert_eq!(
            clean_camera_model("Canon Canon EOS R5"),
            Some("Canon EOS R5".to_string())
        );
        assert_eq!(
            clean_camera_model("NIKON NIKON D850"),
            Some("NIKON D850".to_string())
        );
        assert_eq!(
            clean_camera_model("NIKON CORPORATION NIKON D850"),
            Some("NIKON D850".to_string())
        );
        assert_eq!(
            clean_camera_model("SONY SONY ILCE-7M3"),
            Some("SONY ILCE-7M3".to_string())
        );

        // Normal cameras
        assert_eq!(
            clean_camera_model("Canon EOS 5D Mark IV"),
            Some("Canon EOS 5D Mark IV".to_string())
        );
        assert_eq!(
            clean_camera_model("ILCE-7RM4"),
            Some("ILCE-7RM4".to_string())
        );
        assert_eq!(
            clean_camera_model("iPhone 13 Pro"),
            Some("iPhone 13 Pro".to_string())
        );

        // Placeholders & junk
        assert_eq!(clean_camera_model("Unknown"), None);
        assert_eq!(clean_camera_model("unknown"), None);
        assert_eq!(clean_camera_model("Default"), None);
        assert_eq!(clean_camera_model("None"), None);
        assert_eq!(clean_camera_model("N/A"), None);
        assert_eq!(clean_camera_model("--"), None);
        assert_eq!(clean_camera_model("---"), None);
        assert_eq!(clean_camera_model("?"), None);
        assert_eq!(clean_camera_model("\"\""), None);
        assert_eq!(clean_camera_model("   "), None);
        assert_eq!(clean_camera_model("Camera"), None);
        assert_eq!(clean_camera_model("Digital Camera"), None);
        assert_eq!(clean_camera_model("(null)"), None);
    }

    #[test]
    fn test_clean_lens_model() {
        assert_eq!(
            clean_lens_model(r#""EF24-105mm f/4L IS USM", "", """#),
            Some("EF24-105mm f/4L IS USM".to_string())
        );
        assert_eq!(
            clean_lens_model("Canon Canon EF 50mm f/1.8 STM"),
            Some("Canon EF 50mm f/1.8 STM".to_string())
        );
        assert_eq!(
            clean_lens_model("FE 24-70mm F2.8 GM II"),
            Some("FE 24-70mm F2.8 GM II".to_string())
        );

        // Dummy / placeholder lenses
        assert_eq!(clean_lens_model("0.0 mm f/0.0"), None);
        assert_eq!(clean_lens_model("0.0 mm"), None);
        assert_eq!(clean_lens_model("0 mm"), None);
        assert_eq!(clean_lens_model("0mm"), None);
        assert_eq!(clean_lens_model("0.0mm f/0.0"), None);
        assert_eq!(clean_lens_model("0.0 mm f/0"), None);
        assert_eq!(clean_lens_model("No Lens"), None);
        assert_eq!(clean_lens_model("Unknown Lens"), None);
        assert_eq!(clean_lens_model("Unknown"), None);
        assert_eq!(clean_lens_model("None"), None);
        assert_eq!(clean_lens_model("--"), None);
    }

    #[test]
    fn test_ixus_metadata_extraction() {
        let p = std::path::Path::new("/Volumes/Media/Bilder/flow/2001/2001-03-04/100-0073_AUT.JPG");
        if p.exists() {
            let meta = get_image_metadata(p);
            assert_eq!(meta.camera.as_deref(), Some("Canon DIGITAL IXUS"));
        }
    }

    #[test]
    fn test_combine_camera_make_and_model() {
        assert_eq!(
            combine_camera_make_and_model(Some("SONY"), Some("DSC-RX100")),
            Some("Sony DSC-RX100".to_string())
        );
        assert_eq!(
            combine_camera_make_and_model(Some("SONY"), Some("ILCE-6000")),
            Some("Sony ILCE-6000".to_string())
        );
        assert_eq!(
            combine_camera_make_and_model(Some("SONY"), Some("ILCE-7RM4")),
            Some("Sony ILCE-7RM4".to_string())
        );
        assert_eq!(
            combine_camera_make_and_model(Some("FUJIFILM"), Some("X-E4")),
            Some("Fujifilm X-E4".to_string())
        );
        assert_eq!(
            combine_camera_make_and_model(Some("Canon"), Some("Canon EOS 6D")),
            Some("Canon EOS 6D".to_string())
        );
        assert_eq!(
            combine_camera_make_and_model(Some("NIKON CORPORATION"), Some("NIKON D850")),
            Some("Nikon D850".to_string())
        );
        assert_eq!(
            combine_camera_make_and_model(Some("OLYMPUS IMAGING CORP."), Some("E-M1")),
            Some("Olympus E-M1".to_string())
        );
        assert_eq!(
            combine_camera_make_and_model(Some("RICOH IMAGING COMPANY, LTD."), Some("RICOH GR III")),
            Some("Ricoh GR III".to_string())
        );
        assert_eq!(
            combine_camera_make_and_model(Some("Apple"), Some("iPhone 13 Pro")),
            Some("iPhone 13 Pro".to_string())
        );
        assert_eq!(
            combine_camera_make_and_model(None, Some("NIKON D850")),
            Some("Nikon D850".to_string())
        );
        assert_eq!(
            combine_camera_make_and_model(Some("Canon"), None),
            Some("Canon".to_string())
        );
        assert_eq!(
            combine_camera_make_and_model(Some("Unknown"), Some("Unknown")),
            None
        );
    }

    #[test]
    fn test_read_up_to() {
        let dir = std::env::temp_dir().join(format!(
            "rr_test_read_up_to_{}",
            std::process::id()
        ));
        let _ = std::fs::create_dir_all(&dir);
        let file_path = dir.join("sample.bin");
        let payload: Vec<u8> = (0u8..=255).cycle().take(1024).collect();
        std::fs::write(&file_path, &payload).unwrap();

        // File smaller than max_bytes
        {
            let mut f = File::open(&file_path).unwrap();
            let data = read_up_to(&mut f, 4096).unwrap();
            assert_eq!(data.len(), 1024);
            assert_eq!(data, payload);
        }

        // File larger than max_bytes
        {
            let mut f = File::open(&file_path).unwrap();
            let data = read_up_to(&mut f, 300).unwrap();
            assert_eq!(data.len(), 300);
            assert_eq!(data, payload[..300]);
        }

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_extract_basic_exif_for_index_video_and_real_raw() {
        assert_eq!(
            extract_basic_exif_for_index(Path::new("/nonexistent/clip.mp4")),
            BasicExifInfo::default()
        );
        assert_eq!(
            extract_basic_exif_for_index(Path::new("/nonexistent/clip.MOV")),
            BasicExifInfo::default()
        );

        let manifest_dir = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"));
        let workspace_root = manifest_dir
            .parent()
            .unwrap()
            .parent()
            .unwrap()
            .parent()
            .unwrap()
            .parent()
            .unwrap();
        let raw_path = workspace_root.join("testdata/dest/2015/2015-03-24/DSC06201.ARW");
        if raw_path.exists() {
            let info = extract_basic_exif_for_index(&raw_path);
            assert!(info.camera.is_some(), "expected camera for {:?}", raw_path);
        }
    }
}
