//! Desktop-only side-effecting operations: autostart, island show/hide,
//! reminder chime/delivery, waking the heartbeat thread and quitting.

use chrono::Local;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_autostart::ManagerExt as _;
use tauri_plugin_notification::NotificationExt as _;

use crate::app::AppState;
use crate::app::actions::{self as shared, EV_REMINDER};
use crate::core::model::ReminderPayload;
use crate::desktop::{DesktopState, sound, window};
use crate::lock;

pub fn apply_autostart(app: &AppHandle, enabled: bool) {
    let al = app.autolaunch();
    let res = if enabled { al.enable() } else { al.disable() };
    if let Err(e) = res {
        eprintln!("[minums] autostart toggle failed: {e}");
    }
}

pub fn toggle_autostart(app: &AppHandle) {
    let mut s = lock(&app.state::<AppState>().core).settings.clone();
    s.launch_at_login = !s.launch_at_login;
    let _ = shared::update_settings(app, s);
}

/// Make the persisted preference match what the OS actually has registered
/// (the user may have removed the login item by hand).
pub fn reconcile_autostart(app: &AppHandle) {
    let Ok(os_enabled) = app.autolaunch().is_enabled() else { return };
    if os_enabled {
        // Re-register so the login item points at *this* executable, even if
        // the app was moved or a different build registered it earlier.
        let _ = app.autolaunch().enable();
    }
    let state = app.state::<AppState>();
    let mut core = lock(&state.core);
    if core.settings.launch_at_login != os_enabled {
        let mut s = core.settings.clone();
        s.launch_at_login = os_enabled;
        let _ = core.update_settings(s, Local::now());
    }
}

pub fn hide_island(app: &AppHandle, minutes: Option<u32>) {
    {
        let state = app.state::<AppState>();
        let mut core = lock(&state.core);
        core.widget_hidden_until = Some(match minutes {
            Some(m) => Local::now().timestamp_millis() + i64::from(m) * 60_000,
            None => i64::MAX,
        });
    }
    window::hide(app);
    shared::broadcast(app);
}

pub fn show_island(app: &AppHandle) {
    lock(&app.state::<AppState>().core).widget_hidden_until = None;
    window::show(app);
    shared::broadcast(app);
}

pub fn deliver_reminder(app: &AppHandle, r: &ReminderPayload, island_hidden: bool, also_system: bool) {
    let _ = app.emit(EV_REMINDER, r);
    if lock(&app.state::<AppState>().core).settings.reminder_sound {
        sound::play_reminder();
    }
    if island_hidden || also_system {
        let res = app.notification().builder().title(&r.title).body(&r.body).show();
        if let Err(e) = res {
            eprintln!("[minums] notification failed: {e}");
        }
    }
}

pub fn wake_scheduler(app: &AppHandle) {
    let _ = lock(&app.state::<DesktopState>().wake).send(());
}

pub fn quit(app: &AppHandle) {
    app.exit(0);
}
