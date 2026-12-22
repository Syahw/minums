//! Desktop 3D reconstruction providers.
//!
//! Today the only real provider is Apple Object Capture on macOS, run through
//! the `minums-reconstruct` sidecar (macOS 13+, supported hardware checked at
//! runtime).

use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};

use serde_json::Value;

use crate::core::recon::{Event, Options, ProviderInfo, ReconstructionProvider, RunningJob, parse_line};

type Res<T> = Result<T, String>;

/// Every reconstruction provider available on this desktop build, in order of preference.
pub fn providers() -> Vec<Box<dyn ReconstructionProvider>> {
    let mut v: Vec<Box<dyn ReconstructionProvider>> = Vec::new();
    if cfg!(target_os = "macos") {
        v.push(Box::new(ObjectCapture { bin: sidecar_path("minums-reconstruct") }));
    }
    v
}

/// Sidecars sit next to the main executable (bundles and `tauri dev` alike).
fn sidecar_path(name: &str) -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let p = exe.parent()?.join(name);
    p.is_file().then_some(p)
}

// ── Apple Object Capture ────────────────────────────────────────────────

pub struct ObjectCapture {
    bin: Option<PathBuf>,
}

impl ReconstructionProvider for ObjectCapture {
    fn id(&self) -> &'static str {
        "apple-object-capture"
    }

    fn info_name(&self) -> &'static str {
        "Apple Object Capture"
    }

    fn info(&self) -> ProviderInfo {
        let mut info = ProviderInfo {
            id: self.id(),
            name: self.info_name(),
            available: false,
            reason: None,
            memory_bytes: None,
            free_bytes: None,
            os: None,
        };
        let Some(bin) = &self.bin else {
            info.reason = Some("The reconstruction helper is missing from this copy of Minums.".into());
            return info;
        };
        match Command::new(bin).arg("--probe").stderr(Stdio::null()).output() {
            Ok(out) => {
                let line = String::from_utf8_lossy(&out.stdout);
                match line.lines().find_map(|l| serde_json::from_str::<Value>(l).ok()) {
                    Some(v) => {
                        info.available = v["supported"].as_bool().unwrap_or(false);
                        info.reason = v["reason"].as_str().map(String::from);
                        info.memory_bytes = v["memoryBytes"].as_u64();
                        info.free_bytes = v["freeBytes"].as_u64();
                        info.os = v["os"].as_str().map(String::from);
                        if !info.available && info.reason.is_none() {
                            info.reason = Some("Object Capture isn't supported on this Mac.".into());
                        }
                    }
                    // Built for macOS 11, so a launch failure means something else is wrong.
                    None => info.reason = Some("The reconstruction helper didn't respond.".into()),
                }
            }
            Err(e) => info.reason = Some(format!("The reconstruction helper couldn't start: {e}")),
        }
        info
    }

    fn start(&self, input: &Path, output: &Path, opts: &Options) -> Res<Box<dyn RunningJob>> {
        let bin = self.bin.as_ref().ok_or("The reconstruction helper is missing.")?;
        let mut cmd = Command::new(bin);
        cmd.arg("--input")
            .arg(input)
            .arg("--output")
            .arg(output)
            // About 25k triangles and a 2K texture: right for a desktop companion and 8 GB Macs.
            .args(["--detail", "reduced"])
            .args(["--ordering", if opts.sequential { "sequential" } else { "unordered" }])
            .args(["--sensitivity", if opts.high_sensitivity { "high" } else { "normal" }])
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        let mut child = cmd.spawn().map_err(|e| format!("The reconstruction helper couldn't start: {e}"))?;
        let stdout = child.stdout.take().ok_or("No output from the reconstruction helper")?;
        Ok(Box::new(SidecarJob { child, lines: BufReader::new(stdout), finished: false }))
    }
}

/// A child process speaking the JSON-lines protocol of `minums-reconstruct`.
struct SidecarJob {
    child: Child,
    lines: BufReader<std::process::ChildStdout>,
    finished: bool,
}

impl RunningJob for SidecarJob {
    fn next_event(&mut self) -> Option<Event> {
        if self.finished {
            return None;
        }
        let mut line = String::new();
        loop {
            line.clear();
            match self.lines.read_line(&mut line) {
                Ok(0) | Err(_) => {
                    // The helper is gone without saying "done" or "error".
                    self.finished = true;
                    let status = self.child.wait().ok();
                    return Some(Event::Error { code: exit_code(status), message: String::new() });
                }
                Ok(_) => {
                    if let Some(ev) = parse_line(&line) {
                        if matches!(ev, Event::Done { .. } | Event::Error { .. }) {
                            self.finished = true;
                            let _ = self.child.wait();
                        }
                        return Some(ev);
                    }
                }
            }
        }
    }

    fn canceller(&self) -> Box<dyn FnMut() + Send> {
        let pid = self.child.id();
        Box::new(move || {
            // SIGTERM lets the helper exit cleanly (Child::kill would be SIGKILL).
            #[cfg(unix)]
            let _ = Command::new("kill").arg("-TERM").arg(pid.to_string()).status();
            #[cfg(windows)]
            let _ = Command::new("taskkill").args(["/PID", &pid.to_string(), "/F"]).status();
        })
    }
}

impl Drop for SidecarJob {
    fn drop(&mut self) {
        if !self.finished {
            let _ = self.child.kill();
            let _ = self.child.wait();
        }
    }
}

#[cfg(unix)]
fn exit_code(status: Option<std::process::ExitStatus>) -> String {
    use std::os::unix::process::ExitStatusExt;
    match status.and_then(|s| s.signal()) {
        // The kernel's out-of-memory killer (jetsam) uses SIGKILL.
        Some(9) => "killed".into(),
        Some(15) => "cancelled".into(),
        Some(_) => "crashed".into(),
        None => "crashed".into(),
    }
}

#[cfg(not(unix))]
fn exit_code(_: Option<std::process::ExitStatus>) -> String {
    "crashed".into()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::recon::Status;

    /// The real engine, end to end. Opt-in (it takes a minute and needs a supported Mac):
    /// `MINUMS_RECON_PHOTOS=/path/to/photos cargo test object_capture -- --ignored --nocapture`
    #[test]
    #[ignore = "runs Apple Object Capture; set MINUMS_RECON_PHOTOS"]
    fn object_capture_smoke() {
        let photos = PathBuf::from(std::env::var("MINUMS_RECON_PHOTOS").expect("MINUMS_RECON_PHOTOS"));
        let bin = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("target/debug/minums-reconstruct");
        let oc = ObjectCapture { bin: Some(bin) };
        let info = oc.info();
        println!("{info:?}");
        assert!(info.available, "{:?}", info.reason);

        // Cancellation: stop at the first progress report.
        let out = std::env::temp_dir().join("minums-oc-cancel");
        let mut job = oc.start(&photos, &out, &Options::default()).unwrap();
        let mut cancel = job.canceller();
        let mut last = None;
        while let Some(ev) = job.next_event() {
            if matches!(ev, Event::Progress { .. }) {
                cancel();
            }
            last = Some(ev);
        }
        println!("after cancel: {last:?}");
        assert!(matches!(&last, Some(Event::Error { code, .. }) if code == "cancelled"));

        // A full run.
        let out = std::env::temp_dir().join("minums-oc-run");
        let _ = std::fs::remove_dir_all(&out);
        let mut job =
            oc.start(&photos, &out, &Options { sequential: true, high_sensitivity: false }).unwrap();
        let mut status = Status::running("smoke", oc.id());
        let mut updates = 0;
        while let Some(ev) = job.next_event() {
            if status.apply(&ev) {
                updates += 1;
            }
            if let Event::Done { glb, .. } = &ev {
                assert_eq!(&std::fs::read(glb).unwrap()[0..4], b"glTF");
            }
        }
        println!("{status:?} after {updates} updates");
        assert_eq!(status.state, "done");
    }
}
