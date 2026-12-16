//! Minums desktop shell.
//!
//! Module map:
//! - `model`      — serialisable types shared with the UI
//! - `hydration`  — pure domain logic (days, streaks, achievements)
//! - `insights`   — pure period summaries, patterns and observations
//! - `scheduler`  — pure reminder state machine
//! - `messages`   — rotating, context-aware reminder copy
//! - `db`         — SQLite persistence
//! - `core`       — glues the above together; no Tauri dependency
//! - `actions`    — side effects shared by commands, tray and heartbeat
//! - `commands`   — IPC surface for the UI
//! - `runtime`    — heartbeat thread (scheduler, sleep/wake, rollover)
//! - `window`     — island window geometry & behaviour
//! - `tray`       — menu bar / system tray
//! - `idle`       — platform idle-time detection
//! - `sound`      — reminder chime
//! - `studio`     — the Bottle Studio window (3D bottle viewer)
//! - `scan`       — scanner photo sets on disk
//! - `recon`      — 3D reconstruction providers and the background job
//! - `updater`    — signed self-updates
//!
//! **Locking rule:** Tauri getters (monitor queries, positions) and menu
//! updates issued off the main thread *block* until the main thread services
//! them. To stay deadlock-free the main thread never takes an app lock:
//! commands are `async` (worker pool) and tray/window callbacks hand their
//! work to a short-lived thread or a channel.

mod actions;
mod challenges;
mod charms;
mod commands;
mod core;
mod db;
mod hydration;
mod idle;
mod insights;
mod messages;
mod model;
mod recon;
mod runtime;
mod scan;
mod scheduler;
mod sound;
mod studio;
mod tray;
mod updater;
mod window;

use std::sync::mpsc::{self, Sender};
use std::sync::{Mutex, MutexGuard};

use chrono::Local;
use tauri::{Manager, RunEvent, WindowEvent};
use tauri_plugin_autostart::MacosLauncher;
use tauri_plugin_updater::Update;

use crate::core::Core;
use crate::db::Db;
use crate::window::Geo;

pub struct AppState {
    pub core: Mutex<Core>,
    pub geo: Mutex<Geo>,
    pub tray: Mutex<Option<tray::TrayHandles>>,
    /// Nudges the heartbeat thread to tick immediately.
    pub wake: Mutex<Sender<()>>,
    /// A downloaded-but-not-yet-installed update found by the last check.
    pub update: Mutex<Option<Update>>,
}

/// Lock a mutex, recovering from poisoning (a panicked holder must not take
/// the whole companion down with it).
pub fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Must be registered first: a second launch just surfaces the running one.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            let app = app.clone();
            std::thread::spawn(move || tray::open_dashboard(&app));
        }))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec!["--autostart"])))
        .invoke_handler(tauri::generate_handler![
            commands::get_snapshot,
            commands::log_drink,
            commands::undo_last,
            commands::delete_drink,
            commands::update_settings,
            commands::snooze,
            commands::dismiss_reminder,
            commands::pause_reminders,
            commands::resume_reminders,
            commands::set_island_hit,
            commands::hide_island,
            commands::reset_island_position,
            commands::get_summary,
            commands::insights_overview,
            commands::rewards_board,
            commands::insights_period,
            commands::insights_day,
            commands::quit_app,
            commands::check_for_update,
            commands::install_update,
            commands::open_studio,
            commands::take_studio_request,
            commands::scan_create,
            commands::scan_add_photo,
            commands::scan_remove_photo,
            commands::scan_finish,
            commands::scan_discard,
            commands::scan_list,
            commands::open_camera_settings,
            commands::recon_providers,
            commands::recon_start,
            commands::recon_cancel,
            commands::recon_status,
            commands::scan_model,
            commands::scan_set_orientation,
            commands::bottle_create,
            commands::bottle_import,
            commands::bottle_update,
            commands::bottle_refill,
            commands::bottle_set_active,
            commands::bottle_delete,
            commands::bottle_model,
            commands::drink_detach_bottle,
            commands::bottle_set_profile,
            commands::charm_designs,
            commands::charm_design_save,
            commands::charm_design_rename,
            commands::charm_design_duplicate,
            commands::charm_design_delete,
            commands::charm_design_activate,
            commands::charms_mark_seen,
        ])
        .setup(|app| {
            // A menu bar utility: no Dock icon, no app switcher entry.
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            let handle = app.handle().clone();
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let db = Db::open(&dir.join("minums.db"))?;
            let core = Core::load(db, Local::now());

            let (wake_tx, wake_rx) = mpsc::channel();
            app.manage(AppState {
                core: Mutex::new(core),
                geo: Mutex::new(Geo::default()),
                tray: Mutex::new(None),
                wake: Mutex::new(wake_tx),
                update: Mutex::new(None),
            });
            actions::reconcile_autostart(&handle);
            // Tidy up after a reconstruction cut short by a crash (no job can be running yet).
            if let Ok(scans) = commands::scans(&handle) {
                std::thread::spawn(move || scans.recover());
            }

            // Island window, positioned before it's ever shown.
            let win = window::create(&handle)?;
            {
                let state = app.state::<AppState>();
                let mut geo = lock(&state.geo);
                geo.anchor = window::load_anchor(&handle);
                window::apply(&win, &mut geo);
                geo.visible = true;
            }
            let moved = window::spawn_position_saver(handle.clone());
            window::spawn_hit_tester(handle.clone());
            win.on_window_event({
                let handle = handle.clone();
                move |e| match e {
                    WindowEvent::Moved(_) | WindowEvent::ScaleFactorChanged { .. } => {
                        let _ = moved.send(());
                    }
                    // Alt+F4 on Windows etc.: hide instead of destroying the island.
                    WindowEvent::CloseRequested { api, .. } => {
                        api.prevent_close();
                        let h = handle.clone();
                        std::thread::spawn(move || actions::hide_island(&h, None));
                    }
                    _ => {}
                }
            });
            win.show()?;

            let tray = tray::build(&handle)?;
            *lock(&app.state::<AppState>().tray) = Some(tray);
            actions::broadcast(&handle);

            updater::spawn_background_checks(handle.clone());
            runtime::spawn(handle, wake_rx);
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Minums")
        .run(|app, event| match event {
            // Keep running in the tray when windows go away; only explicit
            // quits (which carry an exit code) end the process.
            RunEvent::ExitRequested { api, code: None, .. } => api.prevent_exit(),
            // Don't leave a reconstruction helper running after Minums quits.
            RunEvent::Exit => recon::cancel(),
            #[cfg(target_os = "macos")]
            RunEvent::Reopen { .. } => {
                let app = app.clone();
                std::thread::spawn(move || tray::open_dashboard(&app));
            }
            _ => {
                let _ = app;
            }
        });
}
