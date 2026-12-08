# Minums architecture

## Technology choice

| Option | Verdict |
|---|---|
| **Tauri 2 + React + Rust** ✅ | Small native binaries (~10 MB versus ~150 MB for Electron), low idle memory, first-class tray, autostart and notifications, real access to OS APIs from Rust. The system webview (WKWebView / WebView2) is plenty for an animated island. |
| Electron | Easier transparent windows, but heavy for an app that runs all day. |
| Native Swift + WinUI | The best platform fidelity, but two codebases. |

The UI uses **React 19**, **Tailwind CSS 4** and **Motion** (formerly Framer Motion) for the spring physics. Persistence is **SQLite** via `rusqlite` with the bundled build, so there's no system dependency.

## Principles

1. **Rust owns the truth.** Settings, drinks, streaks, achievements and the reminder schedule live in Rust. The UI receives `Snapshot`s and sends intents (`log_drink`, `snooze`, …). This matters because **webviews throttle or suspend timers** when a window is hidden or the machine is under load. A JS reminder timer would be unreliable.
2. **Pure core, thin shell.** `hydration.rs` and `scheduler.rs` are pure functions over plain data. `core.rs` combines them with the database but knows nothing about Tauri. All of it is unit-tested with an in-memory SQLite database.
3. **Never interrupt.** The island is created with `focusable(false)`, so a reminder can never take keyboard focus. It only becomes focusable while the user has explicitly opened the dashboard (for text input).

## Rust modules (`src-tauri/src`)

| Module | Responsibility |
|---|---|
| `model.rs` | Serde types shared with the UI (camelCase JSON) |
| `hydration.rs` | Day keys (with a configurable rollover hour), streaks, achievement rules, suggested amount |
| `scheduler.rs` | Reminder state machine: `tick`, `on_hydrated`, `on_snooze`, `on_pause`, `on_resume_from_gap`, `status` |
| `messages.rs` | Context-aware copy with a no-repeat rotation |
| `db.rs` | Schema migrations (`PRAGMA user_version`), drinks, per-day goals, achievements, key/value store |
| `core.rs` | Business operations plus the heartbeat (`Core::tick`); no Tauri |
| `actions.rs` | Side effects shared by commands, the tray and the heartbeat: mutate `Core`, then emit events |
| `commands.rs` | IPC surface (all `async`, so they run off the main thread) |
| `runtime.rs` | Heartbeat thread: every 5 s, or immediately when nudged |
| `window.rs` | Island geometry, multi-monitor placement, drag persistence |
| `tray.rs` | Menu bar / tray menu with live text |
| `updater.rs` | Signed self-updates: check, download, verify, install, relaunch; tray menu entry; background checks |
| `sound.rs` | Reminder chime (`afplay` on macOS, `MessageBeep` on Windows) |
| `idle.rs` | System idle time via CoreGraphics on macOS and `GetLastInputInfo` on Windows |

### Data model

```sql
drinks(id, amount_ml, drink_type, logged_at /*epoch ms*/, day /*YYYY-MM-DD*/)
days(day PRIMARY KEY, goal_ml)        -- the goal that applied that day
achievements(id PRIMARY KEY, unlocked_at)
kv(key PRIMARY KEY, value /*JSON*/)   -- settings, scheduler state, island anchor…
```

Each drink stores its hydration `day` at insert time, so a later change to the rollover hour doesn't rewrite history. Per-day goals mean that raising your goal today doesn't retroactively break yesterday's streak.

## The reminder state machine

```
               ┌───────── drink / "already drank" ─────────┐
               ▼                                           │
  ┌──────► Scheduled ──due & allowed & present──► Due (pending)
  │            │  ▲                                  │
  │   snooze   │  │ window opens                     │ snooze
  │            ▼  │                                  ▼
  │         Snoozed      OutsideHours / Quiet      Snoozed
  │                      (next_due ← next open)
  │
  └── wake / launch: no backlog, next_due ≥ now + 2 min, "welcome back" copy
```

Each heartbeat calls `scheduler::tick(state, settings, now, idle_secs)`:

- **Disabled or paused** means nothing fires. An expired pause clears itself and the next reminder comes within `min(interval, 10 min)`.
- **Not yet due** means nothing happens.
- **Due but outside the active window, on an inactive weekday or in quiet hours** moves `next_due` to the moment the schedule next opens. The scan is minute-precise and correct across DST changes and windows that cross midnight.
- **Due but the user is idle** past the threshold records `away_since` and holds. When they come back, the reminder waits 45 s, then fires with *welcome back* copy.
- Otherwise it **fires once**, sets `pending`, and pushes `next_due` a full interval ahead. Duplicates are structurally impossible, and the single-instance plugin rules out a second process.

**Sleep/wake** is detected by a wall-clock jump of more than 60 s between 5 s ticks. That works the same on both OSes without platform power APIs, and it also catches clock changes.

**Logging a drink resets the timer.** You're never reminded 5 minutes after you just drank.

## The island: window choreography

A transparent window can't be partially click-through on both platforms, so the window always matches the island's *current* size. That avoids an invisible rectangle blocking clicks on your desktop. To morph smoothly:

1. **Expanding:** the UI asks Rust to grow the window to `max(current, target)`, *then* starts the spring animation.
2. **Collapsing:** the spring shrinks the shell first, and when it completes (or after a fallback timeout) the window is shrunk to fit.

Rust lays the window out around an **anchor**, the top-centre of the compact pill, in physical pixels of the virtual desktop:

- In the **upper half** of a display the island grows downward from the anchor. In the **lower half** it grows upward, so the pill never jumps.
- The frame is clamped into the display's work area (outside the menu bar, Dock and taskbar).
- Sizes come from the UI in logical pixels and are scaled by the *anchor's monitor's* scale factor, which handles mixed-DPI setups.
- A drag fires `Moved` events. These are debounced (350 ms), and our own `set_position` calls are recognised and ignored, so only real drags update the persisted anchor.
- Every 10 s the heartbeat checks that the anchor is still on a connected display, and moves the island home if it isn't.

## Threading and locking

Tauri getters (monitor lists, window positions) and menu updates called **off** the main thread block until the main thread services them. If the main thread were also waiting on one of our mutexes, the app would deadlock. Minums follows one rule:

> **The main thread never takes an app lock.**

- IPC commands are `async`, so they run on Tauri's worker pool.
- Tray menu and click callbacks, single-instance callbacks and `Reopen` hand their work to a short-lived thread.
- `Moved` events go into a channel consumed by the position-saver thread.
- Locks are released before emitting events or touching windows. Tray handles are cloned out of their mutex before updating.

## Frontend (`src/`)

```
lib/
  backend.ts       Backend interface; Tauri bridge or browser mock
  mockBackend.ts   in-browser implementation for `npm run dev`
  store.ts         global store (useSyncExternalStore) + island flow
  types.ts         mirrors model.rs
  format.ts        units/time helpers (unit-tested)
  achievements.ts  medal metadata
components/
  island/          Island (shell + frame sync), CompactView, ActionView,
                   LoggedView, SummaryView, geometry.ts
  dashboard/       Dashboard, TodayTab, Timeline, AwardsTab, SettingsTab
  ui/              Droplet, WaterGlass, Medal, Burst, ProgressBar, Controls, Icons
```

**Performance:** continuous animations (the droplet's wave) only run while something is happening, such as a pending reminder or the few seconds after a drink. The idle island is static, so it costs effectively no CPU. `prefers-reduced-motion` is respected by both CSS and Motion.

## Adding a feature: a checklist

- New persisted field? Add it to `Settings` with a `Default` (old settings still deserialise), mirror it in `types.ts`, and add it to `DEFAULT_SETTINGS` in the mock.
- New achievement? Add a rule in `hydration.rs` (with a test), its id in `ACHIEVEMENTS` on both sides, and its metadata and glyph in `achievements.ts` and `Medal.tsx`.
- Scheduling change? Write the test in `scheduler.rs` first. It's pure, so tests are cheap.
