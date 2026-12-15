//! Side-effecting operations shared by IPC commands, the tray and the
//! scheduler thread. Each one mutates `Core` under its lock, releases the lock,
//! then emits events / touches windows (never while holding the lock).

use chrono::Local;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_autostart::ManagerExt as _;
use tauri_plugin_notification::NotificationExt as _;

use crate::model::{LoggedPayload, ReminderPayload, Settings, Snapshot};
use crate::{AppState, lock, window};

pub const EV_SNAPSHOT: &str = "minums://snapshot";
pub const EV_LOGGED: &str = "minums://logged";
pub const EV_REMINDER: &str = "minums://reminder";
pub const EV_SUMMARY: &str = "minums://summary";

pub fn snapshot(app: &AppHandle) -> Snapshot {
    lock(&app.state::<AppState>().core).snapshot(Local::now())
}

/// Push fresh state to the UI and the tray.
pub fn broadcast(app: &AppHandle) -> Snapshot {
    let snap = snapshot(app);
    broadcast_snapshot(app, &snap);
    snap
}

pub fn broadcast_snapshot(app: &AppHandle, snap: &Snapshot) {
    let _ = app.emit(EV_SNAPSHOT, snap);
    let tray = lock(&app.state::<AppState>().tray).clone();
    if let Some(t) = tray {
        crate::tray::update(&t, snap);
    }
}

/// Log a drink; with `from_bottle` it's taken from the active bottle, if there is one.
pub fn log_drink(
    app: &AppHandle,
    amount_ml: u32,
    drink_type: &str,
    from_bottle: bool,
) -> Option<LoggedPayload> {
    let res =
        lock(&app.state::<AppState>().core).log_drink_from(amount_ml, drink_type, from_bottle, Local::now());
    match res {
        Ok(payload) => {
            let _ = app.emit(EV_LOGGED, &payload);
            broadcast(app);
            Some(payload)
        }
        Err(e) => {
            eprintln!("[minums] failed to log drink: {e}");
            None
        }
    }
}

pub fn undo_last(app: &AppHandle) -> bool {
    let removed = lock(&app.state::<AppState>().core).undo_last(Local::now()).unwrap_or(false);
    broadcast(app);
    removed
}

pub fn delete_drink(app: &AppHandle, id: i64) -> bool {
    let removed = lock(&app.state::<AppState>().core).delete_drink(id).unwrap_or(false);
    broadcast(app);
    removed
}

pub fn update_settings(app: &AppHandle, settings: Settings) -> Result<Snapshot, String> {
    let old = lock(&app.state::<AppState>().core)
        .update_settings(settings.clone(), Local::now())
        .map_err(|e| e.to_string())?;
    if old.launch_at_login != settings.launch_at_login {
        apply_autostart(app, settings.launch_at_login);
    }
    wake_scheduler(app);
    Ok(broadcast(app))
}

fn apply_autostart(app: &AppHandle, enabled: bool) {
    let al = app.autolaunch();
    let res = if enabled { al.enable() } else { al.disable() };
    if let Err(e) = res {
        eprintln!("[minums] autostart toggle failed: {e}");
    }
}

pub fn toggle_autostart(app: &AppHandle) {
    let mut s = lock(&app.state::<AppState>().core).settings.clone();
    s.launch_at_login = !s.launch_at_login;
    let _ = update_settings(app, s);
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

pub fn snooze(app: &AppHandle, minutes: Option<u32>) {
    lock(&app.state::<AppState>().core).snooze(minutes, Local::now());
    broadcast(app);
}

pub fn dismiss(app: &AppHandle) {
    lock(&app.state::<AppState>().core).dismiss(Local::now());
    broadcast(app);
}

pub fn pause(app: &AppHandle, minutes: Option<u32>) {
    lock(&app.state::<AppState>().core).pause(minutes, Local::now());
    broadcast(app);
}

pub fn resume(app: &AppHandle) {
    lock(&app.state::<AppState>().core).resume(Local::now());
    broadcast(app);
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
    broadcast(app);
}

pub fn show_island(app: &AppHandle) {
    lock(&app.state::<AppState>().core).widget_hidden_until = None;
    window::show(app);
    broadcast(app);
}

pub fn deliver_reminder(app: &AppHandle, r: &ReminderPayload, island_hidden: bool, also_system: bool) {
    let _ = app.emit(EV_REMINDER, r);
    if lock(&app.state::<AppState>().core).settings.reminder_sound {
        crate::sound::play_reminder();
    }
    if island_hidden || also_system {
        let res = app.notification().builder().title(&r.title).body(&r.body).show();
        if let Err(e) = res {
            eprintln!("[minums] notification failed: {e}");
        }
    }
}

pub fn wake_scheduler(app: &AppHandle) {
    let _ = lock(&app.state::<AppState>().wake).send(());
}

pub fn quit(app: &AppHandle) {
    app.exit(0);
}
