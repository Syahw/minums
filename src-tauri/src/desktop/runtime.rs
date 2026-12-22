//! The heartbeat thread: drives the scheduler, detects sleep/wake, day
//! rollover and hidden-island expiry, and keeps the island on a real screen.

use std::sync::mpsc::Receiver;
use std::time::{Duration, Instant};

use chrono::Local;
use tauri::{AppHandle, Emitter, Manager};

use crate::app::AppState;
use crate::app::actions::{self as shared_actions, EV_SUMMARY};
use crate::desktop::{actions as desktop_actions, idle, window};
use crate::lock;

/// Normal cadence. Cheap: one idle query and a few comparisons.
const TICK: Duration = Duration::from_secs(5);
/// A wall-clock jump larger than this between ticks means the machine slept.
const SLEEP_GAP_MS: i64 = 60_000;
const SCREEN_CHECK: Duration = Duration::from_secs(10);

pub fn spawn(app: AppHandle, wake: Receiver<()>) {
    std::thread::Builder::new()
        .name("minums-scheduler".into())
        .spawn(move || run(app, wake))
        .expect("spawn scheduler thread");
}

fn run(app: AppHandle, wake: Receiver<()>) {
    let mut last_wall = Local::now();
    let mut last_screen_check = Instant::now();
    loop {
        // Woken early by commands that change the schedule.
        if let Err(std::sync::mpsc::RecvTimeoutError::Disconnected) = wake.recv_timeout(TICK) {
            return;
        }
        let now = Local::now();
        let gap = (now - last_wall).num_milliseconds();
        last_wall = now;
        let idle = idle::idle_seconds();

        let state = app.state::<AppState>();
        let (outcome, hidden, unhide, system_notifications, snap) = {
            let mut core = lock(&state.core);
            let woke = gap > SLEEP_GAP_MS;
            if woke {
                core.on_wake(now, gap);
            }
            let outcome = core.tick(now, idle);
            let now_ms = now.timestamp_millis();
            let unhide = core.widget_hidden_until.is_some_and(|u| u <= now_ms);
            if unhide {
                core.widget_hidden_until = None;
            }
            let hidden = core.widget_hidden_until.is_some();
            let snap =
                (woke || unhide || outcome.dirty || outcome.reminder.is_some()).then(|| core.snapshot(now));
            (outcome, hidden, unhide, core.settings.system_notifications, snap)
        };

        if unhide {
            window::show(&app);
        }
        if let Some(snap) = &snap {
            shared_actions::broadcast_snapshot(&app, snap);
        }
        if let Some(r) = &outcome.reminder {
            desktop_actions::deliver_reminder(&app, r, hidden, system_notifications);
        }
        if let Some(s) = &outcome.summary
            && !hidden
        {
            let _ = app.emit(EV_SUMMARY, s);
        }
        if last_screen_check.elapsed() >= SCREEN_CHECK {
            last_screen_check = Instant::now();
            window::ensure_on_screen(&app);
        }
    }
}
