//! Self-updates via `tauri-plugin-updater`.
//!
//! Releases are signed with a private key kept in CI; the matching public key
//! is baked into `tauri.conf.json`, so a tampered download is rejected. The
//! only network request Minums ever makes is the update check, and it can be
//! switched off in Settings.

use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_updater::UpdaterExt;

use crate::app::AppState;
use crate::desktop::{DesktopState, tray};
use crate::lock;

pub const EV_UPDATE: &str = "minums://update";

const FIRST_CHECK_DELAY: Duration = Duration::from_secs(45);
const CHECK_EVERY: Duration = Duration::from_secs(6 * 60 * 60);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub version: String,
    pub current: String,
    pub notes: Option<String>,
}

/// Progress pushed to the UI while an update installs.
#[derive(Debug, Clone, Serialize)]
#[serde(tag = "state", rename_all = "camelCase")]
pub enum UpdateEvent {
    Available { info: UpdateInfo },
    Downloading { downloaded: u64, total: Option<u64> },
    Installing,
    UpToDate,
    Failed { message: String },
}

/// Ask the update server whether a newer version exists. Stores it for `install`.
pub async fn check(app: &AppHandle) -> Result<Option<UpdateInfo>, String> {
    let found = app.updater().map_err(|e| e.to_string())?.check().await.map_err(|e| e.to_string())?;
    let state = app.state::<DesktopState>();
    let info = found.as_ref().map(|u| UpdateInfo {
        version: u.version.clone(),
        current: u.current_version.clone(),
        notes: u.body.clone().filter(|b| !b.trim().is_empty()),
    });
    *lock(&state.update) = found;
    refresh_tray(app, info.as_ref());
    if let Some(info) = &info {
        let _ = app.emit(EV_UPDATE, UpdateEvent::Available { info: info.clone() });
    }
    Ok(info)
}

/// Download, verify and install the pending update, then relaunch.
pub async fn install(app: &AppHandle) -> Result<(), String> {
    let update = lock(&app.state::<DesktopState>().update).clone().ok_or("No update is available")?;
    let mut downloaded = 0u64;
    let on_chunk = {
        let app = app.clone();
        move |chunk: usize, total: Option<u64>| {
            downloaded += chunk as u64;
            let _ = app.emit(EV_UPDATE, UpdateEvent::Downloading { downloaded, total });
        }
    };
    let on_done = {
        let app = app.clone();
        move || {
            let _ = app.emit(EV_UPDATE, UpdateEvent::Installing);
        }
    };
    if let Err(e) = update.download_and_install(on_chunk, on_done).await {
        let message = e.to_string();
        let _ = app.emit(EV_UPDATE, UpdateEvent::Failed { message: message.clone() });
        return Err(message);
    }
    app.restart()
}

fn refresh_tray(app: &AppHandle, info: Option<&UpdateInfo>) {
    let tray_handles = lock(&app.state::<DesktopState>().tray).clone();
    if let Some(t) = tray_handles {
        tray::set_update(&t, info.map(|i| i.version.as_str()));
    }
}

/// Tray menu entry: install if one is waiting, otherwise look for one.
pub fn tray_clicked(app: &AppHandle) {
    let pending = lock(&app.state::<DesktopState>().update).is_some();
    let result = tauri::async_runtime::block_on(async {
        if pending { install(app).await.map(|()| true) } else { check(app).await.map(|i| i.is_some()) }
    });
    match result {
        Ok(true) => {}
        Ok(false) => {
            let _ = app.emit(EV_UPDATE, UpdateEvent::UpToDate);
        }
        Err(e) => eprintln!("[minums] update: {e}"),
    }
}

/// Background checks: shortly after launch, then every few hours. Skipped in
/// debug builds and when the user turned them off.
pub fn spawn_background_checks(app: AppHandle) {
    if cfg!(debug_assertions) {
        return;
    }
    std::thread::spawn(move || {
        std::thread::sleep(FIRST_CHECK_DELAY);
        loop {
            let enabled = lock(&app.state::<AppState>().core).settings.auto_check_updates;
            let already = lock(&app.state::<DesktopState>().update).is_some();
            if enabled && !already {
                if let Err(e) = tauri::async_runtime::block_on(check(&app)) {
                    eprintln!("[minums] update check failed: {e}");
                }
            }
            std::thread::sleep(CHECK_EVERY);
        }
    });
}
