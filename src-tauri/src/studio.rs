//! The Bottle Studio: a normal, focusable, resizable window for the 3D bottle
//! viewer and the scanner. Unlike the island it takes focus, because the
//! user opened it on purpose. It is created on demand and destroyed on close,
//! so its WebGL context and memory are released when it's not in use.

use tauri::webview::{PermissionKind, PermissionResponse};
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder, window::Color};

pub const STUDIO: &str = "studio";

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
