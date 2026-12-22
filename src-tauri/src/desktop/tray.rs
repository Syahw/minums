//! System tray (Windows) / menu bar extra (macOS).

use chrono::{Local, Timelike};
use tauri::image::Image;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::{MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, Wry};

use crate::app::{AppState, actions as shared_actions};
use crate::core::fmt_ml;
use crate::core::model::{ReminderState, Snapshot};
use crate::desktop::actions as desktop_actions;
use crate::lock;

#[derive(Clone)]
pub struct TrayHandles {
    pub icon: TrayIcon,
    progress: MenuItem<Wry>,
    next: MenuItem<Wry>,
    quick: MenuItem<Wry>,
    toggle: MenuItem<Wry>,
    resume: MenuItem<Wry>,
    autostart: CheckMenuItem<Wry>,
    update: MenuItem<Wry>,
}

#[cfg(target_os = "macos")]
const ICON: &[u8] = include_bytes!("../../icons/tray-template.png");
#[cfg(not(target_os = "macos"))]
const ICON: &[u8] = include_bytes!("../../icons/tray.png");

pub fn build(app: &AppHandle) -> tauri::Result<TrayHandles> {
    let progress = MenuItem::with_id(app, "progress", "Today: 0 ml", false, None::<&str>)?;
    let next = MenuItem::with_id(app, "next", "Reminders on", false, None::<&str>)?;
    let quick = MenuItem::with_id(app, "quick", "Log 250 ml", true, None::<&str>)?;
    let dashboard = MenuItem::with_id(app, "dashboard", "Open Dashboard", true, None::<&str>)?;
    let studio = MenuItem::with_id(app, "studio", "Bottle Studio…", true, None::<&str>)?;
    let toggle = MenuItem::with_id(app, "toggle", "Hide Island", true, None::<&str>)?;
    let hide_hour = MenuItem::with_id(app, "hide_60", "Hide Island for 1 Hour", true, None::<&str>)?;
    let resume = MenuItem::with_id(app, "resume", "Resume Reminders", false, None::<&str>)?;
    let pause = Submenu::with_items(
        app,
        "Pause Reminders",
        true,
        &[
            &MenuItem::with_id(app, "pause_30", "For 30 Minutes", true, None::<&str>)?,
            &MenuItem::with_id(app, "pause_60", "For 1 Hour", true, None::<&str>)?,
            &MenuItem::with_id(app, "pause_120", "For 2 Hours", true, None::<&str>)?,
            &MenuItem::with_id(app, "pause_tomorrow", "Until Tomorrow", true, None::<&str>)?,
            &MenuItem::with_id(app, "pause_forever", "Until I Resume", true, None::<&str>)?,
        ],
    )?;
    let snap = MenuItem::with_id(app, "snap", "Move Island to Top Center", true, None::<&str>)?;
    let autostart = CheckMenuItem::with_id(app, "autostart", "Launch at Login", true, false, None::<&str>)?;
    let update = MenuItem::with_id(app, "update", "Check for Updates…", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Minums", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[
            &progress,
            &next,
            &PredefinedMenuItem::separator(app)?,
            &quick,
            &dashboard,
            &studio,
            &PredefinedMenuItem::separator(app)?,
            &pause,
            &resume,
            &PredefinedMenuItem::separator(app)?,
            &toggle,
            &hide_hour,
            &snap,
            &PredefinedMenuItem::separator(app)?,
            &autostart,
            &update,
            &quit,
        ],
    )?;

    let icon = Image::from_bytes(ICON)?;
    // macOS menu bar icons are monochrome "template" images that adapt to the theme.
    #[cfg(target_os = "macos")]
    let builder = TrayIconBuilder::with_id("minums").icon_templated(icon);
    #[cfg(not(target_os = "macos"))]
    let builder = TrayIconBuilder::with_id("minums").icon(icon);
    let builder = builder
        .tooltip("Minums")
        .menu(&menu)
        .on_menu_event(|app, e| {
            // Menu callbacks run on the main thread, which must never wait on
            // app locks (see `lib.rs`), so hand the work to a worker thread.
            let (app, id) = (app.clone(), e.id().as_ref().to_string());
            std::thread::spawn(move || on_menu(&app, &id));
        })
        .on_tray_icon_event(|tray, e| {
            // Windows convention: left click opens the app, right click shows the menu.
            if cfg!(not(target_os = "macos"))
                && let TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                } = e
            {
                let app = tray.app_handle().clone();
                std::thread::spawn(move || open_dashboard(&app));
            }
        });

    #[cfg(target_os = "macos")]
    let builder = builder.show_menu_on_left_click(true);
    #[cfg(not(target_os = "macos"))]
    let builder = builder.show_menu_on_left_click(false);

    let icon = builder.build(app)?;
    Ok(TrayHandles { icon, progress, next, quick, toggle, resume, autostart, update })
}

pub fn open_dashboard(app: &AppHandle) {
    desktop_actions::show_island(app);
    let _ = app.emit("minums://navigate", "dashboard");
}

fn on_menu(app: &AppHandle, id: &str) {
    match id {
        "quick" => {
            let amount = lock(&app.state::<AppState>().core).settings.quick_amount_ml;
            shared_actions::log_drink(app, amount, "water", true);
        }
        "dashboard" => open_dashboard(app),
        "studio" => crate::desktop::studio::open(app),
        "toggle" => {
            let hidden = lock(&app.state::<AppState>().core).widget_hidden_until.is_some();
            if hidden { desktop_actions::show_island(app) } else { desktop_actions::hide_island(app, None) }
        }
        "hide_60" => desktop_actions::hide_island(app, Some(60)),
        "resume" => shared_actions::resume(app),
        "pause_30" => shared_actions::pause(app, Some(30)),
        "pause_60" => shared_actions::pause(app, Some(60)),
        "pause_120" => shared_actions::pause(app, Some(120)),
        "pause_tomorrow" => {
            let start = lock(&app.state::<AppState>().core).settings.active_start_min;
            let now = Local::now();
            let mins_today = now.hour() * 60 + now.minute();
            // Until the next start of the active window (today if it hasn't begun yet).
            let until_start =
                if mins_today < start { start - mins_today } else { 24 * 60 - mins_today + start };
            shared_actions::pause(app, Some(until_start));
        }
        "pause_forever" => shared_actions::pause(app, None),
        "snap" => crate::desktop::window::reset_position(app),
        "autostart" => desktop_actions::toggle_autostart(app),
        "update" => crate::desktop::updater::tray_clicked(app),
        "quit" => desktop_actions::quit(app),
        _ => {}
    }
}

/// Refresh dynamic menu text from a snapshot.
pub fn update(handles: &TrayHandles, snap: &Snapshot) {
    let t = &snap.today;
    let pct = (t.total_ml * 100).checked_div(t.goal_ml).unwrap_or(0);
    let _ = handles.progress.set_text(format!(
        "Today: {} / {} ml · {}%",
        fmt_ml(t.total_ml),
        fmt_ml(t.goal_ml),
        pct
    ));
    let fmt_time = |ms: i64| crate::core::scheduler::local(ms).format("%H:%M").to_string();
    let r = &snap.reminder;
    let next = match r.state {
        ReminderState::Disabled => "Reminders off".to_string(),
        ReminderState::Paused => match r.paused_until {
            Some(u) if u < i64::MAX / 2 => format!("Paused until {}", fmt_time(u)),
            _ => "Reminders paused".into(),
        },
        ReminderState::Due => "Time for a sip 💧".into(),
        ReminderState::Away => "Waiting for you to return".into(),
        _ => r.next_at.map_or("Reminders on".into(), |n| format!("Next reminder at {}", fmt_time(n))),
    };
    let _ = handles.next.set_text(next);
    let _ = handles.quick.set_text(format!("Log {} ml", fmt_ml(snap.settings.quick_amount_ml)));
    let _ = handles.toggle.set_text(if snap.widget_hidden { "Show Island" } else { "Hide Island" });
    let _ = handles.resume.set_enabled(r.state == ReminderState::Paused);
    let _ = handles.autostart.set_checked(snap.settings.launch_at_login);
    let _ =
        handles.icon.set_tooltip(Some(format!("Minums — {} / {} ml", fmt_ml(t.total_ml), fmt_ml(t.goal_ml))));
}

/// Reflect a pending update in the menu (`None` = nothing waiting).
pub fn set_update(handles: &TrayHandles, version: Option<&str>) {
    let text = match version {
        Some(v) => format!("Install Update {v} and Restart"),
        None => "Check for Updates…".into(),
    };
    let _ = handles.update.set_text(text);
}
