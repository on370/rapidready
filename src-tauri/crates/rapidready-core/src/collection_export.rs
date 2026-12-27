use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use anyhow::{Context, Result};
use chrono::{Duration, NaiveDateTime};
use image::imageops::FilterType;
use image::{DynamicImage, GenericImageView};
use regex::bytes::Regex;
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
#[serde(tag = "mode", content = "value", rename_all = "camelCase")]
pub enum ExportResizeMode {
    Original,
    LongEdge(u32),
    Custom { width: u32, height: u32 },
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct CollectionExportOptions {
    #[serde(default)]
    pub album_id: String,
    pub destination_dir: String,
    pub filename_prefix: String,
    pub digits: usize,
    pub preserve_original_name: bool,
    pub resize_mode: ExportResizeMode,
    pub jpeg_quality: u8,
    pub synthesize_exif_dates: bool,
    #[serde(default)]
    pub is_sequential: bool,
    /// Render each photo with its RapidRAW edits via RapidRAW's headless export
    #[serde(default)]
    pub apply_rapidraw_edits: bool,
    /// Keep the source metadata in RapidRAW-rendered files
    #[serde(default)]
    pub keep_metadata: bool,
    /// Resolved RapidRAW executable, set by the caller (never sent by the frontend)
    #[serde(skip)]
    pub rapidraw_binary: Option<PathBuf>,
}

#[derive(Serialize, Deserialize, Debug, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct ExportSummary {
    pub exported: usize,
    pub failed: usize,
    /// Error of the first failed photo, if any
    pub first_error: Option<String>,
    /// RapidRAW's GPU processing failed and the export was stopped to avoid black images
    #[serde(default)]
    pub gpu_failure: bool,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ExportProgress {
    pub current: usize,
    pub total: usize,
    pub filename: String,
}

/// Injects or updates the EXIF DateTime and DateTimeOriginal tags in JPEG bytes.
/// If an existing EXIF timestamp pattern is found in the header, updates in-place.
/// Otherwise, prepends a clean, standard APP1 Exif segment.
pub fn inject_or_update_exif_date(jpeg_bytes: &[u8], date: NaiveDateTime) -> Vec<u8> {
    if jpeg_bytes.len() < 4 || jpeg_bytes[0] != 0xFF || jpeg_bytes[1] != 0xD8 {
        return jpeg_bytes.to_vec();
    }

    let date_str = date.format("%Y:%m:%d %H:%M:%S").to_string();
    let date_bytes = date_str.as_bytes();

    // 1. Check if there are already ASCII date patterns in the first 64KB
    let search_len = jpeg_bytes.len().min(65536);
    let re = Regex::new(r"\d{4}:\d{2}:\d{2} \d{2}:\d{2}:\d{2}").unwrap();
    let mut updated = jpeg_bytes.to_vec();
    let mut found = false;

    for mat in re.find_iter(&jpeg_bytes[..search_len]) {
        let start = mat.start();
        let end = mat.end();
        if end - start == 19 {
            updated[start..end].copy_from_slice(date_bytes);
            found = true;
        }
    }

    if found {
        return updated;
    }

    // 2. No existing date found: Build a minimal valid APP1 EXIF segment
    let app1_segment = build_minimal_app1_exif(&date_str);

    // Insert APP1 segment right after JPEG SOI marker (0xFF, 0xD8)
    let mut result = Vec::with_capacity(jpeg_bytes.len() + app1_segment.len());
    result.extend_from_slice(&jpeg_bytes[..2]); // 0xFF, 0xD8
    result.extend_from_slice(&app1_segment);
    result.extend_from_slice(&jpeg_bytes[2..]);
    result
}

/// Extracts all APP2 ICC_PROFILE segments from JPEG bytes.
pub fn extract_icc_profile_segments(bytes: &[u8]) -> Vec<Vec<u8>> {
    extract_app_segments(bytes, 0xE2, b"ICC_PROFILE\0")
}

/// Extracts the APP1 Exif segments from JPEG bytes.
pub fn extract_exif_segments(bytes: &[u8]) -> Vec<Vec<u8>> {
    extract_app_segments(bytes, 0xE1, b"Exif\0\0")
}

/// Extracts all APPn segments with the given marker whose payload starts with `signature`.
fn extract_app_segments(bytes: &[u8], app_marker: u8, signature: &[u8]) -> Vec<Vec<u8>> {
    let mut segments = Vec::new();
    if bytes.len() < 4 || bytes[0] != 0xFF || bytes[1] != 0xD8 {
        return segments;
    }
    let mut pos = 2;
    while pos + 4 <= bytes.len() {
        if bytes[pos] != 0xFF {
            break;
        }
        let marker = bytes[pos + 1];
        if marker == 0xD9 || marker == 0xDA {
            break;
        }
        let len = u16::from_be_bytes([bytes[pos + 2], bytes[pos + 3]]) as usize;
        let next_pos = pos + 2 + len;
        if next_pos > bytes.len() {
            break;
        }
        if marker == app_marker && len >= 2 + signature.len() {
            let payload = &bytes[pos + 4..next_pos];
            if payload.starts_with(signature) {
                segments.push(bytes[pos..next_pos].to_vec());
            }
        }
        pos = next_pos;
    }
    segments
}

/// Injects APP segments directly after the SOI marker (0xFF, 0xD8).
pub fn inject_app_segments(jpeg_bytes: &[u8], segments: &[Vec<u8>]) -> Vec<u8> {
    if segments.is_empty() || jpeg_bytes.len() < 2 || jpeg_bytes[0] != 0xFF || jpeg_bytes[1] != 0xD8 {
        return jpeg_bytes.to_vec();
    }
    let extra_len: usize = segments.iter().map(|s| s.len()).sum();
    let mut out = Vec::with_capacity(jpeg_bytes.len() + extra_len);
    out.extend_from_slice(&jpeg_bytes[..2]); // SOI
    for seg in segments {
        out.extend_from_slice(seg);
    }
    out.extend_from_slice(&jpeg_bytes[2..]);
    out
}

/// Builds a minimal, 100% compliant APP1 EXIF segment containing DateTime and DateTimeOriginal tags.
fn build_minimal_app1_exif(date_str: &str) -> Vec<u8> {
    let mut tiff = Vec::with_capacity(76);
    // TIFF Header (Little Endian "II")
    tiff.extend_from_slice(b"II\x2A\x00\x08\x00\x00\x00"); // 8 bytes, offset to IFD0 = 8

    // IFD0: 2 entries (DateTime + ExifIFDPointer)
    tiff.extend_from_slice(&2u16.to_le_bytes()); // Count: 2

    // Entry 0: DateTime (0x0132), ASCII (2), Count 20, Offset 56
    tiff.extend_from_slice(&0x0132u16.to_le_bytes());
    tiff.extend_from_slice(&2u16.to_le_bytes());
    tiff.extend_from_slice(&20u32.to_le_bytes());
    tiff.extend_from_slice(&56u32.to_le_bytes());

    // Entry 1: ExifIFDPointer (0x8769), LONG (4), Count 1, Offset 38
    tiff.extend_from_slice(&0x8769u16.to_le_bytes());
    tiff.extend_from_slice(&4u16.to_le_bytes());
    tiff.extend_from_slice(&1u32.to_le_bytes());
    tiff.extend_from_slice(&38u32.to_le_bytes());

    // Next IFD offset: 0
    tiff.extend_from_slice(&0u32.to_le_bytes());

    // ExifIFD (Offset 38): 1 entry (DateTimeOriginal)
    tiff.extend_from_slice(&1u16.to_le_bytes()); // Count: 1
    // Entry 0: DateTimeOriginal (0x9003), ASCII (2), Count 20, Offset 56
    tiff.extend_from_slice(&0x9003u16.to_le_bytes());
    tiff.extend_from_slice(&2u16.to_le_bytes());
    tiff.extend_from_slice(&20u32.to_le_bytes());
    tiff.extend_from_slice(&56u32.to_le_bytes());
    // Next IFD offset: 0
    tiff.extend_from_slice(&0u32.to_le_bytes());

    // Date string at Offset 56 (20 bytes: 19 chars + null byte)
    tiff.extend_from_slice(date_str.as_bytes());
    tiff.push(0x00);

    // APP1 Header: 0xFF, 0xE1, length (big endian: 2 + 6 + tiff.len()), b"Exif\0\0"
    let app1_len = (2 + 6 + tiff.len()) as u16;
    let mut segment = Vec::with_capacity(4 + 6 + tiff.len());
    segment.push(0xFF);
    segment.push(0xE1);
    segment.extend_from_slice(&app1_len.to_be_bytes());
    segment.extend_from_slice(b"Exif\0\0");
    segment.extend_from_slice(&tiff);

    segment
}

/// Downscales an image preserving aspect ratio according to ExportResizeMode
fn resize_image(img: DynamicImage, mode: &ExportResizeMode) -> DynamicImage {
    match mode {
        ExportResizeMode::Original => img,
        ExportResizeMode::LongEdge(max_edge) => {
            let (w, h) = img.dimensions();
            if w <= *max_edge && h <= *max_edge {
                img
            } else if w >= h {
                img.resize(*max_edge, u32::MAX, FilterType::Lanczos3)
            } else {
                img.resize(u32::MAX, *max_edge, FilterType::Lanczos3)
            }
        }
        ExportResizeMode::Custom { width, height } => {
            img.resize(*width, *height, FilterType::Lanczos3)
        }
    }
}

/// Builds the export filename for the photo at `index`; `collision > 0` appends a uniqueness suffix.
fn target_filename(options: &CollectionExportOptions, index: usize, stem: &str, collision: usize) -> String {
    let suffix = if collision > 0 { format!("_{}", collision) } else { String::new() };
    if options.is_sequential {
        let formatted_num = format!("{:0width$}", index + 1, width = options.digits);
        if options.preserve_original_name {
            format!("{}{}_{}{}.jpg", options.filename_prefix, formatted_num, stem, suffix)
        } else {
            format!("{}{}{}.jpg", options.filename_prefix, formatted_num, suffix)
        }
    } else {
        format!("{}{}{}.jpg", options.filename_prefix, stem, suffix)
    }
}

fn encode_jpeg(img: &DynamicImage, quality: u8) -> Result<Vec<u8>> {
    let mut encoded_buf = Vec::new();
    let mut encoder = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut encoded_buf, quality.clamp(1, 100));
    encoder.encode_image(img).context("Failed to encode JPEG")?;
    Ok(encoded_buf)
}

/// Moves a file, falling back to copy + delete across volumes.
fn move_file(from: &Path, to: &Path) -> Result<()> {
    if fs::rename(from, to).is_err() {
        fs::copy(from, to).context("Failed to copy rendered JPEG")?;
        let _ = fs::remove_file(from);
    }
    Ok(())
}

/// Shared, read-only state for all export workers.
struct ExportContext<'a> {
    options: &'a CollectionExportOptions,
    should_synthesize: bool,
    base_date: NaiveDateTime,
    /// RapidRAW binary and temporary folder when rendering with RapidRAW edits
    render: Option<(PathBuf, PathBuf)>,
}

/// Exports one photo from its embedded preview or original file.
fn export_from_source(src_path: &Path, target_path: &Path, current_date: NaiveDateTime, ctx: &ExportContext) -> Result<()> {
    let options = ctx.options;
    let ext = src_path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_lowercase();
    let is_jpeg = ext == "jpg" || ext == "jpeg";

    // Fast path: direct copy if original JPEG, no resizing, and no EXIF synthesis
    if is_jpeg
        && options.resize_mode == ExportResizeMode::Original
        && !ctx.should_synthesize
    {
        fs::copy(src_path, target_path).context("Failed to copy image file")?;
        return Ok(());
    }

    // Need processing (RAW conversion, resizing, or EXIF injection)
    let mut jpeg_bytes = if is_jpeg && options.resize_mode == ExportResizeMode::Original {
        fs::read(src_path).context("Failed to read JPEG")?
    } else {
        let raw_or_img_bytes = if is_jpeg || ["png", "webp", "tif", "tiff", "bmp"].contains(&ext.as_str()) {
            fs::read(src_path).context("Failed to read image file")?
        } else {
            crate::thumbnail::get_max_preview_jpeg(src_path)
                .or_else(|_| fs::read(src_path))
                .context("Failed to obtain image data for export")?
        };

        let dynamic_img = image::load_from_memory(&raw_or_img_bytes)
            .context("Failed to decode image")?;

        // Apply effective orientation (sidecar rotation or EXIF orientation)
        let eff_orient = crate::thumbnail::get_effective_orientation(src_path);
        let deg = crate::thumbnail::orientation_to_degrees(eff_orient.unwrap_or(1));
        let oriented_img = crate::thumbnail::rotate_by_degrees(dynamic_img, deg);

        let processed_img = resize_image(oriented_img, &options.resize_mode);
        let encoded_buf = encode_jpeg(&processed_img, options.jpeg_quality)?;

        // Preserve original ICC profile (e.g. Display P3) if present in source
        let icc_segments = extract_icc_profile_segments(&raw_or_img_bytes);
        inject_app_segments(&encoded_buf, &icc_segments)
    };

    if ctx.should_synthesize {
        jpeg_bytes = inject_or_update_exif_date(&jpeg_bytes, current_date);
    }

    fs::write(target_path, jpeg_bytes).context("Failed to write exported JPEG")?;
    Ok(())
}

/// Exports one photo rendered by RapidRAW's headless export with the edits from its sidecar.
fn export_rendered(
    src_path: &Path,
    target_path: &Path,
    index: usize,
    current_date: NaiveDateTime,
    (binary, temp_dir): (&Path, &Path),
    ctx: &ExportContext,
) -> Result<()> {
    let options = ctx.options;
    let needs_resize = options.resize_mode != ExportResizeMode::Original;
    let temp_path = temp_dir.join(format!("{}.jpg", index));
    // Render at maximum quality if the result is re-encoded after resizing anyway
    let render_quality = if needs_resize { 100 } else { options.jpeg_quality };
    crate::rapidraw_cli::render_with_rapidraw(
        binary,
        src_path,
        &temp_path,
        render_quality,
        options.keep_metadata,
    )?;

    let result = (|| {
        if !needs_resize && !ctx.should_synthesize {
            // Already the final JPEG: avoid a second lossy encode
            return move_file(&temp_path, target_path);
        }
        let mut jpeg_bytes = fs::read(&temp_path).context("Failed to read rendered JPEG")?;
        if needs_resize {
            // RapidRAW bakes the orientation into the pixels, so no rotation is needed here
            let img = image::load_from_memory(&jpeg_bytes).context("Failed to decode rendered JPEG")?;
            let encoded_buf = encode_jpeg(&resize_image(img, &options.resize_mode), options.jpeg_quality)?;
            let mut segments = Vec::new();
            if options.keep_metadata {
                segments.extend(extract_exif_segments(&jpeg_bytes));
            }
            segments.extend(extract_icc_profile_segments(&jpeg_bytes));
            jpeg_bytes = inject_app_segments(&encoded_buf, &segments);
        }
        if ctx.should_synthesize {
            jpeg_bytes = inject_or_update_exif_date(&jpeg_bytes, current_date);
        }
        fs::write(target_path, jpeg_bytes).context("Failed to write exported JPEG")
    })();
    let _ = fs::remove_file(&temp_path);
    result
}

/// Runs the export for a collection of image paths.
/// Produces genuine file copies only with sequential naming, optional resizing, and optional synthetic linear EXIF timestamps.
/// With `apply_rapidraw_edits`, each photo is rendered by RapidRAW, one at a time.
/// A failing photo does not abort the batch; failures are counted in the returned summary.
/// Only a RapidRAW GPU failure stops the export, since all following photos would fail too.
pub fn run_collection_export<F>(
    image_paths: &[String],
    options: &CollectionExportOptions,
    is_cancelled: Arc<AtomicBool>,
    mut on_progress: F,
) -> Result<ExportSummary>
where
    F: FnMut(ExportProgress),
{
    let dest_dir = Path::new(&options.destination_dir);
    if !dest_dir.exists() {
        fs::create_dir_all(dest_dir).context("Failed to create export destination directory")?;
    }

    let render = if options.apply_rapidraw_edits {
        let binary = options
            .rapidraw_binary
            .clone()
            .context("RapidRAW was not found, cannot apply RapidRAW edits")?;
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos();
        let temp_dir = std::env::temp_dir().join(format!("rapidready-export-{}-{}", std::process::id(), nanos));
        fs::create_dir_all(&temp_dir).context("Failed to create temporary export directory")?;
        Some((binary, temp_dir))
    } else {
        None
    };

    let total = image_paths.len();
    let should_synthesize = options.is_sequential && options.synthesize_exif_dates;

    let base_date = if should_synthesize && !image_paths.is_empty() {
        // Resolve base date from first valid image or use current time
        let first_path = Path::new(&image_paths[0]);
        crate::date_resolver::get_fast_creation_date(first_path, None)
            .unwrap_or_else(|| chrono::Local::now().naive_local())
    } else {
        chrono::Local::now().naive_local()
    };

    // Resolve all target filenames up front and in order
    // Collision protection: ensure unique target filename if file already exists
    let mut reserved = HashSet::new();
    let mut jobs: Vec<(usize, &Path, PathBuf)> = Vec::new();
    for (index, path_str) in image_paths.iter().enumerate() {
        let src_path = Path::new(path_str);
        if !src_path.exists() {
            continue;
        }

        // Skip video files cleanly so photo export never tries to read gigabytes into RAM
        let src_ext_lower = src_path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_ascii_lowercase())
            .unwrap_or_default();
        if matches!(
            src_ext_lower.as_str(),
            "mp4" | "mov" | "m4v" | "avi" | "mkv" | "mts" | "m2ts" | "wmv" | "webm" | "flv"
        ) {
            continue;
        }

        let stem = src_path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("image");
        let mut collision_seq = 0;
        let target_path = loop {
            let candidate = dest_dir.join(target_filename(options, index, stem, collision_seq));
            if !candidate.exists() && reserved.insert(candidate.to_string_lossy().to_lowercase()) {
                break candidate;
            }
            collision_seq += 1;
        };
        jobs.push((index, src_path, target_path));
    }

    let ctx = ExportContext {
        options,
        should_synthesize,
        base_date,
        render,
    };
    let mut summary = ExportSummary::default();

    // Photos are exported strictly one after another. RapidRAW must never run twice at the same
    // time: a second process sees the first one's GPU init crash flag and permanently switches
    // RapidRAW to its OpenGL fallback backend, which can render black images.
    for (index, src_path, target_path) in &jobs {
        // A cancel only stops new photos; a running RapidRAW render is left to finish, since
        // killing it during GPU init can leave its crash flag behind as well
        if is_cancelled.load(Ordering::Relaxed) {
            break;
        }
        // Synthetic timestamp for this index: base + index * 10 seconds
        let current_date = ctx.base_date + Duration::seconds((*index as i64) * 10);
        let result = match &ctx.render {
            // The name was free when the export started; never overwrite a file added since then
            _ if target_path.exists() => {
                summary.failed += 1;
                summary
                    .first_error
                    .get_or_insert_with(|| format!("{}: file already exists", target_path.display()));
                continue;
            }
            Some((binary, temp_dir)) => export_rendered(
                src_path,
                target_path,
                *index,
                current_date,
                (binary.as_path(), temp_dir.as_path()),
                &ctx,
            ),
            None => export_from_source(src_path, target_path, current_date, &ctx),
        };
        match result {
            Ok(()) => summary.exported += 1,
            Err(e) => {
                // The target did not exist before, so anything there now is an incomplete copy
                let _ = fs::remove_file(target_path);
                summary.failed += 1;
                summary
                    .first_error
                    .get_or_insert_with(|| format!("{}: {:#}", src_path.display(), e));
                if e.downcast_ref::<crate::rapidraw_cli::RapidRawGpuFailure>().is_some() {
                    // Every following photo would fail the same way
                    summary.gpu_failure = true;
                    break;
                }
            }
        }
        on_progress(ExportProgress {
            current: summary.exported + summary.failed,
            total,
            filename: target_path
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or_default()
                .to_string(),
        });
    }

    if let Some((_, temp_dir)) = &ctx.render {
        let _ = fs::remove_dir_all(temp_dir);
    }

    Ok(summary)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufReader, Cursor};
    use image::ImageFormat;

    #[test]
    fn test_exif_injection_and_parsing() {
        // Create minimal 1x1 black JPEG
        let img = DynamicImage::new_rgb8(1, 1);
        let mut jpeg_bytes = Vec::new();
        img.write_to(&mut Cursor::new(&mut jpeg_bytes), ImageFormat::Jpeg).unwrap();

        let date = NaiveDateTime::parse_from_str("2026-09-20 16:45:30", "%Y-%m-%d %H:%M:%S").unwrap();
        let updated = inject_or_update_exif_date(&jpeg_bytes, date);

        // Verify with kamadak-exif
        let mut reader = BufReader::new(Cursor::new(&updated));
        let exifreader = exif::Reader::new();
        let exif = exifreader.read_from_container(&mut reader).expect("Must read EXIF container");

        let original = exif.get_field(exif::Tag::DateTimeOriginal, exif::In::PRIMARY)
            .expect("Must have DateTimeOriginal");
        assert_eq!(original.display_value().to_string(), "2026-09-20 16:45:30");
    }

    #[test]
    fn test_sequential_and_standard_export() {
        let temp_dir = std::env::temp_dir().join(format!("rr_export_test_{}", std::process::id()));
        let src_dir = temp_dir.join("src");
        let dest_dir = temp_dir.join("dest");
        let _ = fs::create_dir_all(&src_dir);
        let _ = fs::create_dir_all(&dest_dir);

        // Create 2 test jpeg files
        let img = DynamicImage::new_rgb8(10, 10);
        let img1_path = src_dir.join("photo_a.jpg");
        let img2_path = src_dir.join("photo_b.jpg");
        img.save_with_format(&img1_path, ImageFormat::Jpeg).unwrap();
        img.save_with_format(&img2_path, ImageFormat::Jpeg).unwrap();

        let image_paths = vec![
            img1_path.to_str().unwrap().to_string(),
            img2_path.to_str().unwrap().to_string(),
        ];

        // 1. Sequential export
        let seq_opts = CollectionExportOptions {
            album_id: "test".into(),
            destination_dir: dest_dir.to_str().unwrap().into(),
            filename_prefix: "Book_".into(),
            digits: 3,
            preserve_original_name: true,
            resize_mode: ExportResizeMode::Original,
            jpeg_quality: 90,
            synthesize_exif_dates: true,
            is_sequential: true,
            apply_rapidraw_edits: false,
            keep_metadata: false,
            rapidraw_binary: None,
        };

        let count = run_collection_export(
            &image_paths,
            &seq_opts,
            Arc::new(AtomicBool::new(false)),
            |_| {},
        ).unwrap().exported;

        assert_eq!(count, 2);
        assert!(dest_dir.join("Book_001_photo_a.jpg").exists());
        assert!(dest_dir.join("Book_002_photo_b.jpg").exists());

        // 2. Standard export (non-sequential, no prefix) into a new subfolder
        let dest_std = temp_dir.join("dest_std");
        let std_opts = CollectionExportOptions {
            album_id: "test".into(),
            destination_dir: dest_std.to_str().unwrap().into(),
            filename_prefix: "".into(),
            digits: 3,
            preserve_original_name: false,
            resize_mode: ExportResizeMode::Original,
            jpeg_quality: 90,
            synthesize_exif_dates: false,
            is_sequential: false,
            apply_rapidraw_edits: false,
            keep_metadata: false,
            rapidraw_binary: None,
        };

        let count_std = run_collection_export(
            &image_paths,
            &std_opts,
            Arc::new(AtomicBool::new(false)),
            |_| {},
        ).unwrap().exported;

        assert_eq!(count_std, 2);
        assert!(dest_std.join("photo_a.jpg").exists());
        assert!(dest_std.join("photo_b.jpg").exists());

        let _ = fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn test_rapidraw_failures_do_not_abort_batch() {
        let temp_dir = std::env::temp_dir().join(format!("rr_render_fail_test_{}", std::process::id()));
        let src_dir = temp_dir.join("src");
        let _ = fs::create_dir_all(&src_dir);

        let img = DynamicImage::new_rgb8(10, 10);
        let mut image_paths = Vec::new();
        for name in ["photo_a.jpg", "photo_b.jpg"] {
            let path = src_dir.join(name);
            img.save_with_format(&path, ImageFormat::Jpeg).unwrap();
            image_paths.push(path.to_str().unwrap().to_string());
        }

        let opts = CollectionExportOptions {
            album_id: "test".into(),
            destination_dir: temp_dir.join("dest").to_str().unwrap().into(),
            filename_prefix: "".into(),
            digits: 3,
            preserve_original_name: false,
            resize_mode: ExportResizeMode::Original,
            jpeg_quality: 90,
            synthesize_exif_dates: false,
            is_sequential: false,
            apply_rapidraw_edits: true,
            keep_metadata: true,
            rapidraw_binary: Some(temp_dir.join("missing-rapidraw-binary")),
        };

        let mut progress_calls = 0;
        let summary = run_collection_export(
            &image_paths,
            &opts,
            Arc::new(AtomicBool::new(false)),
            |_| progress_calls += 1,
        ).unwrap();

        assert_eq!(summary.exported, 0);
        assert_eq!(summary.failed, 2);
        assert_eq!(progress_calls, 2);
        assert!(summary.first_error.unwrap().contains("Failed to start RapidRAW"));

        let _ = fs::remove_dir_all(&temp_dir);
    }

    /// Writes a script that stands in for RapidRAW: `{src}` and `{out}` are the source and output arguments.
    fn fake_rapidraw(dir: &Path, name: &str, windows: &str, unix: &str) -> PathBuf {
        if cfg!(windows) {
            let path = dir.join(format!("{}.cmd", name));
            let body = windows.replace("{src}", "\"%~2\"").replace("{out}", "\"%~4\"");
            fs::write(&path, format!("@echo off\r\n{}\r\n", body.replace('\n', "\r\n"))).unwrap();
            return path;
        }
        let path = dir.join(name);
        let body = unix.replace("{src}", "\"$2\"").replace("{out}", "\"$4\"");
        fs::write(&path, format!("#!/bin/sh\n{}\n", body)).unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&path, fs::Permissions::from_mode(0o755)).unwrap();
        }
        path
    }

    #[test]
    fn test_rendered_export_with_fake_rapidraw() {
        let root = std::env::temp_dir().join(format!("rr_fake_render_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let mut sources = Vec::new();
        // The same file name in two folders must not overwrite each other
        for folder in ["one", "two"] {
            let dir = root.join(folder);
            fs::create_dir_all(&dir).unwrap();
            let path = dir.join("photo.jpg");
            image::RgbImage::from_pixel(40, 20, image::Rgb([90, 120, 150])).save(&path).unwrap();
            sources.push(path.to_str().unwrap().to_string());
        }
        let black = root.join("black.jpg");
        DynamicImage::new_rgb8(40, 20).save(&black).unwrap();
        let black = black.to_str().unwrap().to_string();

        let run = |binary: PathBuf, dest: &str, sources: &[String], resize_mode: ExportResizeMode| {
            let dest = root.join(dest);
            let opts = CollectionExportOptions {
                album_id: String::new(),
                destination_dir: dest.to_str().unwrap().into(),
                filename_prefix: String::new(),
                digits: 3,
                preserve_original_name: true,
                resize_mode,
                jpeg_quality: 90,
                synthesize_exif_dates: false,
                is_sequential: false,
                apply_rapidraw_edits: true,
                keep_metadata: true,
                rapidraw_binary: Some(binary),
            };
            let summary =
                run_collection_export(sources, &opts, Arc::new(AtomicBool::new(false)), |_| {}).unwrap();
            let mut files: Vec<String> = fs::read_dir(&dest)
                .unwrap()
                .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
                .collect();
            files.sort();
            (summary, files)
        };

        // Success, with and without re-encoding
        let copy = fake_rapidraw(&root, "copy", "copy /y {src} {out} >nul", "cp {src} {out}");
        let (summary, files) = run(copy.clone(), "ok", &sources, ExportResizeMode::Original);
        assert_eq!((summary.exported, summary.failed), (2, 0), "{:?}", summary.first_error);
        assert_eq!(files, ["photo.jpg", "photo_1.jpg"]);
        let (summary, _) = run(copy.clone(), "small", &sources, ExportResizeMode::LongEdge(20));
        assert_eq!(summary.exported, 2);
        assert_eq!(image::open(root.join("small/photo.jpg")).unwrap().dimensions(), (20, 10));

        // A failed render leaves nothing behind and does not stop the others
        let fail = fake_rapidraw(
            &root,
            "fail",
            "copy /y {src} {out} >nul\necho Headless export failed: test 1>&2\nexit /b 1",
            "cp {src} {out}\necho 'Headless export failed: test' >&2\nexit 1",
        );
        let (summary, files) = run(fail, "fail", &sources, ExportResizeMode::Original);
        assert_eq!((summary.exported, summary.failed, summary.gpu_failure), (0, 2, false));
        assert!(summary.first_error.unwrap().contains("Headless export failed: test"));
        assert!(files.is_empty());

        // A black render with exit code 0 and a clean log stops the export
        let blacken = fake_rapidraw(
            &root,
            "blacken",
            &format!("copy /y \"{}\" {{out}} >nul", black),
            &format!("cp '{}' {{out}}", black),
        );
        let (summary, files) = run(blacken.clone(), "black", &sources, ExportResizeMode::Original);
        assert_eq!((summary.exported, summary.failed, summary.gpu_failure), (0, 1, true));
        assert!(files.is_empty());
        // ... unless the photo itself is black
        let (summary, _) = run(blacken, "dark", &[black.clone()], ExportResizeMode::Original);
        assert_eq!((summary.exported, summary.gpu_failure), (1, false));

        // The GPU failure line is found even when the log is not valid UTF-8
        fs::write(root.join("log.txt"), b"driver \xE9\xFF\nwgpu error: pipeline is invalid\n").unwrap();
        let log = root.join("log.txt").to_str().unwrap().to_string();
        let gpu = fake_rapidraw(
            &root,
            "gpu",
            &format!("copy /y {{src}} {{out}} >nul\ntype \"{}\" 1>&2", log),
            &format!("cp {{src}} {{out}}\ncat '{}' >&2", log),
        );
        let (summary, files) = run(gpu, "gpu", &sources, ExportResizeMode::Original);
        assert_eq!((summary.exported, summary.failed, summary.gpu_failure), (0, 1, true));
        assert!(files.is_empty());

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn test_failed_export_leaves_no_partial_file_and_cancel_stops() {
        let root = std::env::temp_dir().join(format!("rr_export_partial_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        let broken = root.join("broken.png");
        fs::write(&broken, b"not an image").unwrap();
        let good = root.join("good.jpg");
        DynamicImage::new_rgb8(10, 10).save(&good).unwrap();
        let dest = root.join("dest");
        let opts = CollectionExportOptions {
            album_id: String::new(),
            destination_dir: dest.to_str().unwrap().into(),
            filename_prefix: String::new(),
            digits: 3,
            preserve_original_name: true,
            resize_mode: ExportResizeMode::Original,
            jpeg_quality: 90,
            synthesize_exif_dates: false,
            is_sequential: false,
            apply_rapidraw_edits: false,
            keep_metadata: false,
            rapidraw_binary: None,
        };
        let paths = [broken.to_str().unwrap().to_string(), good.to_str().unwrap().to_string()];

        let summary =
            run_collection_export(&paths, &opts, Arc::new(AtomicBool::new(false)), |_| {}).unwrap();
        assert_eq!((summary.exported, summary.failed), (1, 1));
        assert!(!dest.join("broken.jpg").exists());
        assert!(dest.join("good.jpg").exists());

        // Cancel after the first photo: the second one is not started
        let cancelled = Arc::new(AtomicBool::new(false));
        let flag = Arc::clone(&cancelled);
        let paths = [paths[1].clone(), paths[1].clone()];
        let summary =
            run_collection_export(&paths, &opts, cancelled, |_| flag.store(true, Ordering::Relaxed)).unwrap();
        assert_eq!((summary.exported, summary.failed), (1, 0));
        assert!(dest.join("good_1.jpg").exists());
        assert!(!dest.join("good_2.jpg").exists());

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn test_export_pixel_jpeg_fix() {
        let manifest_dir = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"));
        let workspace_root = manifest_dir.parent().unwrap().parent().unwrap().parent().unwrap().parent().unwrap();
        let pixel_path1 = workspace_root.join("testdata/JPG-Problem/original/PXL_20260314_095652377.jpg");
        let pixel_path2 = workspace_root.join("testdata/JPG-Problem/original/PXL_20260314_100314694.jpg");
        if !pixel_path1.exists() || !pixel_path2.exists() {
            return;
        }

        let temp_dir = std::env::temp_dir().join(format!("rr_pixel_test_{}", std::process::id()));
        let _ = fs::create_dir_all(&temp_dir);

        let opts = CollectionExportOptions {
            album_id: "pixel_test".into(),
            destination_dir: temp_dir.to_str().unwrap().into(),
            filename_prefix: "Test_".into(),
            digits: 3,
            preserve_original_name: false,
            resize_mode: ExportResizeMode::LongEdge(2048),
            jpeg_quality: 90,
            synthesize_exif_dates: true,
            is_sequential: true,
            apply_rapidraw_edits: false,
            keep_metadata: false,
            rapidraw_binary: None,
        };

        let count = run_collection_export(
            &[
                pixel_path1.to_str().unwrap().to_string(),
                pixel_path2.to_str().unwrap().to_string(),
            ],
            &opts,
            Arc::new(AtomicBool::new(false)),
            |_| {},
        ).unwrap().exported;

        assert_eq!(count, 2);

        // File 1 (Landscape: original 4080x3072 -> resized to 2048x1542)
        let exported_file1 = temp_dir.join("Test_001.jpg");
        assert!(exported_file1.exists());
        let bytes1 = fs::read(&exported_file1).unwrap();
        let dyn_img1 = image::load_from_memory(&bytes1).unwrap();
        assert_eq!(dyn_img1.width(), 2048, "Landscape width must be 2048");
        assert_eq!(dyn_img1.height(), 1542, "Landscape height must be 1542");

        // Verify ICC profile was preserved
        let icc1 = extract_icc_profile_segments(&bytes1);
        assert!(!icc1.is_empty(), "Must preserve Display P3 ICC profile");

        // File 2 (Portrait: original 3072x4080 -> resized to 1542x2048)
        let exported_file2 = temp_dir.join("Test_002.jpg");
        assert!(exported_file2.exists());
        let bytes2 = fs::read(&exported_file2).unwrap();
        let dyn_img2 = image::load_from_memory(&bytes2).unwrap();
        assert_eq!(dyn_img2.width(), 1542, "Portrait width must be 1542");
        assert_eq!(dyn_img2.height(), 2048, "Portrait height must be 2048");

        let icc2 = extract_icc_profile_segments(&bytes2);
        assert!(!icc2.is_empty(), "Must preserve Display P3 ICC profile");

        let _ = fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn test_collection_export_options_deserializes_without_album_id() {
        let json = r#"{
            "destinationDir": "/tmp/out",
            "filenamePrefix": "",
            "digits": 3,
            "preserveOriginalName": true,
            "resizeMode": { "mode": "original" },
            "jpegQuality": 92,
            "synthesizeExifDates": false,
            "isSequential": false
        }"#;
        let opts: CollectionExportOptions = serde_json::from_str(json).expect("deserialize");
        assert_eq!(opts.album_id, "");
        assert_eq!(opts.destination_dir, "/tmp/out");
        assert_eq!(opts.resize_mode, ExportResizeMode::Original);
        assert!(!opts.is_sequential);
    }

    #[test]
    fn test_export_skips_video_files() {
        let temp_dir = std::env::temp_dir().join("rapidready_test_export_skip_video");
        let _ = fs::remove_dir_all(&temp_dir);
        let src_dir = temp_dir.join("src");
        let out_dir = temp_dir.join("out");
        fs::create_dir_all(&src_dir).unwrap();
        fs::create_dir_all(&out_dir).unwrap();

        let video_path = src_dir.join("CLIP0001.MP4");
        fs::write(&video_path, b"not a jpeg video payload").unwrap();

        let jpg_path = src_dir.join("PHOTO001.JPG");
        let img = DynamicImage::new_rgb8(64, 48);
        img.save(&jpg_path).unwrap();

        let opts = CollectionExportOptions {
            album_id: String::new(),
            destination_dir: out_dir.to_string_lossy().into_owned(),
            filename_prefix: String::new(),
            digits: 3,
            preserve_original_name: true,
            resize_mode: ExportResizeMode::Original,
            jpeg_quality: 90,
            synthesize_exif_dates: false,
            is_sequential: false,
            apply_rapidraw_edits: false,
            keep_metadata: false,
            rapidraw_binary: None,
        };

        let count = run_collection_export(
            &[
                video_path.to_string_lossy().into_owned(),
                jpg_path.to_string_lossy().into_owned(),
            ],
            &opts,
            Arc::new(AtomicBool::new(false)),
            |_| {},
        )
        .unwrap()
        .exported;

        assert_eq!(count, 1, "video must be skipped while JPEG is exported");
        assert!(out_dir.join("PHOTO001.jpg").exists());
        assert!(!out_dir.join("CLIP0001.jpg").exists());

        let _ = fs::remove_dir_all(&temp_dir);
    }
}

