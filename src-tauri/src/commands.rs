//! IPC commands invoked from the UI. All are `async` so they run on Tauri's
//! worker pool rather than the main thread (see the locking rule in `lib.rs`).

use chrono::Local;
use tauri::AppHandle;

use crate::model::{DailySummary, LoggedPayload, Settings, Snapshot};
use crate::updater::{self, UpdateInfo};
use crate::{AppState, actions, lock, window};
use tauri::Manager;

type Res<T> = Result<T, String>;

#[tauri::command]
pub async fn get_snapshot(app: AppHandle) -> Res<Snapshot> {
    Ok(actions::snapshot(&app))
}

#[tauri::command]
pub async fn log_drink(app: AppHandle, amount_ml: u32, drink_type: Option<String>) -> Res<LoggedPayload> {
    if amount_ml == 0 {
        return Err("Amount must be greater than zero".into());
    }
    actions::log_drink(&app, amount_ml, drink_type.as_deref().unwrap_or("water"))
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
pub async fn set_island_frame(app: AppHandle, width: f64, height: f64, interactive: bool) -> Res<bool> {
    Ok(window::set_frame(&app, width, height, interactive))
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
