//! Desktop-only IPC commands: island geometry/visibility, self-updates, the
//! separate Bottle Studio window, OS camera privacy settings, 3D
//! reconstruction and quitting the app.

use chrono::Local;
use tauri::{AppHandle, Emitter, Manager};

use crate::app::AppState;
use crate::app::actions as shared_actions;
use crate::app::commands::{DEFAULT_CAPACITY, Res, scans};
use crate::core::db::BottleSource;
use crate::core::recon as core_recon;
use crate::core::scan::ScanSummary;
use crate::core::share as core_share;
use crate::desktop::updater::{self, UpdateInfo};
use crate::desktop::{actions, recon, studio, window};
use crate::lock;

// ── Island window ────────────────────────────────────────────────────────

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
pub async fn quit_app(app: AppHandle) -> Res<()> {
    actions::quit(&app);
    Ok(())
}

// ── Self-updates ─────────────────────────────────────────────────────────

#[tauri::command]
pub async fn check_for_update(app: AppHandle) -> Res<Option<UpdateInfo>> {
    updater::check(&app).await
}

#[tauri::command]
pub async fn install_update(app: AppHandle) -> Res<()> {
    updater::install(&app).await
}

// ── Bottle Studio window ─────────────────────────────────────────────────

#[tauri::command]
pub async fn open_studio(app: AppHandle, charm: Option<String>) -> Res<()> {
    studio::open_on(&app, charm);
    Ok(())
}

/// A charm the Studio was asked to try on (taken once).
#[tauri::command]
pub async fn take_studio_request() -> Res<Option<String>> {
    Ok(studio::take_request())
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

/// Save a share card (raw IPC body; `x-ext` is the kind) into Pictures/Minums
/// and show it in the file manager. Returns the file's name.
#[tauri::command]
pub async fn save_share(app: AppHandle, request: tauri::ipc::Request<'_>) -> Res<String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Expected the card as raw bytes".into());
    };
    let ext = request.headers().get("x-ext").and_then(|v| v.to_str().ok()).unwrap_or_default();
    let dir = app.path().picture_dir().map_err(|e| e.to_string())?.join("Minums");
    let path = core_share::save(&dir, ext, bytes, Local::now())?;
    #[cfg(target_os = "macos")]
    let shown = std::process::Command::new("open").arg("-R").arg(&path).status();
    #[cfg(target_os = "windows")]
    let shown = {
        use std::os::windows::process::CommandExt;
        // Explorer wants the quotes round the path only, not the whole argument.
        std::process::Command::new("explorer").raw_arg(format!("/select,\"{}\"", path.display())).status()
    };
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let shown = std::process::Command::new("xdg-open").arg(&dir).status();
    if let Err(e) = shown {
        eprintln!("[minums] couldn't show the saved card: {e}");
    }
    Ok(path.file_name().unwrap_or_default().to_string_lossy().into_owned())
}

// ── Bottle Studio: 3D reconstruction ────────────────────────────────────

pub const EV_RECON: &str = "minums://recon";

#[derive(serde::Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct ReconEvent<'a> {
    status: &'a core_recon::Status,
    /// The photo set with its new model, once a job has succeeded.
    summary: Option<&'a ScanSummary>,
}

/// Which engines can run on this machine, and why not.
#[tauri::command]
pub async fn recon_providers() -> Res<Vec<core_recon::ProviderInfo>> {
    Ok(recon::providers().iter().map(|p| p.info()).collect())
}

#[tauri::command]
pub async fn recon_start(app: AppHandle, scan_id: String, high_sensitivity: bool) -> Res<()> {
    let providers = recon::providers();
    let infos: Vec<_> = providers.iter().map(|p| p.info()).collect();
    let Some(i) = infos.iter().position(|p| p.available) else {
        return Err(infos
            .first()
            .and_then(|p| p.reason.clone())
            .unwrap_or_else(|| "No reconstruction engine is available on this computer.".into()));
    };
    let opts = core_recon::Options { high_sensitivity, ..Default::default() };
    let notify_app = app.clone();
    core_recon::start(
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
                shared_actions::broadcast(&notify_app);
            }
            let _ = notify_app.emit_to(studio::STUDIO, EV_RECON, ReconEvent { status, summary });
        }),
    )
}

#[tauri::command]
pub async fn recon_cancel() -> Res<()> {
    core_recon::cancel();
    Ok(())
}

/// The current or last job, so a reopened Studio window can pick it up.
#[tauri::command]
pub async fn recon_status() -> Res<Option<core_recon::Status>> {
    Ok(core_recon::status())
}
