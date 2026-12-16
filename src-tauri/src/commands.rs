//! IPC commands invoked from the UI. All are `async` so they run on Tauri's
//! worker pool rather than the main thread (see the locking rule in `lib.rs`).

use chrono::Local;
use tauri::AppHandle;

use crate::db::BottleSource;
use crate::model::{
    Bottle, BottleProfile, CharmDesign, CharmSet, DailySummary, LoggedPayload, Settings, Snapshot,
};
use crate::updater::{self, UpdateInfo};
use crate::{AppState, actions, lock, window};
use tauri::{Emitter, Manager};

type Res<T> = Result<T, String>;

#[tauri::command]
pub async fn get_snapshot(app: AppHandle) -> Res<Snapshot> {
    Ok(actions::snapshot(&app))
}

#[tauri::command]
pub async fn log_drink(
    app: AppHandle,
    amount_ml: u32,
    drink_type: Option<String>,
    from_bottle: Option<bool>,
) -> Res<LoggedPayload> {
    if amount_ml == 0 {
        return Err("Amount must be greater than zero".into());
    }
    actions::log_drink(&app, amount_ml, drink_type.as_deref().unwrap_or("water"), from_bottle.unwrap_or(true))
        .ok_or_else(|| "Could not save the drink".into())
}

#[tauri::command]
pub async fn undo_last(app: AppHandle) -> Res<bool> {
    Ok(actions::undo_last(&app))
}

#[tauri::command]
pub async fn delete_drink(app: AppHandle, id: i64) -> Res<bool> {
    Ok(actions::delete_drink(&app, id))
}

#[tauri::command]
pub async fn update_settings(app: AppHandle, settings: Settings) -> Res<Snapshot> {
    actions::update_settings(&app, settings)
}

#[tauri::command]
pub async fn snooze(app: AppHandle, minutes: Option<u32>) -> Res<()> {
    actions::snooze(&app, minutes);
    Ok(())
}

#[tauri::command]
pub async fn dismiss_reminder(app: AppHandle) -> Res<()> {
    actions::dismiss(&app);
    Ok(())
}

#[tauri::command]
pub async fn pause_reminders(app: AppHandle, minutes: Option<u32>) -> Res<()> {
    actions::pause(&app, minutes);
    Ok(())
}

#[tauri::command]
pub async fn resume_reminders(app: AppHandle) -> Res<()> {
    actions::resume(&app);
    Ok(())
}

#[tauri::command]
pub async fn set_island_hit(
    app: AppHandle,
    hit: window::Hit,
    interactive: bool,
) -> Res<Option<window::Layout>> {
    Ok(window::set_hit(&app, hit, interactive))
}

#[tauri::command]
pub async fn hide_island(app: AppHandle, minutes: Option<u32>) -> Res<()> {
    actions::hide_island(&app, minutes);
    Ok(())
}

#[tauri::command]
pub async fn reset_island_position(app: AppHandle) -> Res<()> {
    window::reset_position(&app);
    Ok(())
}

#[tauri::command]
pub async fn get_summary(app: AppHandle, day: Option<String>) -> Res<DailySummary> {
    let state = app.state::<AppState>();
    let core = lock(&state.core);
    let now = Local::now();
    let day = day.unwrap_or_else(|| core.today_key(now));
    Ok(core.summary_for(&day, now))
}

// ── Insights ──────────────────────────────────────────────────────────

#[tauri::command]
pub async fn insights_overview(app: AppHandle) -> Res<crate::insights::Overview> {
    Ok(lock(&app.state::<AppState>().core).insights_overview(Local::now()))
}

/// Challenges, seasons, collections and challenge history (Awards tab).
#[tauri::command]
pub async fn rewards_board(app: AppHandle) -> Res<crate::model::RewardsBoard> {
    lock(&app.state::<AppState>().core).rewards_board(Local::now()).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn insights_period(
    app: AppHandle,
    period: crate::insights::Period,
    anchor: Option<String>,
) -> Res<crate::insights::PeriodReport> {
    Ok(lock(&app.state::<AppState>().core).insights_period(period, anchor.as_deref(), Local::now()))
}

#[tauri::command]
pub async fn insights_day(app: AppHandle, day: Option<String>) -> Res<crate::insights::DayReport> {
    Ok(lock(&app.state::<AppState>().core).insights_day(day.as_deref(), Local::now()))
}

#[tauri::command]
pub async fn quit_app(app: AppHandle) -> Res<()> {
    actions::quit(&app);
    Ok(())
}

#[tauri::command]
pub async fn check_for_update(app: AppHandle) -> Res<Option<UpdateInfo>> {
    updater::check(&app).await
}

#[tauri::command]
pub async fn install_update(app: AppHandle) -> Res<()> {
    updater::install(&app).await
}

#[tauri::command]
pub async fn open_studio(app: AppHandle, charm: Option<String>) -> Res<()> {
    crate::studio::open_on(&app, charm);
    Ok(())
}

/// A charm the Studio was asked to try on (taken once).
#[tauri::command]
pub async fn take_studio_request() -> Res<Option<String>> {
    Ok(crate::studio::take_request())
}

// ── Bottle Studio scanner: photo sets on disk ───────────────────────────

pub(crate) fn scans(app: &AppHandle) -> Res<crate::scan::Scans> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    Ok(crate::scan::Scans::new(dir.join("scans")))
}

#[tauri::command]
pub async fn scan_create(app: AppHandle) -> Res<String> {
    scans(&app)?.create(Local::now())
}

/// Raw IPC body (the photo bytes) with the set id in the `x-scan-id` header,
/// so multi-megabyte photos aren't JSON-encoded on the way in.
#[tauri::command]
pub async fn scan_add_photo(app: AppHandle, request: tauri::ipc::Request<'_>) -> Res<String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Expected the photo as raw bytes".into());
    };
    let id =
        request.headers().get("x-scan-id").and_then(|v| v.to_str().ok()).ok_or("Missing photo set id")?;
    scans(&app)?.add_photo(id, bytes)
}

#[tauri::command]
pub async fn scan_remove_photo(app: AppHandle, scan_id: String, file: String) -> Res<()> {
    scans(&app)?.remove_photo(&scan_id, &file)
}

#[tauri::command]
pub async fn scan_finish(
    app: AppHandle,
    scan_id: String,
    manifest: crate::scan::ManifestInput,
) -> Res<crate::scan::ScanSummary> {
    scans(&app)?.finish(&scan_id, manifest, Local::now())
}

#[tauri::command]
pub async fn scan_discard(app: AppHandle, scan_id: String) -> Res<()> {
    if crate::recon::status().is_some_and(|s| s.state == "running" && s.scan_id == scan_id) {
        return Err("A model is being made from this photo set. Cancel it first.".into());
    }
    scans(&app)?.discard(&scan_id)
}

#[tauri::command]
pub async fn scan_list(app: AppHandle) -> Res<Vec<crate::scan::ScanSummary>> {
    Ok(scans(&app)?.list())
}

/// Open the OS camera privacy settings, for when camera access was denied.
#[tauri::command]
pub async fn open_camera_settings() -> Res<()> {
    #[cfg(target_os = "macos")]
    let status = std::process::Command::new("open")
        .arg("x-apple.systempreferences:com.apple.preference.security?Privacy_Camera")
        .status();
    #[cfg(target_os = "windows")]
    let status = std::process::Command::new("explorer").arg("ms-settings:privacy-webcam").status();
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let status: std::io::Result<std::process::ExitStatus> = Err(std::io::Error::other("unsupported"));
    status.map(|_| ()).map_err(|e| format!("Couldn't open the settings: {e}"))
}

// ── Bottle Studio: 3D reconstruction ────────────────────────────────────

pub const EV_RECON: &str = "minums://recon";

#[derive(serde::Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct ReconEvent<'a> {
    status: &'a crate::recon::Status,
    /// The photo set with its new model, once a job has succeeded.
    summary: Option<&'a crate::scan::ScanSummary>,
}

/// Which engines can run on this machine, and why not.
#[tauri::command]
pub async fn recon_providers() -> Res<Vec<crate::recon::ProviderInfo>> {
    Ok(crate::recon::providers().iter().map(|p| p.info()).collect())
}

#[tauri::command]
pub async fn recon_start(app: AppHandle, scan_id: String, high_sensitivity: bool) -> Res<()> {
    let providers = crate::recon::providers();
    let infos: Vec<_> = providers.iter().map(|p| p.info()).collect();
    let Some(i) = infos.iter().position(|p| p.available) else {
        return Err(infos
            .first()
            .and_then(|p| p.reason.clone())
            .unwrap_or_else(|| "No reconstruction engine is available on this computer.".into()));
    };
    let opts = crate::recon::Options { high_sensitivity, ..Default::default() };
    let notify_app = app.clone();
    crate::recon::start(
        scans(&app)?,
        &scan_id,
        providers[i].as_ref(),
        opts,
        Box::new(move |status, summary| {
            // A finished model becomes a bottle right away (once per scan).
            if let Some(sum) = summary {
                let made = lock(&notify_app.state::<AppState>().core).create_bottle(
                    &sum.name,
                    &BottleSource::Scan(sum.id.clone()),
                    DEFAULT_CAPACITY,
                    None,
                    Local::now(),
                );
                if let Err(e) = made {
                    eprintln!("[minums] couldn't create a bottle for scan {}: {e}", sum.id);
                }
                actions::broadcast(&notify_app);
            }
            let _ = notify_app.emit_to(crate::studio::STUDIO, EV_RECON, ReconEvent { status, summary });
        }),
    )
}

#[tauri::command]
pub async fn recon_cancel() -> Res<()> {
    crate::recon::cancel();
    Ok(())
}

/// The current or last job, so a reopened Studio window can pick it up.
#[tauri::command]
pub async fn recon_status() -> Res<Option<crate::recon::Status>> {
    Ok(crate::recon::status())
}

/// The reconstructed GLB, as raw bytes (not JSON).
#[tauri::command]
pub async fn scan_model(app: AppHandle, scan_id: String) -> Res<tauri::ipc::Response> {
    Ok(tauri::ipc::Response::new(scans(&app)?.model_bytes(&scan_id)?))
}

#[tauri::command]
pub async fn scan_set_orientation(app: AppHandle, scan_id: String, orientation: Option<[f32; 4]>) -> Res<()> {
    scans(&app)?.set_orientation(&scan_id, orientation)
}

// ── bottles ─────────────────────────────────────────────────────────────

/// Capacity for a new scanned bottle until the user sets the real one.
const DEFAULT_CAPACITY: u32 = 750;
/// Largest model file accepted as an import (matches the viewer's limit).
const MAX_IMPORT_BYTES: usize = 50 * 1024 * 1024;

fn models_dir(app: &AppHandle) -> Res<std::path::PathBuf> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join("models"))
}

fn with_core<T>(app: &AppHandle, f: impl FnOnce(&mut crate::core::Core) -> rusqlite::Result<T>) -> Res<T> {
    let out = f(&mut lock(&app.state::<AppState>().core)).map_err(|e| format!("Couldn't save: {e}"));
    actions::broadcast(app);
    out
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewBottle {
    name: String,
    sample_id: Option<String>,
    scan_id: Option<String>,
    capacity_ml: u32,
    current_ml: Option<u32>,
}

/// A bottle from a sample design or from a scan that has a model.
#[tauri::command]
pub async fn bottle_create(app: AppHandle, bottle: NewBottle) -> Res<Bottle> {
    let source = match (bottle.sample_id, bottle.scan_id) {
        (Some(s), None) if !s.is_empty() && s.len() <= 40 => BottleSource::Sample(s),
        (None, Some(id)) => {
            scans(&app)?.model_bytes(&id).map_err(|_| "That scan has no 3D model yet".to_string())?;
            BottleSource::Scan(id)
        }
        _ => return Err("A bottle needs either a sample or a scan".into()),
    };
    with_core(&app, |c| {
        c.create_bottle(&bottle.name, &source, bottle.capacity_ml, bottle.current_ml, Local::now())
    })
}

/// Keep an imported GLB as a bottle. Raw IPC body; the name is in `x-name` (URI-encoded).
#[tauri::command]
pub async fn bottle_import(app: AppHandle, request: tauri::ipc::Request<'_>) -> Res<Bottle> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Expected the model as raw bytes".into());
    };
    if bytes.len() > MAX_IMPORT_BYTES {
        return Err("The model is larger than 50 MB".into());
    }
    if bytes.len() < 12 || &bytes[0..4] != b"glTF" || bytes[4..8] != 2u32.to_le_bytes() {
        return Err("Not a binary glTF 2.0 (.glb) file".into());
    }
    let name = request
        .headers()
        .get("x-name")
        .and_then(|v| v.to_str().ok())
        .map(percent_decode)
        .unwrap_or_else(|| "Imported bottle".into());
    let dir = models_dir(&app)?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let file = format!("import-{}.glb", chrono::Local::now().format("%Y%m%d-%H%M%S%3f"));
    let tmp = dir.join(format!(".{file}.part"));
    std::fs::write(&tmp, bytes)
        .and_then(|_| std::fs::rename(&tmp, dir.join(&file)))
        .map_err(|e| e.to_string())?;
    let source = BottleSource::Import(file.clone());
    let made = with_core(&app, |c| c.create_bottle(&name, &source, DEFAULT_CAPACITY, None, Local::now()));
    if made.is_err() {
        let _ = std::fs::remove_file(dir.join(&file));
    }
    made
}

/// `%XX` decoding for header values (the UI sends `encodeURIComponent`).
fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%'
            && i + 2 < b.len()
            && let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16)
        {
            out.push(v);
            i += 3;
            continue;
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BottlePatch {
    name: Option<String>,
    capacity_ml: Option<u32>,
    current_ml: Option<u32>,
}

#[tauri::command]
pub async fn bottle_update(app: AppHandle, id: i64, patch: BottlePatch) -> Res<Bottle> {
    with_core(&app, |c| {
        c.update_bottle(id, patch.name.as_deref(), patch.capacity_ml, patch.current_ml, Local::now())
    })?
    .ok_or_else(|| "That bottle no longer exists".into())
}

#[tauri::command]
pub async fn bottle_refill(app: AppHandle, id: i64) -> Res<Bottle> {
    with_core(&app, |c| c.refill_bottle(id, Local::now()))?
        .ok_or_else(|| "That bottle no longer exists".into())
}

#[tauri::command]
pub async fn bottle_set_active(app: AppHandle, id: Option<i64>) -> Res<()> {
    with_core(&app, |c| c.set_active_bottle(id))
}

/// Delete a bottle and its files: a scan's photos and model, or an imported model.
/// Drinks logged from it still count towards intake.
#[tauri::command]
pub async fn bottle_delete(app: AppHandle, id: i64) -> Res<()> {
    let b = lock(&app.state::<AppState>().core).db.bottle(id).map_err(|e| e.to_string())?;
    let Some(b) = b else { return Ok(()) };
    if let Some(scan) = &b.scan_id
        && crate::recon::status().is_some_and(|s| s.state == "running" && &s.scan_id == scan)
    {
        return Err("A model is being made for this bottle. Cancel it first.".into());
    }
    with_core(&app, |c| c.delete_bottle(id))?;
    if let Some(scan) = &b.scan_id {
        let _ = scans(&app)?.discard(scan);
    }
    if let Some(file) = &b.model_file {
        let _ = std::fs::remove_file(models_dir(&app)?.join(file));
    }
    Ok(())
}

/// "Not from my bottle": keep the drink, return its water to the bottle.
#[tauri::command]
pub async fn drink_detach_bottle(app: AppHandle, id: i64) -> Res<bool> {
    with_core(&app, |c| c.detach_drink(id))
}

/// Remember the shape the viewer measured, for 2D drawings of the bottle.
#[tauri::command]
pub async fn bottle_set_profile(app: AppHandle, id: i64, profile: BottleProfile) -> Res<bool> {
    with_core(&app, |c| c.set_bottle_profile(id, profile))
}

// ── charm designs ────────────────────────────────────────────────────────

const GONE: &str = "That design or bottle no longer exists";

#[tauri::command]
pub async fn charm_designs(app: AppHandle, bottle_id: i64) -> Res<Vec<CharmDesign>> {
    lock(&app.state::<AppState>().core).designs(bottle_id).map_err(|e| e.to_string())
}

/// Save into design `id`, or as a new design the bottle wears (`id` absent).
#[tauri::command]
pub async fn charm_design_save(
    app: AppHandle,
    bottle_id: i64,
    id: Option<i64>,
    name: Option<String>,
    design: CharmSet,
) -> Res<CharmDesign> {
    with_core(&app, |c| c.save_design(bottle_id, id, name.as_deref(), design, Local::now()))?
        .ok_or_else(|| GONE.into())
}

#[tauri::command]
pub async fn charm_design_rename(app: AppHandle, id: i64, name: String) -> Res<CharmDesign> {
    with_core(&app, |c| c.rename_design(id, &name, Local::now()))?.ok_or_else(|| GONE.into())
}

#[tauri::command]
pub async fn charm_design_duplicate(app: AppHandle, id: i64) -> Res<CharmDesign> {
    with_core(&app, |c| c.duplicate_design(id, Local::now()))?.ok_or_else(|| GONE.into())
}

#[tauri::command]
pub async fn charm_design_delete(app: AppHandle, id: i64) -> Res<()> {
    with_core(&app, |c| c.delete_design(id)).map(|_| ())
}

/// Wear a design (or none) on the bottle.
#[tauri::command]
pub async fn charm_design_activate(app: AppHandle, bottle_id: i64, id: Option<i64>) -> Res<()> {
    if with_core(&app, |c| c.activate_design(bottle_id, id))? { Ok(()) } else { Err(GONE.into()) }
}

/// The user has seen these newly earned charms (clears their "New" badge).
#[tauri::command]
pub async fn charms_mark_seen(app: AppHandle, ids: Vec<String>) -> Res<()> {
    let ids: Vec<String> = ids.into_iter().take(32).collect();
    with_core(&app, |c| c.mark_charms_seen(&ids))
}

/// The bottle's 3D model (scans and imports), as raw bytes.
#[tauri::command]
pub async fn bottle_model(app: AppHandle, id: i64) -> Res<tauri::ipc::Response> {
    let b = lock(&app.state::<AppState>().core).db.bottle(id).map_err(|e| e.to_string())?;
    let b = b.ok_or("That bottle no longer exists")?;
    let bytes = match (&b.scan_id, &b.model_file) {
        (Some(scan), _) => scans(&app)?.model_bytes(scan)?,
        (None, Some(file)) => std::fs::read(models_dir(&app)?.join(file))
            .map_err(|_| "The model file is missing".to_string())?,
        _ => return Err("This bottle uses a built-in design".into()),
    };
    Ok(tauri::ipc::Response::new(bytes))
}

#[cfg(test)]
mod tests {
    #[test]
    fn decodes_header_names() {
        assert_eq!(super::percent_decode("Caf%C3%A9%20bottle"), "Café bottle");
        assert_eq!(super::percent_decode("plain"), "plain");
        assert_eq!(super::percent_decode("bad%zz"), "bad%zz");
    }
}
