//! Shared Tauri shell used by both desktop and mobile: `AppState`, shared
//! side-effecting actions and shared IPC commands.
//!
//! Nothing in `app` may call desktop-gated Tauri APIs directly; platform hooks
//! are invoked behind `#[cfg(desktop)]` (and later `#[cfg(mobile)]`).

pub mod actions;
pub mod commands;

use std::sync::Mutex;

use crate::core::Core;

pub struct AppState {
    pub core: Mutex<Core>,
}
