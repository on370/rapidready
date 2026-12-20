use std::collections::{HashSet, VecDeque};
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;
use std::sync::LazyLock;

use regex::Regex;
use serde::{Deserialize, Serialize};

use crate::metadata_resolver::cr3_exif;

/// Initial TIFF header read size (512 KB) to avoid full-file reads over SMB/NAS.
const INITIAL_TIFF_READ_BYTES: usize = 512 * 1024;
/// Maximum fallback TIFF read size (2 MB) if ExifIFD/MakerNote lies slightly past 512 KB.
const MAX_TIFF_READ_BYTES: usize = 2 * 1024 * 1024;
/// Maximum JPEG header scan bytes before stopping (4 MB).
const MAX_JPEG_SCAN_BYTES: u64 = 4 * 1024 * 1024;
/// Maximum TIFF IFD hops to prevent infinite loops on malformed files.
const MAX_IFD_HOPS: usize = 16;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AfBoxKind {
    Active,
    Selected,
    Face,
    Eye,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct AfBox {
    /// Normalized X center (0.0..=1.0) in the UNROTATED sensor image (EXIF Orientation = 1).
    pub cx: f64,
    /// Normalized Y center (0.0..=1.0) in the UNROTATED sensor image (EXIF Orientation = 1).
    pub cy: f64,
    /// Normalized width (0.0..=1.0) in the unrotated sensor image (0.0 if point-only).
    pub width: f64,
    /// Normalized height (0.0..=1.0) in the unrotated sensor image (0.0 if point-only).
    pub height: f64,
    pub kind: AfBoxKind,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AfOverlayData {
    pub boxes: Vec<AfBox>,
    /// EXIF Orientation from file (1..=8, default 1).
    pub file_orientation: u32,
    /// Unrotated sensor aspect ratio (width / height), e.g. ~1.5 for 3:2.
    pub sensor_aspect: Option<f64>,
    /// True if the camera explicitly reports Manual Focus (MF).
    pub is_manual_focus: bool,
    /// Source identifier: Some("sony" | "canon" | "nikon" | "fujifilm" | "olympus" | "panasonic" | "ricoh_pentax" | "xmp_mwg") or None.
    pub source: Option<String>,
}

impl Default for AfOverlayData {
    fn default() -> Self {
        Self {
            boxes: Vec::new(),
            file_orientation: 1,
            sensor_aspect: None,
            is_manual_focus: false,
            source: None,
        }
    }
}

/// Transforms an AF box from unrotated sensor space (EXIF Orientation = 1)
/// into the displayed image space for EXIF Orientation `1..=8`.
pub fn project_af_box_to_orientation(b: &AfBox, orientation: u32) -> AfBox {
    let (cx, cy, width, height) = match orientation {
        2 => (1.0 - b.cx, b.cy, b.width, b.height),
        3 => (1.0 - b.cx, 1.0 - b.cy, b.width, b.height),
        4 => (b.cx, 1.0 - b.cy, b.width, b.height),
        5 => (b.cy, b.cx, b.height, b.width),
        6 => (1.0 - b.cy, b.cx, b.height, b.width),
        7 => (1.0 - b.cy, 1.0 - b.cx, b.height, b.width),
        8 => (b.cy, 1.0 - b.cx, b.height, b.width),
        _ => (b.cx, b.cy, b.width, b.height),
    };
    AfBox {
        cx,
        cy,
        width,
        height,
        kind: b.kind,
    }
}

/// On-demand, read-only AF focus point extraction for a single file on disk.
pub fn read_af_points(path: &Path) -> AfOverlayData {
    let mut out = match File::open(path) {
        Ok(mut f) => read_af_points_from_reader_inner(&mut f, Some(path)),
        Err(_) => AfOverlayData::default(),
    };
    if out.file_orientation == 0 || out.file_orientation > 8 {
        out.file_orientation = 1;
    }
    out
}

/// Reader-based entry point for AF focus point extraction (testable in-memory).
pub fn read_af_points_from_reader<R: Read + Seek>(reader: &mut R) -> AfOverlayData {
    let mut out = read_af_points_from_reader_inner(reader, None);
    if out.file_orientation == 0 || out.file_orientation > 8 {
        out.file_orientation = 1;
    }
    out
}

fn read_af_points_from_reader_inner<R: Read + Seek>(
    reader: &mut R,
    disk_path: Option<&Path>,
) -> AfOverlayData {
    let mut out = AfOverlayData::default();

    let file_len = match reader.seek(SeekFrom::End(0)) {
        Ok(len) if len >= 12 => len,
        _ => return out,
    };
    if reader.seek(SeekFrom::Start(0)).is_err() {
        return out;
    }

    let mut magic16 = [0u8; 16];
    let n = match read_up_to(reader, &mut magic16) {
        Ok(n) if n >= 4 => n,
        _ => return out,
    };

    // 1. Canon CR3 ISOBMFF (ftypcrx )
    if n >= 16 && cr3_exif::is_cr3_magic(&magic16) {
        let (cmt1, cmt3) = cr3_exif::read_cr3_cmt1_cmt3(reader);
        if let Some(ref c1) = cmt1 {
            let meta = parse_tiff_header_meta(c1);
            if (1..=8).contains(&meta.orientation) {
                out.file_orientation = meta.orientation;
            }
            if meta.sensor_aspect.is_some() {
                out.sensor_aspect = meta.sensor_aspect;
            }
        }
        if let Some(ref c3) = cmt3 {
            parse_canon_cmt3_buffer(c3, &mut out);
        }
    }
    // 2. JPEG (FF D8)
    else if magic16[0] == 0xFF && magic16[1] == 0xD8 {
        if let Some(exif_tiff) = extract_jpeg_exif_tiff(reader, 0, file_len) {
            parse_tiff_buffer_for_af(&exif_tiff, &mut out);
        }
    }
    // 3. Fujifilm RAF ("FUJIFILMCCD-RAW ")
    else if n >= 16 && &magic16[..16] == b"FUJIFILMCCD-RAW " {
        if file_len >= 88 && reader.seek(SeekFrom::Start(84)).is_ok() {
            let mut off_buf = [0u8; 4];
            if reader.read_exact(&mut off_buf).is_ok() {
                let jpeg_off = u32::from_be_bytes(off_buf) as u64;
                if jpeg_off < file_len {
                    if let Some(exif_tiff) = extract_jpeg_exif_tiff(reader, jpeg_off, file_len) {
                        parse_tiff_buffer_for_af(&exif_tiff, &mut out);
                    }
                }
            }
        }
    }
    // 4. TIFF / DNG / RAW (ARW, CR2, NEF, RW2, ORF, PEF)
    else if is_tiff_magic(&magic16[0..4]) {
        if let Some(tiff_buf) = read_bounded_tiff_prefix(reader, file_len) {
            let rw2_jpg_off = parse_tiff_buffer_for_af(&tiff_buf, &mut out);
            if out.boxes.is_empty() && !out.is_manual_focus {
                if let Some(jpg_off) = rw2_jpg_off {
                    if jpg_off < file_len {
                        if let Some(exif_tiff) = extract_jpeg_exif_tiff(reader, jpg_off, file_len) {
                            parse_tiff_buffer_for_af(&exif_tiff, &mut out);
                        }
                    }
                }
            }
        }
    }

    // 5. Universal Fallback: XMP mwg-rs:Regions (only if no AF boxes found & not Manual Focus)
    if out.boxes.is_empty() && !out.is_manual_focus {
        let xmp_xml = disk_path
            .and_then(crate::culling::find_existing_xmp_path)
            .and_then(|p| std::fs::read_to_string(p).ok())
            .or_else(|| crate::embedded_xmp::extract_embedded_xmp_from_reader(reader));

        if let Some(xml) = xmp_xml {
            let mwg_boxes = parse_mwg_regions(&xml);
            if !mwg_boxes.is_empty() {
                out.boxes = mwg_boxes;
                out.source = Some("xmp_mwg".to_string());
            }
        }
    }

    out
}

fn read_up_to<R: Read>(reader: &mut R, buf: &mut [u8]) -> std::io::Result<usize> {
    let mut total = 0;
    while total < buf.len() {
        match reader.read(&mut buf[total..]) {
            Ok(0) => break,
            Ok(k) => total += k,
            Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(e) => return Err(e),
        }
    }
    Ok(total)
}

fn is_tiff_magic(magic: &[u8]) -> bool {
    matches!(
        magic,
        [b'I', b'I', 0x2A, 0x00]
            | [b'M', b'M', 0x00, 0x2A]
            | [b'I', b'I', 0x55, 0x00]
            | [b'I', b'I', b'R', b'O']
            | [b'I', b'I', b'R', b'S']
    )
}

/// Reads up to 512 KB of a TIFF-based file; if ExifIFD or MakerNote extends beyond 512 KB
/// but within 2 MB, performs a single bounded follow-up read up to the required end (<= 2 MB).
fn read_bounded_tiff_prefix<R: Read + Seek>(reader: &mut R, file_len: u64) -> Option<Vec<u8>> {
    let initial_len = (file_len as usize).min(INITIAL_TIFF_READ_BYTES);
    reader.seek(SeekFrom::Start(0)).ok()?;
    let mut buf = vec![0u8; initial_len];
    let n = read_up_to(reader, &mut buf).ok()?;
    buf.truncate(n);

    if buf.len() < 8 {
        return None;
    }

    let needed_end = estimate_needed_tiff_end(&buf);
    if needed_end > buf.len() && needed_end <= MAX_TIFF_READ_BYTES {
        let target_len = needed_end.min(file_len as usize).min(MAX_TIFF_READ_BYTES);
        if target_len > buf.len() {
            let old_len = buf.len();
            buf.resize(target_len, 0);
            if reader.seek(SeekFrom::Start(old_len as u64)).is_ok() {
                if let Ok(extra) = read_up_to(reader, &mut buf[old_len..]) {
                    buf.truncate(old_len + extra);
                } else {
                    buf.truncate(old_len);
                }
            } else {
                buf.truncate(old_len);
            }
        }
    }

    Some(buf)
}

fn estimate_needed_tiff_end(buf: &[u8]) -> usize {
    let Some(le) = tiff_endianness(buf) else {
        return buf.len();
    };
    let Some(ifd0_off) = read_u32_at(buf, 4, le).map(|v| v as usize) else {
        return buf.len();
    };

    let mut max_end = buf.len();
    if let Some(entries) = read_ifd_entries(buf, ifd0_off, le) {
        for e in &entries {
            if e.tag == 0x8769 {
                if let Some(exif_off) = e.scalar_u32(le).map(|v| v as usize) {
                    // Ensure at least ExifIFD table is covered
                    max_end = max_end.max(exif_off.saturating_add(4096));
                    if let Some(exif_entries) = read_ifd_entries(buf, exif_off, le) {
                        for ee in &exif_entries {
                            if ee.tag == 0x927C {
                                if let Some((mk_off, mk_len)) = ee.byte_slice_bounds(le) {
                                    if let Some(end) = mk_off.checked_add(mk_len) {
                                        max_end = max_end.max(end);
                                    }
                                }
                            }
                        }
                    }
                }
            } else if e.tag == 0xC634 {
                if let Some((dng_off, dng_len)) = e.byte_slice_bounds(le) {
                    if let Some(end) = dng_off.checked_add(dng_len) {
                        max_end = max_end.max(end);
                    }
                }
            }
        }
    }
    max_end
}

// ---------------------------------------------------------------------------
// JPEG APP1 Exif\0\0 Extractor
// ---------------------------------------------------------------------------
fn extract_jpeg_exif_tiff<R: Read + Seek>(
    reader: &mut R,
    jpeg_start: u64,
    file_len: u64,
) -> Option<Vec<u8>> {
    reader.seek(SeekFrom::Start(jpeg_start)).ok()?;
    let mut soi = [0u8; 2];
    reader.read_exact(&mut soi).ok()?;
    if soi != [0xFF, 0xD8] {
        return None;
    }

    let scan_limit = jpeg_start
        .saturating_add(MAX_JPEG_SCAN_BYTES)
        .min(file_len);

    loop {
        let pos = reader.stream_position().ok()?;
        if pos >= scan_limit {
            break;
        }
        let mut b = [0u8; 1];
        if reader.read_exact(&mut b).is_err() {
            break;
        }
        if b[0] != 0xFF {
            continue;
        }
        let mut marker = 0xFF;
        while marker == 0xFF {
            if reader.read_exact(&mut b).is_err() {
                marker = 0;
                break;
            }
            marker = b[0];
        }
        if marker == 0 || marker == 0xDA || marker == 0xD9 {
            break;
        }
        if marker == 0x01 || (0xD0..=0xD8).contains(&marker) {
            continue;
        }

        let mut len_buf = [0u8; 2];
        if reader.read_exact(&mut len_buf).is_err() {
            break;
        }
        let seg_len = u16::from_be_bytes(len_buf) as usize;
        if seg_len < 2 {
            break;
        }
        let payload_len = seg_len - 2;
        let seg_start = reader.stream_position().ok()?;
        let seg_end = seg_start.checked_add(payload_len as u64)?;
        if seg_end > file_len {
            break;
        }

        if marker == 0xE1 && payload_len >= 14 && payload_len <= MAX_TIFF_READ_BYTES {
            let mut hdr6 = [0u8; 6];
            if reader.read_exact(&mut hdr6).is_err() {
                break;
            }
            if &hdr6 == b"Exif\0\0" {
                let tiff_len = payload_len - 6;
                let mut tiff_buf = vec![0u8; tiff_len];
                if reader.read_exact(&mut tiff_buf).is_ok() {
                    return Some(tiff_buf);
                }
                break;
            }
            if reader.seek(SeekFrom::Start(seg_end)).is_err() {
                break;
            }
        } else if reader.seek(SeekFrom::Start(seg_end)).is_err() {
            break;
        }
    }

    None
}

// ---------------------------------------------------------------------------
// Low-level Panic-Free TIFF Helpers
// ---------------------------------------------------------------------------
#[derive(Debug, Clone, Copy)]
struct TiffEntry {
    tag: u16,
    typ: u16,
    count: u32,
    val_or_off: [u8; 4],
}

impl TiffEntry {
    fn scalar_u32(&self, le: bool) -> Option<u32> {
        match self.typ {
            1 | 7 => Some(self.val_or_off[0] as u32), // BYTE / UNDEFINED
            3 => Some(read_u16_bytes([self.val_or_off[0], self.val_or_off[1]], le) as u32), // SHORT
            4 | 13 => Some(read_u32_bytes(self.val_or_off, le)), // LONG / IFD
            _ => None,
        }
    }

    fn type_size(&self) -> usize {
        match self.typ {
            1 | 2 | 6 | 7 => 1,
            3 | 8 => 2,
            4 | 9 | 11 | 13 => 4,
            5 | 10 | 12 => 8,
            _ => 0,
        }
    }

    fn byte_slice_bounds(&self, le: bool) -> Option<(usize, usize)> {
        let elem_sz = self.type_size();
        if elem_sz == 0 {
            return None;
        }
        let byte_len = (self.count as usize).checked_mul(elem_sz)?;
        if byte_len == 0 {
            return None;
        }
        if byte_len <= 4 {
            None
        } else {
            let off = read_u32_bytes(self.val_or_off, le) as usize;
            Some((off, byte_len))
        }
    }

    fn data_slice<'a>(&'a self, buf: &'a [u8], le: bool) -> Option<&'a [u8]> {
        let elem_sz = self.type_size();
        if elem_sz == 0 {
            return None;
        }
        let byte_len = (self.count as usize).checked_mul(elem_sz)?;
        if byte_len == 0 {
            return None;
        }
        if byte_len <= 4 {
            Some(&self.val_or_off[..byte_len])
        } else {
            let off = read_u32_bytes(self.val_or_off, le) as usize;
            let end = off.checked_add(byte_len)?;
            buf.get(off..end)
        }
    }

    fn read_ascii(&self, buf: &[u8], le: bool) -> Option<String> {
        let slice = self.data_slice(buf, le)?;
        let trimmed = slice
            .iter()
            .position(|&b| b == 0)
            .map(|i| &slice[..i])
            .unwrap_or(slice);
        Some(String::from_utf8_lossy(trimmed).trim().to_string())
    }

    fn read_u16_vec(&self, buf: &[u8], le: bool) -> Option<Vec<u16>> {
        let slice = self.data_slice(buf, le)?;
        let count_words = slice.len() / 2;
        if count_words == 0 {
            return None;
        }
        let mut out = Vec::with_capacity(count_words);
        for i in 0..count_words {
            let idx = i * 2;
            out.push(read_u16_bytes([slice[idx], slice[idx + 1]], le));
        }
        Some(out)
    }

    fn read_u32_vec(&self, buf: &[u8], le: bool) -> Option<Vec<u32>> {
        let slice = self.data_slice(buf, le)?;
        let count_words = slice.len() / 4;
        if count_words == 0 {
            return None;
        }
        let mut out = Vec::with_capacity(count_words);
        for i in 0..count_words {
            let idx = i * 4;
            out.push(read_u32_bytes(
                [slice[idx], slice[idx + 1], slice[idx + 2], slice[idx + 3]],
                le,
            ));
        }
        Some(out)
    }

    fn read_rational64s_vec(&self, buf: &[u8], le: bool) -> Option<Vec<(i32, i32)>> {
        let slice = self.data_slice(buf, le)?;
        let count_rats = slice.len() / 8;
        if count_rats == 0 {
            return None;
        }
        let mut out = Vec::with_capacity(count_rats);
        for i in 0..count_rats {
            let idx = i * 8;
            let num = read_u32_bytes(
                [slice[idx], slice[idx + 1], slice[idx + 2], slice[idx + 3]],
                le,
            ) as i32;
            let den = read_u32_bytes(
                [slice[idx + 4], slice[idx + 5], slice[idx + 6], slice[idx + 7]],
                le,
            ) as i32;
            out.push((num, den));
        }
        Some(out)
    }

    fn read_rational64u_vec(&self, buf: &[u8], le: bool) -> Option<Vec<(u32, u32)>> {
        let slice = self.data_slice(buf, le)?;
        let count_rats = slice.len() / 8;
        if count_rats == 0 {
            return None;
        }
        let mut out = Vec::with_capacity(count_rats);
        for i in 0..count_rats {
            let idx = i * 8;
            let num = read_u32_bytes(
                [slice[idx], slice[idx + 1], slice[idx + 2], slice[idx + 3]],
                le,
            );
            let den = read_u32_bytes(
                [slice[idx + 4], slice[idx + 5], slice[idx + 6], slice[idx + 7]],
                le,
            );
            out.push((num, den));
        }
        Some(out)
    }
}

#[inline]
fn tiff_endianness(buf: &[u8]) -> Option<bool> {
    if buf.len() < 4 || !is_tiff_magic(&buf[0..4]) {
        return None;
    }
    Some(buf[0] == b'I')
}

#[inline]
fn read_u16_bytes(b: [u8; 2], le: bool) -> u16 {
    if le {
        u16::from_le_bytes(b)
    } else {
        u16::from_be_bytes(b)
    }
}

#[inline]
fn read_u32_bytes(b: [u8; 4], le: bool) -> u32 {
    if le {
        u32::from_le_bytes(b)
    } else {
        u32::from_be_bytes(b)
    }
}

#[inline]
fn read_u16_at(buf: &[u8], off: usize, le: bool) -> Option<u16> {
    let end = off.checked_add(2)?;
    let s = buf.get(off..end)?;
    Some(read_u16_bytes([s[0], s[1]], le))
}

#[inline]
fn read_u32_at(buf: &[u8], off: usize, le: bool) -> Option<u32> {
    let end = off.checked_add(4)?;
    let s = buf.get(off..end)?;
    Some(read_u32_bytes([s[0], s[1], s[2], s[3]], le))
}

fn read_ifd_entries(buf: &[u8], ifd_off: usize, le: bool) -> Option<Vec<TiffEntry>> {
    let count = read_u16_at(buf, ifd_off, le)? as usize;
    if count == 0 || count > 512 {
        return None;
    }
    let table_start = ifd_off.checked_add(2)?;
    let table_len = count.checked_mul(12)?;
    let table_end = table_start.checked_add(table_len)?;
    let table = buf.get(table_start..table_end)?;

    let mut entries = Vec::with_capacity(count);
    for i in 0..count {
        let base = i * 12;
        entries.push(TiffEntry {
            tag: read_u16_bytes([table[base], table[base + 1]], le),
            typ: read_u16_bytes([table[base + 2], table[base + 3]], le),
            count: read_u32_bytes(
                [table[base + 4], table[base + 5], table[base + 6], table[base + 7]],
                le,
            ),
            val_or_off: [table[base + 8], table[base + 9], table[base + 10], table[base + 11]],
        });
    }
    Some(entries)
}

struct TiffHeaderMeta {
    make: String,
    orientation: u32,
    sensor_aspect: Option<f64>,
    makernote: Option<(usize, usize)>,
    dng_private_data: Option<(usize, usize)>,
    exif_width: u32,
    exif_height: u32,
    rw2_jpg_offset: Option<u64>,
    rw2_jpg_len: Option<u64>,
}

fn parse_tiff_header_meta(buf: &[u8]) -> TiffHeaderMeta {
    let mut meta = TiffHeaderMeta {
        make: String::new(),
        orientation: 1,
        sensor_aspect: None,
        makernote: None,
        dng_private_data: None,
        exif_width: 0,
        exif_height: 0,
        rw2_jpg_offset: None,
        rw2_jpg_len: None,
    };

    let Some(le) = tiff_endianness(buf) else {
        return meta;
    };
    let Some(ifd0_off) = read_u32_at(buf, 4, le).map(|v| v as usize) else {
        return meta;
    };

    let mut max_w: u32 = 0;
    let mut max_h: u32 = 0;
    let mut exif_w: u32 = 0;
    let mut exif_h: u32 = 0;

    let mut queue = VecDeque::new();
    let mut visited = HashSet::new();
    queue.push_back((ifd0_off, false));

    let mut hops = 0;
    while let Some((off, is_exif)) = queue.pop_front() {
        if hops >= MAX_IFD_HOPS || !visited.insert(off) {
            continue;
        }
        hops += 1;

        let Some(entries) = read_ifd_entries(buf, off, le) else {
            continue;
        };

        let mut local_w: u32 = 0;
        let mut local_h: u32 = 0;

        for e in &entries {
            match e.tag {
                0x010F if meta.make.is_empty() => {
                    if let Some(s) = e.read_ascii(buf, le) {
                        meta.make = s;
                    }
                }
                0x0112 if off == ifd0_off && meta.orientation == 1 => {
                    if let Some(o) = e.scalar_u32(le) {
                        if (1..=8).contains(&o) {
                            meta.orientation = o;
                        }
                    }
                }
                0x0100 => {
                    if let Some(w) = e.scalar_u32(le) {
                        local_w = w;
                    }
                }
                0x0101 => {
                    if let Some(h) = e.scalar_u32(le) {
                        local_h = h;
                    }
                }
                0xA002 => {
                    if let Some(w) = e.scalar_u32(le) {
                        exif_w = w;
                    }
                }
                0xA003 => {
                    if let Some(h) = e.scalar_u32(le) {
                        exif_h = h;
                    }
                }
                0x8769 => {
                    if let Some(exif_off) = e.scalar_u32(le).map(|v| v as usize) {
                        queue.push_back((exif_off, true));
                    }
                }
                0x014A => {
                    if e.count == 1 {
                        if let Some(sub_off) = e.scalar_u32(le).map(|v| v as usize) {
                            queue.push_back((sub_off, false));
                        }
                    } else if e.count <= 16 {
                        if let Some(slice) = e.data_slice(buf, le) {
                            for j in 0..(e.count as usize).min(slice.len() / 4) {
                                let idx = j * 4;
                                let sub_off = read_u32_bytes(
                                    [slice[idx], slice[idx + 1], slice[idx + 2], slice[idx + 3]],
                                    le,
                                ) as usize;
                                if sub_off > 0 {
                                    queue.push_back((sub_off, false));
                                }
                            }
                        }
                    }
                }
                0x927C if meta.makernote.is_none() => {
                    if let Some(bounds) = e.byte_slice_bounds(le) {
                        meta.makernote = Some(bounds);
                    }
                }
                0xC634 if !is_exif && meta.dng_private_data.is_none() => {
                    if let Some(bounds) = e.byte_slice_bounds(le) {
                        meta.dng_private_data = Some(bounds);
                    }
                }
                0x002E if !is_exif && meta.rw2_jpg_offset.is_none() => {
                    if matches!(e.typ, 1 | 7) {
                        if let Some((off, len)) = e.byte_slice_bounds(le) {
                            meta.rw2_jpg_offset = Some(off as u64);
                            meta.rw2_jpg_len = Some(len as u64);
                        }
                    } else if let Some(off) = e.scalar_u32(le) {
                        meta.rw2_jpg_offset = Some(off as u64);
                    }
                }
                0x002F if !is_exif && meta.rw2_jpg_len.is_none() => {
                    if let Some(len) = e.scalar_u32(le) {
                        meta.rw2_jpg_len = Some(len as u64);
                    }
                }
                _ => {}
            }
        }

        if local_w > 0 && local_h > 0 && (local_w as u64 * local_h as u64) > (max_w as u64 * max_h as u64) {
            max_w = local_w;
            max_h = local_h;
        }
    }

    if exif_w > 0 && exif_h > 0 {
        meta.exif_width = exif_w;
        meta.exif_height = exif_h;
        meta.sensor_aspect = Some(exif_w as f64 / exif_h as f64);
    } else if max_w > 0 && max_h > 0 {
        meta.exif_width = max_w;
        meta.exif_height = max_h;
        meta.sensor_aspect = Some(max_w as f64 / max_h as f64);
    }

    meta
}

fn parse_tiff_buffer_for_af(buf: &[u8], out: &mut AfOverlayData) -> Option<u64> {
    let Some(le) = tiff_endianness(buf) else {
        return None;
    };
    let meta = parse_tiff_header_meta(buf);
    if (1..=8).contains(&meta.orientation) && out.file_orientation == 1 {
        out.file_orientation = meta.orientation;
    }
    if meta.sensor_aspect.is_some() && out.sensor_aspect.is_none() {
        out.sensor_aspect = meta.sensor_aspect;
    }

    let make_upper = meta.make.to_ascii_uppercase();

    if make_upper.contains("RICOH") || make_upper.contains("PENTAX") {
        if let Some((mk_off, mk_len)) = meta.makernote {
            if mk_off.checked_add(mk_len).is_some_and(|e| e <= buf.len()) && mk_len >= 6 {
                parse_ricoh_pentax_makernote(buf, mk_off, mk_len, le, out);
            }
        }
        if out.source.is_none() {
            if let Some((dng_off, dng_len)) = meta.dng_private_data {
                if dng_off.checked_add(dng_len).is_some_and(|e| e <= buf.len()) && dng_len >= 6 {
                    parse_ricoh_pentax_makernote(buf, dng_off, dng_len, le, out);
                }
            }
        }
        return meta.rw2_jpg_offset;
    }

    if let Some((mk_off, mk_len)) = meta.makernote {
        if mk_off.checked_add(mk_len).is_some_and(|e| e <= buf.len()) && mk_len >= 6 {
            if make_upper.contains("SONY") {
                parse_sony_makernote(buf, mk_off, mk_len, le, out);
            } else if make_upper.contains("CANON") {
                parse_canon_makernote(buf, mk_off, le, out);
            } else if make_upper.contains("NIKON") {
                parse_nikon_makernote(buf, mk_off, mk_len, le, out);
            } else if make_upper.contains("FUJIFILM") {
                parse_fujifilm_makernote(
                    buf,
                    mk_off,
                    mk_len,
                    meta.exif_width,
                    meta.exif_height,
                    out,
                );
            } else if make_upper.contains("OLYMPUS")
                || make_upper.contains("OM DIGITAL")
                || make_upper.contains("OM SYSTEM")
            {
                parse_olympus_makernote(buf, mk_off, mk_len, le, out);
            } else if make_upper.contains("PANASONIC") {
                parse_panasonic_makernote(buf, mk_off, mk_len, le, out);
            }
        }
    }

    meta.rw2_jpg_offset
}

// ---------------------------------------------------------------------------
// 3.1 Sony MakerNote Parser (0x201B FocusMode, 0x2027 FocusLocation, 0x2037 FocusFrameSize)
// ---------------------------------------------------------------------------
fn parse_sony_makernote(
    tiff_buf: &[u8],
    mk_off: usize,
    mk_len: usize,
    le: bool,
    out: &mut AfOverlayData,
) {
    let Some(mk_end) = mk_off.checked_add(mk_len) else {
        return;
    };
    let Some(mk_slice) = tiff_buf.get(mk_off..mk_end) else {
        return;
    };

    let ifd_off = if mk_slice.starts_with(b"SONY DSC \0\0\0") || mk_slice.starts_with(b"SONY CAM \0\0\0") {
        match mk_off.checked_add(12) {
            Some(v) => v,
            None => return,
        }
    } else {
        mk_off
    };

    let Some(entries) = read_ifd_entries(tiff_buf, ifd_off, le) else {
        return;
    };

    let mut focus_loc: Option<[u16; 4]> = None;
    let mut frame_size: Option<(u16, u16)> = None;
    let mut saw_sony_af_tag = false;

    for e in &entries {
        match e.tag {
            0x201B => {
                // FocusMode: 0 = Manual Focus
                if let Some(mode) = e.scalar_u32(le) {
                    saw_sony_af_tag = true;
                    if mode == 0 {
                        out.is_manual_focus = true;
                    }
                }
            }
            0x2027 => {
                // FocusLocation: SHORT[4] = [img_w, img_h, focus_x, focus_y]
                if e.typ == 3 && e.count >= 4 {
                    if let Some(words) = e.read_u16_vec(tiff_buf, le) {
                        if words.len() >= 4 {
                            saw_sony_af_tag = true;
                            focus_loc = Some([words[0], words[1], words[2], words[3]]);
                        }
                    }
                }
            }
            0x2037 => {
                // FocusFrameSize: SHORT[>=2] or BYTE/UNDEFINED[>=4] -> [frame_w, frame_h, ...]
                if (e.typ == 3 && e.count >= 2) || (matches!(e.typ, 1 | 7) && e.count >= 4) {
                    if let Some(words) = e.read_u16_vec(tiff_buf, le) {
                        if words.len() >= 2 {
                            frame_size = Some((words[0], words[1]));
                        }
                    }
                }
            }
            _ => {}
        }
    }

    if saw_sony_af_tag {
        out.source = Some("sony".to_string());
    }

    if let Some([img_w, img_h, fx, fy]) = focus_loc {
        if img_w > 0 && img_h > 0 {
            out.sensor_aspect = Some(img_w as f64 / img_h as f64);
            if !out.is_manual_focus && (fx > 0 || fy > 0) && fx <= img_w && fy <= img_h {
                let cx = fx as f64 / img_w as f64;
                let cy = fy as f64 / img_h as f64;
                let (width, height) = match frame_size {
                    Some((fw, fh)) if fw > 0 && fh > 0 && fw <= img_w && fh <= img_h => {
                        (fw as f64 / img_w as f64, fh as f64 / img_h as f64)
                    }
                    _ => (0.0, 0.0),
                };
                out.boxes.push(AfBox {
                    cx,
                    cy,
                    width,
                    height,
                    kind: AfBoxKind::Active,
                });
            }
        }
    }
}

// ---------------------------------------------------------------------------
// 3.2 Canon MakerNote Parser (CR2/JPG & CR3 CMT3: 0x0026 AFInfo2, 0x003C AFInfo3)
// ---------------------------------------------------------------------------
fn parse_canon_cmt3_buffer(cmt3: &[u8], out: &mut AfOverlayData) {
    let Some(le) = tiff_endianness(cmt3) else {
        return;
    };
    let Some(ifd0_off) = read_u32_at(cmt3, 4, le).map(|v| v as usize) else {
        return;
    };
    parse_canon_makernote(cmt3, ifd0_off, le, out);
}

fn parse_canon_makernote(tiff_buf: &[u8], ifd_off: usize, le: bool, out: &mut AfOverlayData) {
    let Some(entries) = read_ifd_entries(tiff_buf, ifd_off, le) else {
        return;
    };

    let mut af_info2_words: Option<Vec<u16>> = None;
    let mut af_info3_words: Option<Vec<u16>> = None;

    for e in &entries {
        if e.tag == 0x0026 && af_info2_words.is_none() {
            if matches!(e.typ, 1 | 3 | 7) {
                af_info2_words = e.read_u16_vec(tiff_buf, le);
            }
        } else if e.tag == 0x003C && af_info3_words.is_none() {
            if matches!(e.typ, 1 | 3 | 7) {
                af_info3_words = e.read_u16_vec(tiff_buf, le);
            }
        }
    }

    if let Some(ref words) = af_info2_words {
        parse_canon_af_info_words(words, out);
    }
    if out.boxes.is_empty() && !out.is_manual_focus {
        if let Some(ref words) = af_info3_words {
            parse_canon_af_info_words(words, out);
        }
    }
}

fn parse_canon_af_info_words(words: &[u16], out: &mut AfOverlayData) {
    if words.len() < 8 {
        return;
    }

    let af_area_mode = words[1];
    let num_points = words[2] as usize;
    if num_points == 0 || num_points > 2048 {
        return;
    }
    let valid_points = if words[3] == 0 {
        num_points
    } else {
        (words[3] as usize).min(num_points)
    };
    let af_img_w = words[6] as f64;
    let af_img_h = words[7] as f64;
    if af_img_w <= 0.0 || af_img_h <= 0.0 {
        return;
    }

    let mask_words = num_points.div_ceil(16);
    let Some(arrays_len) = num_points.checked_mul(4) else {
        return;
    };
    let Some(mask_start) = 8usize.checked_add(arrays_len) else {
        return;
    };
    let Some(mask_end) = mask_start.checked_add(mask_words) else {
        return;
    };
    if mask_end > words.len() {
        return;
    }

    out.source = Some("canon".to_string());
    out.sensor_aspect.get_or_insert(af_img_w / af_img_h);

    if af_area_mode == 0 {
        out.is_manual_focus = true;
        return;
    }

    let widths = &words[8..8 + num_points];
    let heights = &words[8 + num_points..8 + 2 * num_points];
    let x_pos = &words[8 + 2 * num_points..8 + 3 * num_points];
    let y_pos = &words[8 + 3 * num_points..8 + 4 * num_points];
    let in_focus_mask = &words[mask_start..mask_end];

    let selected_mask = mask_end
        .checked_add(mask_words)
        .filter(|&sel_end| sel_end <= words.len())
        .map(|sel_end| &words[mask_end..sel_end]);

    let make_box = |i: usize, kind: AfBoxKind| -> AfBox {
        let x_i16 = x_pos[i] as i16;
        let y_i16 = y_pos[i] as i16;
        let cx = (0.5 + (x_i16 as f64) / af_img_w).clamp(0.0, 1.0);
        let cy = (0.5 - (y_i16 as f64) / af_img_h).clamp(0.0, 1.0);
        let width = ((widths[i] as f64) / af_img_w).clamp(0.0, 1.0);
        let height = ((heights[i] as f64) / af_img_h).clamp(0.0, 1.0);
        AfBox {
            cx,
            cy,
            width,
            height,
            kind,
        }
    };

    for i in 0..valid_points {
        let word_idx = i / 16;
        let bit = 1u16 << (i % 16);
        if (in_focus_mask[word_idx] & bit) != 0 {
            out.boxes.push(make_box(i, AfBoxKind::Active));
        }
    }

    if out.boxes.is_empty() && !out.is_manual_focus {
        if let Some(sel_mask) = selected_mask {
            for i in 0..valid_points {
                let word_idx = i / 16;
                let bit = 1u16 << (i % 16);
                if (sel_mask[word_idx] & bit) != 0 {
                    out.boxes.push(make_box(i, AfBoxKind::Selected));
                    if out.boxes.len() >= 19 {
                        break;
                    }
                }
            }
        }
    }
}

// ---------------------------------------------------------------------------
// 3.3 Nikon MakerNote Parser (Type-3 embedded TIFF + 0x0007 FocusMode + 0x00B7 AFInfo2)
// ---------------------------------------------------------------------------
fn parse_nikon_makernote(
    tiff_buf: &[u8],
    mk_off: usize,
    mk_len: usize,
    outer_le: bool,
    out: &mut AfOverlayData,
) {
    let Some(mk_end) = mk_off.checked_add(mk_len) else {
        return;
    };
    let Some(mk_slice) = tiff_buf.get(mk_off..mk_end) else {
        return;
    };

    let (base_buf, ifd_off, le) = if mk_slice.starts_with(b"Nikon\0") && mk_slice.len() >= 18 {
        let sub = &mk_slice[10..];
        let Some(sub_le) = tiff_endianness(sub) else {
            return;
        };
        let Some(sub_ifd0) = read_u32_at(sub, 4, sub_le).map(|v| v as usize) else {
            return;
        };
        (sub, sub_ifd0, sub_le)
    } else {
        (tiff_buf, mk_off, outer_le)
    };

    let Some(entries) = read_ifd_entries(base_buf, ifd_off, le) else {
        return;
    };

    let mut af_info2_bytes: Option<&[u8]> = None;

    for e in &entries {
        match e.tag {
            0x0007 => {
                if let Some(mode) = e.read_ascii(base_buf, le) {
                    let up = mode.to_ascii_uppercase();
                    if up == "MANUAL" || up == "MF" || up == "M" {
                        out.is_manual_focus = true;
                    }
                }
            }
            0x00B7 => {
                af_info2_bytes = e.data_slice(base_buf, le);
            }
            _ => {}
        }
    }

    let Some(data) = af_info2_bytes else {
        return;
    };
    if data.len() < 28 {
        return;
    }

    let ver = &data[0..4];
    if ver == b"0100" {
        out.source = Some("nikon".to_string());
        let contrast_af = data[4];
        if contrast_af != 0 && !out.is_manual_focus {
            if let Some(af_box) = parse_nikon_af_tuple(data, 0x10, le, false, out) {
                out.boxes.push(af_box);
            }
        }
    } else if ver == b"0101" {
        out.source = Some("nikon".to_string());
        let contrast_af = data[4];
        if contrast_af != 0 && !out.is_manual_focus {
            if let Some(af_box) = (data.len() >= 74)
                .then(|| parse_nikon_af_tuple(data, 0x3e, le, false, out))
                .flatten()
                .or_else(|| parse_nikon_af_tuple(data, 0x46, le, false, out))
                .or_else(|| parse_nikon_af_tuple(data, 0x10, le, false, out))
            {
                out.boxes.push(af_box);
            }
        }
    } else if ver == b"0300" || ver == b"0301" {
        out.source = Some("nikon".to_string());
        if !out.is_manual_focus {
            if let Some(af_box) = parse_nikon_af_tuple(data, 0x10, le, true, out) {
                out.boxes.push(af_box);
            }
        }
    } else if ver == b"0400" {
        out.source = Some("nikon".to_string());
        if !out.is_manual_focus {
            if let Some(af_box) = (data.len() >= 74)
                .then(|| parse_nikon_af_tuple(data, 0x3e, le, true, out))
                .flatten()
                .or_else(|| parse_nikon_af_tuple(data, 0x46, le, true, out))
                .or_else(|| parse_nikon_af_tuple(data, 0x10, le, true, out))
            {
                out.boxes.push(af_box);
            }
        }
    }
}

fn parse_nikon_af_tuple(
    data: &[u8],
    off: usize,
    le: bool,
    strict_mirrorless: bool,
    out: &mut AfOverlayData,
) -> Option<AfBox> {
    let af_img_w = read_u16_at(data, off, le)?;
    let af_img_h = read_u16_at(data, off.checked_add(2)?, le)?;
    let af_x = read_u16_at(data, off.checked_add(4)?, le)?;
    let af_y = read_u16_at(data, off.checked_add(6)?, le)?;
    let af_w = read_u16_at(data, off.checked_add(8)?, le)?;
    let af_h = read_u16_at(data, off.checked_add(10)?, le)?;

    if af_img_w == 0 || af_img_h == 0 || (af_x == 0 && af_y == 0) {
        return None;
    }
    if af_x > af_img_w || af_y > af_img_h || af_w > af_img_w || af_h > af_img_h {
        return None;
    }
    if strict_mirrorless {
        if af_img_w < 640 || af_img_h < 480 {
            return None;
        }
        let aspect = af_img_w as f64 / af_img_h as f64;
        if !(0.5..=2.5).contains(&aspect) {
            return None;
        }
    }

    out.sensor_aspect = Some(af_img_w as f64 / af_img_h as f64);
    Some(AfBox {
        cx: af_x as f64 / af_img_w as f64,
        cy: af_y as f64 / af_img_h as f64,
        width: af_w as f64 / af_img_w as f64,
        height: af_h as f64 / af_img_h as f64,
        kind: AfBoxKind::Active,
    })
}

// ---------------------------------------------------------------------------
// 3.4 Fujifilm MakerNote Parser (0x1021 FocusMode, 0x1023 FocusPixel, 0x4100/0x4103 Faces)
// ---------------------------------------------------------------------------
fn parse_fujifilm_makernote(
    tiff_buf: &[u8],
    mk_off: usize,
    mk_len: usize,
    exif_width: u32,
    exif_height: u32,
    out: &mut AfOverlayData,
) {
    let Some(mk_end) = mk_off.checked_add(mk_len) else {
        return;
    };
    let Some(mk_slice) = tiff_buf.get(mk_off..mk_end) else {
        return;
    };
    if !mk_slice.starts_with(b"FUJIFILM") || mk_slice.len() < 12 {
        return;
    }

    // All offsets inside Fujifilm MakerNote IFD are relative to the start of "FUJIFILM" and LE.
    let Some(ifd_off) = read_u32_at(mk_slice, 8, true).map(|v| v as usize) else {
        return;
    };
    let Some(entries) = read_ifd_entries(mk_slice, ifd_off, true) else {
        return;
    };

    let mut saw_fuji_af_tag = false;
    let mut focus_pixel: Option<(u16, u16)> = None;
    let mut faces_detected: Option<usize> = None;
    let mut face_positions: Option<Vec<u16>> = None;

    for e in &entries {
        match e.tag {
            0x1021 => {
                saw_fuji_af_tag = true;
                if e.scalar_u32(true) == Some(1) {
                    out.is_manual_focus = true;
                }
            }
            0x1023 => {
                saw_fuji_af_tag = true;
                if let Some(words) = e.read_u16_vec(mk_slice, true) {
                    if words.len() >= 2 {
                        focus_pixel = Some((words[0], words[1]));
                    }
                }
            }
            0x4100 => {
                if let Some(n) = e.scalar_u32(true) {
                    faces_detected = Some(n as usize);
                }
            }
            0x4103 => {
                saw_fuji_af_tag = true;
                face_positions = e.read_u16_vec(mk_slice, true);
            }
            _ => {}
        }
    }

    if saw_fuji_af_tag {
        out.source = Some("fujifilm".to_string());
    }

    let ref_w = exif_width as f64;
    let ref_h = exif_height as f64;
    if ref_w <= 0.0 || ref_h <= 0.0 {
        return;
    }
    out.sensor_aspect.get_or_insert(ref_w / ref_h);

    if !out.is_manual_focus {
        if let Some((fx, fy)) = focus_pixel {
            if (fx > 0 || fy > 0) && (fx as f64) <= ref_w && (fy as f64) <= ref_h {
                out.boxes.push(AfBox {
                    cx: fx as f64 / ref_w,
                    cy: fy as f64 / ref_h,
                    width: 0.0,
                    height: 0.0,
                    kind: AfBoxKind::Active,
                });
            }
        }
    }

    if let Some(ref words) = face_positions {
        let available = words.len() / 4;
        let max_faces = faces_detected.unwrap_or(available).min(available).min(16);
        for i in 0..max_faces {
            let base = i * 4;
            let left = words[base];
            let top = words[base + 1];
            let right = words[base + 2];
            let bottom = words[base + 3];
            if right > left
                && bottom > top
                && (right as f64) <= ref_w
                && (bottom as f64) <= ref_h
            {
                out.boxes.push(AfBox {
                    cx: (left as f64 + right as f64) / (2.0 * ref_w),
                    cy: (top as f64 + bottom as f64) / (2.0 * ref_h),
                    width: (right - left) as f64 / ref_w,
                    height: (bottom - top) as f64 / ref_h,
                    kind: AfBoxKind::Face,
                });
            }
        }
    }
}

// ---------------------------------------------------------------------------
// 3.5 OM System / Olympus MakerNote Parser (0x2020 CameraSettings -> 0x0301, 0x0305)
// ---------------------------------------------------------------------------
fn parse_olympus_makernote(
    tiff_buf: &[u8],
    mk_off: usize,
    mk_len: usize,
    outer_le: bool,
    out: &mut AfOverlayData,
) {
    let Some(mk_end) = mk_off.checked_add(mk_len) else {
        return;
    };
    let Some(mk_slice) = tiff_buf.get(mk_off..mk_end) else {
        return;
    };

    let (base_buf, ifd_off, mk_le) =
        if mk_slice.starts_with(b"OLYMPUS\0II") && mk_slice.len() >= 12 {
            (mk_slice, 12usize, true)
        } else if mk_slice.starts_with(b"OLYMPUS\0MM") && mk_slice.len() >= 12 {
            (mk_slice, 12usize, false)
        } else if mk_slice.starts_with(b"OM SYSTEM\0\0\0II") && mk_slice.len() >= 16 {
            (mk_slice, 16usize, true)
        } else if mk_slice.starts_with(b"OM SYSTEM\0\0\0MM") && mk_slice.len() >= 16 {
            (mk_slice, 16usize, false)
        } else if mk_slice.starts_with(b"OLYMP\0") && mk_slice.len() >= 8 {
            let Some(off) = mk_off.checked_add(8) else {
                return;
            };
            (tiff_buf, off, outer_le)
        } else {
            return;
        };

    let Some(entries) = read_ifd_entries(base_buf, ifd_off, mk_le) else {
        return;
    };

    let cs_off = entries
        .iter()
        .find(|e| e.tag == 0x2020)
        .and_then(|e| e.scalar_u32(mk_le))
        .map(|v| v as usize);
    let Some(cs_off) = cs_off else {
        return;
    };
    let Some(cs_entries) = read_ifd_entries(base_buf, cs_off, mk_le) else {
        return;
    };

    let mut saw_olympus_af_tag = false;
    let mut af_point: Option<(f64, f64)> = None;

    for e in &cs_entries {
        match e.tag {
            0x0301 => {
                saw_olympus_af_tag = true;
                let first_word = e
                    .read_u16_vec(base_buf, mk_le)
                    .and_then(|v| v.first().copied())
                    .or_else(|| e.scalar_u32(mk_le).map(|v| v as u16));
                if first_word == Some(10) {
                    out.is_manual_focus = true;
                }
            }
            0x0305 => {
                saw_olympus_af_tag = true;
                if e.typ == 10 {
                    if let Some(rats) = e.read_rational64s_vec(base_buf, mk_le) {
                        if rats.len() >= 3 && rats[1].1 != 0 && rats[2].1 != 0 {
                            let x = rats[1].0 as f64 / rats[1].1 as f64;
                            let y = rats[2].0 as f64 / rats[2].1 as f64;
                            af_point = Some((x, y));
                        }
                    }
                } else if e.typ == 5 {
                    if let Some(rats) = e.read_rational64u_vec(base_buf, mk_le) {
                        if rats.len() >= 3 && rats[1].1 != 0 && rats[2].1 != 0 {
                            let x = rats[1].0 as f64 / rats[1].1 as f64;
                            let y = rats[2].0 as f64 / rats[2].1 as f64;
                            af_point = Some((x, y));
                        }
                    }
                }
            }
            _ => {}
        }
    }

    if saw_olympus_af_tag {
        out.source = Some("olympus".to_string());
        if !out.is_manual_focus {
            if let Some((x, y)) = af_point {
                if (0.0..=1.0).contains(&x) && (0.0..=1.0).contains(&y) && (x > 0.0 || y > 0.0) {
                    out.boxes.push(AfBox {
                        cx: x,
                        cy: y,
                        width: 0.0,
                        height: 0.0,
                        kind: AfBoxKind::Active,
                    });
                }
            }
        }
    }
}

// ---------------------------------------------------------------------------
// 3.6 Panasonic / Lumix MakerNote Parser (0x0007 FocusMode, 0x004D AFPointPosition)
// ---------------------------------------------------------------------------
fn parse_panasonic_makernote(
    tiff_buf: &[u8],
    mk_off: usize,
    mk_len: usize,
    le: bool,
    out: &mut AfOverlayData,
) {
    let Some(mk_end) = mk_off.checked_add(mk_len) else {
        return;
    };
    let Some(mk_slice) = tiff_buf.get(mk_off..mk_end) else {
        return;
    };
    if !mk_slice.starts_with(b"Panasonic\0\0\0") || mk_slice.len() < 12 {
        return;
    }

    let Some(ifd_off) = mk_off.checked_add(12) else {
        return;
    };
    let Some(entries) = read_ifd_entries(tiff_buf, ifd_off, le) else {
        return;
    };

    let mut saw_pana_af_tag = false;
    let mut af_point: Option<(f64, f64)> = None;

    for e in &entries {
        match e.tag {
            0x0007 => {
                saw_pana_af_tag = true;
                if e.scalar_u32(le) == Some(2) {
                    out.is_manual_focus = true;
                }
            }
            0x004D => {
                saw_pana_af_tag = true;
                if let Some(rats) = e.read_rational64u_vec(tiff_buf, le) {
                    if rats.len() >= 2 && rats[0].1 > 0 && rats[1].1 > 0 {
                        let cx = rats[0].0 as f64 / rats[0].1 as f64;
                        let cy = rats[1].0 as f64 / rats[1].1 as f64;
                        af_point = Some((cx, cy));
                    }
                }
            }
            _ => {}
        }
    }

    if saw_pana_af_tag {
        out.source = Some("panasonic".to_string());
        if !out.is_manual_focus {
            if let Some((cx, cy)) = af_point {
                if (0.0..=1.0).contains(&cx) && (0.0..=1.0).contains(&cy) && (cx > 0.0 || cy > 0.0)
                {
                    out.boxes.push(AfBox {
                        cx,
                        cy,
                        width: 0.0,
                        height: 0.0,
                        kind: AfBoxKind::Active,
                    });
                }
            }
        }
    }
}

// ---------------------------------------------------------------------------
// 3.7 Ricoh / Pentax MakerNote Parser (0x000D FocusMode, 0x040C AFInfoK3III, 0x040B FaceInfoK3III)
// ---------------------------------------------------------------------------
fn parse_ricoh_pentax_makernote(
    tiff_buf: &[u8],
    mk_off: usize,
    mk_len: usize,
    outer_le: bool,
    out: &mut AfOverlayData,
) {
    let Some(mk_end) = mk_off.checked_add(mk_len) else {
        return;
    };
    let Some(mk_slice) = tiff_buf.get(mk_off..mk_end) else {
        return;
    };

    let (base_buf, ifd_off, mk_le) = if mk_slice.starts_with(b"PENTAX \0") && mk_slice.len() >= 12 {
        let mk_le = match &mk_slice[8..10] {
            b"II" => true,
            b"MM" => false,
            _ => return,
        };
        (mk_slice, 10usize, mk_le)
    } else if mk_slice.starts_with(b"AOC\0") && mk_slice.len() >= 8 {
        let mk_le = match &mk_slice[4..6] {
            b"II" => true,
            b"MM" => false,
            _ => outer_le,
        };
        if let Some(outer_ifd) = mk_off
            .checked_add(6)
            .filter(|&off| read_ifd_entries(tiff_buf, off, mk_le).is_some())
        {
            (tiff_buf, outer_ifd, mk_le)
        } else {
            (mk_slice, 6usize, mk_le)
        }
    } else if (mk_slice.starts_with(b"RICOH\0") || mk_slice.starts_with(b"Ricoh\0"))
        && mk_slice.len() >= 10
    {
        let mk_le = match &mk_slice[6..8] {
            b"II" => true,
            b"MM" => false,
            _ => outer_le,
        };
        if read_ifd_entries(mk_slice, 8, mk_le).is_some() {
            (mk_slice, 8usize, mk_le)
        } else if let Some(outer_ifd) = mk_off.checked_add(8) {
            (tiff_buf, outer_ifd, mk_le)
        } else {
            return;
        }
    } else {
        return;
    };

    let Some(entries) = read_ifd_entries(base_buf, ifd_off, mk_le) else {
        return;
    };

    let mut saw_ricoh_af_tag = false;
    let mut af_info_k3iii: Option<Vec<u16>> = None;
    let mut face_info_k3iii: Option<Vec<u32>> = None;

    for e in &entries {
        match e.tag {
            0x000D => {
                if e.scalar_u32(mk_le) == Some(5) {
                    out.is_manual_focus = true;
                }
            }
            0x040C => {
                saw_ricoh_af_tag = true;
                af_info_k3iii = e.read_u16_vec(base_buf, mk_le);
            }
            0x040B => {
                saw_ricoh_af_tag = true;
                face_info_k3iii = e.read_u32_vec(base_buf, mk_le);
            }
            _ => {}
        }
    }

    if saw_ricoh_af_tag {
        out.source = Some("ricoh_pentax".to_string());
    }

    if let Some(words) = af_info_k3iii {
        if words.len() >= 14 {
            let af_mode = words[0];
            if af_mode == 0 {
                out.is_manual_focus = true;
            }
            let num_af_points = (words[3] as usize).min(32);
            let frame_w = words[7] as f64;
            let frame_h = words[8] as f64;
            if frame_w > 0.0 && frame_h > 0.0 {
                out.sensor_aspect.get_or_insert(frame_w / frame_h);
                if !out.is_manual_focus {
                    for i in 0..num_af_points {
                        let Some(end) = 9usize.checked_add((i + 1) * 5) else {
                            break;
                        };
                        if end > words.len() {
                            break;
                        }
                        let base = 9 + i * 5;
                        let x = words[base];
                        let y = words[base + 1];
                        let w = words[base + 2];
                        let h = words[base + 3];
                        let flags = words[base + 4];
                        if (x > 0 || y > 0) && (x as f64) <= frame_w && (y as f64) <= frame_h {
                            let kind = if flags != 0 || num_af_points == 1 {
                                AfBoxKind::Active
                            } else {
                                AfBoxKind::Selected
                            };
                            out.boxes.push(AfBox {
                                cx: (x as f64) / frame_w,
                                cy: (y as f64) / frame_h,
                                width: ((w as f64) / frame_w).clamp(0.0, 1.0),
                                height: ((h as f64) / frame_h).clamp(0.0, 1.0),
                                kind,
                            });
                        }
                    }
                }
            }
        }
    }

    if let Some(u32s) = face_info_k3iii {
        if u32s.len() >= 22 {
            let face_img_w = u32s[0] as f64;
            let face_img_h = u32s[1] as f64;
            if face_img_w > 0.0 && face_img_h > 0.0 {
                let faces_detected = (u32s[6] as usize).min(16);
                let push_rect = |left: u32,
                                 top: u32,
                                 w: u32,
                                 h: u32,
                                 kind: AfBoxKind,
                                 boxes: &mut Vec<AfBox>| {
                    if w > 0 && h > 0 {
                        let right = left as f64 + w as f64;
                        let bottom = top as f64 + h as f64;
                        if right <= face_img_w && bottom <= face_img_h {
                            boxes.push(AfBox {
                                cx: (left as f64 + w as f64 / 2.0) / face_img_w,
                                cy: (top as f64 + h as f64 / 2.0) / face_img_h,
                                width: w as f64 / face_img_w,
                                height: h as f64 / face_img_h,
                                kind,
                            });
                        }
                    }
                };
                for i in 0..faces_detected {
                    let Some(base) = 10usize.checked_add(i * 20) else {
                        break;
                    };
                    let Some(end) = base.checked_add(12) else {
                        break;
                    };
                    if end > u32s.len() {
                        break;
                    }
                    push_rect(
                        u32s[base],
                        u32s[base + 1],
                        u32s[base + 2],
                        u32s[base + 3],
                        AfBoxKind::Face,
                        &mut out.boxes,
                    );
                    push_rect(
                        u32s[base + 4],
                        u32s[base + 5],
                        u32s[base + 6],
                        u32s[base + 7],
                        AfBoxKind::Eye,
                        &mut out.boxes,
                    );
                    push_rect(
                        u32s[base + 8],
                        u32s[base + 9],
                        u32s[base + 10],
                        u32s[base + 11],
                        AfBoxKind::Eye,
                        &mut out.boxes,
                    );
                }
            }
        }
    }
}

// ---------------------------------------------------------------------------
// 3.8 Universal Fallback: XMP mwg-rs:Regions
// ---------------------------------------------------------------------------
static RE_MWG_REGION_LIST: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?s)<mwg-rs:RegionList\b[^>]*>.*?</mwg-rs:RegionList>").unwrap()
});
static RE_RDF_LI_BLOCK: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?s)<rdf:li\b[^>]*>.*?</rdf:li>").unwrap());
static RE_MWG_TYPE_ATTR: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r#"\bmwg-rs:Type="([^"]*)""#).unwrap());
static RE_MWG_TYPE_TAG: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?s)<mwg-rs:Type\b[^>]*>([^<]*)</mwg-rs:Type>").unwrap());

fn extract_st_area_field(block: &str, field: &str) -> Option<f64> {
    let attr_needle = format!("stArea:{}=\"", field);
    if let Some(pos) = block.find(&attr_needle) {
        let rest = &block[pos + attr_needle.len()..];
        if let Some(end) = rest.find('"') {
            if let Ok(v) = rest[..end].trim().parse::<f64>() {
                return Some(v);
            }
        }
    }
    let open_tag = format!("<stArea:{}>", field);
    let close_tag = format!("</stArea:{}>", field);
    if let Some(start) = block.find(&open_tag) {
        let rest = &block[start + open_tag.len()..];
        if let Some(end) = rest.find(&close_tag) {
            if let Ok(v) = rest[..end].trim().parse::<f64>() {
                return Some(v);
            }
        }
    }
    None
}

fn parse_mwg_regions(xml: &str) -> Vec<AfBox> {
    let mut boxes = Vec::new();
    let Some(list_match) = RE_MWG_REGION_LIST.find(xml) else {
        return boxes;
    };
    let list_str = list_match.as_str();

    for li_match in RE_RDF_LI_BLOCK.find_iter(list_str) {
        let block = li_match.as_str();
        let region_type = RE_MWG_TYPE_ATTR
            .captures(block)
            .or_else(|| RE_MWG_TYPE_TAG.captures(block))
            .and_then(|c| c.get(1))
            .map(|m| m.as_str().trim());

        let kind = match region_type {
            Some(t) if t.eq_ignore_ascii_case("Focus") => AfBoxKind::Active,
            Some(t) if t.eq_ignore_ascii_case("Face") => AfBoxKind::Face,
            Some(t) if t.eq_ignore_ascii_case("Eye") => AfBoxKind::Eye,
            _ => continue,
        };

        let Some(cx) = extract_st_area_field(block, "x") else {
            continue;
        };
        let Some(cy) = extract_st_area_field(block, "y") else {
            continue;
        };
        let width = extract_st_area_field(block, "w").unwrap_or(0.0);
        let height = extract_st_area_field(block, "h").unwrap_or(0.0);

        if (0.0..=1.0).contains(&cx)
            && (0.0..=1.0).contains(&cy)
            && (0.0..=1.0).contains(&width)
            && (0.0..=1.0).contains(&height)
        {
            boxes.push(AfBox {
                cx,
                cy,
                width,
                height,
                kind,
            });
        }
    }

    boxes
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    fn write_u16(out: &mut Vec<u8>, v: u16, le: bool) {
        out.extend_from_slice(&if le { v.to_le_bytes() } else { v.to_be_bytes() });
    }

    fn write_u32(out: &mut Vec<u8>, v: u32, le: bool) {
        out.extend_from_slice(&if le { v.to_le_bytes() } else { v.to_be_bytes() });
    }

    fn patch_u32(buf: &mut [u8], off: usize, v: u32, le: bool) {
        let bytes = if le { v.to_le_bytes() } else { v.to_be_bytes() };
        buf[off..off + 4].copy_from_slice(&bytes);
    }

    fn push_entry(out: &mut Vec<u8>, tag: u16, typ: u16, count: u32, val_or_off: [u8; 4], le: bool) {
        write_u16(out, tag, le);
        write_u16(out, typ, le);
        write_u32(out, count, le);
        out.extend_from_slice(&val_or_off);
    }

    fn build_sony_tiff(focus_mode: u16, focus_loc: [u16; 4], frame_size: Option<[u16; 2]>) -> Vec<u8> {
        let le = true;
        let mut buf = Vec::new();
        // TIFF header
        buf.extend_from_slice(&[b'I', b'I', 0x2A, 0x00]);
        write_u32(&mut buf, 8, le); // IFD0 at 8

        // IFD0: Make (0x010F), Orientation (0x0112 = 6), ExifIFD (0x8769)
        write_u16(&mut buf, 3, le);
        let make_off_pos = buf.len() + 8;
        push_entry(&mut buf, 0x010F, 2, 5, [0; 4], le); // "SONY\0"
        push_entry(&mut buf, 0x0112, 3, 1, [6, 0, 0, 0], le); // Orientation = 6
        let exif_off_pos = buf.len() + 8;
        push_entry(&mut buf, 0x8769, 4, 1, [0; 4], le);
        write_u32(&mut buf, 0, le);

        let make_off = buf.len() as u32;
        buf.extend_from_slice(b"SONY\0\0");
        patch_u32(&mut buf, make_off_pos, make_off, le);

        // ExifIFD: MakerNote (0x927C)
        let exif_off = buf.len() as u32;
        patch_u32(&mut buf, exif_off_pos, exif_off, le);
        write_u16(&mut buf, 1, le);
        let mk_count_pos = buf.len() + 4;
        let mk_off_pos = buf.len() + 8;
        push_entry(&mut buf, 0x927C, 7, 0, [0; 4], le);
        write_u32(&mut buf, 0, le);

        // MakerNote: "SONY DSC \0\0\0" + IFD
        let mk_start = buf.len();
        patch_u32(&mut buf, mk_off_pos, mk_start as u32, le);
        buf.extend_from_slice(b"SONY DSC \0\0\0");

        let mk_entries = if frame_size.is_some() { 3u16 } else { 2u16 };
        write_u16(&mut buf, mk_entries, le);
        // 0x201B FocusMode
        push_entry(&mut buf, 0x201B, 3, 1, [focus_mode as u8, (focus_mode >> 8) as u8, 0, 0], le);
        // 0x2027 FocusLocation (4 SHORTs -> 8 bytes external)
        let loc_off_pos = buf.len() + 8;
        push_entry(&mut buf, 0x2027, 3, 4, [0; 4], le);
        let mut frame_off_pos: Option<usize> = None;
        if frame_size.is_some() {
            // 0x2037 FocusFrameSize: UNDEFINED (7), 6 bytes = [frame_w, frame_h, flags]
            frame_off_pos = Some(buf.len() + 8);
            push_entry(&mut buf, 0x2037, 7, 6, [0; 4], le);
        }
        write_u32(&mut buf, 0, le);

        let loc_off = buf.len() as u32;
        patch_u32(&mut buf, loc_off_pos, loc_off, le);
        for w in focus_loc {
            write_u16(&mut buf, w, le);
        }

        if let (Some(f_pos), Some([fw, fh])) = (frame_off_pos, frame_size) {
            let f_off = buf.len() as u32;
            patch_u32(&mut buf, f_pos, f_off, le);
            write_u16(&mut buf, fw, le);
            write_u16(&mut buf, fh, le);
            write_u16(&mut buf, 257, le);
        }

        let mk_len = (buf.len() - mk_start) as u32;
        patch_u32(&mut buf, mk_count_pos, mk_len, le);
        buf
    }

    fn box_wrap(box_type: &[u8; 4], payload: &[u8]) -> Vec<u8> {
        let mut out = Vec::with_capacity(8 + payload.len());
        out.extend_from_slice(&((8 + payload.len()) as u32).to_be_bytes());
        out.extend_from_slice(box_type);
        out.extend_from_slice(payload);
        out
    }

    fn build_canon_cr3() -> Vec<u8> {
        let le = true;
        // CMT1: Make = "Canon\0", Orientation = 1
        let mut cmt1 = Vec::new();
        cmt1.extend_from_slice(&[b'I', b'I', 0x2A, 0x00]);
        write_u32(&mut cmt1, 8, le);
        write_u16(&mut cmt1, 2, le);
        let make_off_pos = cmt1.len() + 8;
        push_entry(&mut cmt1, 0x010F, 2, 6, [0; 4], le);
        push_entry(&mut cmt1, 0x0112, 3, 1, [1, 0, 0, 0], le);
        write_u32(&mut cmt1, 0, le);
        let make_off = cmt1.len() as u32;
        cmt1.extend_from_slice(b"Canon\0");
        patch_u32(&mut cmt1, make_off_pos, make_off, le);

        // CMT3: standalone TIFF with 0x0026 AFInfo2
        // 1 AF point: af_area_mode=1, num=1, valid=1, img=4000x3000, w=200, h=150, x=-500, y=250, mask=0x0001
        let words: Vec<u16> = vec![
            26,            // [0] header/size
            1,             // [1] af_area_mode (non-zero = AF)
            1,             // [2] num_points
            1,             // [3] valid_points
            4000,          // [4] canon image width
            3000,          // [5] canon image height
            4000,          // [6] af_img_w
            3000,          // [7] af_img_h
            200,           // [8] width[0]
            150,           // [9] height[0]
            (-500i16) as u16, // [10] x_pos[0]
            250i16 as u16, // [11] y_pos[0]
            0x0001,        // [12] in_focus_mask[0]
        ];
        let mut cmt3 = Vec::new();
        cmt3.extend_from_slice(&[b'I', b'I', 0x2A, 0x00]);
        write_u32(&mut cmt3, 8, le);
        write_u16(&mut cmt3, 1, le);
        let af_off_pos = cmt3.len() + 8;
        push_entry(&mut cmt3, 0x0026, 3, words.len() as u32, [0; 4], le);
        write_u32(&mut cmt3, 0, le);
        let af_off = cmt3.len() as u32;
        patch_u32(&mut cmt3, af_off_pos, af_off, le);
        for w in words {
            write_u16(&mut cmt3, w, le);
        }

        let canon_uuid: [u8; 16] = [
            0x85, 0xc0, 0xb6, 0x87, 0x82, 0x0f, 0x11, 0xe0, 0x81, 0x11, 0xf4, 0xce, 0x46, 0x2b,
            0x6a, 0x48,
        ];
        let mut uuid_payload = Vec::new();
        uuid_payload.extend_from_slice(&canon_uuid);
        uuid_payload.extend_from_slice(&box_wrap(b"CMT1", &cmt1));
        uuid_payload.extend_from_slice(&box_wrap(b"CMT3", &cmt3));

        let moov = box_wrap(b"moov", &box_wrap(b"uuid", &uuid_payload));
        let ftyp = box_wrap(b"ftyp", b"crx \x00\x00\x00\x01");
        let mut file = Vec::new();
        file.extend_from_slice(&ftyp);
        file.extend_from_slice(&moov);
        file
    }

    fn build_nikon_tiff(ver: &[u8; 4], contrast_af: u8, tuple_offset: usize) -> Vec<u8> {
        build_nikon_tiff_with_tuple(
            ver,
            contrast_af,
            tuple_offset,
            [6000, 4000, 3000, 1000, 300, 200],
        )
    }

    fn build_nikon_tiff_with_tuple(
        ver: &[u8; 4],
        contrast_af: u8,
        tuple_offset: usize,
        tuple: [u16; 6],
    ) -> Vec<u8> {
        let outer_le = true;
        // Build inner Big-Endian Nikon Type-3 MakerNote TIFF
        let mut inner = Vec::new();
        inner.extend_from_slice(&[b'M', b'M', 0x00, 0x2A]);
        write_u32(&mut inner, 8, false);
        write_u16(&mut inner, 2, false);
        // 0x0007 FocusMode = "AF-S\0" (5 bytes)
        let fm_off_pos = inner.len() + 8;
        push_entry(&mut inner, 0x0007, 2, 5, [0; 4], false);
        // 0x00B7 AFInfo2
        let af_len = (tuple_offset + 12) as u32;
        let af_off_pos = inner.len() + 8;
        push_entry(&mut inner, 0x00B7, 7, af_len, [0; 4], false);
        write_u32(&mut inner, 0, false);

        let fm_off = inner.len() as u32;
        inner.extend_from_slice(b"AF-S\0\0");
        patch_u32(&mut inner, fm_off_pos, fm_off, false);

        let af_off = inner.len() as u32;
        patch_u32(&mut inner, af_off_pos, af_off, false);
        let mut af_block = vec![0u8; tuple_offset + 12];
        af_block[0..4].copy_from_slice(ver);
        af_block[4] = contrast_af;
        let mut tuple_bytes = Vec::with_capacity(12);
        for v in tuple {
            write_u16(&mut tuple_bytes, v, false);
        }
        af_block[tuple_offset..tuple_offset + 12].copy_from_slice(&tuple_bytes);
        inner.extend_from_slice(&af_block);

        let mut mk = Vec::new();
        mk.extend_from_slice(b"Nikon\0\x02\x10\0\0");
        mk.extend_from_slice(&inner);

        // Outer TIFF (LE)
        let mut buf = Vec::new();
        buf.extend_from_slice(&[b'I', b'I', 0x2A, 0x00]);
        write_u32(&mut buf, 8, outer_le);
        write_u16(&mut buf, 2, outer_le);
        let make_off_pos = buf.len() + 8;
        push_entry(&mut buf, 0x010F, 2, 18, [0; 4], outer_le);
        let exif_off_pos = buf.len() + 8;
        push_entry(&mut buf, 0x8769, 4, 1, [0; 4], outer_le);
        write_u32(&mut buf, 0, outer_le);

        let make_off = buf.len() as u32;
        buf.extend_from_slice(b"NIKON CORPORATION\0");
        patch_u32(&mut buf, make_off_pos, make_off, outer_le);

        let exif_off = buf.len() as u32;
        patch_u32(&mut buf, exif_off_pos, exif_off, outer_le);
        write_u16(&mut buf, 1, outer_le);
        let mk_off_pos = buf.len() + 8;
        push_entry(&mut buf, 0x927C, 7, mk.len() as u32, [0; 4], outer_le);
        write_u32(&mut buf, 0, outer_le);

        let mk_off = buf.len() as u32;
        patch_u32(&mut buf, mk_off_pos, mk_off, outer_le);
        buf.extend_from_slice(&mk);
        buf
    }

    #[test]
    fn test_sony_arw_af_box_and_orientation() {
        let data = build_sony_tiff(2, [6192, 4128, 1548, 1032], Some([135, 136]));
        let res = read_af_points_from_reader(&mut Cursor::new(&data));
        assert_eq!(res.source.as_deref(), Some("sony"));
        assert_eq!(res.file_orientation, 6);
        assert!(!res.is_manual_focus);
        assert_eq!(res.boxes.len(), 1);
        let b = &res.boxes[0];
        assert!((b.cx - 0.25).abs() < 1e-6);
        assert!((b.cy - 0.25).abs() < 1e-6);
        assert!((b.width - 135.0 / 6192.0).abs() < 1e-6);
        assert!((b.height - 136.0 / 4128.0).abs() < 1e-6);
        assert_eq!(b.kind, AfBoxKind::Active);
    }

    #[test]
    fn test_sony_manual_focus() {
        let data = build_sony_tiff(0, [6000, 4000, 0, 0], None);
        let res = read_af_points_from_reader(&mut Cursor::new(&data));
        assert_eq!(res.source.as_deref(), Some("sony"));
        assert!(res.is_manual_focus);
        assert!(res.boxes.is_empty());
    }

    #[test]
    fn test_canon_cr3_cmt1_cmt3() {
        let data = build_canon_cr3();
        let res = read_af_points_from_reader(&mut Cursor::new(&data));
        assert_eq!(res.source.as_deref(), Some("canon"));
        assert_eq!(res.file_orientation, 1);
        assert!(!res.is_manual_focus);
        assert_eq!(res.boxes.len(), 1);
        let b = &res.boxes[0];
        assert!((b.cx - 0.375).abs() < 1e-6);
        assert!((b.cy - (0.5 - 250.0 / 3000.0)).abs() < 1e-6);
        assert!((b.width - 200.0 / 4000.0).abs() < 1e-6);
        assert!((b.height - 150.0 / 3000.0).abs() < 1e-6);
        assert_eq!(b.kind, AfBoxKind::Active);
    }

    #[test]
    fn test_nikon_nef_big_endian_makernote() {
        let data = build_nikon_tiff(b"0100", 1, 0x10);
        let res = read_af_points_from_reader(&mut Cursor::new(&data));
        assert_eq!(res.source.as_deref(), Some("nikon"));
        assert!(!res.is_manual_focus);
        assert_eq!(res.boxes.len(), 1);
        let b = &res.boxes[0];
        assert!((b.cx - 0.5).abs() < 1e-6);
        assert!((b.cy - 0.25).abs() < 1e-6);
        assert!((b.width - 0.05).abs() < 1e-6);
        assert!((b.height - 0.05).abs() < 1e-6);
        assert_eq!(b.kind, AfBoxKind::Active);
    }

    #[test]
    fn test_nikon_z_expeed6_af_info2() {
        let data = build_nikon_tiff(b"0300", 0, 0x10);
        let res = read_af_points_from_reader(&mut Cursor::new(&data));
        assert_eq!(res.source.as_deref(), Some("nikon"));
        assert!(!res.is_manual_focus);
        assert_eq!(res.boxes.len(), 1);
        let b = &res.boxes[0];
        assert!((b.cx - 0.5).abs() < 1e-6);
        assert!((b.cy - 0.25).abs() < 1e-6);
        assert!((b.width - 0.05).abs() < 1e-6);
        assert!((b.height - 0.05).abs() < 1e-6);
        assert_eq!(b.kind, AfBoxKind::Active);
    }

    #[test]
    fn test_nikon_z_expeed7_af_info2() {
        let data = build_nikon_tiff_with_tuple(
            b"0400",
            0,
            0x3e,
            [8256, 5504, 3412, 2811, 550, 390],
        );
        let res = read_af_points_from_reader(&mut Cursor::new(&data));
        assert_eq!(res.source.as_deref(), Some("nikon"));
        assert!(!res.is_manual_focus);
        assert_eq!(res.boxes.len(), 1);
        let b = &res.boxes[0];
        assert!((b.cx - 3412.0 / 8256.0).abs() < 1e-6);
        assert!((b.cy - 2811.0 / 5504.0).abs() < 1e-6);
        assert!((b.width - 550.0 / 8256.0).abs() < 1e-6);
        assert!((b.height - 390.0 / 5504.0).abs() < 1e-6);
        assert_eq!(b.kind, AfBoxKind::Active);
    }

    #[test]
    fn test_xmp_mwg_regions_fallback() {
        let xmp = r#"<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description xmlns:mwg-rs="http://www.metadataworkinggroup.com/schemas/regions/" xmlns:stArea="http://ns.adobe.com/xmp/sType/Area#">
   <mwg-rs:Regions rdf:parseType="Resource">
    <mwg-rs:RegionList>
     <rdf:Bag>
      <rdf:li rdf:parseType="Resource">
       <mwg-rs:Type>Focus</mwg-rs:Type>
       <mwg-rs:Area stArea:x="0.4" stArea:y="0.6" stArea:w="0.08" stArea:h="0.10" stArea:unit="normalized"/>
      </rdf:li>
      <rdf:li mwg-rs:Type="Face">
       <mwg-rs:Area><stArea:x>0.5</stArea:x><stArea:y>0.3</stArea:y><stArea:w>0.2</stArea:w><stArea:h>0.25</stArea:h></mwg-rs:Area>
      </rdf:li>
     </rdf:Bag>
    </mwg-rs:RegionList>
   </mwg-rs:Regions>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>"#;

        let mut jpg = vec![0xFF, 0xD8];
        let mut payload = b"http://ns.adobe.com/xap/1.0/\0".to_vec();
        payload.extend_from_slice(xmp.as_bytes());
        jpg.extend_from_slice(&[0xFF, 0xE1]);
        jpg.extend_from_slice(&((payload.len() + 2) as u16).to_be_bytes());
        jpg.extend_from_slice(&payload);
        jpg.extend_from_slice(&[0xFF, 0xDA, 0x00, 0x02, 0xFF, 0xD9]);

        let res = read_af_points_from_reader(&mut Cursor::new(&jpg));
        assert_eq!(res.source.as_deref(), Some("xmp_mwg"));
        assert_eq!(res.boxes.len(), 2);
        assert_eq!(res.boxes[0].kind, AfBoxKind::Active);
        assert!((res.boxes[0].cx - 0.4).abs() < 1e-6);
        assert!((res.boxes[0].cy - 0.6).abs() < 1e-6);
        assert_eq!(res.boxes[1].kind, AfBoxKind::Face);
        assert!((res.boxes[1].cx - 0.5).abs() < 1e-6);
        assert!((res.boxes[1].cy - 0.3).abs() < 1e-6);
    }

    #[test]
    fn test_orientation_projection() {
        let b = AfBox {
            cx: 0.25,
            cy: 0.10,
            width: 0.06,
            height: 0.04,
            kind: AfBoxKind::Active,
        };

        let p1 = project_af_box_to_orientation(&b, 1);
        assert!((p1.cx - 0.25).abs() < 1e-9 && (p1.cy - 0.10).abs() < 1e-9);

        let p3 = project_af_box_to_orientation(&b, 3);
        assert!((p3.cx - 0.75).abs() < 1e-9 && (p3.cy - 0.90).abs() < 1e-9);
        assert!((p3.width - 0.06).abs() < 1e-9 && (p3.height - 0.04).abs() < 1e-9);

        // 6 = 90° CW: (1.0 - cy, cx, h, w) = (0.90, 0.25, 0.04, 0.06)
        let p6 = project_af_box_to_orientation(&b, 6);
        assert!((p6.cx - 0.90).abs() < 1e-9 && (p6.cy - 0.25).abs() < 1e-9);
        assert!((p6.width - 0.04).abs() < 1e-9 && (p6.height - 0.06).abs() < 1e-9);

        // 8 = 270° CW: (cy, 1.0 - cx, h, w) = (0.10, 0.75, 0.04, 0.06)
        let p8 = project_af_box_to_orientation(&b, 8);
        assert!((p8.cx - 0.10).abs() < 1e-9 && (p8.cy - 0.75).abs() < 1e-9);
        assert!((p8.width - 0.04).abs() < 1e-9 && (p8.height - 0.06).abs() < 1e-9);
    }

    fn build_fujifilm_raf() -> Vec<u8> {
        let le = true;
        // Build Fujifilm MakerNote ("FUJIFILM" + LE u32 offset 12 + IFD)
        let mut mk = Vec::new();
        mk.extend_from_slice(b"FUJIFILM");
        write_u32(&mut mk, 12, le);
        write_u16(&mut mk, 3, le);
        // 0x1021 FocusMode = 0 (AF)
        push_entry(&mut mk, 0x1021, 3, 1, [0, 0, 0, 0], le);
        // 0x1023 FocusPixel = [3120, 2080] (inline 4 bytes)
        let mut fp = [0u8; 4];
        fp[0..2].copy_from_slice(&3120u16.to_le_bytes());
        fp[2..4].copy_from_slice(&2080u16.to_le_bytes());
        push_entry(&mut mk, 0x1023, 3, 2, fp, le);
        // 0x4103 FacePositions = [1000, 500, 1600, 1100] (8 bytes -> offset)
        let face_off_pos = mk.len() + 8;
        push_entry(&mut mk, 0x4103, 3, 4, [0; 4], le);
        write_u32(&mut mk, 0, le);

        let face_off = mk.len() as u32;
        patch_u32(&mut mk, face_off_pos, face_off, le);
        for v in [1000u16, 500, 1600, 1100] {
            write_u16(&mut mk, v, le);
        }

        // Build EXIF TIFF (LE) with Make="FUJIFILM\0", ExifIFD with 0xA002=6240, 0xA003=4160, 0x927C=mk
        let mut tiff = Vec::new();
        tiff.extend_from_slice(&[b'I', b'I', 0x2A, 0x00]);
        write_u32(&mut tiff, 8, le);
        write_u16(&mut tiff, 2, le);
        let make_off_pos = tiff.len() + 8;
        push_entry(&mut tiff, 0x010F, 2, 9, [0; 4], le);
        let exif_off_pos = tiff.len() + 8;
        push_entry(&mut tiff, 0x8769, 4, 1, [0; 4], le);
        write_u32(&mut tiff, 0, le);

        let make_off = tiff.len() as u32;
        tiff.extend_from_slice(b"FUJIFILM\0\0");
        patch_u32(&mut tiff, make_off_pos, make_off, le);

        let exif_off = tiff.len() as u32;
        patch_u32(&mut tiff, exif_off_pos, exif_off, le);
        write_u16(&mut tiff, 3, le);
        push_entry(&mut tiff, 0xA002, 4, 1, 6240u32.to_le_bytes(), le);
        push_entry(&mut tiff, 0xA003, 4, 1, 4160u32.to_le_bytes(), le);
        let mk_off_pos = tiff.len() + 8;
        push_entry(&mut tiff, 0x927C, 7, mk.len() as u32, [0; 4], le);
        write_u32(&mut tiff, 0, le);

        let mk_off = tiff.len() as u32;
        patch_u32(&mut tiff, mk_off_pos, mk_off, le);
        tiff.extend_from_slice(&mk);

        // Wrap EXIF TIFF in JPEG APP1
        let mut jpg = vec![0xFF, 0xD8, 0xFF, 0xE1];
        let payload_len = 6 + tiff.len();
        jpg.extend_from_slice(&((payload_len + 2) as u16).to_be_bytes());
        jpg.extend_from_slice(b"Exif\0\0");
        jpg.extend_from_slice(&tiff);
        jpg.extend_from_slice(&[0xFF, 0xDA, 0x00, 0x02, 0xFF, 0xD9]);

        // Wrap JPEG in RAF header ("FUJIFILMCCD-RAW " + JPEG offset at byte 84)
        let mut raf = vec![0u8; 96];
        raf[0..16].copy_from_slice(b"FUJIFILMCCD-RAW ");
        raf[84..88].copy_from_slice(&96u32.to_be_bytes());
        raf.extend_from_slice(&jpg);
        raf
    }

    fn build_olympus_orf() -> Vec<u8> {
        let le = true;
        // Build Olympus MakerNote ("OLYMPUS\0II" + 2 bytes version = 12 bytes, IFD at 12)
        let mut mk = Vec::new();
        mk.extend_from_slice(b"OLYMPUS\0II\x03\x00");
        write_u16(&mut mk, 1, le);
        // 0x2020 CameraSettings sub-IFD offset (relative to start of mk)
        let cs_off_pos = mk.len() + 8;
        push_entry(&mut mk, 0x2020, 4, 1, [0; 4], le);
        write_u32(&mut mk, 0, le);

        let cs_off = mk.len() as u32;
        patch_u32(&mut mk, cs_off_pos, cs_off, le);
        write_u16(&mut mk, 2, le);
        // 0x0301 FocusMode = [0] (not MF)
        push_entry(&mut mk, 0x0301, 3, 1, [0; 4], le);
        // 0x0305 AFPointSelected = rational64s[5] ([0/1, 25/100, 75/100, 0/1, 0/1])
        let af_off_pos = mk.len() + 8;
        push_entry(&mut mk, 0x0305, 10, 5, [0; 4], le);
        write_u32(&mut mk, 0, le);

        let af_off = mk.len() as u32;
        patch_u32(&mut mk, af_off_pos, af_off, le);
        for (num, den) in [(0i32, 1i32), (25, 100), (75, 100), (0, 1), (0, 1)] {
            write_u32(&mut mk, num as u32, le);
            write_u32(&mut mk, den as u32, le);
        }

        // Build ORF TIFF ("IIRO")
        let mut buf = Vec::new();
        buf.extend_from_slice(b"IIRO");
        write_u32(&mut buf, 8, le);
        write_u16(&mut buf, 2, le);
        let make_off_pos = buf.len() + 8;
        push_entry(&mut buf, 0x010F, 2, 19, [0; 4], le);
        let exif_off_pos = buf.len() + 8;
        push_entry(&mut buf, 0x8769, 4, 1, [0; 4], le);
        write_u32(&mut buf, 0, le);

        let make_off = buf.len() as u32;
        buf.extend_from_slice(b"OM Digital Solutions\0");
        patch_u32(&mut buf, make_off_pos, make_off, le);

        let exif_off = buf.len() as u32;
        patch_u32(&mut buf, exif_off_pos, exif_off, le);
        write_u16(&mut buf, 1, le);
        let mk_off_pos = buf.len() + 8;
        push_entry(&mut buf, 0x927C, 7, mk.len() as u32, [0; 4], le);
        write_u32(&mut buf, 0, le);

        let mk_off = buf.len() as u32;
        patch_u32(&mut buf, mk_off_pos, mk_off, le);
        buf.extend_from_slice(&mk);
        buf
    }

    fn build_panasonic_rw2() -> Vec<u8> {
        let le = true;
        // Build RW2 TIFF ("IIU\0") where Panasonic MakerNote offsets are relative to outer TIFF header
        let mut buf = Vec::new();
        buf.extend_from_slice(&[b'I', b'I', 0x55, 0x00]);
        write_u32(&mut buf, 8, le);
        write_u16(&mut buf, 2, le);
        let make_off_pos = buf.len() + 8;
        push_entry(&mut buf, 0x010F, 2, 10, [0; 4], le);
        let exif_off_pos = buf.len() + 8;
        push_entry(&mut buf, 0x8769, 4, 1, [0; 4], le);
        write_u32(&mut buf, 0, le);

        let make_off = buf.len() as u32;
        buf.extend_from_slice(b"Panasonic\0");
        patch_u32(&mut buf, make_off_pos, make_off, le);

        let exif_off = buf.len() as u32;
        patch_u32(&mut buf, exif_off_pos, exif_off, le);
        write_u16(&mut buf, 1, le);
        let mk_count_pos = buf.len() + 4;
        let mk_off_pos = buf.len() + 8;
        push_entry(&mut buf, 0x927C, 7, 0, [0; 4], le);
        write_u32(&mut buf, 0, le);

        let mk_off = buf.len() as u32;
        patch_u32(&mut buf, mk_off_pos, mk_off, le);
        buf.extend_from_slice(b"Panasonic\0\0\0");
        write_u16(&mut buf, 2, le);
        // 0x0007 FocusMode = 1 (AF)
        push_entry(&mut buf, 0x0007, 3, 1, [1, 0, 0, 0], le);
        // 0x004D AFPointPosition = rational64u[2] ([400/1000, 600/1000])
        let af_off_pos = buf.len() + 8;
        push_entry(&mut buf, 0x004D, 5, 2, [0; 4], le);
        write_u32(&mut buf, 0, le);

        let af_off = buf.len() as u32;
        patch_u32(&mut buf, af_off_pos, af_off, le);
        for (num, den) in [(400u32, 1000u32), (600, 1000)] {
            write_u32(&mut buf, num, le);
            write_u32(&mut buf, den, le);
        }

        let mk_len = (buf.len() as u32) - mk_off;
        patch_u32(&mut buf, mk_count_pos, mk_len, le);
        buf
    }

    fn build_ricoh_gr3_dng() -> Vec<u8> {
        let le = true;
        // Build Pentax/Ricoh MakerNote inside DNGPrivateData ("PENTAX \0II" + IFD at 10)
        let mut mk = Vec::new();
        mk.extend_from_slice(b"PENTAX \0II");
        write_u16(&mut mk, 3, le);
        // 0x000D FocusMode = 1 (AF)
        push_entry(&mut mk, 0x000D, 3, 1, [1, 0, 0, 0], le);

        // 0x040C AFInfoK3III: 14 u16 words (28 bytes)
        let mut af_words = [0u16; 14];
        af_words[0] = 1; // af_mode (AF)
        af_words[3] = 1; // num_af_points
        af_words[7] = 720; // frame_w
        af_words[8] = 480; // frame_h
        af_words[9] = 378; // x
        af_words[10] = 184; // y
        af_words[11] = 41; // w
        af_words[12] = 41; // h
        af_words[13] = 15; // flags
        let af_off_pos = mk.len() + 8;
        push_entry(&mut mk, 0x040C, 7, (af_words.len() * 2) as u32, [0; 4], le);

        // 0x040B FaceInfoK3III: 22 u32 words (88 bytes)
        let mut face_u32s = [0u32; 22];
        face_u32s[0] = 6000; // face_img_w
        face_u32s[1] = 4000; // face_img_h
        face_u32s[6] = 1; // faces_detected
        // Face1AArea at 10..14: [2291, 1143, 1343, 1359]
        face_u32s[10] = 2291;
        face_u32s[11] = 1143;
        face_u32s[12] = 1343;
        face_u32s[13] = 1359;
        // Face1AEye1 at 14..18: [2977, 1364, 347, 348]
        face_u32s[14] = 2977;
        face_u32s[15] = 1364;
        face_u32s[16] = 347;
        face_u32s[17] = 348;
        // Face1AEye2 at 18..22: [666, 500, 0, 0] -> must be ignored!
        face_u32s[18] = 666;
        face_u32s[19] = 500;
        face_u32s[20] = 0;
        face_u32s[21] = 0;
        let face_off_pos = mk.len() + 8;
        push_entry(&mut mk, 0x040B, 7, (face_u32s.len() * 4) as u32, [0; 4], le);
        write_u32(&mut mk, 0, le);

        let af_off = mk.len() as u32;
        patch_u32(&mut mk, af_off_pos, af_off, le);
        for w in af_words {
            write_u16(&mut mk, w, le);
        }

        let face_off = mk.len() as u32;
        patch_u32(&mut mk, face_off_pos, face_off, le);
        for v in face_u32s {
            write_u32(&mut mk, v, le);
        }

        // Build outer DNG TIFF with Make="RICOH IMAGING COMPANY, LTD.\0" and 0xC634=mk (no 0x927C)
        let mut buf = Vec::new();
        buf.extend_from_slice(&[b'I', b'I', 0x2A, 0x00]);
        write_u32(&mut buf, 8, le);
        write_u16(&mut buf, 2, le);
        let make_str = b"RICOH IMAGING COMPANY, LTD.\0";
        let make_off_pos = buf.len() + 8;
        push_entry(&mut buf, 0x010F, 2, make_str.len() as u32, [0; 4], le);
        let dng_off_pos = buf.len() + 8;
        push_entry(&mut buf, 0xC634, 1, mk.len() as u32, [0; 4], le);
        write_u32(&mut buf, 0, le);

        let make_off = buf.len() as u32;
        buf.extend_from_slice(make_str);
        patch_u32(&mut buf, make_off_pos, make_off, le);

        let dng_off = buf.len() as u32;
        patch_u32(&mut buf, dng_off_pos, dng_off, le);
        buf.extend_from_slice(&mk);
        buf
    }

    #[test]
    fn test_fujifilm_raf_focus_pixel_and_face() {
        let data = build_fujifilm_raf();
        let res = read_af_points_from_reader(&mut Cursor::new(&data));
        assert_eq!(res.source.as_deref(), Some("fujifilm"));
        assert!(!res.is_manual_focus);
        assert_eq!(res.boxes.len(), 2);

        let active = &res.boxes[0];
        assert_eq!(active.kind, AfBoxKind::Active);
        assert!((active.cx - 0.5).abs() < 1e-6);
        assert!((active.cy - 0.5).abs() < 1e-6);
        assert!((active.width - 0.0).abs() < 1e-6);
        assert!((active.height - 0.0).abs() < 1e-6);

        let face = &res.boxes[1];
        assert_eq!(face.kind, AfBoxKind::Face);
        assert!((face.cx - 1300.0 / 6240.0).abs() < 1e-6);
        assert!((face.cy - 800.0 / 4160.0).abs() < 1e-6);
        assert!((face.width - 600.0 / 6240.0).abs() < 1e-6);
        assert!((face.height - 600.0 / 4160.0).abs() < 1e-6);
    }

    #[test]
    fn test_olympus_orf_camera_settings_af_point() {
        let data = build_olympus_orf();
        let res = read_af_points_from_reader(&mut Cursor::new(&data));
        assert_eq!(res.source.as_deref(), Some("olympus"));
        assert!(!res.is_manual_focus);
        assert_eq!(res.boxes.len(), 1);
        let b = &res.boxes[0];
        assert_eq!(b.kind, AfBoxKind::Active);
        assert!((b.cx - 0.25).abs() < 1e-6);
        assert!((b.cy - 0.75).abs() < 1e-6);
    }

    #[test]
    fn test_panasonic_rw2_af_point_position() {
        let data = build_panasonic_rw2();
        let res = read_af_points_from_reader(&mut Cursor::new(&data));
        assert_eq!(res.source.as_deref(), Some("panasonic"));
        assert!(!res.is_manual_focus);
        assert_eq!(res.boxes.len(), 1);
        let b = &res.boxes[0];
        assert_eq!(b.kind, AfBoxKind::Active);
        assert!((b.cx - 0.4).abs() < 1e-6);
        assert!((b.cy - 0.6).abs() < 1e-6);
    }

    #[test]
    fn test_ricoh_gr3_dng_private_data_af_face_and_eye() {
        let data = build_ricoh_gr3_dng();
        let res = read_af_points_from_reader(&mut Cursor::new(&data));
        assert_eq!(res.source.as_deref(), Some("ricoh_pentax"));
        assert!(!res.is_manual_focus);
        // Active AF box + Face + Eye1 (Eye2 has w=0, h=0 and must be ignored)
        assert_eq!(res.boxes.len(), 3);

        let active = &res.boxes[0];
        assert_eq!(active.kind, AfBoxKind::Active);
        assert!((active.cx - 378.0 / 720.0).abs() < 1e-6);
        assert!((active.cy - 184.0 / 480.0).abs() < 1e-6);
        assert!((active.width - 41.0 / 720.0).abs() < 1e-6);
        assert!((active.height - 41.0 / 480.0).abs() < 1e-6);

        let face = &res.boxes[1];
        assert_eq!(face.kind, AfBoxKind::Face);
        assert!((face.cx - (2291.0 + 1343.0 / 2.0) / 6000.0).abs() < 1e-6);
        assert!((face.cy - (1143.0 + 1359.0 / 2.0) / 4000.0).abs() < 1e-6);
        assert!((face.width - 1343.0 / 6000.0).abs() < 1e-6);
        assert!((face.height - 1359.0 / 4000.0).abs() < 1e-6);

        let eye = &res.boxes[2];
        assert_eq!(eye.kind, AfBoxKind::Eye);
        assert!((eye.cx - (2977.0 + 347.0 / 2.0) / 6000.0).abs() < 1e-6);
        assert!((eye.cy - (1364.0 + 348.0 / 2.0) / 4000.0).abs() < 1e-6);
        assert!((eye.width - 347.0 / 6000.0).abs() < 1e-6);
        assert!((eye.height - 348.0 / 4000.0).abs() < 1e-6);
    }

    #[test]
    fn test_corrupt_and_truncated_makernotes_do_not_panic() {
        let sony_full = build_sony_tiff(2, [6000, 4000, 1500, 1000], Some([300, 200]));
        let canon_full = build_canon_cr3();
        let nikon_full = build_nikon_tiff(b"0100", 1, 0x10);
        let fuji_full = build_fujifilm_raf();
        let olympus_full = build_olympus_orf();
        let panasonic_full = build_panasonic_rw2();
        let ricoh_full = build_ricoh_gr3_dng();

        for full in [
            &sony_full,
            &canon_full,
            &nikon_full,
            &fuji_full,
            &olympus_full,
            &panasonic_full,
            &ricoh_full,
        ] {
            for cut in [0, 4, 8, 16, 32, full.len() / 2, full.len().saturating_sub(5)] {
                let truncated = &full[..cut.min(full.len())];
                let _ = read_af_points_from_reader(&mut Cursor::new(truncated));
            }
        }
    }
}
