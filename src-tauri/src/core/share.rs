//! Saving share cards. Files are named by date and never overwrite anything.

use std::fs;
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};

use chrono::{DateTime, Local};

/// Far more than a few seconds of video needs.
const MAX_BYTES: usize = 100 * 1024 * 1024;

/// Whether `bytes` really are what `ext` says.
fn matches(ext: &str, bytes: &[u8]) -> bool {
    match ext {
        "png" => bytes.starts_with(b"\x89PNG\r\n\x1a\n"),
        "mp4" => bytes.get(4..8) == Some(b"ftyp".as_slice()),
        "webm" => bytes.starts_with(&[0x1a, 0x45, 0xdf, 0xa3]),
        _ => false,
    }
}

pub fn save(dir: &Path, ext: &str, bytes: &[u8], now: DateTime<Local>) -> Result<PathBuf, String> {
    if bytes.len() > MAX_BYTES || !matches(ext, bytes) {
        return Err("That isn't a share card".into());
    }
    let failed = |e: std::io::Error| format!("The card couldn't be saved: {e}");
    fs::create_dir_all(dir).map_err(failed)?;
    let stem = format!("Minums {}", now.format("%Y-%m-%d %H.%M.%S"));
    for n in 1..100 {
        let name = if n == 1 { format!("{stem}.{ext}") } else { format!("{stem} ({n}).{ext}") };
        let path = dir.join(name);
        match fs::File::create_new(&path) {
            Ok(mut f) => {
                return match f.write_all(bytes) {
                    Ok(()) => Ok(path),
                    Err(e) => {
                        let _ = fs::remove_file(&path);
                        Err(failed(e))
                    }
                };
            }
            Err(e) if e.kind() == ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(failed(e)),
        }
    }
    Err("The card couldn't be saved".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cards_are_checked_and_never_overwritten() {
        let dir = std::env::temp_dir().join(format!("minums-share-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let now = Local::now();
        let png = b"\x89PNG\r\n\x1a\nrest";
        let a = save(&dir, "png", png, now).unwrap();
        let b = save(&dir, "png", png, now).unwrap();
        assert_ne!(a, b);
        assert_eq!(fs::read(&a).unwrap(), png);
        assert!(save(&dir, "mp4", b"\0\0\0\x18ftypmp42", now).is_ok());
        assert!(save(&dir, "webm", png, now).is_err(), "not what it says it is");
        assert!(save(&dir, "../x", png, now).is_err());
        fs::remove_dir_all(&dir).unwrap();
    }
}
