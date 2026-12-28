use std::collections::HashMap;
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock, RwLock};
use std::time::{Duration, SystemTime};
use anyhow::{Context, Result};
use rusqlite::Connection;

pub const DEFAULT_MAX_CHUNK_SIZE: u64 = 128 * 1024 * 1024; // 128 MB

/// Disk budget for Tier 2 previews (`previews/`). When exceeded, the least recently used
/// previews are deleted until the cache is back at 90 % of the budget.
pub const DEFAULT_MAX_PREVIEW_BYTES: u64 = 4 * 1024 * 1024 * 1024; // 4 GB

/// Temp files from interrupted preview writes older than this are removed while pruning.
const STALE_TMP_AGE: Duration = Duration::from_secs(10 * 60);

static TMP_COUNTER: AtomicU64 = AtomicU64::new(0);

/// How many bytes may be written between two background size-limit checks.
const LIMIT_CHECK_INTERVAL_BYTES: u64 = 64 * 1024 * 1024; // 64 MB

/// When the size limit is exceeded, entries are evicted until the cache is back under this share
/// of the limit, so it does not have to evict again after every few writes.
const EVICTION_TARGET_PERCENT: u64 = 90;

/// What one size-limit pass removed.
#[derive(Debug, Default)]
pub struct EvictionReport {
    pub bytes_before: u64,
    pub bytes_after: u64,
    pub previews_removed: usize,
    pub chunks_removed: usize,
}

/// Temp file of an in-flight (or interrupted) preview write: `<key>.tmp_<pid>_<n>`.
fn is_tmp_preview(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| e.starts_with("tmp_"))
        .unwrap_or(false)
}

/// Canonical BLAKE3 Cache-Key for Thumbnails & Screen Previews.
/// Key = BLAKE3(normalize_path(path) + "_" + file_size + "_" + mtime + "_scale" + scale + "_rot" + orientation)
pub fn compute_cache_key(
    path: &Path,
    file_size: u64,
    mtime: i64,
    scale: u32,
    orientation: u32,
) -> String {
    let norm_path = crate::archive_catalog::normalize_canonical_path(&path.to_string_lossy());
    // Full-size TIFF previews cached before v3 are only about 1000 px
    let is_tiff = path.extension().is_some_and(|e| e.eq_ignore_ascii_case("tif") || e.eq_ignore_ascii_case("tiff"));
    let version = if is_tiff && scale >= 100 { 3 } else { 2 };
    let raw = format!("{}_{}_{}_scale{}_rot{}_v{}", norm_path, file_size, mtime, scale, orientation, version);
    blake3::hash(raw.as_bytes()).to_hex().to_string()
}

pub struct ChunkWriter {
    pub current_chunk_id: u32,
    pub current_file: File,
    pub current_offset: u64,
}

#[derive(Clone, Copy, Debug)]
pub struct ChunkLocation {
    pub chunk_file_id: u32,
    pub byte_offset: u64,
    pub byte_length: u32,
}

#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize)]
pub struct CacheStats {
    pub chunk_bytes: u64,
    pub preview_bytes: u64,
    pub chunk_count: usize,
    pub preview_count: usize,
    pub total_cached_items: usize,
}

pub struct PooledReadConn<'a> {
    conn: Option<Connection>,
    pool: &'a Mutex<Vec<Connection>>,
}

impl<'a> std::ops::Deref for PooledReadConn<'a> {
    type Target = Connection;
    fn deref(&self) -> &Self::Target {
        self.conn.as_ref().unwrap()
    }
}

impl<'a> std::ops::DerefMut for PooledReadConn<'a> {
    fn deref_mut(&mut self) -> &mut Self::Target {
        self.conn.as_mut().unwrap()
    }
}

impl<'a> Drop for PooledReadConn<'a> {
    fn drop(&mut self) {
        if let Some(conn) = self.conn.take() {
            if let Ok(mut pool) = self.pool.lock() {
                if pool.len() < 16 {
                    pool.push(conn);
                }
            }
        }
    }
}

pub struct ChunkCache {
    cache_dir: PathBuf,
    chunks_dir: PathBuf,
    previews_dir: PathBuf,
    db_path: Option<PathBuf>,
    read_pool: Mutex<Vec<Connection>>,
    conn: Arc<Mutex<Connection>>,
    writer: Mutex<Option<ChunkWriter>>,
    max_chunk_size: u64,
    index: RwLock<HashMap<String, ChunkLocation>>,
    open_chunk_files: Mutex<HashMap<u32, Arc<File>>>,
    /// Preview budget without a size limit (`DEFAULT_MAX_PREVIEW_BYTES`; tests lower it).
    preview_budget_base: u64,
    /// Effective preview budget: the base, lowered when the whole cache has a size limit.
    max_preview_bytes: AtomicU64,
    /// Running total of `previews/`; exact after each prune, updated on every write.
    preview_bytes: AtomicU64,
    /// False until the first prune has measured `previews/` (done lazily on the first write).
    preview_bytes_known: AtomicBool,
    prune_lock: Mutex<()>,
    /// Maximum total size of chunks + previews in bytes; 0 = unlimited.
    size_limit: AtomicU64,
    /// Bytes written since the size limit was last checked.
    bytes_since_check: AtomicU64,
    #[cfg(test)]
    blocked_evict_chunk: std::sync::atomic::AtomicU32,
    /// Set while a background size-limit pass is running.
    enforcing: AtomicBool,
    /// Another size-limit pass was requested (handled by the running pass before it exits).
    limit_pass_requested: AtomicBool,
}

static GLOBAL_CHUNK_CACHE: std::sync::RwLock<Option<Arc<ChunkCache>>> = std::sync::RwLock::new(None);

/// Called (on the pass's thread) whenever a run of size-limit passes has finished, so the app can
/// tell the UI to refresh. Set once at startup.
static LIMIT_PASS_LISTENER: OnceLock<Box<dyn Fn() + Send + Sync>> = OnceLock::new();

pub fn init_global_chunk_cache(cache_dir: &Path, db_path: &Path) -> Result<Arc<ChunkCache>> {
    let cache = Arc::new(ChunkCache::new(cache_dir, db_path)?);
    // Measure (and if needed trim) the preview cache off the startup path.
    let bg = cache.clone();
    let _ = std::thread::Builder::new()
        .name("rr-preview-prune".into())
        .spawn(move || bg.prune_previews());
    let mut guard = GLOBAL_CHUNK_CACHE.write().unwrap();
    *guard = Some(cache.clone());
    Ok(cache)
}

pub fn get_global_chunk_cache() -> Option<Arc<ChunkCache>> {
    GLOBAL_CHUNK_CACHE.read().unwrap().clone()
}

/// Detaches the global cache (later lookups return `None`, so nothing opens new handles), stops
/// size-limit passes and closes its chunk file handles. Used before a restart that moves the
/// cache folder: on Windows an open handle would make the move fail with "Access denied".
/// Waits up to `wait` for a running size-limit pass to finish.
pub fn shutdown_global_chunk_cache(wait: Duration) -> Option<Arc<ChunkCache>> {
    let cache = GLOBAL_CHUNK_CACHE.write().unwrap().take()?;
    cache.limit_pass_requested.store(false, Ordering::SeqCst);
    cache.size_limit.store(0, Ordering::Relaxed); // a running pass stops evicting
    let deadline = std::time::Instant::now() + wait;
    while cache.enforcing.load(Ordering::Acquire) && std::time::Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(20));
    }
    cache.close_handles();
    Some(cache)
}

/// Registers the callback run after size-limit passes (see [`LIMIT_PASS_LISTENER`]).
pub fn set_size_limit_listener(listener: impl Fn() + Send + Sync + 'static) {
    let _ = LIMIT_PASS_LISTENER.set(Box::new(listener));
}

/// Resets `enforcing` when a pass ends, including by panic, so a failed pass can't disable all
/// future ones.
struct EnforcingGuard<'a>(&'a AtomicBool);

impl Drop for EnforcingGuard<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release);
    }
}

/// Requests a size-limit pass of the global cache on a background thread. If one is already
/// running, it runs again afterwards (so a limit lowered mid-pass is still applied). Returns
/// whether a pass is running or was started.
pub fn spawn_size_limit_pass() -> bool {
    let Some(cache) = get_global_chunk_cache() else {
        return false;
    };
    cache.limit_pass_requested.store(true, Ordering::SeqCst);
    if cache.enforcing.swap(true, Ordering::AcqRel) {
        return true; // the running pass picks the request up
    }
    let thread_cache = cache.clone();
    let spawned = std::thread::Builder::new().name("rr-cache-limit".into()).spawn(move || {
        let cache = thread_cache;
        loop {
            {
                let _reset = EnforcingGuard(&cache.enforcing);
                while cache.limit_pass_requested.swap(false, Ordering::SeqCst) {
                    match cache.enforce_size_limit() {
                        Ok(r) if r.previews_removed + r.chunks_removed > 0 => println!(
                            "Disk cache over its limit: removed {} previews and {} thumbnail chunks ({} -> {} bytes)",
                            r.previews_removed, r.chunks_removed, r.bytes_before, r.bytes_after
                        ),
                        Ok(_) => {}
                        Err(e) => eprintln!("Disk cache size-limit pass failed: {e:#}"),
                    }
                }
            }
            // A request that came in after the last check but before `enforcing` was cleared.
            if !cache.limit_pass_requested.load(Ordering::SeqCst) || cache.enforcing.swap(true, Ordering::AcqRel) {
                break;
            }
        }
        if let Some(listener) = LIMIT_PASS_LISTENER.get() {
            listener();
        }
    });
    if spawned.is_err() {
        cache.enforcing.store(false, Ordering::Release);
        return false;
    }
    true
}

/// Waits while the user is scrolling or viewing images, so a size-limit pass (directory walks,
/// deletions, SQLite DELETEs) doesn't compete with interactive thumbnail requests. Gives up after
/// 30 s so a leaked viewport request can't stall the pass forever.
fn yield_to_viewport() {
    let start = std::time::Instant::now();
    while crate::thumbnail::is_viewport_active() && start.elapsed() < Duration::from_secs(30) {
        std::thread::sleep(Duration::from_millis(50));
    }
}

/// The preview sub-budget when the whole cache has a size limit: previews are the first thing
/// the limit evicts anyway, so keeping them to a quarter of it lets the cheap incremental preview
/// pruning do most of that work, and the full size-limit pass rarely has to walk `previews/`.
fn preview_budget_for(base: u64, limit: Option<u64>) -> u64 {
    match limit {
        Some(l) => base.min((l / 4).max(1)),
        None => base,
    }
}

impl ChunkCache {
    pub fn cache_dir(&self) -> &Path {
        &self.cache_dir
    }
    pub fn new(cache_dir: &Path, db_path: &Path) -> Result<Self> {
        let conn = Connection::open(db_path)
            .with_context(|| format!("Failed to open database for chunk cache at {:?}", db_path))?;
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;
             PRAGMA busy_timeout = 5000;",
        )?;
        let mut cache = Self::new_with_conn(cache_dir, Arc::new(Mutex::new(conn)))?;
        cache.db_path = Some(db_path.to_path_buf());
        Ok(cache)
    }

    pub fn new_with_conn(cache_dir: &Path, conn: Arc<Mutex<Connection>>) -> Result<Self> {
        let chunks_dir = cache_dir.join("chunks");
        let previews_dir = cache_dir.join("previews");

        if !chunks_dir.exists() {
            fs::create_dir_all(&chunks_dir)?;
        }
        if !previews_dir.exists() {
            fs::create_dir_all(&previews_dir)?;
        }

        let mut index_map = HashMap::new();
        {
            let db = conn.lock().unwrap();
            db.execute_batch(
                "CREATE TABLE IF NOT EXISTS thumbnail_chunks (
                    cache_key TEXT PRIMARY KEY,
                    chunk_file_id INTEGER NOT NULL,
                    byte_offset INTEGER NOT NULL,
                    byte_length INTEGER NOT NULL,
                    created_at INTEGER NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_thumbnail_chunk_file_id ON thumbnail_chunks(chunk_file_id);",
            )?;

            // Load existing chunk index into RAM for zero-SQLite lookups
            if let Ok(mut stmt) = db.prepare("SELECT cache_key, chunk_file_id, byte_offset, byte_length FROM thumbnail_chunks") {
                if let Ok(rows) = stmt.query_map([], |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        ChunkLocation {
                            chunk_file_id: row.get(1)?,
                            byte_offset: row.get::<_, i64>(2)? as u64,
                            byte_length: row.get::<_, i64>(3)? as u32,
                        },
                    ))
                }) {
                    for r in rows.flatten() {
                        index_map.insert(r.0, r.1);
                    }
                }
            }
        }

        Ok(Self {
            cache_dir: cache_dir.to_path_buf(),
            chunks_dir,
            previews_dir,
            db_path: None,
            read_pool: Mutex::new(Vec::new()),
            conn,
            writer: Mutex::new(None),
            max_chunk_size: DEFAULT_MAX_CHUNK_SIZE,
            index: RwLock::new(index_map),
            open_chunk_files: Mutex::new(HashMap::new()),
            preview_budget_base: DEFAULT_MAX_PREVIEW_BYTES,
            max_preview_bytes: AtomicU64::new(DEFAULT_MAX_PREVIEW_BYTES),
            preview_bytes: AtomicU64::new(0),
            preview_bytes_known: AtomicBool::new(false),
            prune_lock: Mutex::new(()),
            size_limit: AtomicU64::new(0),
            bytes_since_check: AtomicU64::new(0),
            enforcing: AtomicBool::new(false),
            limit_pass_requested: AtomicBool::new(false),
            #[cfg(test)]
            blocked_evict_chunk: std::sync::atomic::AtomicU32::new(0),
        })
    }

    /// Sets the maximum total cache size in bytes (`None` or 0 = unlimited). The preview budget is
    /// lowered with it (see [`preview_budget_for`]).
    pub fn set_size_limit(&self, max_bytes: Option<u64>) {
        let limit = max_bytes.filter(|&b| b > 0);
        self.size_limit.store(limit.unwrap_or(0), Ordering::Relaxed);
        self.max_preview_bytes
            .store(preview_budget_for(self.preview_budget_base, limit), Ordering::Relaxed);
    }

    fn size_limit(&self) -> Option<u64> {
        match self.size_limit.load(Ordering::Relaxed) {
            0 => None,
            n => Some(n),
        }
    }

    /// Whether a size-limit pass is running.
    pub fn is_enforcing_size_limit(&self) -> bool {
        self.enforcing.load(Ordering::Acquire)
    }

    /// The current preview budget in bytes.
    pub fn max_preview_bytes(&self) -> u64 {
        self.max_preview_bytes.load(Ordering::Relaxed)
    }

    /// Counts written bytes and, every `LIMIT_CHECK_INTERVAL_BYTES`, enforces the size limit on a
    /// background thread (only one pass runs at a time).
    fn note_written(&self, bytes: u64) {
        if self.size_limit().is_none() {
            return;
        }
        let total = self.bytes_since_check.fetch_add(bytes, Ordering::Relaxed) + bytes;
        if total < LIMIT_CHECK_INTERVAL_BYTES {
            return;
        }
        self.bytes_since_check.store(0, Ordering::Relaxed);
        spawn_size_limit_pass();
    }

    /// Brings the cache under its size limit, if one is set. Large screen previews go first,
    /// least recently used first (the same order as the preview budget's pruning); small grid
    /// thumbnails (packed in chunk files) are only evicted, oldest chunk first, when removing every
    /// preview is not enough. The chunk being written is never evicted. Evicted images are rebuilt
    /// from the original file the next time they are viewed. Yields while the viewport is busy.
    pub fn enforce_size_limit(&self) -> Result<EvictionReport> {
        let Some(limit) = self.size_limit() else {
            return Ok(EvictionReport::default());
        };

        let mut chunks: Vec<(u32, u64)> = Vec::new();
        if let Ok(entries) = fs::read_dir(&self.chunks_dir) {
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().into_owned();
                let Some(id) = name
                    .strip_prefix("chunk_")
                    .and_then(|s| s.strip_suffix(".bin"))
                    .and_then(|s| s.parse::<u32>().ok())
                else {
                    continue;
                };
                // Not `entry.metadata()`: on Windows a directory listing can report a stale size for
                // the chunk still open for appending.
                if let Ok(meta) = fs::metadata(entry.path()) {
                    chunks.push((id, meta.len()));
                }
            }
        }

        // Holding the prune lock keeps the preview budget's own pruning from walking and deleting
        // in `previews/` at the same time (it skips while the lock is taken).
        let prune_guard = self.prune_lock.lock().unwrap_or_else(|e| e.into_inner());
        let mut previews: Vec<(PathBuf, u64, SystemTime)> = Vec::new();
        let mut preview_total = 0u64;
        if self.previews_dir.exists() {
            for (n, entry) in walkdir::WalkDir::new(&self.previews_dir).into_iter().flatten().enumerate() {
                if n % 256 == 0 {
                    yield_to_viewport();
                }
                if !entry.file_type().is_file() || is_tmp_preview(entry.path()) {
                    continue; // temp files of in-flight writes are not evictable
                }
                if let Ok(meta) = entry.metadata() {
                    let mtime = meta.modified().unwrap_or(SystemTime::UNIX_EPOCH);
                    preview_total += meta.len();
                    previews.push((entry.into_path(), meta.len(), mtime));
                }
            }
        }

        let total: u64 = chunks.iter().map(|c| c.1).sum::<u64>() + preview_total;
        let mut report = EvictionReport { bytes_before: total, bytes_after: total, ..Default::default() };
        if total <= limit {
            self.preview_bytes.store(preview_total, Ordering::Relaxed);
            self.preview_bytes_known.store(true, Ordering::Relaxed);
            return Ok(report);
        }
        let target = limit / 100 * EVICTION_TARGET_PERCENT;
        let mut current = total;

        // 1. Screen previews, least recently used first.
        previews.sort_by_key(|p| p.2);
        for (n, (path, size, _)) in previews.into_iter().enumerate() {
            if current <= target {
                break;
            }
            if n % 64 == 0 {
                yield_to_viewport();
            }
            match fs::remove_file(&path) {
                Ok(()) => {}
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                Err(_) => continue,
            }
            current = current.saturating_sub(size);
            preview_total = preview_total.saturating_sub(size);
            report.previews_removed += 1;
        }
        self.preview_bytes.store(preview_total, Ordering::Relaxed);
        self.preview_bytes_known.store(true, Ordering::Relaxed);
        drop(prune_guard);

        // 2. Grid thumbnail chunks, oldest first, never the one being written.
        if current > target {
            chunks.sort_by_key(|c| c.0);
            let newest = chunks.last().map(|c| c.0);
            for (id, size) in chunks {
                if current <= target || self.size_limit().is_none() {
                    break;
                }
                yield_to_viewport();
                // Checked per chunk, and held while evicting, so a writer that is (re)initialised
                // concurrently can't pick a chunk that is being removed. Without a writer yet (right
                // after startup), the newest chunk is the one the next write would append to.
                let writer = self.writer.lock().unwrap();
                let protected = match writer.as_ref() {
                    Some(w) => w.current_chunk_id == id,
                    None => Some(id) == newest,
                };
                if protected {
                    continue;
                }
                if self.evict_chunk(id)? {
                    current = current.saturating_sub(size);
                    report.chunks_removed += 1;
                }
            }
        }

        report.bytes_after = current;
        Ok(report)
    }

    /// Removes one chunk file and every index entry that points into it. Returns `false` (and keeps
    /// the index entries, which still point at valid data) when the file could not be deleted.
    /// Callers must make sure the chunk is not the one being written.
    fn evict_chunk(&self, chunk_id: u32) -> Result<bool> {
        #[cfg(test)]
        if self.blocked_evict_chunk.load(Ordering::Relaxed) == chunk_id {
            return Ok(false);
        }
        let path = self.chunks_dir.join(format!("chunk_{:04}.bin", chunk_id));
        let removed = {
            // Held across dropping the cached handle and deleting the file, so a concurrent
            // `get_chunk_file` can't re-open and cache the file in between.
            let mut files = self.open_chunk_files.lock().unwrap_or_else(|e| e.into_inner());
            files.remove(&chunk_id);
            match fs::remove_file(&path) {
                Ok(()) => true,
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => true,
                Err(e) => {
                    eprintln!("Disk cache: could not remove {}: {e}", path.display());
                    false
                }
            }
        };
        if !removed {
            return Ok(false);
        }
        self.index.write().unwrap().retain(|_, loc| loc.chunk_file_id != chunk_id);
        let conn = self.conn.lock().unwrap();
        conn.execute("DELETE FROM thumbnail_chunks WHERE chunk_file_id = ?1", [chunk_id])?;
        Ok(true)
    }

    /// Closes the chunk writer and every cached chunk file handle and read connection. The cache
    /// stays usable: the next read or write re-opens what it needs.
    pub fn close_handles(&self) {
        {
            let mut writer = self.writer.lock().unwrap_or_else(|e| e.into_inner());
            if let Some(w) = writer.as_mut() {
                let _ = w.current_file.flush();
            }
            *writer = None;
        }
        self.open_chunk_files.lock().unwrap_or_else(|e| e.into_inner()).clear();
        if let Ok(mut pool) = self.read_pool.lock() {
            pool.clear();
        }
    }

    fn get_chunk_file(&self, chunk_id: u32) -> Result<Arc<File>> {
        let mut map = self.open_chunk_files.lock().unwrap();
        if let Some(f) = map.get(&chunk_id) {
            return Ok(f.clone());
        }
        let chunk_path = self.chunks_dir.join(format!("chunk_{:04}.bin", chunk_id));
        let f = Arc::new(
            File::open(&chunk_path)
                .with_context(|| format!("Failed to open chunk file {:?}", chunk_path))?,
        );
        map.insert(chunk_id, f.clone());
        Ok(f)
    }

    fn get_read_conn(&self) -> Result<PooledReadConn<'_>> {
        let db_path = match self.db_path {
            Some(ref p) => p,
            None => anyhow::bail!("No db_path configured for read pool"),
        };

        if let Ok(mut pool) = self.read_pool.lock() {
            if let Some(conn) = pool.pop() {
                return Ok(PooledReadConn {
                    conn: Some(conn),
                    pool: &self.read_pool,
                });
            }
        }

        let conn = Connection::open_with_flags(
            db_path,
            rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY | rusqlite::OpenFlags::SQLITE_OPEN_URI,
        )
        .or_else(|_| Connection::open(db_path))
        .with_context(|| format!("Failed to open read connection for chunk cache at {:?}", db_path))?;

        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;
             PRAGMA busy_timeout = 5000;",
        )?;

        Ok(PooledReadConn {
            conn: Some(conn),
            pool: &self.read_pool,
        })
    }

    #[cfg(test)]
    pub fn set_max_chunk_size(&mut self, size: u64) {
        self.max_chunk_size = size;
    }

    #[cfg(test)]
    pub fn set_max_preview_bytes(&mut self, bytes: u64) {
        self.preview_budget_base = bytes;
        self.max_preview_bytes.store(bytes, Ordering::Relaxed);
    }

    fn init_writer_locked(&self, guard: &mut Option<ChunkWriter>) -> Result<()> {
        if guard.is_some() {
            return Ok(());
        }
        let mut highest_id = 1u32;
        if let Ok(entries) = fs::read_dir(&self.chunks_dir) {
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().into_owned();
                if name.starts_with("chunk_") && name.ends_with(".bin") {
                    let id_str = &name[6..name.len() - 4];
                    if let Ok(id) = id_str.parse::<u32>() {
                        if id > highest_id {
                            highest_id = id;
                        }
                    }
                }
            }
        }

        let mut chunk_path = self.chunks_dir.join(format!("chunk_{:04}.bin", highest_id));
        let current_len = fs::metadata(&chunk_path).map(|m| m.len()).unwrap_or(0);

        let (target_id, file, offset) = if current_len >= self.max_chunk_size {
            let next_id = highest_id + 1;
            chunk_path = self.chunks_dir.join(format!("chunk_{:04}.bin", next_id));
            let f = OpenOptions::new()
                .create(true)
                .append(true)
                .open(&chunk_path)
                .with_context(|| format!("Failed to create chunk file {:?}", chunk_path))?;
            (next_id, f, 0)
        } else {
            let f = OpenOptions::new()
                .create(true)
                .append(true)
                .open(&chunk_path)
                .with_context(|| format!("Failed to open chunk file {:?}", chunk_path))?;
            (highest_id, f, current_len)
        };

        *guard = Some(ChunkWriter {
            current_chunk_id: target_id,
            current_file: file,
            current_offset: offset,
        });
        Ok(())
    }

    /// Reads Tier 1 thumbnail from packed binary chunks using zero-SQLite RAM index and pread/seek_read.
    pub fn read_chunk_thumbnail(&self, cache_key: &str) -> Result<Option<Vec<u8>>> {
        let loc = self.index.read().unwrap().get(cache_key).copied();
        if let Some(loc) = loc {
            let file = match self.get_chunk_file(loc.chunk_file_id) {
                Ok(f) => f,
                Err(_) => return Ok(None),
            };
            let mut buf = vec![0u8; loc.byte_length as usize];
            #[cfg(unix)]
            {
                use std::os::unix::fs::FileExt;
                file.read_exact_at(&mut buf, loc.byte_offset)?;
            }
            #[cfg(windows)]
            {
                use std::os::windows::fs::FileExt;
                file.seek_read(&mut buf, loc.byte_offset)?;
            }
            #[cfg(not(any(unix, windows)))]
            {
                let mut f = &*file;
                f.seek(SeekFrom::Start(loc.byte_offset))?;
                f.read_exact(&mut buf)?;
            }
            return Ok(Some(buf));
        }
        Ok(None)
    }

    /// Appends Tier 1 thumbnail into packed binary chunks and records offset in SQLite.
    pub fn write_chunk_thumbnail(&self, cache_key: &str, data: &[u8]) -> Result<()> {
        if data.is_empty() {
            return Ok(());
        }

        let data_len = data.len() as u64;

        let (chunk_id, offset) = {
            let mut guard = self.writer.lock().unwrap();
            if guard.is_none() {
                self.init_writer_locked(&mut guard)?;
            }
            let writer = guard.as_mut().expect("Writer must be initialized");

            if writer.current_offset + data_len > self.max_chunk_size {
                let _ = writer.current_file.flush();
                let next_id = writer.current_chunk_id + 1;
                let chunk_path = self.chunks_dir.join(format!("chunk_{:04}.bin", next_id));
                let next_file = OpenOptions::new()
                    .create(true)
                    .append(true)
                    .open(&chunk_path)
                    .with_context(|| format!("Failed to create chunk file {:?}", chunk_path))?;
                *writer = ChunkWriter {
                    current_chunk_id: next_id,
                    current_file: next_file,
                    current_offset: 0,
                };
            }

            let start_offset = writer.current_offset;
            writer.current_file.write_all(data)?;
            writer.current_offset += data_len;
            (writer.current_chunk_id, start_offset)
        };

        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs() as i64;

        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO thumbnail_chunks (cache_key, chunk_file_id, byte_offset, byte_length, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(cache_key) DO UPDATE SET
                 chunk_file_id = excluded.chunk_file_id,
                 byte_offset = excluded.byte_offset,
                 byte_length = excluded.byte_length,
                 created_at = excluded.created_at",
            (cache_key, chunk_id, offset as i64, data.len() as i64, now),
        )?;

        self.index.write().unwrap().insert(
            cache_key.to_string(),
            ChunkLocation {
                chunk_file_id: chunk_id,
                byte_offset: offset,
                byte_length: data.len() as u32,
            },
        );

        self.note_written(data_len);
        Ok(())
    }

    /// Computes file path for Tier 2 sharded preview:
    /// previews/{hash[0..2]}/{hash[2..4]}/{hash}.jpg
    pub fn preview_path(&self, cache_key: &str) -> PathBuf {
        let prefix1 = if cache_key.len() >= 2 { &cache_key[0..2] } else { "00" };
        let prefix2 = if cache_key.len() >= 4 { &cache_key[2..4] } else { "00" };
        self.previews_dir.join(prefix1).join(prefix2).join(format!("{}.jpg", cache_key))
    }

    /// Reads Tier 2 Screen Preview from sharded filesystem tree.
    /// A hit refreshes the file's mtime, which pruning uses as "last used".
    pub fn read_preview(&self, cache_key: &str) -> Result<Option<Vec<u8>>> {
        let p = self.preview_path(cache_key);
        // A preview can be evicted between a check and the read: that is a cache miss.
        match fs::read(&p) {
            Ok(data) => {
                if let Ok(f) = OpenOptions::new().write(true).open(&p) {
                    let _ = f.set_modified(SystemTime::now());
                }
                Ok(Some(data))
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(e.into()),
        }
    }

    /// Writes Tier 2 Screen Preview into sharded filesystem tree atomically.
    pub fn write_preview(&self, cache_key: &str, data: &[u8]) -> Result<()> {
        if data.is_empty() {
            return Ok(());
        }

        let p = self.preview_path(cache_key);
        if let Some(parent) = p.parent() {
            if !parent.exists() {
                fs::create_dir_all(parent)?;
            }
        }

        // Unique per write: the UI and the background worker can store the same key concurrently.
        let tmp = p.with_extension(format!(
            "tmp_{}_{}",
            std::process::id(),
            TMP_COUNTER.fetch_add(1, Ordering::Relaxed)
        ));
        let replaced_len = fs::metadata(&p).map(|m| m.len()).unwrap_or(0);
        if let Err(e) = fs::write(&tmp, data) {
            let _ = fs::remove_file(&tmp);
            return Err(e.into());
        }
        if let Err(e) = fs::rename(&tmp, &p) {
            let _ = fs::remove_file(&tmp);
            return Err(e.into());
        }

        let added = data.len() as u64;
        let apply = |cur: u64| cur.saturating_add(added).saturating_sub(replaced_len);
        let total = self
            .preview_bytes
            .fetch_update(Ordering::Relaxed, Ordering::Relaxed, |cur| Some(apply(cur)))
            .map(apply)
            .unwrap_or(0);
        if !self.preview_bytes_known.load(Ordering::Relaxed) || total > self.max_preview_bytes() {
            self.prune_previews();
        }
        self.note_written(added);
        Ok(())
    }

    /// Measures `previews/` and, if it exceeds the budget, deletes the least recently used
    /// previews (oldest mtime; reads refresh it) until 90 % of the budget is reached.
    /// Also removes temp files left behind by interrupted writes.
    pub fn prune_previews(&self) {
        let Ok(_guard) = self.prune_lock.try_lock() else {
            return; // another thread is already pruning
        };
        let now = SystemTime::now();
        let mut files: Vec<(PathBuf, u64, SystemTime)> = Vec::new();
        let mut total = 0u64;
        for entry in walkdir::WalkDir::new(&self.previews_dir).into_iter().flatten() {
            if !entry.file_type().is_file() {
                continue;
            }
            let Ok(meta) = entry.metadata() else { continue };
            let mtime = meta.modified().unwrap_or(SystemTime::UNIX_EPOCH);
            if is_tmp_preview(entry.path()) {
                if now.duration_since(mtime).map(|age| age > STALE_TMP_AGE).unwrap_or(false) {
                    let _ = fs::remove_file(entry.path());
                }
                continue;
            }
            total += meta.len();
            files.push((entry.into_path(), meta.len(), mtime));
        }

        let budget = self.max_preview_bytes();
        if total > budget {
            let target = budget / 10 * 9;
            files.sort_by_key(|(_, _, mtime)| *mtime);
            for (path, len, _) in files {
                if total <= target {
                    break;
                }
                if fs::remove_file(&path).is_ok() {
                    total -= len;
                }
            }
        }

        self.preview_bytes.store(total, Ordering::Relaxed);
        self.preview_bytes_known.store(true, Ordering::Relaxed);
    }

    /// Unified Reader: Tier 1 (scale < 2) reads from packed chunks; Tier 2 (scale >= 2) reads from sharded previews.
    pub fn read_thumbnail(&self, cache_key: &str, scale: u32) -> Result<Option<Vec<u8>>> {
        if scale < 2 {
            self.read_chunk_thumbnail(cache_key)
        } else {
            self.read_preview(cache_key)
        }
    }

    /// Unified Writer: Tier 1 (scale < 2) writes to packed chunks; Tier 2 (scale >= 2) writes to sharded previews.
    pub fn write_thumbnail(&self, cache_key: &str, scale: u32, data: &[u8]) -> Result<()> {
        if scale < 2 {
            self.write_chunk_thumbnail(cache_key, data)
        } else {
            self.write_preview(cache_key, data)
        }
    }

    /// Checks whether thumbnail or preview is present in cache without reading its full payload.
    pub fn has_thumbnail(&self, cache_key: &str, scale: u32) -> bool {
        if scale < 2 {
            self.index.read().unwrap().contains_key(cache_key)
        } else {
            self.preview_path(cache_key).is_file()
        }
    }

    /// Targeted invalidation: removes cache entries for given keys from in-memory index,
    /// disk preview files, and thumbnail_chunks table, without wiping other archives.
    pub fn remove_entries_for_keys(&self, keys: &[String]) -> Result<()> {
        if keys.is_empty() {
            return Ok(());
        }
        {
            let mut idx = self.index.write().unwrap();
            for k in keys {
                idx.remove(k);
            }
        }
        for k in keys {
            let p = self.preview_path(k);
            if p.is_file() {
                let _ = fs::remove_file(p);
            }
        }
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare("DELETE FROM thumbnail_chunks WHERE cache_key = ?1")?;
        for k in keys {
            let _ = stmt.execute([k]);
        }
        Ok(())
    }

    /// Computes total size and item counts for cache statistics.
    pub fn get_stats(&self) -> Result<CacheStats> {
        let mut stats = CacheStats::default();

        if let Ok(entries) = fs::read_dir(&self.chunks_dir) {
            for entry in entries.flatten() {
                // fs::metadata, not entry.metadata(): see enforce_size_limit (stale size on Windows).
                if let Ok(meta) = fs::metadata(entry.path()) {
                    if meta.is_file() {
                        stats.chunk_bytes += meta.len();
                        stats.chunk_count += 1;
                    }
                }
            }
        }

        if self.previews_dir.exists() {
            for entry in walkdir::WalkDir::new(&self.previews_dir).into_iter().flatten() {
                if entry.file_type().is_file() {
                    if let Ok(meta) = entry.metadata() {
                        stats.preview_bytes += meta.len();
                        stats.preview_count += 1;
                    }
                }
            }
        }

        let total: Result<i64, _> = if self.db_path.is_some() {
            if let Ok(conn) = self.get_read_conn() {
                conn.query_row("SELECT COUNT(*) FROM thumbnail_chunks", [], |r| r.get(0))
            } else {
                let conn = self.conn.lock().unwrap();
                conn.query_row("SELECT COUNT(*) FROM thumbnail_chunks", [], |r| r.get(0))
            }
        } else {
            let conn = self.conn.lock().unwrap();
            conn.query_row("SELECT COUNT(*) FROM thumbnail_chunks", [], |r| r.get(0))
        };
        stats.total_cached_items = total.unwrap_or(0) as usize + stats.preview_count;

        Ok(stats)
    }

    /// Wipes all chunk binary segments, preview files, and thumbnail index rows.
    pub fn clear_cache(&self) -> Result<()> {
        {
            let mut writer = self.writer.lock().unwrap();
            *writer = None;
        }

        if let Ok(mut pool) = self.read_pool.lock() {
            pool.clear();
        }

        let _ = fs::remove_dir_all(&self.chunks_dir);
        let _ = fs::remove_dir_all(&self.previews_dir);
        let _ = fs::create_dir_all(&self.chunks_dir);
        let _ = fs::create_dir_all(&self.previews_dir);
        self.preview_bytes.store(0, Ordering::Relaxed);
        self.preview_bytes_known.store(true, Ordering::Relaxed);

        self.index.write().unwrap().clear();
        if let Ok(mut files) = self.open_chunk_files.lock() {
            files.clear();
        }

        let conn = self.conn.lock().unwrap();
        conn.execute("DELETE FROM thumbnail_chunks", [])?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_compute_cache_key() {
        let p = Path::new("/photos/2026/sample.arw");
        let k1 = compute_cache_key(p, 25000000, 1720000000, 1, 1);
        let k2 = compute_cache_key(p, 25000000, 1720000000, 1, 1);
        assert_eq!(k1, k2, "Identical file attributes must produce identical BLAKE3 keys");

        // Scale changed
        let k_scale = compute_cache_key(p, 25000000, 1720000000, 2, 1);
        assert_ne!(k1, k_scale);

        // Rotation changed
        let k_rot = compute_cache_key(p, 25000000, 1720000000, 1, 6);
        assert_ne!(k1, k_rot);

        // Mtime changed
        let k_mtime = compute_cache_key(p, 25000000, 1720000001, 1, 1);
        assert_ne!(k1, k_mtime);
    }

    #[test]
    fn test_chunk_cache_tier1_roundtrip_and_segmentation() {
        let temp_dir = std::env::temp_dir().join(format!("rr_chunk_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&temp_dir);
        fs::create_dir_all(&temp_dir).unwrap();

        let db_path = temp_dir.join("catalog.db");
        let cache_dir = temp_dir.join("cache");
        let mut cache = ChunkCache::new(&cache_dir, &db_path).unwrap();

        // Set small chunk threshold to trigger segmentation across multiple chunk files
        cache.set_max_chunk_size(1024); // 1 KB max chunk

        let thumb1 = vec![0xAA; 600];
        let thumb2 = vec![0xBB; 600]; // Exceeds 1024 bytes -> triggers chunk_0002.bin!
        let thumb3 = vec![0xCC; 300];

        cache.write_thumbnail("key1", 0, &thumb1).unwrap();
        cache.write_thumbnail("key2", 1, &thumb2).unwrap();
        cache.write_thumbnail("key3", 1, &thumb3).unwrap();

        // Verify retrieval
        let r1 = cache.read_thumbnail("key1", 0).unwrap().expect("Must read thumb1");
        assert_eq!(r1, thumb1);

        let r2 = cache.read_thumbnail("key2", 1).unwrap().expect("Must read thumb2");
        assert_eq!(r2, thumb2);

        let r3 = cache.read_thumbnail("key3", 1).unwrap().expect("Must read thumb3");
        assert_eq!(r3, thumb3);

        assert!(cache.has_thumbnail("key1", 0));
        assert!(cache.has_thumbnail("key2", 1));
        assert!(!cache.has_thumbnail("nonexistent", 0));
        assert_eq!(cache.cache_dir(), cache_dir.as_path());

        // Non-existent key
        assert!(cache.read_thumbnail("nonexistent", 0).unwrap().is_none());

        // Verify segmentation created multiple chunk files
        let chunk1_path = cache_dir.join("chunks/chunk_0001.bin");
        let chunk2_path = cache_dir.join("chunks/chunk_0002.bin");
        assert!(chunk1_path.exists());
        assert!(chunk2_path.exists());

        // Verify re-opening existing cache continues correctly
        drop(cache);
        let cache_reopened = ChunkCache::new(&cache_dir, &db_path).unwrap();
        let r1_again = cache_reopened.read_thumbnail("key1", 0).unwrap().unwrap();
        assert_eq!(r1_again, thumb1);

        let _ = fs::remove_dir_all(&temp_dir);
    }

    fn preview_cache(name: &str, budget: u64) -> (PathBuf, ChunkCache) {
        let temp_dir = std::env::temp_dir().join(format!("rr_preview_budget_{}_{}", name, std::process::id()));
        let _ = fs::remove_dir_all(&temp_dir);
        fs::create_dir_all(&temp_dir).unwrap();
        let mut cache = ChunkCache::new(&temp_dir.join("cache"), &temp_dir.join("catalog.db")).unwrap();
        cache.set_max_preview_bytes(budget);
        (temp_dir, cache)
    }

    /// Writes a preview and backdates its mtime so "least recently used" order is deterministic.
    fn write_aged(cache: &ChunkCache, key: &str, len: usize, age_secs: u64) {
        cache.write_preview(key, &vec![0x5A; len]).unwrap();
        let f = OpenOptions::new().write(true).open(cache.preview_path(key)).unwrap();
        f.set_modified(SystemTime::now() - Duration::from_secs(age_secs)).unwrap();
    }

    #[test]
    fn preview_cache_is_pruned_to_its_budget() {
        let (dir, cache) = preview_cache("prune", 10_000);
        for i in 0..30u64 {
            // key00 is the oldest, key29 the newest
            write_aged(&cache, &format!("key{:02}", i), 1_000, 1_000 - i);
        }
        let stats = cache.get_stats().unwrap();
        assert!(stats.preview_bytes <= 10_000, "preview cache grew to {} bytes", stats.preview_bytes);
        assert!(cache.has_thumbnail("key29", 2), "newest preview must be kept");
        assert!(!cache.has_thumbnail("key00", 2), "oldest preview must be evicted");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn reading_a_preview_keeps_it_cached() {
        let (dir, cache) = preview_cache("recency", 5_000);
        write_aged(&cache, "a", 1_000, 500);
        write_aged(&cache, "b", 1_000, 400);
        write_aged(&cache, "c", 1_000, 300);
        assert!(cache.read_preview("a").unwrap().is_some()); // a becomes most recently used
        for i in 0..4 {
            write_aged(&cache, &format!("new{}", i), 1_000, 10 - i);
        }
        assert!(cache.has_thumbnail("a", 2), "recently viewed preview must survive pruning");
        assert!(!cache.has_thumbnail("b", 2), "least recently used preview must go first");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn concurrent_writes_of_the_same_preview_do_not_collide() {
        let (dir, cache) = preview_cache("concurrent", DEFAULT_MAX_PREVIEW_BYTES);
        let data = vec![0x42u8; 256 * 1024];
        std::thread::scope(|s| {
            for _ in 0..8 {
                s.spawn(|| {
                    for _ in 0..20 {
                        cache.write_preview("samekey", &data).unwrap();
                    }
                });
            }
        });
        assert_eq!(cache.read_preview("samekey").unwrap().unwrap(), data);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn stale_temp_files_are_removed() {
        let (dir, cache) = preview_cache("tmp", DEFAULT_MAX_PREVIEW_BYTES);
        cache.write_preview("abcd1234", b"jpeg").unwrap();
        let stale = cache.preview_path("abcd1234").with_extension("tmp_99_1");
        fs::write(&stale, b"partial").unwrap();
        OpenOptions::new().write(true).open(&stale).unwrap()
            .set_modified(SystemTime::now() - Duration::from_secs(3600)).unwrap();
        cache.prune_previews();
        assert!(!stale.exists());
        assert!(cache.has_thumbnail("abcd1234", 2));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_size_limit_evicts_previews_first_then_oldest_chunks() {
        let temp_dir = std::env::temp_dir().join(format!("rr_limit_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&temp_dir);
        fs::create_dir_all(&temp_dir).unwrap();

        let db_path = temp_dir.join("catalog.db");
        let cache_dir = temp_dir.join("cache");
        let mut cache = ChunkCache::new(&cache_dir, &db_path).unwrap();
        cache.set_max_chunk_size(1000);

        // Three thumbnail chunks of 800 bytes each (chunk 1, 2, 3) and two 1000-byte previews.
        cache.write_thumbnail("t1", 1, &vec![1u8; 800]).unwrap();
        cache.write_thumbnail("t2", 1, &vec![2u8; 800]).unwrap();
        cache.write_thumbnail("t3", 1, &vec![3u8; 800]).unwrap();
        cache.write_thumbnail("pa", 2, &vec![4u8; 1000]).unwrap();
        cache.write_thumbnail("pb", 2, &vec![5u8; 1000]).unwrap();
        // Total 4400 bytes.

        // No limit: nothing happens.
        assert_eq!(cache.enforce_size_limit().unwrap().previews_removed, 0);

        // Limit 4000 (target 3600): removing one preview is enough, the thumbnails stay.
        cache.set_size_limit(Some(4000));
        let r = cache.enforce_size_limit().unwrap();
        assert_eq!(r.bytes_before, 4400);
        assert_eq!((r.previews_removed, r.chunks_removed), (1, 0));
        assert_eq!(r.bytes_after, 3400);
        assert!(cache.has_thumbnail("t1", 1));

        // Limit 2000 (target 1800): the other preview goes, then the oldest chunk; the chunk being
        // written (chunk 3) is never evicted.
        cache.set_size_limit(Some(2000));
        let r = cache.enforce_size_limit().unwrap();
        assert_eq!((r.previews_removed, r.chunks_removed), (1, 1));
        assert!(!cache.has_thumbnail("pa", 2) && !cache.has_thumbnail("pb", 2));
        assert!(!cache.has_thumbnail("t1", 1), "oldest chunk must be evicted");
        assert!(cache.read_thumbnail("t1", 1).unwrap().is_none());
        assert_eq!(cache.read_thumbnail("t2", 1).unwrap().unwrap(), vec![2u8; 800]);
        assert_eq!(cache.read_thumbnail("t3", 1).unwrap().unwrap(), vec![3u8; 800]);
        assert!(!cache_dir.join("chunks/chunk_0001.bin").exists());

        // The evicted rows are gone from the database too: a reopened cache doesn't know t1.
        drop(cache);
        let reopened = ChunkCache::new(&cache_dir, &db_path).unwrap();
        assert!(!reopened.has_thumbnail("t1", 1));
        assert!(reopened.has_thumbnail("t2", 1));

        let _ = fs::remove_dir_all(&temp_dir);
    }

    fn three_chunk_cache(name: &str) -> (PathBuf, PathBuf, PathBuf) {
        let temp_dir = std::env::temp_dir().join(format!("rr_limit_{}_{}", name, std::process::id()));
        let _ = fs::remove_dir_all(&temp_dir);
        fs::create_dir_all(&temp_dir).unwrap();
        let db_path = temp_dir.join("catalog.db");
        let cache_dir = temp_dir.join("cache");
        let mut cache = ChunkCache::new(&cache_dir, &db_path).unwrap();
        cache.set_max_chunk_size(1000);
        cache.write_thumbnail("t1", 1, &vec![1u8; 800]).unwrap();
        cache.write_thumbnail("t2", 1, &vec![2u8; 800]).unwrap();
        cache.write_thumbnail("t3", 1, &vec![3u8; 800]).unwrap();
        (temp_dir, cache_dir, db_path)
    }

    #[test]
    fn size_limit_never_evicts_the_newest_chunk_before_a_writer_exists() {
        let (temp_dir, cache_dir, db_path) = three_chunk_cache("nowriter");
        // Freshly opened (as after a launch): no writer yet. The next write appends to chunk 3.
        let cache = ChunkCache::new(&cache_dir, &db_path).unwrap();
        cache.set_size_limit(Some(100));
        let r = cache.enforce_size_limit().unwrap();
        assert_eq!(r.chunks_removed, 2);
        assert!(!cache.has_thumbnail("t1", 1) && !cache.has_thumbnail("t2", 1));
        assert!(cache.has_thumbnail("t3", 1));
        assert!(cache_dir.join("chunks/chunk_0003.bin").exists());
        let _ = fs::remove_dir_all(&temp_dir);
    }

    /// Makes deleting `path` fail until the returned guard is dropped.
    #[cfg(windows)]
    fn block_deletion(path: &Path) -> impl Drop {
        use std::os::windows::fs::OpenOptionsExt;
        const FILE_SHARE_READ: u32 = 1;
        struct Guard(#[allow(dead_code)] File);
        impl Drop for Guard {
            fn drop(&mut self) {}
        }
        Guard(OpenOptions::new().read(true).share_mode(FILE_SHARE_READ).open(path).unwrap())
    }

    #[cfg(target_os = "macos")]
    fn block_deletion(path: &Path) -> impl Drop {
        use std::ffi::CString;
        use std::os::unix::ffi::OsStrExt;
        struct Guard(CString);
        impl Drop for Guard {
            fn drop(&mut self) {
                unsafe {
                    libc::chflags(self.0.as_ptr(), 0);
                }
            }
        }
        let c_path = CString::new(path.as_os_str().as_bytes()).unwrap();
        let rc = unsafe { libc::chflags(c_path.as_ptr(), libc::UF_IMMUTABLE) };
        assert_eq!(rc, 0, "chflags(UF_IMMUTABLE) failed: {}", std::io::Error::last_os_error());
        Guard(c_path)
    }

    #[cfg(any(windows, unix))]
    #[test]
    fn a_chunk_that_cannot_be_deleted_is_not_counted_and_stays_indexed() {
        let (temp_dir, cache_dir, db_path) = three_chunk_cache("undeletable");
        let cache = ChunkCache::new(&cache_dir, &db_path).unwrap();
        let chunk1 = cache_dir.join("chunks/chunk_0001.bin");
        #[cfg(target_os = "macos")]
        {
            // Running as root may allow unlinking UF_IMMUTABLE files: skip if so.
            let probe = cache_dir.join("chunks/probe");
            fs::write(&probe, b"").unwrap();
            let probe_guard = block_deletion(&probe);
            let removed = fs::remove_file(&probe).is_ok();
            drop(probe_guard);
            let _ = fs::remove_file(&probe);
            if removed {
                let _ = fs::remove_dir_all(&temp_dir);
                return;
            }
        }
        #[cfg(any(windows, target_os = "macos"))]
        let blocked = block_deletion(&chunk1);
        #[cfg(all(unix, not(target_os = "macos")))]
        let blocked = {
            struct EvictBlockGuard<'a>(&'a ChunkCache);
            impl Drop for EvictBlockGuard<'_> {
                fn drop(&mut self) {
                    self.0.blocked_evict_chunk.store(0, Ordering::Relaxed);
                }
            }
            cache.blocked_evict_chunk.store(1, Ordering::Relaxed);
            EvictBlockGuard(&cache)
        };

        cache.set_size_limit(Some(1000)); // target 900: chunks 1 and 2 would go
        let r = cache.enforce_size_limit().unwrap();
        assert!(chunk1.exists());
        assert_eq!(r.chunks_removed, 1, "only the chunk actually deleted is counted");
        assert_eq!(r.bytes_after, 2400 - 800);
        assert!(cache.has_thumbnail("t1", 1), "rows of an undeleted chunk must be kept");
        assert_eq!(cache.read_thumbnail("t1", 1).unwrap().unwrap(), vec![1u8; 800]);
        assert!(!cache.has_thumbnail("t2", 1));

        drop(blocked);
        let r = cache.enforce_size_limit().unwrap();
        assert_eq!(r.chunks_removed, 1);
        assert!(!chunk1.exists());
        assert!(!cache.has_thumbnail("t1", 1));
        drop(cache);
        let reopened = ChunkCache::new(&cache_dir, &db_path).unwrap();
        assert!(!reopened.has_thumbnail("t1", 1) && reopened.has_thumbnail("t3", 1));
        let _ = fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn evicting_a_chunk_closes_its_cached_handle() {
        let (temp_dir, cache_dir, db_path) = three_chunk_cache("handle");
        let cache = ChunkCache::new(&cache_dir, &db_path).unwrap();
        assert!(cache.read_thumbnail("t1", 1).unwrap().is_some()); // caches the handle of chunk 1
        assert!(cache.open_chunk_files.lock().unwrap().contains_key(&1));
        assert!(cache.evict_chunk(1).unwrap());
        assert!(!cache.open_chunk_files.lock().unwrap().contains_key(&1));
        assert!(!cache_dir.join("chunks/chunk_0001.bin").exists());
        assert!(cache.read_thumbnail("t1", 1).unwrap().is_none());
        // NotFound counts as removed: the rows are cleaned up either way.
        assert!(cache.evict_chunk(1).unwrap());
        let _ = fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn size_limit_lowers_the_preview_budget() {
        assert_eq!(preview_budget_for(DEFAULT_MAX_PREVIEW_BYTES, None), DEFAULT_MAX_PREVIEW_BYTES);
        let gb = 1024 * 1024 * 1024;
        assert_eq!(preview_budget_for(DEFAULT_MAX_PREVIEW_BYTES, Some(5 * gb)), 5 * gb / 4);
        assert_eq!(preview_budget_for(DEFAULT_MAX_PREVIEW_BYTES, Some(100 * gb)), DEFAULT_MAX_PREVIEW_BYTES);

        let (dir, cache) = preview_cache("limit_budget", 10_000);
        cache.set_size_limit(Some(8_000));
        assert_eq!(cache.max_preview_bytes(), 2_000);
        for i in 0..10u64 {
            write_aged(&cache, &format!("p{:02}", i), 500, 100 - i);
        }
        // The preview pruning keeps previews within a quarter of the limit on its own.
        assert!(cache.get_stats().unwrap().preview_bytes <= 2_000);
        cache.set_size_limit(None);
        assert_eq!(cache.max_preview_bytes(), 10_000);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn size_limit_pass_skips_temp_files_and_updates_the_preview_total() {
        let (dir, cache) = preview_cache("limit_tmp", DEFAULT_MAX_PREVIEW_BYTES);
        write_aged(&cache, "aaaa1111", 1_000, 50);
        write_aged(&cache, "bbbb2222", 1_000, 40);
        let tmp = cache.preview_path("cccc3333").with_extension("tmp_1_1");
        fs::create_dir_all(tmp.parent().unwrap()).unwrap();
        fs::write(&tmp, vec![0u8; 5_000]).unwrap();
        cache.set_size_limit(Some(1_500));
        let r = cache.enforce_size_limit().unwrap();
        assert_eq!(r.bytes_before, 2_000, "temp files of in-flight writes are not counted");
        assert_eq!(r.previews_removed, 1);
        assert!(tmp.exists(), "an in-flight write must not be deleted");
        assert!(!cache.has_thumbnail("aaaa1111", 2) && cache.has_thumbnail("bbbb2222", 2));
        assert_eq!(cache.preview_bytes.load(Ordering::Relaxed), 1_000);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_chunk_cache_tier2_preview_roundtrip() {
        let temp_dir = std::env::temp_dir().join(format!("rr_preview_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&temp_dir);
        fs::create_dir_all(&temp_dir).unwrap();

        let db_path = temp_dir.join("catalog.db");
        let cache_dir = temp_dir.join("cache");
        let cache = ChunkCache::new(&cache_dir, &db_path).unwrap();

        let preview_data = b"SIMULATED_2048PX_PREVIEW_JPEG_BYTES";
        let key = "abcdef1234567890";

        cache.write_thumbnail(key, 2, preview_data).unwrap();

        let read_back = cache.read_thumbnail(key, 2).unwrap().expect("Must read preview");
        assert_eq!(read_back, preview_data);
        assert!(cache.has_thumbnail(key, 2));
        assert!(!cache.has_thumbnail("nonexistent", 2));

        // Verify sharded path structure
        let expected_path = cache_dir.join("previews/ab/cd/abcdef1234567890.jpg");
        assert!(expected_path.exists());

        let stats = cache.get_stats().unwrap();
        assert_eq!(stats.preview_count, 1);
        assert_eq!(stats.preview_bytes, preview_data.len() as u64);

        // Clear cache
        cache.clear_cache().unwrap();
        assert!(!expected_path.exists());
        assert!(cache.read_thumbnail(key, 2).unwrap().is_none());

        let _ = fs::remove_dir_all(&temp_dir);
    }
}
