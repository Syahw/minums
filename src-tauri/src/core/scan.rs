//! Photo sets captured by the Bottle Studio scanner, stored on disk for the
//! reconstruction engine:
//!
//! ```text
//! <app data>/scans/<id>/images/0001.jpg …   the photos, byte-for-byte as received
//! <app data>/scans/<id>/scan.json           manifest; present only once the set is finished
//! <app data>/scans/<id>/model.glb           the reconstructed model, once made
//! <app data>/scans/<id>/model.json          how it was made, and its orientation correction
//! <app data>/scans/<id>/input/, work/       a reconstruction in progress (removed afterwards)
//! ```
//!
//! A folder without `scan.json` is a draft. Drafts are only ever touched by
//! the session that created them, and are removed when the next one starts
//! (the in-memory review state they belonged to is gone by then).
//!
//! No Tauri dependency, so it's unit-tested directly.

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use chrono::{DateTime, Local};
use serde::{Deserialize, Serialize};

pub const MAX_PHOTO_BYTES: usize = 40 * 1024 * 1024;
pub const MAX_PHOTOS: usize = 200;
const MANIFEST: &str = "scan.json";
const IMAGES: &str = "images";
const MODEL: &str = "model.glb";
const MODEL_INFO: &str = "model.json";
const INPUT: &str = "input";
const WORK: &str = "work";

/// Serialises writes so concurrent uploads can't pick the same file number.
static WRITE: Mutex<()> = Mutex::new(());

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ManifestPhoto {
    pub file: String,
    pub ring: String,
    pub source: String,
    pub width: u32,
    pub height: u32,
    pub usable: bool,
    #[serde(default)]
    pub issues: Vec<String>,
}

/// What the UI sends when a set is finished.
#[derive(Debug, Deserialize)]
pub struct ManifestInput {
    pub name: String,
    pub photos: Vec<ManifestPhoto>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Manifest {
    version: u32,
    name: String,
    saved_at: String,
    photos: Vec<ManifestPhoto>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ScanSummary {
    pub id: String,
    pub name: String,
    pub saved_at: String,
    pub photo_count: usize,
    pub usable_count: usize,
    pub bytes: u64,
    /// Every photo came from the guided camera, in order around the bottle.
    pub sequential: bool,
    pub model: Option<ModelInfo>,
}

/// A reconstructed model and how it was made.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ModelInfo {
    pub provider: String,
    pub provider_name: String,
    pub made_at: String,
    pub triangles: u64,
    pub vertices: u64,
    pub texture_size: u64,
    pub bytes: u64,
    pub seconds: f64,
    pub photos_used: usize,
    /// Rotation (quaternion x, y, z, w) that stands the model upright. `None`: automatic.
    #[serde(default)]
    pub orientation: Option<[f32; 4]>,
}

type Res<T> = Result<T, String>;

/// Identify a photo by its leading bytes. Returns the file extension.
pub fn sniff(b: &[u8]) -> Option<&'static str> {
    if b.len() < 12 {
        return None;
    }
    if b.starts_with(&[0xff, 0xd8, 0xff]) {
        return Some("jpg");
    }
    if b.starts_with(&[0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a]) {
        return Some("png");
    }
    if &b[4..8] == b"ftyp"
        && matches!(&b[8..12], b"heic" | b"heix" | b"heim" | b"heis" | b"hevc" | b"hevx" | b"mif1" | b"msf1")
    {
        return Some("heic");
    }
    None
}

fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 40
        && id.bytes().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-')
}

/// Photo names are always ours: four or more digits and a known extension.
fn valid_file(name: &str) -> bool {
    let Some((stem, ext)) = name.split_once('.') else { return false };
    stem.len() >= 4 && stem.bytes().all(|c| c.is_ascii_digit()) && matches!(ext, "jpg" | "png" | "heic")
}

pub struct Scans {
    root: PathBuf,
}

impl Scans {
    pub fn new(root: impl Into<PathBuf>) -> Self {
        Self { root: root.into() }
    }

    fn dir(&self, id: &str) -> Res<PathBuf> {
        if !valid_id(id) {
            return Err("Invalid photo set".into());
        }
        let d = self.root.join(id);
        if !d.is_dir() {
            return Err("That photo set no longer exists".into());
        }
        Ok(d)
    }

    fn draft(&self, id: &str) -> Res<PathBuf> {
        let d = self.dir(id)?;
        if d.join(MANIFEST).exists() {
            return Err("That photo set is already finished".into());
        }
        Ok(d)
    }

    /// Start a new set, clearing drafts left behind by earlier sessions.
    pub fn create(&self, now: DateTime<Local>) -> Res<String> {
        let _w = crate::lock(&WRITE);
        fs::create_dir_all(&self.root).map_err(io)?;
        for entry in fs::read_dir(&self.root).map_err(io)?.flatten() {
            let p = entry.path();
            if p.is_dir() && !p.join(MANIFEST).exists() {
                let _ = fs::remove_dir_all(&p);
            }
        }
        let nanos = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.subsec_nanos()).unwrap_or(0);
        let mut salt = nanos ^ std::process::id();
        loop {
            let id = format!("{}-{:04x}", now.format("%Y%m%d-%H%M%S"), salt & 0xffff);
            let d = self.root.join(&id);
            if !d.exists() {
                fs::create_dir_all(d.join(IMAGES)).map_err(io)?;
                return Ok(id);
            }
            salt = salt.wrapping_add(1);
        }
    }

    pub fn add_photo(&self, id: &str, bytes: &[u8]) -> Res<String> {
        if bytes.len() > MAX_PHOTO_BYTES {
            return Err("The photo is larger than 40 MB".into());
        }
        let ext = sniff(bytes).ok_or("Not a JPEG, PNG or HEIC photo")?;
        let _w = crate::lock(&WRITE);
        let images = self.draft(id)?.join(IMAGES);
        let mut count = 0;
        let mut last = 0u32;
        for entry in fs::read_dir(&images).map_err(io)?.flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            if valid_file(&name) {
                count += 1;
                last = last.max(name.split('.').next().and_then(|s| s.parse().ok()).unwrap_or(0));
            }
        }
        if count >= MAX_PHOTOS {
            return Err(format!("A photo set holds at most {MAX_PHOTOS} photos"));
        }
        let name = format!("{:04}.{ext}", last + 1);
        // Write to a temporary name first so a half-written file never looks like a photo.
        let tmp = images.join(format!(".{name}.part"));
        let mut f = fs::File::create(&tmp).map_err(io)?;
        f.write_all(bytes).and_then(|_| f.sync_all()).map_err(io)?;
        fs::rename(&tmp, images.join(&name)).map_err(io)?;
        Ok(name)
    }

    pub fn remove_photo(&self, id: &str, file: &str) -> Res<()> {
        if !valid_file(file) {
            return Err("Invalid photo name".into());
        }
        let _w = crate::lock(&WRITE);
        let p = self.draft(id)?.join(IMAGES).join(file);
        match fs::remove_file(p) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(io(e)),
        }
    }

    /// Write the manifest. Photos on disk that it doesn't list are deleted,
    /// so the folder holds exactly the set the user reviewed.
    pub fn finish(&self, id: &str, input: ManifestInput, now: DateTime<Local>) -> Res<ScanSummary> {
        let _w = crate::lock(&WRITE);
        let d = self.draft(id)?;
        let images = d.join(IMAGES);
        let mut photos: Vec<ManifestPhoto> = Vec::with_capacity(input.photos.len());
        for p in input.photos {
            if !valid_file(&p.file) || !images.join(&p.file).is_file() {
                return Err(format!("Photo {} is missing", p.file));
            }
            if photos.iter().any(|q| q.file == p.file) {
                return Err(format!("Photo {} is listed twice", p.file));
            }
            photos.push(p);
        }
        if photos.is_empty() {
            return Err("There are no photos to save".into());
        }
        for entry in fs::read_dir(&images).map_err(io)?.flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            if !photos.iter().any(|p| p.file == name) {
                let _ = fs::remove_file(entry.path());
            }
        }
        let name: String = input.name.trim().chars().take(60).collect();
        let m = Manifest {
            version: 1,
            name: if name.is_empty() { "My bottle".into() } else { name },
            saved_at: now.to_rfc3339(),
            photos,
        };
        let json = serde_json::to_vec_pretty(&m).map_err(|e| e.to_string())?;
        let tmp = d.join(".scan.json.part");
        fs::write(&tmp, json).map_err(io)?;
        fs::rename(&tmp, d.join(MANIFEST)).map_err(io)?;
        Ok(summary(id, &m, &d))
    }

    /// Make `<id>/input/` hold exactly the usable photos (hard links, so no
    /// extra disk space), and an empty `<id>/work/` for the engine's output.
    pub fn prepare_job(&self, id: &str) -> Res<(PathBuf, PathBuf, usize)> {
        let _w = crate::lock(&WRITE);
        let d = self.dir(id)?;
        let m = read_manifest(&d).ok_or("This photo set isn't finished yet")?;
        let (input, work) = (d.join(INPUT), d.join(WORK));
        for p in [&input, &work] {
            let _ = fs::remove_dir_all(p);
            fs::create_dir_all(p).map_err(io)?;
        }
        let mut n = 0;
        for p in m.photos.iter().filter(|p| p.usable) {
            let src = d.join(IMAGES).join(&p.file);
            let dst = input.join(&p.file);
            if fs::hard_link(&src, &dst).is_err() {
                fs::copy(&src, &dst).map_err(io)?;
            }
            n += 1;
        }
        if n == 0 {
            return Err("This photo set has no usable photos".into());
        }
        Ok((input, work, n))
    }

    /// Move a finished model into place, replacing any earlier one.
    pub fn install_model(&self, id: &str, glb: &Path, info: ModelInfo) -> Res<ScanSummary> {
        let _w = crate::lock(&WRITE);
        let d = self.dir(id)?;
        let head = fs::read(glb).map_err(io)?;
        if head.len() < 12 || &head[0..4] != b"glTF" {
            return Err("The reconstruction didn't produce a valid model".into());
        }
        fs::rename(glb, d.join(MODEL)).map_err(io)?;
        let json = serde_json::to_vec_pretty(&info).map_err(|e| e.to_string())?;
        fs::write(d.join(MODEL_INFO), json).map_err(io)?;
        Self::clean_job_dirs(&d);
        let m = read_manifest(&d).ok_or("This photo set isn't finished yet")?;
        Ok(summary(id, &m, &d))
    }

    /// After a crash or force quit, a job's temporary folders can be left
    /// behind. Call at startup, before any job can run.
    pub fn recover(&self) {
        let Ok(entries) = fs::read_dir(&self.root) else { return };
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                Self::clean_job_dirs(&p);
                let _ = fs::remove_file(p.join(".scan.json.part"));
            }
        }
    }

    /// Remove a job's temporary folders (after failure or cancellation).
    pub fn end_job(&self, id: &str) {
        if let Ok(d) = self.dir(id) {
            Self::clean_job_dirs(&d);
        }
    }

    fn clean_job_dirs(d: &Path) {
        let _ = fs::remove_dir_all(d.join(INPUT));
        let _ = fs::remove_dir_all(d.join(WORK));
    }

    pub fn model_bytes(&self, id: &str) -> Res<Vec<u8>> {
        fs::read(self.dir(id)?.join(MODEL)).map_err(|_| "This photo set has no model yet".to_string())
    }

    pub fn set_orientation(&self, id: &str, q: Option<[f32; 4]>) -> Res<()> {
        let _w = crate::lock(&WRITE);
        let d = self.dir(id)?;
        let mut info = read_model_info(&d).ok_or("This photo set has no model yet")?;
        if let Some(q) = q {
            let len = q.iter().map(|x| x * x).sum::<f32>().sqrt();
            if !(len.is_finite() && (len - 1.0).abs() < 0.01) {
                return Err("Invalid orientation".into());
            }
        }
        info.orientation = q;
        fs::write(d.join(MODEL_INFO), serde_json::to_vec_pretty(&info).map_err(|e| e.to_string())?)
            .map_err(io)
    }

    pub fn discard(&self, id: &str) -> Res<()> {
        let _w = crate::lock(&WRITE);
        fs::remove_dir_all(self.dir(id)?).map_err(io)
    }

    /// Finished sets, newest first. Unreadable folders are skipped.
    pub fn list(&self) -> Vec<ScanSummary> {
        let Ok(entries) = fs::read_dir(&self.root) else { return Vec::new() };
        let mut out: Vec<ScanSummary> = entries
            .flatten()
            .filter_map(|e| {
                let id = e.file_name().to_string_lossy().into_owned();
                if !valid_id(&id) {
                    return None;
                }
                let m = read_manifest(&e.path())?;
                Some(summary(&id, &m, &e.path()))
            })
            .collect();
        out.sort_by(|a, b| b.saved_at.cmp(&a.saved_at));
        out
    }
}

fn read_manifest(dir: &Path) -> Option<Manifest> {
    serde_json::from_slice(&fs::read(dir.join(MANIFEST)).ok()?).ok()
}

fn read_model_info(dir: &Path) -> Option<ModelInfo> {
    if !dir.join(MODEL).is_file() {
        return None;
    }
    serde_json::from_slice(&fs::read(dir.join(MODEL_INFO)).ok()?).ok()
}

fn summary(id: &str, m: &Manifest, dir: &Path) -> ScanSummary {
    let images = dir.join(IMAGES);
    let bytes =
        m.photos.iter().filter_map(|p| fs::metadata(images.join(&p.file)).ok()).map(|md| md.len()).sum();
    ScanSummary {
        id: id.into(),
        name: m.name.clone(),
        saved_at: m.saved_at.clone(),
        photo_count: m.photos.len(),
        usable_count: m.photos.iter().filter(|p| p.usable).count(),
        bytes,
        sequential: m.photos.iter().all(|p| p.source == "camera"),
        model: read_model_info(dir),
    }
}

fn io(e: std::io::Error) -> String {
    format!("Couldn't write the photo set: {e}")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp() -> Scans {
        let n = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        Scans::new(
            std::env::temp_dir().join(format!("minums-scan-test-{n}-{:?}", std::thread::current().id())),
        )
    }

    fn jpeg(extra: u8) -> Vec<u8> {
        let mut v = vec![0xff, 0xd8, 0xff, 0xe0, 0, 16, b'J', b'F', b'I', b'F', 0, 1];
        v.push(extra);
        v
    }

    fn photo(file: &str) -> ManifestPhoto {
        ManifestPhoto {
            file: file.into(),
            ring: "level".into(),
            source: "camera".into(),
            width: 1920,
            height: 1080,
            usable: true,
            issues: vec![],
        }
    }

    #[test]
    fn sniffs_formats() {
        assert_eq!(sniff(&jpeg(0)), Some("jpg"));
        assert_eq!(sniff(&[0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]), Some("png"));
        assert_eq!(sniff(b"\0\0\0\x18ftypheic\0\0\0\0"), Some("heic"));
        assert_eq!(sniff(b"\0\0\0\x18ftypmp42\0\0\0\0"), None);
        assert_eq!(sniff(b"GIF89a......"), None);
        assert_eq!(sniff(&[0xff, 0xd8]), None);
    }

    #[test]
    fn rejects_unsafe_names() {
        assert!(!valid_id("../etc"));
        assert!(!valid_id("A"));
        assert!(valid_id("20261215-101500-ab12"));
        assert!(!valid_file("../0001.jpg"));
        assert!(!valid_file("0001.exe"));
        assert!(!valid_file("01.jpg"));
        assert!(valid_file("0001.heic"));
    }

    #[test]
    fn full_lifecycle() {
        let s = tmp();
        let id = s.create(Local::now()).unwrap();
        let a = s.add_photo(&id, &jpeg(1)).unwrap();
        let b = s.add_photo(&id, &jpeg(2)).unwrap();
        let c = s.add_photo(&id, &jpeg(3)).unwrap();
        assert_eq!((a.as_str(), b.as_str(), c.as_str()), ("0001.jpg", "0002.jpg", "0003.jpg"));
        assert!(s.add_photo(&id, b"not a photo at all").is_err());

        s.remove_photo(&id, &b).unwrap();
        s.remove_photo(&id, &b).unwrap(); // idempotent
        // Numbers are never reused, so a stale reference can't hit a new photo.
        assert_eq!(s.add_photo(&id, &jpeg(4)).unwrap(), "0004.jpg");

        assert!(
            s.finish(&id, ManifestInput { name: "x".into(), photos: vec![photo("0002.jpg")] }, Local::now())
                .is_err()
        );
        let sum = s
            .finish(
                &id,
                ManifestInput { name: "  Trail bottle ".into(), photos: vec![photo(&a), photo(&c)] },
                Local::now(),
            )
            .unwrap();
        assert_eq!(sum.name, "Trail bottle");
        assert_eq!(sum.photo_count, 2);
        // 0004 wasn't in the manifest, so it's gone.
        assert!(!s.root.join(&id).join(IMAGES).join("0004.jpg").exists());
        assert!(s.add_photo(&id, &jpeg(5)).is_err(), "finished sets are read-only");

        assert_eq!(s.list(), vec![sum]);
        s.discard(&id).unwrap();
        assert!(s.list().is_empty());
        let _ = fs::remove_dir_all(&s.root);
    }

    #[test]
    fn reconstruction_job_files() {
        let s = tmp();
        let id = s.create(Local::now()).unwrap();
        let a = s.add_photo(&id, &jpeg(1)).unwrap();
        let b = s.add_photo(&id, &jpeg(2)).unwrap();
        assert!(s.prepare_job(&id).is_err(), "drafts can't be reconstructed");
        let mut unusable = photo(&b);
        unusable.usable = false;
        s.finish(&id, ManifestInput { name: "x".into(), photos: vec![photo(&a), unusable] }, Local::now())
            .unwrap();

        let (input, work, n) = s.prepare_job(&id).unwrap();
        assert_eq!(n, 1);
        assert!(input.join(&a).is_file() && !input.join(&b).exists(), "only usable photos go in");
        assert!(s.set_orientation(&id, None).is_err(), "no model yet");

        let glb = work.join("model.glb");
        fs::write(&glb, b"not a model").unwrap();
        let info = ModelInfo {
            provider: "test".into(),
            provider_name: "Test".into(),
            made_at: "now".into(),
            triangles: 1,
            vertices: 3,
            texture_size: 0,
            bytes: 12,
            seconds: 1.0,
            photos_used: 1,
            orientation: None,
        };
        assert!(s.install_model(&id, &glb, info.clone()).is_err());
        fs::write(&glb, b"glTF\x02\0\0\0\x0c\0\0\0").unwrap();
        let sum = s.install_model(&id, &glb, info).unwrap();
        assert_eq!(sum.model.as_ref().unwrap().triangles, 1);
        assert!(!input.exists() && !work.exists(), "job folders are cleaned up");
        assert_eq!(&s.model_bytes(&id).unwrap()[0..4], b"glTF");

        assert!(s.set_orientation(&id, Some([0.0, 0.0, 0.0, 2.0])).is_err());
        s.set_orientation(&id, Some([0.0, 0.0, 0.70710677, 0.70710677])).unwrap();
        assert_eq!(s.list()[0].model.as_ref().unwrap().orientation, Some([0.0, 0.0, 0.70710677, 0.70710677]));
        let _ = fs::remove_dir_all(&s.root);
    }

    #[test]
    fn recovers_after_a_crash_mid_job() {
        let s = tmp();
        let id = s.create(Local::now()).unwrap();
        let f = s.add_photo(&id, &jpeg(1)).unwrap();
        s.finish(&id, ManifestInput { name: "Test".into(), photos: vec![photo(&f)] }, Local::now()).unwrap();
        let (input, work, _) = s.prepare_job(&id).unwrap();
        fs::write(work.join("partial.usdz"), b"half").unwrap();
        // The app dies here; on the next launch:
        s.recover();
        assert!(!input.exists() && !work.exists(), "leftover job folders are removed");
        let sets = s.list();
        assert_eq!(sets.len(), 1, "the photo set itself survives");
        assert!(sets[0].model.is_none(), "no half-built model is presented as finished");
        assert!(s.prepare_job(&id).is_ok(), "and it can be rebuilt");
        Scans::new(s.root.join("missing")).recover(); // no scans folder yet: a no-op
    }

    #[test]
    fn new_session_clears_drafts_but_keeps_finished_sets() {
        let s = tmp();
        let done = s.create(Local::now()).unwrap();
        let f = s.add_photo(&done, &jpeg(1)).unwrap();
        s.finish(&done, ManifestInput { name: "a".into(), photos: vec![photo(&f)] }, Local::now()).unwrap();
        let draft = s.create(Local::now()).unwrap();
        s.add_photo(&draft, &jpeg(2)).unwrap();
        let next = s.create(Local::now()).unwrap();
        assert!(!s.root.join(&draft).exists());
        assert!(s.root.join(&done).exists());
        assert!(s.root.join(&next).exists());
        let _ = fs::remove_dir_all(&s.root);
    }
}
