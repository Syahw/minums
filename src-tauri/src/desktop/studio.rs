//! The Bottle Studio: a normal, focusable, resizable window for the 3D bottle
//! viewer and the scanner. Unlike the island it takes focus, because the
//! user opened it on purpose. It is created on demand and destroyed on close,
//! so its WebGL context and memory are released when it's not in use.

use std::sync::Mutex;

use tauri::webview::{PermissionKind, PermissionResponse};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder, window::Color};

pub const STUDIO: &str = "studio";
/// Tells an open Studio that a request is waiting (see [`take_request`]).
pub const EV_REQUEST: &str = "minums://studio-request";

/// A charm to try on, asked for from elsewhere (Awards). Held here rather
/// than sent in the event, so a Studio window that is still loading picks it
/// up when it starts instead of missing it.
static REQUEST: Mutex<Option<String>> = Mutex::new(None);

/// Open the Studio, optionally to try on `charm` (a known charm id).
pub fn open_on(app: &AppHandle, charm: Option<String>) {
    let charm = charm.filter(|c| crate::core::charms::unlock_of(c).is_some());
    let wants = charm.is_some();
    if let Some(c) = charm {
        *REQUEST.lock().unwrap_or_else(|e| e.into_inner()) = Some(c);
    }
    open(app);
    if wants {
        let _ = app.emit_to(STUDIO, EV_REQUEST, ());
    }
}

/// The waiting request, once.
pub fn take_request() -> Option<String> {
    REQUEST.lock().unwrap_or_else(|e| e.into_inner()).take()
}

pub fn open(app: &AppHandle) {
    if let Some(win) = app.get_webview_window(STUDIO) {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        return;
    }
    let builder = WebviewWindowBuilder::new(app, STUDIO, WebviewUrl::App("studio.html".into()))
        .title("Minums Bottle Studio")
        .inner_size(1080.0, 720.0)
        .min_inner_size(900.0, 600.0)
        .resizable(true)
        .center()
        .focused(true)
        // Matches the dark `--surface` token, so there's no white flash while loading.
        .background_color(Color(13, 15, 18, 255))
        // The scanner may use the camera; nothing else (no microphone, no
        // location). The OS still asks the user the first time.
        // Let photos be dropped onto the page (HTML drag and drop) instead of
        // Tauri intercepting file drops.
        .disable_drag_drop_handler()
        .on_permission_request(|_, kind| match kind {
            PermissionKind::Camera => PermissionResponse::Allow,
            _ => PermissionResponse::Deny,
        });

    // The header doubles as the title bar; the traffic lights sit over it.
    #[cfg(target_os = "macos")]
    let builder = builder
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true)
        .traffic_light_position(tauri::LogicalPosition::new(18.0, 22.0));

    match builder.build() {
        Ok(win) => {
            let _ = win.set_focus();
        }
        Err(e) => eprintln!("[minums] couldn't open the Bottle Studio: {e}"),
    }
}
