//! The island window: a transparent, frameless, always-on-top webview that
//! grows and shrinks around a fixed *anchor* (its top-centre point).
//!
//! Positions are stored in physical pixels of the virtual desktop so they map
//! unambiguously onto one monitor; sizes come from the UI in logical pixels
//! and are scaled with that monitor's scale factor.

use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{
    AppHandle, Manager, Monitor, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
};

use crate::{AppState, lock};

pub const ISLAND: &str = "island";
const K_ANCHOR: &str = "islandAnchor";
/// Logical size of the compact island window (pill + room for its shadow).
pub const COMPACT_SIZE: (f64, f64) = (292.0, 64.0);
/// Gap between the top of the work area and the island, in logical px.
const TOP_MARGIN: f64 = 6.0;

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Anchor {
    pub x: f64,
    pub y: f64,
}

#[derive(Debug)]
pub struct Geo {
    pub anchor: Option<Anchor>,
    /// Current logical size requested by the UI.
    pub size: (f64, f64),
    pub interactive: bool,
    /// Last position we set programmatically (to tell user drags apart).
    pub last_set: Option<(i32, i32)>,
    /// The island sits in the lower half of its screen, so it expands upward.
    pub grow_up: bool,
}

impl Default for Geo {
    fn default() -> Self {
        Self { anchor: None, size: COMPACT_SIZE, interactive: false, last_set: None, grow_up: false }
    }
}

pub fn island(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window(ISLAND)
}

pub fn create(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    let builder = WebviewWindowBuilder::new(app, ISLAND, WebviewUrl::App("index.html".into()))
        .title("Minums")
        .inner_size(COMPACT_SIZE.0, COMPACT_SIZE.1)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible_on_all_workspaces(true)
        // Never take keyboard focus on our own — reminders must not interrupt typing.
        .focused(false)
        .focusable(false)
        .visible(false);

    #[cfg(target_os = "macos")]
    let builder = builder.accept_first_mouse(true);

    builder.build()
}

fn contains(m: &Monitor, x: f64, y: f64) -> bool {
    let p = m.position();
    let s = m.size();
    x >= f64::from(p.x)
        && x < f64::from(p.x) + f64::from(s.width)
        && y >= f64::from(p.y)
        && y < f64::from(p.y) + f64::from(s.height)
}

fn monitor_for(win: &WebviewWindow, a: Option<Anchor>) -> Option<Monitor> {
    let monitors = win.available_monitors().ok()?;
    a.and_then(|a| monitors.iter().find(|m| contains(m, a.x, a.y)).cloned())
        .or_else(|| win.primary_monitor().ok().flatten())
        .or_else(|| monitors.into_iter().next())
}

/// Top-centre of the primary monitor's work area (below the macOS menu bar,
/// clear of the Windows taskbar when it's docked at the top).
pub fn default_anchor(win: &WebviewWindow) -> Option<Anchor> {
    let m = win.primary_monitor().ok().flatten().or_else(|| monitor_for(win, None))?;
    let wa = m.work_area();
    Some(Anchor {
        x: f64::from(wa.position.x) + f64::from(wa.size.width) / 2.0,
        y: f64::from(wa.position.y) + TOP_MARGIN * m.scale_factor(),
    })
}

/// The applied window frame, in physical pixels.
#[derive(Debug, Clone, Copy)]
pub struct Frame {
    pub x: i32,
    pub y: i32,
    pub w: f64,
    pub h: f64,
    pub sf: f64,
}

/// Recover the anchor (top-centre of the *compact* island) from a frame.
fn anchor_from(f: Frame, grow_up: bool) -> Anchor {
    let compact_h = COMPACT_SIZE.1 * f.sf;
    let top = if grow_up { f64::from(f.y) + f.h - compact_h } else { f64::from(f.y) };
    Anchor { x: f64::from(f.x) + f.w / 2.0, y: top }
}

/// Lay the window out around the anchor, clamped into the monitor's work area.
/// In the top half of a screen the island grows downward; in the bottom half
/// it grows upward, so the compact pill never jumps when it expands.
pub fn apply(win: &WebviewWindow, geo: &mut Geo) -> Option<Frame> {
    let anchor = match geo.anchor {
        Some(a) if anchor_visible(win, a) => a,
        _ => {
            let a = default_anchor(win)?;
            geo.anchor = Some(a);
            a
        }
    };
    let m = monitor_for(win, Some(anchor))?;
    let sf = m.scale_factor();
    let w = (geo.size.0 * sf).round();
    let h = (geo.size.1 * sf).round();
    let wa = m.work_area();
    let (min_x, min_y) = (f64::from(wa.position.x), f64::from(wa.position.y));
    let max_x = (min_x + f64::from(wa.size.width) - w).max(min_x);
    let max_y = (min_y + f64::from(wa.size.height) - h).max(min_y);
    let compact_h = COMPACT_SIZE.1 * sf;
    let grow_up = anchor.y + compact_h / 2.0 > min_y + f64::from(wa.size.height) / 2.0;
    let ideal_y = if grow_up { anchor.y + compact_h - h } else { anchor.y };
    let x = (anchor.x - w / 2.0).clamp(min_x, max_x).round() as i32;
    let y = ideal_y.clamp(min_y, max_y).round() as i32;
    geo.grow_up = grow_up;

    geo.last_set = Some((x, y));
    // Size first: on macOS resizing keeps the bottom-left origin, so the
    // position must be (re)applied afterwards.
    let _ = win.set_size(PhysicalSize::new(w as u32, h as u32));
    let _ = win.set_position(PhysicalPosition::new(x, y));
    if std::env::var_os("MINUMS_DEBUG_GEOMETRY").is_some() {
        eprintln!("[minums] frame {:?} @ sf {sf} -> {w}x{h} at ({x},{y}) up={grow_up}", geo.size);
    }
    Some(Frame { x, y, w, h, sf })
}

fn anchor_visible(win: &WebviewWindow, a: Anchor) -> bool {
    win.available_monitors().map(|ms| ms.iter().any(|m| contains(m, a.x, a.y))).unwrap_or(true)
}

/// Re-home the island if its monitor disappeared (unplugged display,
/// resolution change). Returns true if it moved.
pub fn ensure_on_screen(app: &AppHandle) -> bool {
    let Some(win) = island(app) else { return false };
    let state = app.state::<AppState>();
    let mut geo = lock(&state.geo);
    match geo.anchor {
        Some(a) if anchor_visible(&win, a) => false,
        _ => {
            geo.anchor = None;
            apply(&win, &mut geo);
            persist_anchor(app, geo.anchor);
            true
        }
    }
}

pub fn persist_anchor(app: &AppHandle, a: Option<Anchor>) {
    let state = app.state::<AppState>();
    let core = lock(&state.core);
    let _ = core.db.set_json(K_ANCHOR, &a);
}

pub fn load_anchor(app: &AppHandle) -> Option<Anchor> {
    let state = app.state::<AppState>();
    let core = lock(&state.core);
    core.db.get_json::<Option<Anchor>>(K_ANCHOR).flatten()
}

/// Resize the island for a UI state. Returns whether it grows upward.
pub fn set_frame(app: &AppHandle, width: f64, height: f64, interactive: bool) -> bool {
    let Some(win) = island(app) else { return false };
    let state = app.state::<AppState>();
    let (was_interactive, grow_up) = {
        let mut geo = lock(&state.geo);
        geo.size = (width.clamp(80.0, 1200.0), height.clamp(30.0, 1200.0));
        let was = std::mem::replace(&mut geo.interactive, interactive);
        apply(&win, &mut geo);
        (was, geo.grow_up)
    };
    if interactive && !was_interactive {
        // The user explicitly opened the dashboard: allow keyboard input.
        let _ = win.set_focusable(true);
        let _ = win.set_focus();
    } else if !interactive && was_interactive {
        let _ = win.set_focusable(false);
    }
    grow_up
}

pub fn reset_position(app: &AppHandle) {
    let Some(win) = island(app) else { return };
    let state = app.state::<AppState>();
    let anchor = {
        let mut geo = lock(&state.geo);
        geo.anchor = default_anchor(&win);
        apply(&win, &mut geo);
        geo.anchor
    };
    persist_anchor(app, anchor);
    let _ = win.show();
}

pub fn show(app: &AppHandle) {
    if let Some(win) = island(app) {
        let state = app.state::<AppState>();
        {
            let mut geo = lock(&state.geo);
            // Showing must not steal focus from whatever the user is doing.
            if !geo.interactive {
                let _ = win.set_focusable(false);
            }
            apply(&win, &mut geo);
        }
        let _ = win.show();
    }
}

pub fn hide(app: &AppHandle) {
    if let Some(win) = island(app) {
        let _ = win.hide();
    }
}

/// Debounces `Moved` events and stores the new anchor once a drag settles.
pub fn spawn_position_saver(app: AppHandle) -> Sender<()> {
    let (tx, rx): (Sender<()>, Receiver<()>) = mpsc::channel();
    std::thread::Builder::new()
        .name("minums-position".into())
        .spawn(move || {
            while rx.recv().is_ok() {
                // Wait until no move event has arrived for a short while.
                loop {
                    match rx.recv_timeout(Duration::from_millis(350)) {
                        Ok(()) => continue,
                        Err(RecvTimeoutError::Timeout) => break,
                        Err(RecvTimeoutError::Disconnected) => return,
                    }
                }
                save_dragged_position(&app);
            }
        })
        .expect("spawn position thread");
    tx
}

fn save_dragged_position(app: &AppHandle) {
    let Some(win) = island(app) else { return };
    let (Ok(pos), Ok(size)) = (win.outer_position(), win.outer_size()) else { return };
    let state = app.state::<AppState>();
    let anchor = {
        let mut geo = lock(&state.geo);
        if geo.last_set == Some((pos.x, pos.y)) {
            return; // our own layout, not a user drag
        }
        let sf = win.scale_factor().unwrap_or(1.0);
        let dropped = Frame { x: pos.x, y: pos.y, w: f64::from(size.width), h: f64::from(size.height), sf };
        // Which half of the screen was it dropped in? That decides the growth direction.
        let centre_y = f64::from(pos.y) + dropped.h / 2.0;
        let lower = win
            .current_monitor()
            .ok()
            .flatten()
            .map(|m| {
                centre_y > f64::from(m.work_area().position.y) + f64::from(m.work_area().size.height) / 2.0
            })
            .unwrap_or(false);
        geo.anchor = Some(anchor_from(dropped, lower));
        // Re-apply so a drop half-off-screen snaps back inside the work area,
        // then store the anchor of where the window actually ended up.
        if let Some(f) = apply(&win, &mut geo) {
            geo.anchor = Some(anchor_from(f, geo.grow_up));
        }
        geo.anchor
    };
    persist_anchor(app, anchor);
}
