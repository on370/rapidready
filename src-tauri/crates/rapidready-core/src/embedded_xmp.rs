use std::collections::{HashMap, HashSet, VecDeque};
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

use flate2::read::ZlibDecoder;

use crate::culling::CullingState;

/// Hard upper bound for any single embedded XMP XML payload (1 MB).
const MAX_XMP_BYTES: usize = 1024 * 1024;
/// Hard upper bound for JPEG header scanning before giving up (4 MB).
const MAX_JPEG_HEADER_SCAN_BYTES: u64 = 4 * 1024 * 1024;
/// Maximum number of TIFF IFDs to visit (cycle / malformed file guard).
const MAX_TIFF_IFD_HOPS: usize = 16;
/// Maximum recursion depth for ISOBMFF container boxes.
const MAX_ISOBMFF_DEPTH: usize = 4;

const JPEG_XMP_PREFIX: &[u8] = b"http://ns.adobe.com/xap/1.0/\0";
const JPEG_EXT_XMP_PREFIX: &[u8] = b"http://ns.adobe.com/xmp/extension/\0";
const PNG_XMP_KEYWORD: &[u8] = b"XML:com.adobe.xmp\0";
const ADOBE_XMP_UUID: [u8; 16] = [
    0xBE, 0x7A, 0xCF, 0xCB, 0x97, 0xA9, 0x42, 0xE8, 0x9C, 0x71, 0x99, 0x94, 0x91, 0xE3, 0xAF, 0xAC,
];

/// Read-only bounded extractor for embedded XMP XML inside common photo/video containers.
/// Never reads full pixel/media payloads; dispatches strictly by magic bytes.
pub fn extract_embedded_xmp_xml(path: &Path) -> Option<String> {
    let mut file = File::open(path).ok()?;
    extract_embedded_xmp_from_reader(&mut file)
}

/// Reader-based entry point for container-level embedded XMP extraction (testable in-memory).
pub fn extract_embedded_xmp_from_reader<R: Read + Seek>(reader: &mut R) -> Option<String> {
    let file_len = reader.seek(SeekFrom::End(0)).ok()?;
    if file_len < 8 {
        return None;
    }
    reader.seek(SeekFrom::Start(0)).ok()?;

    let mut header = [0u8; 12];
    let n = read_up_to(reader, &mut header).ok()?;
    if n < 4 {
        return None;
    }

    // 1. JPEG (FF D8)
    if header[0] == 0xFF && header[1] == 0xD8 {
        return extract_jpeg_xmp(reader, file_len);
    }

    // 2. PNG (\x89PNG\r\n\x1a\n)
    if n >= 8 && &header[0..8] == b"\x89PNG\r\n\x1a\n" {
        return extract_png_xmp(reader, file_len);
    }

    // 3. WebP (RIFF....WEBP)
    if n >= 12 && &header[0..4] == b"RIFF" && &header[8..12] == b"WEBP" {
        return extract_webp_xmp(reader, file_len);
    }

    // 4. ISOBMFF (CR3, HEIC/HEIF, AVIF, MP4/MOV: ftyp box at start)
    if n >= 8 && &header[4..8] == b"ftyp" {
        return extract_isobmff_xmp(reader, file_len);
    }

    // 5. TIFF / DNG / TIFF-based RAWs (II\x2A\x00, MM\x00\x2A, RW2 II\x55\x00, ORF IIRO/IIRS)
    if is_tiff_magic(&header[0..4]) {
        let little_endian = header[0] == b'I';
        return extract_tiff_xmp(reader, file_len, little_endian);
    }

    None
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

fn bytes_to_xmp_string(bytes: &[u8]) -> Option<String> {
    let trimmed = bytes
        .iter()
        .rposition(|&b| b != 0)
        .map(|idx| &bytes[..=idx])
        .unwrap_or(&[]);
    if trimmed.is_empty() || trimmed.len() > MAX_XMP_BYTES {
        return None;
    }
    std::str::from_utf8(trimmed)
        .ok()
        .map(|s| s.to_string())
        .or_else(|| Some(String::from_utf8_lossy(trimmed).into_owned()))
}

// ---------------------------------------------------------------------------
// 1. JPEG (APP1 Standard + Extended XMP)
// ---------------------------------------------------------------------------
fn extract_jpeg_xmp<R: Read + Seek>(reader: &mut R, file_len: u64) -> Option<String> {
    reader.seek(SeekFrom::Start(2)).ok()?;
    let scan_limit = file_len.min(MAX_JPEG_HEADER_SCAN_BYTES);

    let mut standard_xmp: Option<String> = None;
    struct ExtAccum {
        total_len: usize,
        buf: Vec<u8>,
        written: usize,
    }
    let mut extended: HashMap<[u8; 32], ExtAccum> = HashMap::new();

    loop {
        let pos = reader.stream_position().ok()?;
        if pos >= scan_limit {
            break;
        }

        // Find next 0xFF marker byte
        let mut b = [0u8; 1];
        if reader.read_exact(&mut b).is_err() {
            break;
        }
        if b[0] != 0xFF {
            continue;
        }

        // Skip fill 0xFF bytes
        let mut marker = 0xFF;
        while marker == 0xFF {
            if reader.read_exact(&mut b).is_err() {
                marker = 0;
                break;
            }
            marker = b[0];
        }
        if marker == 0 || marker == 0xDA || marker == 0xD9 {
            // SOS (0xDA) or EOI (0xD9) -> stop immediately before image scan data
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
        let seg_end = seg_start.saturating_add(payload_len as u64);
        if seg_end > file_len {
            break;
        }

        if marker == 0xE1 && payload_len <= MAX_XMP_BYTES {
            let mut payload = vec![0u8; payload_len];
            if reader.read_exact(&mut payload).is_err() {
                break;
            }
            if payload.starts_with(JPEG_XMP_PREFIX) {
                if standard_xmp.is_none() {
                    standard_xmp = bytes_to_xmp_string(&payload[JPEG_XMP_PREFIX.len()..]);
                }
            } else if payload.starts_with(JPEG_EXT_XMP_PREFIX) {
                let rest = &payload[JPEG_EXT_XMP_PREFIX.len()..];
                if rest.len() > 40 {
                    let mut guid = [0u8; 32];
                    guid.copy_from_slice(&rest[0..32]);
                    let full_len = u32::from_be_bytes([rest[32], rest[33], rest[34], rest[35]]) as usize;
                    let offset = u32::from_be_bytes([rest[36], rest[37], rest[38], rest[39]]) as usize;
                    let chunk = &rest[40..];
                    if full_len > 0
                        && full_len <= MAX_XMP_BYTES
                        && offset.checked_add(chunk.len()).is_some_and(|end| end <= full_len)
                    {
                        let acc = extended.entry(guid).or_insert_with(|| ExtAccum {
                            total_len: full_len,
                            buf: vec![0u8; full_len],
                            written: 0,
                        });
                        if acc.total_len == full_len {
                            acc.buf[offset..offset + chunk.len()].copy_from_slice(chunk);
                            acc.written = acc.written.saturating_add(chunk.len());
                        }
                    }
                }
            }
        } else if reader.seek(SeekFrom::Start(seg_end)).is_err() {
            break;
        }
    }

    let mut out = standard_xmp?;
    for (_, acc) in extended {
        if acc.written > 0 && out.len().saturating_add(acc.buf.len()) <= MAX_XMP_BYTES {
            if let Some(ext_str) = bytes_to_xmp_string(&acc.buf) {
                out.push('\n');
                out.push_str(&ext_str);
            }
        }
    }
    Some(out)
}

// ---------------------------------------------------------------------------
// 2. TIFF / DNG / TIFF-based RAWs (Tag 0x02BC XMLPacket)
// ---------------------------------------------------------------------------
fn extract_tiff_xmp<R: Read + Seek>(
    reader: &mut R,
    file_len: u64,
    le: bool,
) -> Option<String> {
    reader.seek(SeekFrom::Start(4)).ok()?;
    let mut off_buf = [0u8; 4];
    reader.read_exact(&mut off_buf).ok()?;
    let ifd0_off = read_u32(off_buf, le) as u64;
    if ifd0_off == 0 || ifd0_off >= file_len {
        return None;
    }

    let mut queue = VecDeque::new();
    let mut visited = HashSet::new();
    queue.push_back(ifd0_off);

    let mut hops = 0;
    while let Some(ifd_off) = queue.pop_front() {
        if hops >= MAX_TIFF_IFD_HOPS || !visited.insert(ifd_off) {
            continue;
        }
        if ifd_off + 2 > file_len {
            continue;
        }
        hops += 1;

        if reader.seek(SeekFrom::Start(ifd_off)).is_err() {
            continue;
        }
        let mut count_buf = [0u8; 2];
        if reader.read_exact(&mut count_buf).is_err() {
            continue;
        }
        let num_entries = read_u16(count_buf, le) as usize;
        if num_entries == 0 || num_entries > 4096 {
            continue;
        }

        let entries_bytes = num_entries * 12;
        if ifd_off + 2 + entries_bytes as u64 > file_len {
            continue;
        }
        let mut table = vec![0u8; entries_bytes];
        if reader.read_exact(&mut table).is_err() {
            continue;
        }

        // Read next IFD offset right after entries
        let mut next_ifd_buf = [0u8; 4];
        if ifd_off + 2 + entries_bytes as u64 + 4 <= file_len
            && reader.read_exact(&mut next_ifd_buf).is_ok()
        {
            let next_off = read_u32(next_ifd_buf, le) as u64;
            if next_off > 0 && next_off < file_len {
                queue.push_back(next_off);
            }
        }

        for i in 0..num_entries {
            let e = &table[i * 12..(i + 1) * 12];
            let tag = read_u16([e[0], e[1]], le);
            let typ = read_u16([e[2], e[3]], le);
            let count = read_u32([e[4], e[5], e[6], e[7]], le) as usize;
            let val_or_off = [e[8], e[9], e[10], e[11]];

            // Tag 0x02BC = XMLPacket (BYTE=1, ASCII=2, UNDEFINED=7)
            if tag == 0x02BC && matches!(typ, 1 | 2 | 7) && count > 0 && count <= MAX_XMP_BYTES {
                if count <= 4 {
                    if let Some(xml) = bytes_to_xmp_string(&val_or_off[..count]) {
                        return Some(xml);
                    }
                } else {
                    let data_off = read_u32(val_or_off, le) as u64;
                    if data_off.checked_add(count as u64).is_some_and(|end| end <= file_len)
                        && reader.seek(SeekFrom::Start(data_off)).is_ok()
                    {
                        let mut buf = vec![0u8; count];
                        if reader.read_exact(&mut buf).is_ok() {
                            if let Some(xml) = bytes_to_xmp_string(&buf) {
                                return Some(xml);
                            }
                        }
                    }
                }
            }

            // Tag 0x014A = SubIFDs (LONG=4, IFD=13)
            if tag == 0x014A && matches!(typ, 4 | 13) && count > 0 {
                if count == 1 {
                    let sub_off = read_u32(val_or_off, le) as u64;
                    if sub_off > 0 && sub_off < file_len {
                        queue.push_back(sub_off);
                    }
                } else if count <= 16 {
                    let arr_off = read_u32(val_or_off, le) as u64;
                    let byte_len = count * 4;
                    if arr_off.checked_add(byte_len as u64).is_some_and(|end| end <= file_len)
                        && reader.seek(SeekFrom::Start(arr_off)).is_ok()
                    {
                        let mut sub_buf = vec![0u8; byte_len];
                        if reader.read_exact(&mut sub_buf).is_ok() {
                            for j in 0..count {
                                let s = read_u32(
                                    [
                                        sub_buf[j * 4],
                                        sub_buf[j * 4 + 1],
                                        sub_buf[j * 4 + 2],
                                        sub_buf[j * 4 + 3],
                                    ],
                                    le,
                                ) as u64;
                                if s > 0 && s < file_len {
                                    queue.push_back(s);
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    None
}

#[inline]
fn read_u16(b: [u8; 2], le: bool) -> u16 {
    if le {
        u16::from_le_bytes(b)
    } else {
        u16::from_be_bytes(b)
    }
}

#[inline]
fn read_u32(b: [u8; 4], le: bool) -> u32 {
    if le {
        u32::from_le_bytes(b)
    } else {
        u32::from_be_bytes(b)
    }
}

// ---------------------------------------------------------------------------
// 3. PNG (iTXt "XML:com.adobe.xmp\0", uncompressed or zlib-compressed)
// ---------------------------------------------------------------------------
fn extract_png_xmp<R: Read + Seek>(reader: &mut R, file_len: u64) -> Option<String> {
    reader.seek(SeekFrom::Start(8)).ok()?;

    loop {
        let pos = reader.stream_position().ok()?;
        if pos + 12 > file_len {
            break;
        }
        let mut hdr = [0u8; 8];
        if reader.read_exact(&mut hdr).is_err() {
            break;
        }
        let len = u32::from_be_bytes([hdr[0], hdr[1], hdr[2], hdr[3]]) as usize;
        let chunk_type = &hdr[4..8];

        // Stop immediately before image data or at end of file
        if chunk_type == b"IDAT" || chunk_type == b"IEND" {
            break;
        }

        let next_pos = pos.checked_add(8)?.checked_add(len as u64)?.checked_add(4)?;
        if next_pos > file_len {
            break;
        }

        if chunk_type == b"iTXt" && len > PNG_XMP_KEYWORD.len() + 4 && len <= MAX_XMP_BYTES {
            let mut data = vec![0u8; len];
            if reader.read_exact(&mut data).is_err() {
                break;
            }
            if data.starts_with(PNG_XMP_KEYWORD) {
                let mut cursor = PNG_XMP_KEYWORD.len();
                if cursor + 2 <= data.len() {
                    let compression_flag = data[cursor];
                    let compression_method = data[cursor + 1];
                    cursor += 2;
                    // Skip language tag (NUL-terminated)
                    if let Some(rel_lang_nul) = data[cursor..].iter().position(|&b| b == 0) {
                        cursor += rel_lang_nul + 1;
                        // Skip translated keyword (NUL-terminated)
                        if let Some(rel_kw_nul) = data[cursor..].iter().position(|&b| b == 0) {
                            cursor += rel_kw_nul + 1;
                            let text_bytes = &data[cursor..];
                            if compression_flag == 0 {
                                if let Some(xml) = bytes_to_xmp_string(text_bytes) {
                                    return Some(xml);
                                }
                            } else if compression_flag == 1 && compression_method == 0 {
                                let mut decoder =
                                    ZlibDecoder::new(text_bytes).take((MAX_XMP_BYTES + 1) as u64);
                                let mut decoded = Vec::new();
                                if decoder.read_to_end(&mut decoded).is_ok()
                                    && decoded.len() <= MAX_XMP_BYTES
                                {
                                    if let Some(xml) = bytes_to_xmp_string(&decoded) {
                                        return Some(xml);
                                    }
                                }
                            }
                        }
                    }
                }
            }
            // Skip 4-byte CRC
            if reader.seek(SeekFrom::Start(next_pos)).is_err() {
                break;
            }
        } else if reader.seek(SeekFrom::Start(next_pos)).is_err() {
            break;
        }
    }

    None
}

// ---------------------------------------------------------------------------
// 4. ISOBMFF (CR3, HEIC/HEIF, AVIF, MP4/MOV: Adobe XMP uuid box)
// ---------------------------------------------------------------------------
fn extract_isobmff_xmp<R: Read + Seek>(reader: &mut R, file_len: u64) -> Option<String> {
    scan_isobmff_boxes(reader, 0, file_len, 0)
}

fn scan_isobmff_boxes<R: Read + Seek>(
    reader: &mut R,
    start: u64,
    end: u64,
    depth: usize,
) -> Option<String> {
    if depth > MAX_ISOBMFF_DEPTH || start >= end {
        return None;
    }

    let mut pos = start;
    while pos + 8 <= end {
        if reader.seek(SeekFrom::Start(pos)).is_err() {
            break;
        }
        let mut hdr = [0u8; 8];
        if reader.read_exact(&mut hdr).is_err() {
            break;
        }
        let raw_size = u32::from_be_bytes([hdr[0], hdr[1], hdr[2], hdr[3]]) as u64;
        let box_type = [hdr[4], hdr[5], hdr[6], hdr[7]];

        let (box_size, header_len) = if raw_size == 1 {
            if pos + 16 > end {
                break;
            }
            let mut ext = [0u8; 8];
            if reader.read_exact(&mut ext).is_err() {
                break;
            }
            (u64::from_be_bytes(ext), 16u64)
        } else if raw_size == 0 {
            (end - pos, 8u64)
        } else {
            (raw_size, 8u64)
        };

        if box_size < header_len {
            break;
        }
        let box_end = match pos.checked_add(box_size) {
            Some(v) if v <= end => v,
            _ => break,
        };
        let payload_start = pos + header_len;

        // Always skip media data payloads without reading
        if &box_type == b"mdat" {
            pos = box_end;
            continue;
        }

        if &box_type == b"uuid" && payload_start + 16 <= box_end {
            let mut uuid = [0u8; 16];
            if reader.read_exact(&mut uuid).is_ok() && uuid == ADOBE_XMP_UUID {
                let xmp_len = (box_end - (payload_start + 16)) as usize;
                if xmp_len > 0 && xmp_len <= MAX_XMP_BYTES {
                    let mut buf = vec![0u8; xmp_len];
                    if reader.read_exact(&mut buf).is_ok() {
                        if let Some(xml) = bytes_to_xmp_string(&buf) {
                            return Some(xml);
                        }
                    }
                }
            }
        } else if &box_type == b"moov" || &box_type == b"udta" {
            if let Some(xml) = scan_isobmff_boxes(reader, payload_start, box_end, depth + 1) {
                return Some(xml);
            }
        } else if &box_type == b"meta" && payload_start + 4 <= box_end {
            // FullBox: skip 4-byte version/flags header before child boxes
            if let Some(xml) = scan_isobmff_boxes(reader, payload_start + 4, box_end, depth + 1) {
                return Some(xml);
            }
        }

        pos = box_end;
    }

    None
}

// ---------------------------------------------------------------------------
// 5. WebP (RIFF "XMP " chunk)
// ---------------------------------------------------------------------------
fn extract_webp_xmp<R: Read + Seek>(reader: &mut R, file_len: u64) -> Option<String> {
    reader.seek(SeekFrom::Start(12)).ok()?;

    loop {
        let pos = reader.stream_position().ok()?;
        if pos + 8 > file_len {
            break;
        }
        let mut hdr = [0u8; 8];
        if reader.read_exact(&mut hdr).is_err() {
            break;
        }
        let fourcc = &hdr[0..4];
        let chunk_size = u32::from_le_bytes([hdr[4], hdr[5], hdr[6], hdr[7]]) as usize;
        let padded_size = chunk_size + (chunk_size & 1);
        let next_pos = match pos.checked_add(8).and_then(|v| v.checked_add(padded_size as u64)) {
            Some(v) if v <= file_len => v,
            _ => break,
        };

        if fourcc == b"XMP " && chunk_size > 0 && chunk_size <= MAX_XMP_BYTES {
            let mut buf = vec![0u8; chunk_size];
            if reader.read_exact(&mut buf).is_ok() {
                if let Some(xml) = bytes_to_xmp_string(&buf) {
                    return Some(xml);
                }
            }
        }

        if reader.seek(SeekFrom::Start(next_pos)).is_err() {
            break;
        }
    }

    None
}

// ---------------------------------------------------------------------------
// Embedded XMP Culling & GPS Resolution with Noise-Guard
// ---------------------------------------------------------------------------

/// Returns true only if the embedded XMP contains actual user culling or editorial metadata.
/// Prevents empty camera-written XMP blocks (e.g. only CreatorTool / Orientation / DateCreated)
/// from triggering an `embedded_xmp` badge or polluting the catalog.
pub fn is_meaningful_embedded_culling(state: &CullingState) -> bool {
    state.flag.is_some()
        || state.rating > 0
        || state.color.is_some()
        || !state.tags.is_empty()
        || state.artist.is_some()
        || state.copyright.is_some()
        || state.usage_terms.is_some()
        || state.title.is_some()
        || state.description.is_some()
}

/// Reads culling and editorial metadata from embedded XMP inside `path` (strictly read-only).
/// Strips `orientation` and `date_override` so camera/Lightroom embedded tags never cause
/// double-rotations or bogus manual date-override badges.
pub fn read_embedded_xmp_culling(path: &Path) -> Option<CullingState> {
    let xml = extract_embedded_xmp_xml(path)?;
    let mut state = crate::culling_xmp::parse_sidecar_xmp(&xml);
    state.orientation = None;
    state.date_override = None;
    state.rating_set_by_user = false;
    if !is_meaningful_embedded_culling(&state) {
        return None;
    }
    state.sidecar_source = Some("embedded_xmp".to_string());
    Some(state)
}

/// Reads GPS coordinates from embedded XMP inside `path` (strictly read-only).
pub fn read_embedded_xmp_gps(path: &Path) -> Option<(Option<f64>, Option<f64>, Option<f64>)> {
    let xml = extract_embedded_xmp_xml(path)?;
    crate::culling_xmp::read_xmp_gps_from_str(&xml)
}

#[cfg(test)]
mod tests {
    use super::*;
    use flate2::write::ZlibEncoder;
    use flate2::Compression;
    use std::io::{Cursor, Write};

    const SAMPLE_XMP: &str = r#"<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:xmp="http://ns.adobe.com/xap/1.0/"
    xmlns:dc="http://purl.org/dc/elements/1.1/"
    xmlns:lr="http://ns.adobe.com/lightroom/1.0/"
    xmlns:tiff="http://ns.adobe.com/tiff/1.0/"
    xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/"
    xmp:Rating="4"
    xmp:Label="Green"
    tiff:Orientation="6"
    photoshop:DateCreated="2025-07-01T10:00:00">
   <dc:subject><rdf:Bag><rdf:li>Italy</rdf:li><rdf:li>Summer</rdf:li></rdf:Bag></dc:subject>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>"#;

    const HIERARCHICAL_ONLY_XMP: &str = r#"<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:xmp="http://ns.adobe.com/xap/1.0/"
    xmlns:lr="http://ns.adobe.com/lightroom/1.0/"
    xmp:Rating="5">
   <lr:hierarchicalSubject>
    <rdf:Bag>
     <rdf:li>Places|Europe|Tuscany</rdf:li>
     <rdf:li>Events|Vacation</rdf:li>
     <rdf:li>rr:pick</rdf:li>
    </rdf:Bag>
   </lr:hierarchicalSubject>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>"#;

    const NOISE_ONLY_XMP: &str = r#"<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:xmp="http://ns.adobe.com/xap/1.0/"
    xmlns:tiff="http://ns.adobe.com/tiff/1.0/"
    xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/"
    xmp:CreatorTool="Adobe Lightroom Classic 13.0"
    tiff:Orientation="6"
    photoshop:DateCreated="2025-07-01T10:00:00">
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>"#;

    fn build_synthetic_jpeg(xmp: &str) -> Vec<u8> {
        let mut out = vec![0xFF, 0xD8]; // SOI
        let mut payload = Vec::new();
        payload.extend_from_slice(JPEG_XMP_PREFIX);
        payload.extend_from_slice(xmp.as_bytes());
        let seg_len = (payload.len() + 2) as u16;
        out.extend_from_slice(&[0xFF, 0xE1]);
        out.extend_from_slice(&seg_len.to_be_bytes());
        out.extend_from_slice(&payload);
        out.extend_from_slice(&[0xFF, 0xDA, 0x00, 0x02, 0xFF, 0xD9]); // SOS + EOI
        out
    }

    fn build_synthetic_tiff(xmp: &str, le: bool) -> Vec<u8> {
        let xmp_bytes = xmp.as_bytes();
        let ifd_off: u32 = 8;
        // 8 byte header + 2 byte count + 12 byte entry + 4 byte next IFD = 26
        let data_off: u32 = 26;
        let mut out = Vec::new();
        if le {
            out.extend_from_slice(&[b'I', b'I', 0x2A, 0x00]);
            out.extend_from_slice(&ifd_off.to_le_bytes());
            out.extend_from_slice(&1u16.to_le_bytes());
            out.extend_from_slice(&0x02BCu16.to_le_bytes());
            out.extend_from_slice(&1u16.to_le_bytes()); // BYTE
            out.extend_from_slice(&(xmp_bytes.len() as u32).to_le_bytes());
            out.extend_from_slice(&data_off.to_le_bytes());
            out.extend_from_slice(&0u32.to_le_bytes());
        } else {
            out.extend_from_slice(&[b'M', b'M', 0x00, 0x2A]);
            out.extend_from_slice(&ifd_off.to_be_bytes());
            out.extend_from_slice(&1u16.to_be_bytes());
            out.extend_from_slice(&0x02BCu16.to_be_bytes());
            out.extend_from_slice(&1u16.to_be_bytes()); // BYTE
            out.extend_from_slice(&(xmp_bytes.len() as u32).to_be_bytes());
            out.extend_from_slice(&data_off.to_be_bytes());
            out.extend_from_slice(&0u32.to_be_bytes());
        }
        out.extend_from_slice(xmp_bytes);
        out
    }

    fn build_synthetic_png(xmp: &str, compressed: bool) -> Vec<u8> {
        let mut out = Vec::new();
        out.extend_from_slice(b"\x89PNG\r\n\x1a\n");

        let mut itxt = Vec::new();
        itxt.extend_from_slice(PNG_XMP_KEYWORD);
        if compressed {
            itxt.push(1); // compression_flag = 1
            itxt.push(0); // compression_method = 0 (zlib)
            itxt.push(0); // empty language tag
            itxt.push(0); // empty translated keyword
            let mut enc = ZlibEncoder::new(Vec::new(), Compression::default());
            enc.write_all(xmp.as_bytes()).unwrap();
            itxt.extend_from_slice(&enc.finish().unwrap());
        } else {
            itxt.push(0);
            itxt.push(0);
            itxt.push(0);
            itxt.push(0);
            itxt.extend_from_slice(xmp.as_bytes());
        }

        out.extend_from_slice(&(itxt.len() as u32).to_be_bytes());
        out.extend_from_slice(b"iTXt");
        out.extend_from_slice(&itxt);
        out.extend_from_slice(&[0u8; 4]); // dummy CRC

        // IDAT + IEND
        out.extend_from_slice(&4u32.to_be_bytes());
        out.extend_from_slice(b"IDAT");
        out.extend_from_slice(&[1, 2, 3, 4]);
        out.extend_from_slice(&[0u8; 4]);
        out.extend_from_slice(&0u32.to_be_bytes());
        out.extend_from_slice(b"IEND");
        out.extend_from_slice(&[0u8; 4]);
        out
    }

    fn build_synthetic_isobmff(xmp: &str) -> Vec<u8> {
        let mut out = Vec::new();
        // ftyp box (16 bytes)
        out.extend_from_slice(&16u32.to_be_bytes());
        out.extend_from_slice(b"ftyp");
        out.extend_from_slice(b"crx \x00\x00\x00\x01");

        // Large mdat box that must be skipped without reading
        let mdat_payload = vec![0xAAu8; 4096];
        out.extend_from_slice(&((8 + mdat_payload.len()) as u32).to_be_bytes());
        out.extend_from_slice(b"mdat");
        out.extend_from_slice(&mdat_payload);

        // moov box containing uuid XMP box
        let uuid_size = (8 + 16 + xmp.len()) as u32;
        let moov_size = 8 + uuid_size;
        out.extend_from_slice(&moov_size.to_be_bytes());
        out.extend_from_slice(b"moov");
        out.extend_from_slice(&uuid_size.to_be_bytes());
        out.extend_from_slice(b"uuid");
        out.extend_from_slice(&ADOBE_XMP_UUID);
        out.extend_from_slice(xmp.as_bytes());
        out
    }

    fn build_synthetic_webp(xmp: &str) -> Vec<u8> {
        let mut chunks = Vec::new();
        chunks.extend_from_slice(b"VP8 ");
        chunks.extend_from_slice(&4u32.to_le_bytes());
        chunks.extend_from_slice(&[0u8; 4]);

        chunks.extend_from_slice(b"XMP ");
        chunks.extend_from_slice(&(xmp.len() as u32).to_le_bytes());
        chunks.extend_from_slice(xmp.as_bytes());
        if xmp.len() % 2 == 1 {
            chunks.push(0);
        }

        let mut out = Vec::new();
        out.extend_from_slice(b"RIFF");
        out.extend_from_slice(&((4 + chunks.len()) as u32).to_le_bytes());
        out.extend_from_slice(b"WEBP");
        out.extend_from_slice(&chunks);
        out
    }

    #[test]
    fn extracts_xmp_from_all_supported_containers() {
        // JPEG
        let jpg = build_synthetic_jpeg(SAMPLE_XMP);
        let xml = extract_embedded_xmp_from_reader(&mut Cursor::new(&jpg)).expect("JPEG XMP");
        let parsed = crate::culling_xmp::parse_sidecar_xmp(&xml);
        assert_eq!(parsed.rating, 4);
        assert_eq!(parsed.color.as_deref(), Some("green"));
        assert_eq!(parsed.tags, vec!["Italy".to_string(), "Summer".to_string()]);

        // TIFF Little-Endian
        let tiff_le = build_synthetic_tiff(SAMPLE_XMP, true);
        let xml = extract_embedded_xmp_from_reader(&mut Cursor::new(&tiff_le)).expect("TIFF LE XMP");
        assert_eq!(crate::culling_xmp::parse_sidecar_xmp(&xml).rating, 4);

        // TIFF Big-Endian
        let tiff_be = build_synthetic_tiff(HIERARCHICAL_ONLY_XMP, false);
        let xml = extract_embedded_xmp_from_reader(&mut Cursor::new(&tiff_be)).expect("TIFF BE XMP");
        let parsed = crate::culling_xmp::parse_sidecar_xmp(&xml);
        assert_eq!(parsed.rating, 5);
        assert_eq!(parsed.flag, Some(1));
        assert_eq!(parsed.tags, vec!["Tuscany".to_string(), "Vacation".to_string()]);

        // PNG uncompressed & zlib compressed
        let png_plain = build_synthetic_png(SAMPLE_XMP, false);
        let xml = extract_embedded_xmp_from_reader(&mut Cursor::new(&png_plain)).expect("PNG plain XMP");
        assert_eq!(crate::culling_xmp::parse_sidecar_xmp(&xml).rating, 4);

        let png_zlib = build_synthetic_png(SAMPLE_XMP, true);
        let xml = extract_embedded_xmp_from_reader(&mut Cursor::new(&png_zlib)).expect("PNG zlib XMP");
        assert_eq!(crate::culling_xmp::parse_sidecar_xmp(&xml).rating, 4);

        // ISOBMFF (skipping mdat)
        let iso = build_synthetic_isobmff(SAMPLE_XMP);
        let xml = extract_embedded_xmp_from_reader(&mut Cursor::new(&iso)).expect("ISOBMFF XMP");
        assert_eq!(crate::culling_xmp::parse_sidecar_xmp(&xml).color.as_deref(), Some("green"));

        // WebP
        let webp = build_synthetic_webp(SAMPLE_XMP);
        let xml = extract_embedded_xmp_from_reader(&mut Cursor::new(&webp)).expect("WebP XMP");
        assert_eq!(crate::culling_xmp::parse_sidecar_xmp(&xml).rating, 4);
    }

    #[test]
    fn noise_only_embedded_xmp_is_ignored_and_strips_orientation_and_date() {
        let unique = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("rr_embedded_noise_{}", unique));
        std::fs::create_dir_all(&dir).unwrap();

        let noise_jpg = dir.join("noise.jpg");
        std::fs::write(&noise_jpg, build_synthetic_jpeg(NOISE_ONLY_XMP)).unwrap();

        assert!(read_embedded_xmp_culling(&noise_jpg).is_none());
        let state = crate::culling::read_sidecar(&noise_jpg);
        assert_eq!(state.sidecar_source, None);
        assert_eq!(state.orientation, None);
        assert_eq!(state.date_override, None);

        // Meaningful embedded XMP must also strip orientation and date_override
        let real_jpg = dir.join("rated.jpg");
        std::fs::write(&real_jpg, build_synthetic_jpeg(SAMPLE_XMP)).unwrap();
        let rated = read_embedded_xmp_culling(&real_jpg).expect("meaningful embedded XMP");
        assert_eq!(rated.sidecar_source.as_deref(), Some("embedded_xmp"));
        assert_eq!(rated.rating, 4);
        assert_eq!(rated.orientation, None);
        assert_eq!(rated.date_override, None);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn non_destructive_ssot_roundtrip_preserves_original_file_bytes() {
        let unique = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("rr_embedded_ssot_{}", unique));
        std::fs::create_dir_all(&dir).unwrap();

        let orig_bytes = build_synthetic_jpeg(SAMPLE_XMP);
        let jpg_path = dir.join("italy.jpg");
        std::fs::write(&jpg_path, &orig_bytes).unwrap();

        // 1. No sidecar yet -> reads embedded XMP
        let mut state = crate::culling::read_sidecar(&jpg_path);
        assert_eq!(state.sidecar_source.as_deref(), Some("embedded_xmp"));
        assert_eq!(state.rating, 4);
        assert!(state.tags.contains(&"Italy".to_string()));

        // 2. User sets Pick flag -> write_sidecar persists to sidecar, preserving embedded rating + tags
        state.flag = Some(1);
        crate::culling::write_sidecar(&jpg_path, &state).unwrap();

        // 3. Subsequent read comes from sidecar (not embedded_xmp) with merged values
        let after = crate::culling::read_sidecar(&jpg_path);
        assert!(
            matches!(
                after.sidecar_source.as_deref(),
                Some("rrdata") | Some("xmp") | Some("both_rrdata") | Some("both_xmp")
            ),
            "expected sidecar source after write, got {:?}",
            after.sidecar_source
        );
        assert_eq!(after.flag, Some(1));
        assert_eq!(after.rating, 4);
        assert!(after.tags.contains(&"Italy".to_string()));

        // 4. Original image bytes on disk are 100% untouched
        let disk_bytes = std::fs::read(&jpg_path).unwrap();
        assert_eq!(disk_bytes, orig_bytes, "original photo bytes must never be modified");

        let _ = std::fs::remove_dir_all(&dir);
    }
}
