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
2. **Pure core, thin shell.** `core/hydration.rs`, `core/scheduler.rs`, `core/insights.rs`, `core/challenges.rs` and `core/charms.rs` are pure functions over plain data. `core/engine.rs` (`Core`) combines them with the database but knows nothing about Tauri. All of it is unit-tested with an in-memory SQLite database.
3. **Strict platform boundary.** `core/` and `app/` must compile for both desktop and mobile targets (`cargo check --target aarch64-apple-ios` runs in CI). Shared code may not call desktop-gated Tauri APIs (tray, menu, window placement, autostart, single-instance, updater) or desktop OS APIs; platform code goes in `desktop/` (`#[cfg(desktop)]`) or `mobile/` (`#[cfg(mobile)]`). The UI reads `Snapshot.capabilities` so controls that don't apply on a platform are hidden cleanly.
4. **Never interrupt.** On desktop, the island is created with `focusable(false)`, so a reminder can never take keyboard focus. It only becomes focusable while the user has explicitly opened the dashboard (for text input).

## Rust modules (`src-tauri/src`)

### Core (`core/`, Tauri-free, shared across desktop and mobile)

| Module | Responsibility |
|---|---|
| `core/model.rs` | Serde types shared with the UI (camelCase JSON), including `Capabilities` |
| `core/hydration.rs` | Day keys (with a configurable rollover hour), streaks, achievement rules, suggested amount |
| `core/scheduler.rs` | Reminder state machine: `tick`, `on_hydrated`, `on_snooze`, `on_pause`, `on_resume_from_gap`, `status` |
| `core/insights.rs` | Hydration Insights, pure: period summaries (week, month, 3/6/12 months), day detail, hour-of-day distribution and rules-based observations ("Your Hydration Patterns"), only from enough data. Shared counting rules: averages per tracked day; rates over days since the first drink; today counts once logged (goal rate: once met) |
| `core/challenges.rs` | Challenges, pure and config-driven: the daily pool (3 a day, picked deterministically from the date), weekly (Monday start), monthly and seasonal challenges; periods, progress from real day totals and sips (drinks before 04:00 never count as morning), the seasons calendar |
| `core/charms.rs` | One rewards table for every charm (`CHARMS`: `Unlock::Free`, `Achievement`, `Challenge`, `Dailies(n)`, `Collection`), the collections (`COLLECTIONS`, optionally seasonal, with a reward), `due()` and `complete_collections()`: what is owed, dated when it was earned |
| `core/messages.rs` | Context-aware copy with a no-repeat rotation |
| `core/db.rs` | Schema migrations (`PRAGMA user_version`, now v7), drinks, per-day goals, achievements, bottles (a drink and the bottle it came from change in one transaction), charm designs, challenge and collection completions, key/value store |
| `core/engine.rs` | `Core`: business operations plus the heartbeat (`Core::tick`); no Tauri |
| `core/scan.rs` | Scanner photo sets on disk (`<app data>/scans/<id>/`): validated ids and names, atomic writes, manifest, draft cleanup, startup recovery of interrupted jobs. No Tauri dependency, unit-tested |
| `core/recon.rs` | 3D reconstruction core: `ReconstructionProvider` trait, line-protocol parsing, failure advice, single background job bookkeeping. Tauri-free, unit-tested with a fake provider |

### Shared Tauri shell (`app/`, desktop + mobile)

| Module | Responsibility |
|---|---|
| `app/mod.rs` | `AppState` (`Mutex<Core>`) |
| `app/actions.rs` | Shared side effects: mutate `Core`, emit events, call platform hooks behind `#[cfg(desktop)]` |
| `app/commands.rs` | Shared IPC commands (drinks, settings, reminders, insights, rewards, bottles, charm designs, scan storage — all `async`, running off the main thread) |

### Desktop shell (`desktop/`, `#[cfg(desktop)]`)

| Module | Responsibility |
|---|---|
| `desktop/mod.rs` | `DesktopState`, desktop plugin registration (`single-instance`, `updater`, `autostart`), island/tray/heartbeat setup and `RunEvent` handling |
| `desktop/actions.rs` | Desktop-only side effects: autostart sync, island show/hide, chime/notification delivery, heartbeat wake, quit |
| `desktop/commands.rs` | Desktop-only IPC commands: island geometry/visibility, updater, Bottle Studio window, OS camera settings, 3D reconstruction |
| `desktop/runtime.rs` | Heartbeat thread: every 5 s, or immediately when nudged |
| `desktop/window.rs` | Island geometry, multi-monitor placement, drag persistence |
| `desktop/tray.rs` | Menu bar / tray menu with live text |
| `desktop/updater.rs` | Signed self-updates: check, download, verify, install, relaunch; tray menu entry; background checks |
| `desktop/sound.rs` | Reminder chime (`afplay` on macOS, `MessageBeep` on Windows) |
| `desktop/idle.rs` | System idle time via CoreGraphics on macOS and `GetLastInputInfo` on Windows |
| `desktop/studio.rs` | The Bottle Studio window: normal, focusable, created on demand and destroyed on close; allows the camera, nothing else |
| `desktop/recon.rs` | Apple Object Capture sidecar provider (`minums-reconstruct`) on macOS |
| `helpers/reconstruct/main.swift` | `minums-reconstruct`, the Object Capture sidecar (macOS): probe, reconstruction, OBJ → GLB. Exits by itself if Minums dies (parent-pid watchdog). Built by `build.rs` (per architecture, plus a `lipo` universal), bundled via `tauri.macos.conf.json` |

### Mobile shell (`mobile/`, `#[cfg(mobile)]`)

| Module | Responsibility |
|---|---|
| `mobile/mod.rs` | Opens the full-screen `"main"` webview window (`index.html`, capability in `capabilities/mobile.json`) and broadcasts initial state; generated Xcode (`gen/apple`) and Android (`gen/android`) projects wrap the compiled Rust library |

### Data model

```sql
drinks(id, amount_ml, drink_type, logged_at /*epoch ms*/, day /*YYYY-MM-DD*/)
days(day PRIMARY KEY, goal_ml)        -- the goal that applied that day
achievements(id PRIMARY KEY, unlocked_at)
kv(key PRIMARY KEY, value /*JSON*/)   -- settings, scheduler state, island anchor…
bottles(id, name, kind, sample_id, scan_id, model_file, capacity_ml, current_ml, profile /*JSON*/, …)
bottle_designs(id, bottle_id → bottles ON DELETE CASCADE, name, points /*JSON hook points*/,
               look /*JSON part colours, finishes, stickers; '{}' before v6*/, active, created_at, updated_at)
                                      -- at most one active design per bottle (partial unique index)
bottle_equipped_charms(design_id → bottle_designs ON DELETE CASCADE, slot, charm_id, anchor_id,
                       pos_x/y/z, rot_x/y/z, scale, swing, sort)   -- PRIMARY KEY (design_id, slot)
user_charms(charm_id PRIMARY KEY, unlocked_at, achievement /*source: achievement id, challenge:x,
           dailies:n or collection:x*/, seen)                       -- each charm granted once
challenge_completions(challenge_id, period /*day, week start, YYYY-MM or season id*/, completed_at)
                                      -- PRIMARY KEY (challenge_id, period): once per period, never revoked (v7)
collection_completions(collection_id PRIMARY KEY, completed_at)    -- v7
```

The charm catalog (names, art, rarity, unlock rules) ships in code (`src/charms/catalog.ts`), not in the database. Placements are stored in the bottle's normalised space, so they survive a rebuilt model. Each bottle in the snapshot carries the design it wears (`charms`), so the dashboard and Studio redraw it on any change. Every charm's unlock rule lives in one table, `charms.rs::CHARMS` (checked against the catalog, the art and the island PNGs by `src/charms/rewards.test.ts`). `Core::progress_challenges` runs at startup and after every drink: it records each challenge finished in its current period (dailies first, so weekly and monthly "finish N dailies" see them). `Core::grant_earned_charms` then grants whatever `charms::due` says is owed (achievements, challenges, a count of dailies, completed collections) and loops until nothing new is owed, since a new charm can complete a collection. Grants and completions are kept forever, even if drinks are later deleted or a season ends. The browser mock mirrors the rules in `src/lib/mockRewards.ts`, kept in step by `mockRewards.test.ts`. A design can only be saved with earned charms, plus the free accessories (`Unlock::Free`, catalog entries with `unlock: null`).

A design's **look** (`model.rs::Look`) restyles the bottle itself: per-part colour and finish (`body`, `cap`, …; only sample bottles have known parts) and up to 12 stickers. Stickers are stored in cylindrical bottle coordinates (angle round the axis, height 0–1, turn, size), so they find the surface again on any model. The native side sanitises a look the same way as `src/look/look.ts::tidyLook`; a missing or corrupt look reads as empty, so older designs load unchanged.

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

The island's window has **one fixed size**, big enough for the dashboard, and never resizes while the island morphs. Resizing a webview shows one frame of stale layout: the old page drawn in the new window, so the island visibly jumped and was cut off. Instead:

1. The UI draws the island inside the window at the position Rust reports (`IslandLayout`: where the anchor is inside the window, and whether to grow up). Morphing is pure CSS animation.
2. The window is **click-through everywhere except over the island**. No platform lets part of a transparent window pass clicks through, so a hit-test thread follows the pointer (every 30 ms near the island, 120 ms elsewhere, 400 ms while it's hidden) and toggles `set_ignore_cursor_events`. The UI reports the island's rectangle with `set_island_hit`: the union of both states while morphing, the final one once settled. Moving onto or off the island is also sent to the UI as a hover event, because a window that ignores the mouse gets no mouse-leave.
3. Leaving the dashboard uses a fast, non-bouncy tween and fades the smaller view in once the shell has nearly shrunk, so no empty box shows behind it.

Rust lays the window out around an **anchor**, the top-centre of the compact pill, in physical pixels of the virtual desktop:

- In the **upper half** of a display the island grows downward from the anchor. In the **lower half** it grows upward, so the pill never jumps.
- The frame is clamped into the display's work area (outside the menu bar, Dock and taskbar).
- The window size is logical and scaled by the *anchor's monitor's* scale factor, which handles mixed-DPI setups. Near a screen edge the window is clamped and the UI moves the island off-centre inside it, so the pill still sits on its anchor.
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
  dashboard/       Dashboard, TodayTab, ActiveBottle (bottle in use, 3D or flat), Timeline, AwardsTab, SettingsTab
  awards/          Awards views: Challenges (season, today, week, month), Collections, History
  ui/              Droplet, WaterGlass, Medal, Burst, ProgressBar, Controls, Icons
  bottle/          BottleViewer (lazy, WebGL), BottleSilhouette (2D fallback)
bottle3d/          3D engine, no React: profile math, samples, materials,
                   finishes and part restyling (look.ts), sticker decals
                   (stickers.ts, stickerEditor.ts), procedural water, GLB
                   validation and loading, BottleScene
look/              pure data and rules for a design's look: finishes, swatches,
                   the sticker catalog (SVG) and its die-cut rasteriser
scanner/           scan session, no React UI: camera, image decoding, quality
                   checks, live guidance, capture plan, photo-set storage bridge
studio/            Bottle Studio window (second Vite entry, `studio.html`);
                   scan/ holds the scanner screens, look/ the Style and
                   Stickers panels, charms/ the customise store and panel
```

**3D bottles:** three.js is loaded only by the Bottle Studio, as one lazy chunk, so the island never downloads it. `BottleScene` renders on demand: it draws frames only while the controls are damping, the turntable is on or the water is still moving, then stops. It never renders while the document is hidden or the canvas is off-screen. Each viewer owns one WebGL context, released with `forceContextLoss` on unmount. Finishes avoid `transmission` (an extra full-scene pass per frame); stickers are `DecalGeometry` clipped from the bottle's own triangles, rebuilt only when a sticker changes, with one shared texture per sticker. The scanner replaces the viewer while open, so the camera and WebGL never run together; its camera and preview analysis stop as soon as the capture step unmounts. See [3D_SCAN_PLAN.md](3D_SCAN_PLAN.md) for the full 3D Scan roadmap.

**Performance:** continuous animations (the droplet's wave) only run while something is happening, such as a pending reminder or the few seconds after a drink. The idle island is static, so it costs effectively no CPU. `prefers-reduced-motion` is respected by both CSS and Motion.

## Adding a feature: a checklist

- New persisted field? Add it to `Settings` with a `Default` (old settings still deserialise), mirror it in `types.ts`, and add it to `DEFAULT_SETTINGS` in the mock.
- New achievement? Add a rule in `core/hydration.rs` (with a test), its id in `ACHIEVEMENTS` on both sides, and its metadata and glyph in `achievements.ts` and `Medal.tsx`.
- New challenge, season or collection? Add it to `core/challenges.rs` or `core/charms.rs::COLLECTIONS` (and its reward to `CHARMS`), then the same entry in `src/lib/mockRewards.ts` and the catalog; the tests fail until both sides agree. Seasons are date ranges in local days, so no release is needed when one starts.
- Scheduling change? Write the test in `core/scheduler.rs` first. It's pure, so tests are cheap.
- New desktop-only command or OS integration? Put it under `desktop/`, guard it with `#[cfg(desktop)]`, and expose a flag on `Capabilities` if the UI needs to know.
