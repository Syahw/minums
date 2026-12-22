//! Desktop shell (macOS and Windows): floating island window, system tray,
//! heartbeat thread, autostart, signed self-updates, Bottle Studio window and
//! macOS Apple Object Capture.

pub mod actions;
pub mod commands;
pub mod idle;
pub mod recon;
pub mod runtime;
pub mod sound;
pub mod studio;
pub mod tray;
pub mod updater;
pub mod window;

use std::sync::Mutex;
use std::sync::mpsc::{self, Sender};

use tauri::{App, AppHandle, Builder, Manager, RunEvent, WindowEvent, Wry};
use tauri_plugin_autostart::MacosLauncher;
use tauri_plugin_updater::Update;

use crate::app::actions as shared_actions;
use crate::core::model::{Settings, Snapshot};
use crate::lock;

pub struct DesktopState {
    pub geo: Mutex<window::Geo>,
    pub tray: Mutex<Option<tray::TrayHandles>>,
    /// Nudges the heartbeat thread to tick immediately.
    pub wake: Mutex<Sender<()>>,
    /// A downloaded-but-not-yet-installed update found by the last check.
    pub update: Mutex<Option<Update>>,
}

/// Register desktop-only Tauri plugins. `single-instance` is registered first
/// so a second launch surfaces the running app before anything else starts.
pub fn register_plugins(builder: Builder<Wry>) -> Builder<Wry> {
    builder
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            let app = app.clone();
            std::thread::spawn(move || tray::open_dashboard(&app));
        }))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec!["--autostart"])))
}

/// Finish desktop setup after `AppState` (and SQLite) are ready.
pub fn setup(app: &mut App) -> Result<(), Box<dyn std::error::Error>> {
    // A menu bar utility: no Dock icon, no app switcher entry.
    #[cfg(target_os = "macos")]
    app.set_activation_policy(tauri::ActivationPolicy::Accessory);

    let handle = app.handle().clone();
    let (wake_tx, wake_rx) = mpsc::channel();
    app.manage(DesktopState {
        geo: Mutex::new(window::Geo::default()),
        tray: Mutex::new(None),
        wake: Mutex::new(wake_tx),
        update: Mutex::new(None),
    });

    actions::reconcile_autostart(&handle);

    // Island window, positioned before it's ever shown.
    let win = window::create(&handle)?;
    {
        let state = app.state::<DesktopState>();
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

    let tray_handles = tray::build(&handle)?;
    *lock(&app.state::<DesktopState>().tray) = Some(tray_handles);
    shared_actions::broadcast(&handle);

    updater::spawn_background_checks(handle.clone());
    runtime::spawn(handle, wake_rx);
    Ok(())
}

/// Called from `app::actions::broadcast_snapshot` after pushing a snapshot.
pub fn on_snapshot(app: &AppHandle, snap: &Snapshot) {
    let tray_handles = lock(&app.state::<DesktopState>().tray).clone();
    if let Some(t) = tray_handles {
        tray::update(&t, snap);
    }
}

/// Called from `app::actions::update_settings` after persisting new settings.
pub fn on_settings_updated(app: &AppHandle, old: &Settings, new: &Settings) {
    if old.launch_at_login != new.launch_at_login {
        actions::apply_autostart(app, new.launch_at_login);
    }
    actions::wake_scheduler(app);
}

/// Handle desktop-specific Tauri run-loop events.
pub fn handle_run_event(app: &AppHandle, event: RunEvent) {
    match event {
        // Keep running in the tray when windows go away; only explicit
        // quits (which carry an exit code) end the process.
        RunEvent::ExitRequested { api, code: None, .. } => api.prevent_exit(),
        // Don't leave a reconstruction helper running after Minums quits.
        RunEvent::Exit => crate::core::recon::cancel(),
        #[cfg(target_os = "macos")]
        RunEvent::Reopen { .. } => {
            let app = app.clone();
            std::thread::spawn(move || tray::open_dashboard(&app));
        }
        _ => {
            let _ = app;
        }
    }
}
