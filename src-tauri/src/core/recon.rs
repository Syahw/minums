//! 3D reconstruction: turns a finished photo set into a GLB through a
//! [`ReconstructionProvider`] chosen at runtime.
//!
//! Event parsing, failure messages and job bookkeeping live here and are
//! platform-independent and unit-tested with a fake provider. Platform
//! providers (such as the macOS Apple Object Capture sidecar) live under
//! `desktop::recon` (and any future mobile provider under `mobile::recon`).

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::scan::{ModelInfo, ScanSummary, Scans};

type Res<T> = Result<T, String>;

// ── providers ───────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ProviderInfo {
    pub id: &'static str,
    pub name: &'static str,
    pub available: bool,
    /// Why it can't run here (shown to the user), when unavailable.
    pub reason: Option<String>,
    pub memory_bytes: Option<u64>,
    pub free_bytes: Option<u64>,
    pub os: Option<String>,
}

#[derive(Debug, Clone, Default)]
pub struct Options {
    /// Photos were taken in order around the bottle (guided camera capture).
    pub sequential: bool,
    /// Look harder for matching detail; slower. Offered after a failure.
    pub high_sensitivity: bool,
}

/// A running reconstruction: a stream of [`Event`]s that ends with `Done` or `Error`.
pub trait RunningJob: Send {
    /// Blocks until the next event; `None` once the job has ended.
    fn next_event(&mut self) -> Option<Event>;
    /// A handle that asks the job to stop, usable while `next_event` blocks.
    fn canceller(&self) -> Box<dyn FnMut() + Send>;
}

pub trait ReconstructionProvider: Send + Sync {
    fn id(&self) -> &'static str;
    /// Display name, without checking availability.
    fn info_name(&self) -> &'static str;
    /// Availability check (may run the provider's probe).
    fn info(&self) -> ProviderInfo;
    fn start(&self, input: &Path, output: &Path, opts: &Options) -> Res<Box<dyn RunningJob>>;
}

// ── protocol ────────────────────────────────────────────────────────────

#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(tag = "event", rename_all = "camelCase")]
pub enum Event {
    Stage {
        stage: String,
    },
    Progress {
        fraction: f64,
    },
    #[serde(rename = "progressInfo")]
    ProgressInfo {
        remaining: Option<f64>,
        stage: Option<String>,
    },
    Skipped {
        #[serde(default)]
        sample: Value,
        #[serde(default)]
        reason: Value,
    },
    Note {
        message: String,
    },
    #[serde(rename_all = "camelCase")]
    Done {
        glb: PathBuf,
        triangles: u64,
        vertices: u64,
        texture_size: u64,
        bytes: u64,
        seconds: f64,
    },
    Error {
        code: String,
        #[serde(default)]
        message: String,
    },
}

/// One line of helper output; anything that isn't a known event is ignored.
pub fn parse_line(line: &str) -> Option<Event> {
    serde_json::from_str(line.trim()).ok()
}

/// What the user reads when a reconstruction fails: what happened and what to try.
pub fn failure_message(code: &str, detail: &str) -> String {
    match code {
        "insufficient_features" => "Not enough matching detail between the photos. Try a matte, textured bottle (or wrap a shiny one in tape), a patterned surface, soft light and more overlap between photos.".into(),
        "invalid_input" => "The photos couldn't be used for reconstruction. Try taking the set again.".into(),
        "out_of_storage" => "There isn't enough free disk space to build the model.".into(),
        "unsupported" => "Object Capture isn't supported on this Mac.".into(),
        "cancelled" => "Reconstruction was cancelled.".into(),
        "killed" => "Reconstruction was stopped by macOS, most likely because memory ran out. Close other apps and try again.".into(),
        "crashed" => "The reconstruction helper stopped unexpectedly. Try again; if it keeps failing, retake the photos.".into(),
        _ if detail.is_empty() => "Reconstruction failed.".into(),
        _ => format!("Reconstruction failed: {detail}"),
    }
}

// ── job status (one at a time) ──────────────────────────────────────────

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub scan_id: String,
    pub provider: &'static str,
    /// running | done | failed | cancelled
    pub state: &'static str,
    pub fraction: f64,
    pub remaining_secs: Option<f64>,
    pub stage: Option<String>,
    pub message: Option<String>,
    /// The failure code, so the UI can offer the right retry.
    pub code: Option<String>,
    pub skipped: u32,
}

impl Status {
    pub fn running(scan_id: &str, provider: &'static str) -> Self {
        Status {
            scan_id: scan_id.into(),
            provider,
            state: "running",
            fraction: 0.0,
            remaining_secs: None,
            stage: Some("preparing".into()),
            message: None,
            code: None,
            skipped: 0,
        }
    }

    /// Fold one event into the status. Returns true for events worth sending to the UI.
    pub fn apply(&mut self, ev: &Event) -> bool {
        match ev {
            Event::Stage { stage } => self.stage = Some(stage.clone()),
            Event::Progress { fraction } => {
                // Object Capture's fraction can step back between stages; never show it shrinking.
                let f = fraction.clamp(0.0, 1.0);
                if f < self.fraction + 0.005 && f < 1.0 {
                    return false;
                }
                self.fraction = f;
            }
            Event::ProgressInfo { remaining, stage } => {
                self.remaining_secs = *remaining;
                if let Some(s) = stage {
                    self.stage = Some(s.clone());
                }
            }
            Event::Skipped { .. } => self.skipped += 1,
            Event::Note { message } => self.message = Some(message.clone()),
            Event::Done { .. } => {
                self.state = "done";
                self.fraction = 1.0;
                self.remaining_secs = None;
                self.message = None;
            }
            Event::Error { code, message } => {
                self.state = if code == "cancelled" { "cancelled" } else { "failed" };
                self.code = Some(code.clone());
                self.message = Some(failure_message(code, message));
                self.remaining_secs = None;
            }
        }
        true
    }
}

pub struct Active {
    pub status: Status,
    pub cancel: Box<dyn FnMut() + Send>,
}

/// Receives every status change, plus the photo set's summary once its model is installed.
pub type Notify = Box<dyn Fn(&Status, Option<&ScanSummary>) + Send>;

/// The current or most recent job.
pub static JOB: Mutex<Option<Active>> = Mutex::new(None);

pub fn cancel() {
    if let Some(a) = crate::lock(&JOB).as_mut()
        && a.status.state == "running"
    {
        (a.cancel)();
    }
}

pub fn status() -> Option<Status> {
    crate::lock(&JOB).as_ref().map(|a| a.status.clone())
}

/// Start reconstructing `scan_id` in the background. `notify` receives every
/// status change, including the final one (with the installed model's summary
/// when it succeeded). Only one job runs at a time.
pub fn start(
    scans: Scans,
    scan_id: &str,
    provider: &dyn ReconstructionProvider,
    mut opts: Options,
    notify: Notify,
) -> Res<()> {
    let mut slot = crate::lock(&JOB);
    if slot.as_ref().is_some_and(|a| a.status.state == "running") {
        return Err("A model is already being made. Wait for it to finish or cancel it.".into());
    }
    let summary =
        scans.list().into_iter().find(|s| s.id == scan_id).ok_or("That photo set no longer exists")?;
    opts.sequential = summary.sequential;
    let (input, work, used) = scans.prepare_job(scan_id)?;
    let mut job = match provider.start(&input, &work, &opts) {
        Ok(j) => j,
        Err(e) => {
            scans.end_job(scan_id);
            return Err(e);
        }
    };
    let status = Status::running(scan_id, provider.id());
    *slot = Some(Active { status: status.clone(), cancel: job.canceller() });
    drop(slot);
    notify(&status, None);

    let id = scan_id.to_string();
    let (provider_id, provider_name) = (provider.id(), provider.info_name());
    std::thread::spawn(move || {
        let update = |f: &mut dyn FnMut(&mut Status) -> bool| -> Option<Status> {
            let mut g = crate::lock(&JOB);
            let a = g.as_mut()?;
            f(&mut a.status).then(|| a.status.clone())
        };
        // Object Capture reports progress many times a second; the UI needs ~5.
        let mut last_sent = std::time::Instant::now();
        while let Some(ev) = job.next_event() {
            if let Event::Done { glb, triangles, vertices, texture_size, bytes, seconds } = &ev {
                let info = ModelInfo {
                    provider: provider_id.into(),
                    provider_name: provider_name.into(),
                    made_at: chrono::Local::now().to_rfc3339(),
                    triangles: *triangles,
                    vertices: *vertices,
                    texture_size: *texture_size,
                    bytes: *bytes,
                    seconds: *seconds,
                    photos_used: used,
                    orientation: None,
                };
                let result = scans.install_model(&id, glb, info);
                let ev = match &result {
                    Ok(_) => ev.clone(),
                    Err(e) => Event::Error { code: "failed".into(), message: e.clone() },
                };
                if result.is_err() {
                    scans.end_job(&id);
                }
                if let Some(st) = update(&mut |s| s.apply(&ev)) {
                    notify(&st, result.as_ref().ok());
                }
                return;
            }
            let last = matches!(ev, Event::Error { .. });
            if last {
                scans.end_job(&id);
            }
            if let Some(st) = update(&mut |s| s.apply(&ev))
                && (last || matches!(ev, Event::Stage { .. }) || last_sent.elapsed().as_millis() >= 200)
            {
                last_sent = std::time::Instant::now();
                notify(&st, None);
            }
            if last {
                return;
            }
        }
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_helper_output() {
        assert_eq!(
            parse_line(r#"{"event":"progress","fraction":0.25}"#),
            Some(Event::Progress { fraction: 0.25 })
        );
        assert_eq!(
            parse_line(r#"{"event":"progressInfo","remaining":12.5,"stage":"meshGeneration"}"#),
            Some(Event::ProgressInfo { remaining: Some(12.5), stage: Some("meshGeneration".into()) })
        );
        assert_eq!(
            parse_line(r#"{"event":"error","code":"insufficient_features","message":"x"}"#),
            Some(Event::Error { code: "insufficient_features".into(), message: "x".into() })
        );
        let done = parse_line(
            r#"{"bytes":10,"event":"done","glb":"/t/model.glb","seconds":3.5,"textureSize":2048,"triangles":25000,"vertices":13000}"#,
        );
        assert!(matches!(done, Some(Event::Done { triangles: 25000, texture_size: 2048, .. })));
        assert!(matches!(
            parse_line(r#"{"event":"skipped","sample":3,"reason":"x"}"#),
            Some(Event::Skipped { .. })
        ));
        assert_eq!(parse_line("Warning (secondary thread): usd noise"), None);
        assert_eq!(parse_line(r#"{"event":"somethingNew"}"#), None);
    }

    #[test]
    fn status_follows_events() {
        let mut s = Status::running("a", "apple-object-capture");
        assert!(s.apply(&Event::Progress { fraction: 0.4 }));
        // Steps back between stages are ignored.
        assert!(!s.apply(&Event::Progress { fraction: 0.1 }));
        assert_eq!(s.fraction, 0.4);
        s.apply(&Event::ProgressInfo { remaining: Some(30.0), stage: Some("meshGeneration".into()) });
        assert_eq!(s.stage.as_deref(), Some("meshGeneration"));
        s.apply(&Event::Error { code: "killed".into(), message: String::new() });
        assert_eq!(s.state, "failed");
        assert!(s.message.as_deref().unwrap().contains("memory"));

        let mut c = Status::running("a", "apple-object-capture");
        c.apply(&Event::Error { code: "cancelled".into(), message: String::new() });
        assert_eq!(c.state, "cancelled");
    }

    struct Fake {
        events: Vec<Event>,
    }
    struct FakeJob(std::vec::IntoIter<Event>);
    impl RunningJob for FakeJob {
        fn next_event(&mut self) -> Option<Event> {
            self.0.next()
        }
        fn canceller(&self) -> Box<dyn FnMut() + Send> {
            Box::new(|| {})
        }
    }
    impl ReconstructionProvider for Fake {
        fn id(&self) -> &'static str {
            "fake"
        }
        fn info_name(&self) -> &'static str {
            "Fake"
        }
        fn info(&self) -> ProviderInfo {
            unimplemented!()
        }
        fn start(&self, input: &Path, output: &Path, _: &Options) -> Res<Box<dyn RunningJob>> {
            assert_eq!(std::fs::read_dir(input).unwrap().count(), 1, "the usable photo is linked in");
            let mut events = self.events.clone();
            if let Some(Event::Done { glb, .. }) = events.last_mut() {
                *glb = output.join("model.glb");
                std::fs::write(&*glb, b"glTF\x02\0\0\0\x0c\0\0\0").unwrap();
            }
            Ok(Box::new(FakeJob(events.into_iter())))
        }
    }

    fn finished_set() -> (Scans, String, PathBuf) {
        let n = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let root = std::env::temp_dir().join(format!("minums-recon-test-{n}"));
        let s = Scans::new(&root);
        let id = s.create(chrono::Local::now()).unwrap();
        let f = s.add_photo(&id, &[0xff, 0xd8, 0xff, 0xe0, 0, 16, b'J', b'F', b'I', b'F', 0, 1, 7]).unwrap();
        let photo = crate::core::scan::ManifestPhoto {
            file: f,
            ring: "level".into(),
            source: "camera".into(),
            width: 1920,
            height: 1080,
            usable: true,
            issues: vec![],
        };
        s.finish(
            &id,
            crate::core::scan::ManifestInput { name: "t".into(), photos: vec![photo] },
            chrono::Local::now(),
        )
        .unwrap();
        (s, id, root)
    }

    fn wait_done() -> Status {
        for _ in 0..200 {
            if let Some(s) = status()
                && s.state != "running"
            {
                return s;
            }
            std::thread::sleep(std::time::Duration::from_millis(10));
        }
        panic!("job didn't finish");
    }

    // One test drives both outcomes: the job slot is global.
    #[test]
    fn runs_jobs_to_success_and_failure() {
        let (s, id, root) = finished_set();
        let done = Event::Done {
            glb: PathBuf::new(),
            triangles: 9,
            vertices: 9,
            texture_size: 0,
            bytes: 8,
            seconds: 1.0,
        };
        let fake = Fake { events: vec![Event::Progress { fraction: 0.5 }, done] };
        let seen = std::sync::Arc::new(Mutex::new(Vec::<(String, bool)>::new()));
        let log = seen.clone();
        start(
            Scans::new(&root),
            &id,
            &fake,
            Options::default(),
            Box::new(move |st, sum| crate::lock(&log).push((st.state.to_string(), sum.is_some()))),
        )
        .unwrap();
        assert_eq!(wait_done().state, "done");
        let model = s.list()[0].model.clone().expect("model installed");
        assert_eq!((model.provider.as_str(), model.photos_used), ("fake", 1));
        assert_eq!(crate::lock(&seen).last(), Some(&("done".to_string(), true)));

        let bad = Fake {
            events: vec![Event::Error { code: "insufficient_features".into(), message: String::new() }],
        };
        start(Scans::new(&root), &id, &bad, Options::default(), Box::new(|_, _| {})).unwrap();
        let st = wait_done();
        assert_eq!(st.state, "failed");
        assert!(st.message.unwrap().contains("textured"));
        assert!(s.list()[0].model.is_some(), "a failed retry keeps the earlier model");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn every_failure_has_advice() {
        for code in
            ["insufficient_features", "invalid_input", "out_of_storage", "unsupported", "killed", "crashed"]
        {
            assert!(failure_message(code, "").len() > 20, "{code}");
        }
        assert!(failure_message("failed", "disk on fire").contains("disk on fire"));
    }
}
