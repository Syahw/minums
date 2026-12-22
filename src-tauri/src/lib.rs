//! Minums shell.
//!
//! Module map:
//! - `core` — pure domain logic, SQLite persistence, scan storage and
//!   reconstruction job bookkeeping (no Tauri dependency)
//! - `app` — shared Tauri glue (`AppState`, shared actions and commands)
//! - `desktop` — `#[cfg(desktop)]` shell (island window, tray, heartbeat,
//!   autostart, updater, Bottle Studio window, Object Capture)
//!
//! **Platform rule:** `core` and `app` must compile for both desktop and
//! mobile targets; anything calling desktop-gated Tauri APIs or OS APIs lives
//! under `desktop` (and future mobile-only code under `mobile`).
//!
//! **Locking rule:** Tauri getters (monitor queries, positions) and menu
//! updates issued off the main thread *block* until the main thread services
//! them. To stay deadlock-free the main thread never takes an app lock:
//! commands are `async` (worker pool) and tray/window callbacks hand their
//! work to a short-lived thread or a channel.

mod app;
// Desktop checks dead code strictly; on mobile, reminder ticking and
// reconstruction providers aren't wired yet (M2 / later).
#[cfg_attr(mobile, allow(dead_code))]
mod core;
#[cfg(desktop)]
mod desktop;
#[cfg(mobile)]
mod mobile;

use std::sync::{Mutex, MutexGuard};

use chrono::Local;
use tauri::Manager;

use crate::app::AppState;
use crate::core::Core;
use crate::core::db::Db;

/// Lock a mutex, recovering from poisoning (a panicked holder must not take
/// the whole companion down with it).
pub fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

/// Register the shared IPC commands plus any platform-specific commands.
macro_rules! invoke_handler {
    ($($extra:path),* $(,)?) => {
        tauri::generate_handler![
            app::commands::get_snapshot,
            app::commands::log_drink,
            app::commands::undo_last,
            app::commands::delete_drink,
            app::commands::update_settings,
            app::commands::snooze,
            app::commands::dismiss_reminder,
            app::commands::pause_reminders,
            app::commands::resume_reminders,
            app::commands::get_summary,
            app::commands::insights_overview,
            app::commands::rewards_board,
            app::commands::insights_period,
            app::commands::insights_day,
            app::commands::scan_create,
            app::commands::scan_add_photo,
            app::commands::scan_remove_photo,
            app::commands::scan_finish,
            app::commands::scan_discard,
            app::commands::scan_list,
            app::commands::scan_model,
            app::commands::scan_set_orientation,
            app::commands::bottle_create,
            app::commands::bottle_import,
            app::commands::bottle_update,
            app::commands::bottle_refill,
            app::commands::bottle_set_active,
            app::commands::bottle_delete,
            app::commands::bottle_model,
            app::commands::drink_detach_bottle,
            app::commands::bottle_set_profile,
            app::commands::charm_designs,
            app::commands::charm_design_save,
            app::commands::charm_design_rename,
            app::commands::charm_design_duplicate,
            app::commands::charm_design_delete,
            app::commands::charm_design_activate,
            app::commands::charms_mark_seen,
            $($extra,)*
        ]
    };
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(desktop)]
    let builder = desktop::register_plugins(builder);
    let builder = builder.plugin(tauri_plugin_notification::init());

    #[cfg(desktop)]
    let builder = builder.invoke_handler(invoke_handler!(
        desktop::commands::set_island_hit,
        desktop::commands::hide_island,
        desktop::commands::reset_island_position,
        desktop::commands::quit_app,
        desktop::commands::check_for_update,
        desktop::commands::install_update,
        desktop::commands::open_studio,
        desktop::commands::take_studio_request,
        desktop::commands::save_share,
        desktop::commands::open_camera_settings,
        desktop::commands::recon_providers,
        desktop::commands::recon_start,
        desktop::commands::recon_cancel,
        desktop::commands::recon_status,
    ));

    #[cfg(mobile)]
    let builder = builder.invoke_handler(invoke_handler!());

    builder
        .setup(|app| {
            let handle = app.handle().clone();
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let db = Db::open(&dir.join("minums.db"))?;
            let core = Core::load(db, Local::now());

            app.manage(AppState { core: Mutex::new(core) });

            // Tidy up after a reconstruction cut short by a crash (no job can be running yet).
            if let Ok(scans) = app::commands::scans(&handle) {
                std::thread::spawn(move || scans.recover());
            }

            #[cfg(desktop)]
            desktop::setup(app)?;

            #[cfg(mobile)]
            mobile::setup(app)?;

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Minums")
        .run(|app, event| {
            #[cfg(desktop)]
            desktop::handle_run_event(app, event);
            #[cfg(not(desktop))]
            let _ = (app, event);
        });
}
