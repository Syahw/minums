//! Platform-independent domain logic, storage and pure state machines.
//!
//! Nothing in `core` depends on Tauri or desktop-only OS APIs, so every module
//! here compiles unchanged for macOS, Windows, iOS and Android and is tested
//! against in-memory SQLite.

pub mod challenges;
pub mod charms;
pub mod db;
mod engine;
pub mod hydration;
pub mod insights;
pub mod messages;
pub mod model;
pub mod recon;
pub mod scan;
pub mod scheduler;
#[cfg_attr(mobile, allow(dead_code))]
pub mod share;

pub use engine::{Core, fmt_ml};
