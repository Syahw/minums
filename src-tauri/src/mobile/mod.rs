//! Mobile shell (iOS and Android).
//!
//! Creates the full-screen `"main"` webview window. Pre-scheduled reminder
//! notifications and mobile lifecycle hooks land in M2.

use tauri::{App, WebviewUrl, WebviewWindowBuilder, window::Color};

use crate::app::actions;

pub const MAIN: &str = "main";

pub fn setup(app: &mut App) -> Result<(), Box<dyn std::error::Error>> {
    WebviewWindowBuilder::new(app, MAIN, WebviewUrl::App("index.html".into()))
        // Matches the dark `--surface` token so there's no white flash while loading.
        .background_color(Color(13, 15, 18, 255))
        .build()?;
    actions::broadcast(app.handle());
    Ok(())
}
