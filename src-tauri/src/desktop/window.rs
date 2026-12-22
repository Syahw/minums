//! The island window: a transparent, frameless, always-on-top webview laid out
//! around a fixed *anchor* (the top-centre of the compact island).
//!
//! The window keeps one size (big enough for the dashboard) and never resizes
//! while the island morphs: resizing a webview shows one frame of stale layout,
//! which made the island jump. Instead the UI draws the island inside it, and
//! the window ignores the mouse everywhere except over the island (see
//! [`spawn_hit_tester`]), so the transparent area never blocks the desktop.
//!
//! Positions are stored in physical pixels of the virtual desktop so they map
//! unambiguously onto one monitor; sizes are logical and scaled with that
//! monitor's scale factor.

use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, Monitor, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
#[cfg(target_os = "macos")]
use tauri::{LogicalPosition, LogicalSize};
#[cfg(not(target_os = "macos"))]
use tauri::{PhysicalPosition, PhysicalSize};

use crate::app::AppState;
use crate::desktop::DesktopState;
use crate::lock;

pub const ISLAND: &str = "island";
const K_ANCHOR: &str = "islandAnchor";
/// Logical size of the compact island's box (pill + room for its shadow).
/// Must match `windowSize("compact")` in `geometry.ts`.
pub const COMPACT_SIZE: (f64, f64) = (292.0, 64.0);
/// Logical size of the window: the largest state (the dashboard) plus its shadow.
/// Must match `windowSize("dashboard")` in `geometry.ts`.
pub const WINDOW_SIZE: (f64, f64) = (432.0, 638.0);
/// Gap between the top of the work area and the island, in logical px.
const TOP_MARGIN: f64 = 6.0;
pub const LAYOUT_EVENT: &str = "minums://island-layout";
pub const HOVER_EVENT: &str = "minums://island-hover";

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Anchor {
    pub x: f64,
    pub y: f64,
}

/// Where the UI should draw the island inside the window (logical px).
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Layout {
    pub width: f64,
    pub height: f64,
    /// Horizontal centre of the island.
    pub ax: f64,
    /// Top of the compact island's box.
    pub ay: f64,
    /// Low on the screen: the island grows upward from the compact box's bottom.
    pub grow_up: bool,
}

/// The island's visible rectangle, relative to the window (logical px).
#[derive(Debug, Clone, Copy, PartialEq, Deserialize)]
pub struct Hit {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

#[derive(Debug)]
pub struct Geo {
    pub anchor: Option<Anchor>,
    pub interactive: bool,
    /// Last position we set programmatically (to tell user drags apart).
    pub last_set: Option<(i32, i32)>,
    /// The island sits in the lower half of its screen, so it expands upward.
    pub grow_up: bool,
    /// Physical size last applied to the window.
    pub applied: Option<(u32, u32)>,
    /// Anchor minus window origin (physical), to recover the anchor after a drag.
    pub offset: (f64, f64),
    pub layout: Option<Layout>,
    /// Where the island is, as last reported by the UI.
    pub hit: Option<Hit>,
    /// Whether the pointer is over the island (the window accepts the mouse).
    pub inside: bool,
    pub visible: bool,
}

impl Default for Geo {
    fn default() -> Self {
        Self {
            anchor: None,
            interactive: false,
            last_set: None,
            grow_up: false,
            applied: None,
            offset: (0.0, 0.0),
            layout: None,
            hit: None,
            // The window starts click-through (see `create`).
            inside: false,
            visible: false,
        }
    }
}

pub fn island(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window(ISLAND)
}

pub fn create(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    let builder = WebviewWindowBuilder::new(app, ISLAND, WebviewUrl::App("index.html".into()))
        .title("Minums")
        .inner_size(WINDOW_SIZE.0, WINDOW_SIZE.1)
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

    let win = builder.build()?;
    // Click-through until the pointer is over the island (see `spawn_hit_tester`).
    let _ = win.set_ignore_cursor_events(true);
    Ok(win)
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

/// The window lays out around the anchor, clamped into the monitor's work
/// area. In the top half of a screen the island grows downward; in the bottom
/// half it grows upward, so the compact pill never jumps when it expands.
/// Returns the layout for the UI.
pub fn apply(win: &WebviewWindow, geo: &mut Geo) -> Option<Layout> {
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
    let w = (WINDOW_SIZE.0 * sf).round();
    let h = (WINDOW_SIZE.1 * sf).round();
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
    geo.offset = (anchor.x - f64::from(x), anchor.y - f64::from(y));

    geo.last_set = Some((x, y));
    let size = (w as u32, h as u32);
    if geo.applied != Some(size) {
        // Only on first layout or a scale change. On macOS resizing keeps the
        // bottom-left origin, so the position is (re)applied afterwards.
        set_size(win, size, sf);
        geo.applied = Some(size);
    }
    set_position(win, x, y, sf);
    let layout = Layout {
        width: WINDOW_SIZE.0,
        height: WINDOW_SIZE.1,
        // Clamping can push the window off-centre; the island stays on its anchor.
        ax: geo.offset.0 / sf,
        ay: geo.offset.1 / sf,
        grow_up,
    };
    geo.layout = Some(layout);
    if std::env::var_os("MINUMS_DEBUG_GEOMETRY").is_some() {
        eprintln!("[minums] window at ({x},{y}) @ sf {sf} -> {layout:?}");
    }
    Some(layout)
}

/// Size the window for the target monitor (`sf` is that monitor's scale).
///
/// macOS converts physical values with the scale of the screen the window is
/// on *now*, so with mixed-DPI displays (a Retina laptop beside a 1x monitor)
/// a physical size meant for one screen came out halved or doubled. Points are
/// the same on every screen there, so macOS gets logical values.
#[cfg(target_os = "macos")]
fn set_size(win: &WebviewWindow, _size: (u32, u32), _sf: f64) {
    let _ = win.set_size(LogicalSize::new(WINDOW_SIZE.0, WINDOW_SIZE.1));
}

#[cfg(not(target_os = "macos"))]
fn set_size(win: &WebviewWindow, size: (u32, u32), _sf: f64) {
    let _ = win.set_size(PhysicalSize::new(size.0, size.1));
}

/// Move the window to a physical desktop position on a monitor of scale `sf`.
/// On macOS a monitor's physical origin is its point origin times its own
/// scale, so dividing by that scale gives the global point position.
#[cfg(target_os = "macos")]
fn set_position(win: &WebviewWindow, x: i32, y: i32, sf: f64) {
    let _ = win.set_position(LogicalPosition::new(f64::from(x) / sf, f64::from(y) / sf));
}

#[cfg(not(target_os = "macos"))]
fn set_position(win: &WebviewWindow, x: i32, y: i32, _sf: f64) {
    let _ = win.set_position(PhysicalPosition::new(x, y));
}

/// Tell the UI where to draw the island. Call without holding the geo lock.
pub fn publish_layout(app: &AppHandle, layout: Option<Layout>) {
    if let (Some(win), Some(l)) = (island(app), layout) {
        let _ = win.emit(LAYOUT_EVENT, l);
    }
}

fn anchor_visible(win: &WebviewWindow, a: Anchor) -> bool {
    win.available_monitors().map(|ms| ms.iter().any(|m| contains(m, a.x, a.y))).unwrap_or(true)
}

/// Re-home the island if its monitor disappeared (unplugged display,
/// resolution change). Returns true if it moved.
pub fn ensure_on_screen(app: &AppHandle) -> bool {
    let Some(win) = island(app) else { return false };
    let state = app.state::<DesktopState>();
    let mut geo = lock(&state.geo);
    match geo.anchor {
        Some(a) if anchor_visible(&win, a) => false,
        _ => {
            geo.anchor = None;
            let layout = apply(&win, &mut geo);
            let anchor = geo.anchor;
            drop(geo);
            persist_anchor(app, anchor);
            publish_layout(app, layout);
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

/// The UI reports where the island is (the union of both states while it
/// morphs) and whether it takes keyboard input. Returns the current layout.
pub fn set_hit(app: &AppHandle, hit: Hit, interactive: bool) -> Option<Layout> {
    let win = island(app)?;
    let state = app.state::<DesktopState>();
    let (was_interactive, layout) = {
        let mut geo = lock(&state.geo);
        geo.hit = Some(hit);
        let was = std::mem::replace(&mut geo.interactive, interactive);
        let layout = match geo.layout {
            Some(l) => Some(l),
            None => apply(&win, &mut geo),
        };
        (was, layout)
    };
    if interactive && !was_interactive {
        // The user explicitly opened the dashboard: allow keyboard input.
        let _ = win.set_focusable(true);
        let _ = win.set_focus();
    } else if !interactive && was_interactive {
        let _ = win.set_focusable(false);
    }
    layout
}

pub fn reset_position(app: &AppHandle) {
    let Some(win) = island(app) else { return };
    let state = app.state::<DesktopState>();
    let (anchor, layout) = {
        let mut geo = lock(&state.geo);
        geo.anchor = default_anchor(&win);
        let layout = apply(&win, &mut geo);
        geo.visible = true;
        (geo.anchor, layout)
    };
    persist_anchor(app, anchor);
    publish_layout(app, layout);
    let _ = win.show();
}

pub fn show(app: &AppHandle) {
    if let Some(win) = island(app) {
        let state = app.state::<DesktopState>();
        let layout = {
            let mut geo = lock(&state.geo);
            // Showing must not steal focus from whatever the user is doing.
            if !geo.interactive {
                let _ = win.set_focusable(false);
            }
            geo.visible = true;
            apply(&win, &mut geo)
        };
        publish_layout(app, layout);
        let _ = win.show();
    }
}

pub fn hide(app: &AppHandle) {
    if let Some(win) = island(app) {
        lock(&app.state::<DesktopState>().geo).visible = false;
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
    let Ok(pos) = win.outer_position() else { return };
    let state = app.state::<DesktopState>();
    let (anchor, layout) = {
        let mut geo = lock(&state.geo);
        let sf = win.scale_factor().unwrap_or(1.0);
        let size = ((WINDOW_SIZE.0 * sf).round() as u32, (WINDOW_SIZE.1 * sf).round() as u32);
        if geo.last_set == Some((pos.x, pos.y)) && geo.applied == Some(size) {
            return; // our own layout, not a user drag (nor a move to a different-DPI display)
        }
        // The island moved with the window: its anchor kept the same offset.
        let mut a = Anchor { x: f64::from(pos.x) + geo.offset.0, y: f64::from(pos.y) + geo.offset.1 };
        // A bottom-half island sits at the bottom of its tall window, and macOS
        // stops a window's top at the menu bar, so dragging it up stalls halfway
        // down the screen. Pushing the window against the top means "put it at
        // the top": dock it there.
        if geo.grow_up
            && let Some(m) = monitor_for(&win, Some(a))
        {
            let (top, msf) = (f64::from(m.work_area().position.y), m.scale_factor());
            if f64::from(pos.y) <= top + 2.0 * msf {
                a.y = top + TOP_MARGIN * msf;
            }
        }
        geo.anchor = Some(a);
        // Re-apply: decides the growth direction for where it was dropped, and
        // snaps a drop half-off-screen back inside the work area.
        let layout = apply(&win, &mut geo);
        (geo.anchor, layout)
    };
    persist_anchor(app, anchor);
    publish_layout(app, layout);
}

/// Make the window click-through everywhere except over the island.
///
/// No platform lets part of a transparent window pass clicks through, so this
/// follows the pointer: over the island the window takes the mouse, elsewhere
/// it ignores it. Polls quickly near the island and slowly when the pointer is
/// far away or the island is hidden.
pub fn spawn_hit_tester(app: AppHandle) {
    std::thread::Builder::new()
        .name("minums-hit-test".into())
        .spawn(move || {
            loop {
                let wait = hit_test(&app);
                std::thread::sleep(wait);
            }
        })
        .expect("spawn hit-test thread");
}

fn hit_test(app: &AppHandle) -> Duration {
    const NEAR: Duration = Duration::from_millis(30);
    const FAR: Duration = Duration::from_millis(120);
    const IDLE: Duration = Duration::from_millis(400);
    let Some(win) = island(app) else { return IDLE };
    let state = app.state::<DesktopState>();
    let (hit, inside, visible) = {
        let geo = lock(&state.geo);
        (geo.hit, geo.inside, geo.visible)
    };
    let Some(hit) = hit else { return NEAR };
    if !visible {
        return IDLE;
    }
    // Tauri getters run on the main thread: never call them holding a lock.
    let (Ok(cursor), Ok(pos), Ok(sf)) = (app.cursor_position(), win.outer_position(), win.scale_factor())
    else {
        return FAR;
    };
    let lx = (cursor.x - f64::from(pos.x)) / sf;
    let ly = (cursor.y - f64::from(pos.y)) / sf;
    let now = point_in(hit, lx, ly, if inside { 6.0 } else { 0.0 });
    if now != inside {
        let _ = win.set_ignore_cursor_events(!now);
        lock(&state.geo).inside = now;
        let _ = win.emit(HOVER_EVENT, now);
    }
    if now || point_in(hit, lx, ly, 120.0) { NEAR } else { FAR }
}

/// Is (x, y) inside the rectangle grown by `margin`? The margin keeps a drag
/// that strays just past the edge from being cut off.
fn point_in(r: Hit, x: f64, y: f64, margin: f64) -> bool {
    x >= r.x - margin && x <= r.x + r.w + margin && y >= r.y - margin && y <= r.y + r.h + margin
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hit_margin() {
        let r = Hit { x: 10.0, y: 20.0, w: 100.0, h: 40.0 };
        assert!(point_in(r, 10.0, 20.0, 0.0));
        assert!(point_in(r, 110.0, 60.0, 0.0));
        assert!(!point_in(r, 9.0, 30.0, 0.0));
        assert!(point_in(r, 5.0, 30.0, 6.0), "a small margin once inside");
        assert!(!point_in(r, 50.0, 70.0, 6.0));
    }
}
