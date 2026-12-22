# Minums: mobile compatibility audit and plan

Status: **M0 complete; M1 shells & builds complete** (iOS and Android projects initialized, full-screen mobile shell added, both iOS Simulator `.app` and Android `aarch64` `.apk` built cleanly; interactive simulator/emulator smoke test pending local device-tool setup). Desktop (macOS, Windows) behaviour is unchanged. Next up: finish M1 device smoke test, then **M2** (pre-scheduled mobile reminders).

Originally audited at v0.1.5 and updated for v0.1.6 (`insights.rs`, `challenges.rs`, DB schema v7): Tauri 2.13, tauri-plugin-notification 2.8.1, -autostart 2.7.0, -single-instance 2.5.5, -updater 2.12.0, three.js 0.182, React 19, rusqlite 0.43 (bundled).

## How claims were verified

Every platform-support claim below was checked in one of two ways. Claims marked *(src)* were read from the crate source in `~/.cargo/registry` at the exact version Minums builds with. Claims marked *(docs)* come from v2.tauri.app. Anything not verifiable that way is labelled **unverified** and becomes a spike task in the roadmap, not an assumption.

Key verified facts:

| Fact | Evidence |
|---|---|
| `tauri::tray` and `tauri::menu` exist only on desktop | `tauri-2.13.0/src/lib.rs`: `#[cfg(desktop)] pub mod menu;` and `#[cfg(all(desktop, feature = "tray-icon"))] pub mod tray;` *(src)* |
| Window placement APIs are desktop-only | `webview_window.rs`: the impl blocks containing `always_on_top`, `decorations`, `skip_taskbar`, `set_size`, `set_position`, `set_ignore_cursor_events`, `start_dragging`, `cursor_position` are `#[cfg(desktop)]` *(src)* |
| Autostart is not compiled at all on mobile | `tauri-plugin-autostart-2.7.0/src/lib.rs:11`: `#![cfg(not(any(target_os = "android", target_os = "ios")))]` *(src)* |
| Single-instance is not compiled at all on mobile | `tauri-plugin-single-instance-2.5.5/src/lib.rs:16`: same crate-level cfg *(src)* |
| Updater is a desktop plugin | Docs install it only under `cfg(desktop)` *(docs)*. Mobile apps update through the App Store and Play Store |
| Notifications work on all five platforms | Notification plugin page *(docs)*. It ships `android/` (Kotlin) and `ios/` (Swift) native code *(src)* |
| **Scheduled notifications work only on mobile** | `models.rs:133`: "Scheduling is only implemented on mobile; the desktop implementation delivers the notification immediately and ignores the schedule." iOS uses `UNCalendarNotificationTrigger`/`UNTimeIntervalNotificationTrigger`; Android's `NotificationSchedule` supports `allowWhileIdle` *(src)* |
| Notification actions (buttons) work only on mobile | "The Actions API is only available on mobile platforms." *(docs)* |
| There is no official camera plugin | The plugin list has none; Barcode Scanner (mobile only) is the closest *(docs)* |

So the current `src-tauri` crate **would not compile for iOS or Android today**. `lib.rs` registers autostart and single-instance unconditionally, and `window.rs`, `tray.rs` and `studio.rs` call desktop-only APIs.

---

## 1. Existing architecture assessment

Minums already follows the architecture that mobile needs. The work is mostly about drawing a hard line around what already exists.

**Strengths that carry over unchanged:**

1. **Rust owns the truth.** Settings, drinks, streaks, achievements, bottles, charm designs and the reminder state live in Rust and SQLite. The UI renders `Snapshot`s and sends intents. Mobile webviews are suspended even more aggressively than desktop ones, so this choice matters more on mobile, not less.
2. **Pure core, thin shell.** `hydration.rs`, `scheduler.rs`, `messages.rs`, `model.rs`, `charms.rs`, `db.rs` and `core.rs` have **no Tauri dependency** and are tested against in-memory SQLite (60 tests). `scan.rs` and the parsing/bookkeeping half of `recon.rs` are also Tauri-free.
3. **A frontend backend seam.** `src/lib/backend.ts` defines a `Backend` interface with a Tauri implementation and a browser mock. A mobile shell can reuse every component that talks only to `Backend`.
4. **Render-on-demand 3D.** `BottleScene` renders only when something changes, caps the pixel ratio (`maxPixelRatio`, default 2), and charm thumbnails are pre-rendered PNGs. These are exactly the habits mobile GPUs and battery life need.
5. **Relative asset paths.** Bottles store `model_file` as a bare file name under `<app data>/models/`, and scans live under `<app data>/scans/<id>/`. Nothing stores an absolute path, so the data folder is relocatable.

**Weaknesses for mobile:**

1. **One crate, no platform boundary.** Desktop-only modules sit beside shared ones, and `lib.rs::run()` wires desktop plugins without `cfg` gates.
2. **The reminder engine is a polling heartbeat.** `runtime.rs` ticks every 5 s, uses system idle time, and detects sleep through wall-clock gaps. A suspended mobile app gets no ticks, so reminders must be **pre-scheduled** with the OS instead.
3. **The UI is shaped like the island.** `App.tsx` mounts `<Island/>` as the root. The dashboard is a 432×638 panel inside a transparent, click-through window, and it depends on island layout events and `setIslandHit`.
4. **Bottle Studio is a second OS window** (`studio.rs`, `studio.html`). Mobile has one full-screen webview per scene.
5. **3D reconstruction is a macOS sidecar** (`minums-reconstruct`, Apple Object Capture through a Swift CLI). Mobile platforms cannot spawn sidecar processes.

---

## 2. Desktop-only functionality inventory

| Area | Where | Why it's desktop-only | Mobile counterpart |
|---|---|---|---|
| Floating island window (transparent, always on top, click-through, draggable, multi-monitor anchor) | `window.rs`, `components/island/*`, `geometry.ts`, `set_island_hit`, `reset_island_position`, `hide_island` | Desktop-gated window APIs *(src)*. Mobile has no free-floating windows | iOS: Live Activity / Dynamic Island + Home Screen widget (WidgetKit). Android: home-screen widget + optional ongoing notification |
| Click-through hit tester (polls the cursor 30–400 ms) | `window.rs::spawn_hit_tester` | `cursor_position`, `set_ignore_cursor_events` are desktop-only *(src)* | None needed |
| System tray / menu bar | `tray.rs`, `tauri` feature `tray-icon` | `cfg(desktop)` *(src)* | Widget, notification actions, app shortcuts (long-press icon) |
| Launch at login | `actions.rs` (autostart), `Settings.launch_at_login` | Plugin compiled out on mobile *(src)* | None; mobile apps don't auto-start. Hide the setting |
| Single instance | `lib.rs` | Compiled out on mobile *(src)* | Not needed: the OS guarantees one instance |
| Self-update | `updater.rs`, `check_for_update`, `install_update`, `Settings.auto_check_updates` | Desktop plugin *(docs)* | App Store / Play Store. Hide the setting |
| Heartbeat thread (5 s tick, sleep/wake detection) | `runtime.rs` | Mobile apps are suspended in the background, so the thread stops | Pre-scheduled local notifications plus catch-up on resume (see §4) |
| Idle detection | `idle.rs` (CoreGraphics / `GetLastInputInfo`) | No such API on mobile. Already returns `None` on other platforms | None. "Pause when idle" hidden on mobile |
| Reminder chime | `sound.rs` (`afplay`, `MessageBeep`) | Spawns a process (not allowed on iOS) or calls Win32 | The notification's own sound |
| Open camera privacy settings | `commands::open_camera_settings` (`open` / `explorer`) | Spawns a process | Open the app's settings page (iOS `UIApplication.openSettingsURLString`; Android app-details intent). Needs a small native call |
| Bottle Studio as a separate window | `studio.rs`, `open_studio`, `studio.html` | Multi-window builder APIs | A route or screen inside the single mobile webview |
| 3D reconstruction | `recon.rs` provider, `helpers/reconstruct`, `tauri.macos.conf.json` `externalBin` | Sidecars need process spawning | iOS 17+: Object Capture API (`ObjectCaptureSession`) — **unverified** device and API requirements, spike needed. Android: no on-device equivalent; import a GLB or use sample bottles |
| macOS-specific shell | `ActivationPolicy::Accessory`, `RunEvent::Reopen`, `macOSPrivateApi`, `Entitlements.plist` | macOS-only APIs | iOS `Info.ios.plist` permission strings; Android manifest permissions |
| Windows-specific | `windows-sys` (idle, beep), NSIS/MSI, WebView2 bootstrapper | Win32 | — |
| Frontend desktop bits | `Island.tsx`, `CompactView`, `ActionView`, `SummaryView`, island-sized `Dashboard` shell, `startDragging`, `DevBar` | Assume a floating pill and a fixed-size panel | A mobile app shell (tab bar: Today, Awards, Studio, Settings) reusing the tab contents |

---

## 3. Shared versus platform-specific code inventory

### Rust (`src-tauri/src`, 6,147 lines)

| Module | Lines | Classification | Notes |
|---|---:|---|---|
| `model.rs` | 408 | **Shared** | Serde types; mirrored in `src/lib/types.ts` |
| `hydration.rs` | 244 | **Shared** | Pure |
| `scheduler.rs` | 437 | **Shared** | Pure. Needs one addition for mobile: list the upcoming reminder times (§8, M2) |
| `messages.rs` | 115 | **Shared** | Pure |
| `charms.rs` | 34 | **Shared** | Pure |
| `db.rs` | 946 | **Shared** | rusqlite (bundled C SQLite). Paths are relative |
| `core.rs` | 838 | **Shared** | No Tauri. `tick(now, idle)` already accepts `idle = None` |
| `scan.rs` | 569 | **Shared** | std::fs only, inside the app data directory |
| `recon.rs` | 674 | **Split** | Provider trait, parsing, job bookkeeping = shared. The Object Capture sidecar provider = macOS |
| `commands.rs` | 498 | **Split** | ~30 data commands are shared. Island, updater, studio-window, camera-settings and recon commands are platform-specific |
| `actions.rs` | 172 | **Split** | Drink, undo, settings, snooze and broadcast are shared. Autostart, island show/hide and reminder delivery are platform-specific |
| `lib.rs` | 212 | **Split** | Builder setup: shared state and DB open are shared. Plugins, tray, island window and heartbeat are desktop |
| `runtime.rs` | 77 | **Desktop** | Heartbeat |
| `window.rs` | 477 | **Desktop** | |
| `tray.rs` | 195 | **Desktop** | |
| `updater.rs` | 124 | **Desktop** | |
| `studio.rs` | 50 | **Desktop** | |
| `idle.rs` | 49 | **Desktop** (already has a `None` fallback) | |
| `sound.rs` | 22 | **Desktop** | |

About **4,300 lines (~70%) of the Rust is shared as is**, including everything with tests.

### Frontend (`src/`)

| Area | Classification |
|---|---|
| `lib/backend.ts` (interface), `lib/types.ts`, `lib/format.ts`, `lib/achievements.ts`, `lib/store.ts` | **Shared** |
| `charms/*` (catalog, art, anchors, snapping, design, editor, manager, library, thumbnails) | **Shared**. Plain three.js, no DOM-window assumptions |
| `bottle3d/*` (scene, GLB loader, materials, profile, water, samples) | **Shared** |
| `components/dashboard/*` tab contents (Today, Timeline, Awards, ActiveBottle, Settings) | **Shared**, with platform-aware Settings rows. The outer `Dashboard.tsx` frame is island-sized and desktop-specific |
| `components/ui/*`, `components/bottle/*`, hooks | **Shared** |
| `studio/*` (BottleList, ViewerStage, charms panel, SidePanel, state) | **Mostly shared**. `StudioApp.tsx` is laid out as a desktop window and would get a mobile layout |
| `scanner/*`, `studio/scan/*` | **Shared logic**. Camera access is platform-specific (see §4, R4) |
| `components/island/*`, `geometry.ts`, `DevBar` | **Desktop** |

---

## 4. Mobile compatibility risk assessment

| # | Risk | Severity | Reasoning | Mitigation |
|---|---|---|---|---|
| R1 | **Reminders stop when the app is suspended** | High | The desktop scheduler needs a live process. iOS and Android suspend background apps, and a webview timer is worse still | Compute the next N reminder times in Rust (pure, testable) and hand them to the notification plugin's `Schedule::At`, which is implemented on mobile *(src)*. Re-plan whenever settings change, a drink is logged, a reminder is snoozed, or the app resumes. iOS caps pending local notifications per app (Apple documents 64), so schedule a rolling window (for example 24 h) and refresh it on resume. Android: use inexact `allowWhileIdle` alarms, so there's no need for the restricted `SCHEDULE_EXACT_ALARM` permission. Hydration reminders don't need minute precision |
| R2 | **Reminder semantics differ** | Medium | Desktop can hold a reminder while you're away (idle), snooze from the island, and show "welcome back" copy. A scheduled notification can't check idle time at delivery | Accept the difference: no idle hold on mobile. Snooze and "Drank" become notification actions (mobile-only Actions API *(docs)*). Copy is chosen when scheduling, so `MessagePicker` runs ahead of time |
| R3 | **The island has no direct mobile equivalent** | High (UX), Low (code) | No floating windows. The real equivalents are native extensions: iOS WidgetKit / Live Activities (Swift) and Android App Widgets (Kotlin). Tauri has no plugin for these (**verify again when starting**) | Treat the island as desktop presentation only. Mobile v1 = full-screen app + notifications. Widgets come later as native targets that read shared state (iOS: SQLite or a JSON summary in an App Group container) |
| R4 | **Camera access for the scanner** | Medium | The scanner uses `getUserMedia` in the webview. WKWebView (iOS) and Android WebView support it in principle, but whether Tauri's Android `WebChromeClient` grants the permission prompt is **unverified** | Spike on a device first. Fallback that needs no plugin: `<input type="file" accept="image/*" capture="environment">`, which opens the native camera on both platforms. The existing import path already accepts files |
| R5 | **3D reconstruction is unavailable on mobile** | Medium | The sidecar can't be spawned. Android has no system photogrammetry API. iOS has Object Capture, but device/OS requirements are **unverified** here | The `ReconstructionProvider` trait already reports "unavailable, and why". Mobile v1 ships with samples, imported GLBs and profile-built bottles. An iOS provider is a later spike |
| R6 | **WebGL memory and battery** | Low–Medium | three.js on WebGL works in both mobile webviews, and Minums uses plain three.js (not React Three Fiber), which is easier to control. Phones run at a device pixel ratio of 3 and have tighter GPU memory | Rendering is already on demand, pixel ratio is capped at 2, and the charm build queue limits frame spikes. On mobile, lower `maxPixelRatio` and pause the scene when the app is backgrounded. Measure on a mid-range Android device before committing |
| R7 | **Compilation** | Low (well understood) | The desktop-only crates and APIs listed above fail to compile for mobile targets | `cfg(desktop)` gates (§9). This is mechanical and doesn't change desktop builds |
| R8 | **Storage specifics** | Low | rusqlite's bundled SQLite compiles with the iOS SDK and Android NDK. `app_data_dir()` resolves inside the sandbox on both. But iOS backs up the app's data folder to iCloud by default, and Android Auto Backup has a size cap (**check the current limit when implementing**) | Keep the DB in app data. Exclude `models/` and `scans/` from backups (they're large and can be re-created or re-imported) |
| R9 | **Settings that don't apply** | Low | `launch_at_login`, `auto_check_updates`, `pause_when_idle`, `show_countdown` (island), `reminder_sound` (chime) | A `capabilities` object from the backend. Settings hides rows the platform doesn't support. Stored values stay, so syncing later stays simple |
| R10 | **Cross-device sync expectation** | Product risk | Users with Minums on a laptop and a phone will expect shared history | Not required for offline-first. Don't build a backend now. A later option is export/import of a JSON bundle, then optional sync if there's demand |

---

## 5. Recommended future repository structure

Recommendation: **group by platform inside the existing crate first. Split into a Cargo workspace only when a second consumer needs the core.**

Reasoning: a workspace split (`crates/minums-core`) is the "textbook" answer, but today the only consumer is `src-tauri`. Moving 4,300 lines into a new crate churns every import and the git history for no behaviour gain. `cfg` gates plus folders give the same compile-time guarantee. If an iOS widget ever needs the Rust core (it probably won't — it can read SQLite or a JSON file directly), extract the crate then.

```
src-tauri/src/
  lib.rs                 shared setup; calls desktop::setup() or mobile::setup()
  core/                  ← moved as is: model, hydration, scheduler, messages, charms, db, core, scan, recon (shared half)
  app/                   ← shared Tauri glue: AppState, shared commands, shared actions
  desktop/               ← #[cfg(desktop)]: window, tray, runtime, idle, sound, updater, studio, autostart, recon sidecar provider
  mobile/                ← #[cfg(mobile)] (later): reminder planner → notification schedule, lifecycle (resume/pause)

src/
  shared/ (or keep current folders)   lib, charms, bottle3d, components/dashboard tab bodies, studio panels, scanner logic
  desktop/               island, Dashboard frame, DevBar, main.tsx for the island window, studio window entry
  mobile/   (later)      app shell (tab bar), mobile Studio layout, entry point
src-tauri/gen/           created by `tauri android init` / `tauri ios init` (later; committed)
```

Impact: purely structural. Each step is a set of file moves with no logic change, checked by the existing tests.

---

## 6. Database and storage portability

| Recommendation | Reasoning | Impact |
|---|---|---|
| **Keep rusqlite (bundled) in Rust. Don't adopt tauri-plugin-sql** | The SQL plugin moves queries into JavaScript, which breaks "Rust owns the truth" and the tested `Core`. Bundled SQLite has no system dependency on any platform | None now |
| Keep the single DB at `<app data>/minums.db` with WAL (already on) | `app_data_dir()` is the sandbox data folder on every platform | None |
| Keep storing **relative** model and scan paths (already the case) | It makes the data folder relocatable: backups, a future App Group move, or export | None |
| Keep schema migrations in `PRAGMA user_version` (v5) | The same migration code runs everywhere | None |
| Mobile: exclude `models/` and `scans/` from OS backup | GLBs and photo sets are large and re-creatable. The DB is small and valuable | Mobile only, later |
| iOS widgets (later): if needed, publish a small `widget.json` summary into an App Group container, written by Rust after each change, rather than moving the DB | Sharing a live SQLite file across processes needs care with locking. A one-way summary file is simpler and safer | Later |
| Export/import (later, all platforms): one `.minums` zip with DB + models | It gives laptop ↔ phone migration without a server, and works offline | Later; useful on desktop too |

---

## 7. Required Tauri plugins and native integrations

| Need | Desktop (today) | iOS / Android | Status |
|---|---|---|---|
| Notifications (immediate) | tauri-plugin-notification | Same plugin | Supported on all *(docs)* |
| Scheduled reminders | Rust heartbeat | Same plugin, `Schedule::At` | Mobile-only implementation *(src)* |
| Reminder actions (Drank / Snooze) | Island buttons | Plugin Actions API, plus handling the action in Rust | Mobile-only API *(docs)*; event wiring needs a spike |
| Notification permission | macOS prompts on first post | Plugin `requestPermission` | Supported *(docs)* |
| Autostart | tauri-plugin-autostart | Not applicable | Desktop-only *(src)* |
| Single instance | tauri-plugin-single-instance | Not applicable | Desktop-only *(src)* |
| Updates | tauri-plugin-updater | App Store / Play Store | Desktop-only |
| Tray / menu | `tray-icon` feature | Not applicable | Desktop-only *(src)* |
| Camera | WebView `getUserMedia` | `getUserMedia` (spike) or `<input capture>` | No official camera plugin *(docs)* |
| Haptics on logging a drink | — | tauri-plugin-haptics (optional) | Mobile plugin *(docs)* |
| Open the app's settings page | `open` / `explorer` | Small native call | Write when needed |
| Widgets / Live Activities | — | Native Swift WidgetKit extension; Kotlin App Widget | No Tauri plugin; native work |
| Deep links (widget or notification → screen) | — | tauri-plugin-deep-link | Has platform notes *(docs)*; read them when implementing |

No new dependencies are needed for the "do now" work.

---

## 8. Step-by-step migration roadmap

Each phase ends with desktop CI green (macOS + Windows) and `npm run check`.

| Phase | Work | Exit criteria |
|---|---|---|
| **M0 — Boundaries (done)** | §9 items | Desktop identical. `cargo check --target aarch64-apple-ios` passes for the Rust crate (verified locally and wired into CI) |
| **M1 — Toolchains and empty shells (built; device smoke test pending)** | `rustup target add` for iOS and Android. `tauri ios init`, `tauri android init`. `mobile/mod.rs` opens `"main"` webview + `capabilities/mobile.json`. `App.tsx` renders `<MobileShell />` full-screen with the real backend. Both iOS Simulator `.app` and Android `aarch64` `.apk` build cleanly | Launch on iOS Simulator and Android Emulator, log a drink, and confirm SQLite persistence across restarts |
| **M2 — Reminders on mobile** | Pure `scheduler::upcoming(state, settings, from, horizon) -> Vec<DateTime>` with tests (quiet hours, active days, DST, midnight windows). Mobile planner: cancel pending, schedule the next window on change and on resume. Permission prompt. Notification channel on Android | Reminders arrive with the app killed (device test). Quiet hours respected. Snooze and drink re-plan correctly |
| **M3 — Mobile UI shell** | Tab bar app (Today, History, Awards, Studio, Settings). Safe-area insets. Platform-aware Settings via `capabilities` | Usable one-handed on small phones. No desktop-only controls visible |
| **M4 — Bottles, Studio and charms** | Studio as a route. Touch gestures for orbit/zoom and charm placement (charm drag already uses pointer events; verify on touch). Background pause of the 3D scene. Performance pass on a mid-range Android phone | 60 fps idle-to-swing on a reference device. No GPU memory growth across sessions |
| **M5 — Camera / scanner** | Spike `getUserMedia` on both platforms. Fall back to `<input capture>` if needed. Photo sets reuse `scan.rs` | Can capture a photo set on both platforms |
| **M6 — Glanceable surfaces (optional)** | iOS widget and/or Live Activity. Android App Widget. Notification actions | Progress visible without opening the app |
| **M7 — Distribution** | Bundle IDs, signing, store listings, privacy manifests and labels. CI jobs for mobile builds | TestFlight and Play internal testing builds |
| **Later** | iOS Object Capture provider (spike). Export/import bundle | — |

---

## 9. Changes worth implementing now (M0)

All of these are mechanical, behaviour-neutral on desktop, and remove the compile-time blockers. Together they are about a day of work and one PR.

1. **Gate desktop-only plugins and modules behind `#[cfg(desktop)]`.**
   - Move `tauri-plugin-autostart`, `-single-instance` and `-updater` to `[target.'cfg(not(any(target_os = "android", target_os = "ios")))'.dependencies]`, as the official docs show.
   - Make the `tray-icon` feature desktop-only.
   - In `lib.rs`, register those plugins, the tray, the island window, the hit tester, the position saver and the heartbeat in a `#[cfg(desktop)]` block.

   *Why:* this is the single blocker to compiling for mobile at all. *Impact on desktop:* none, because the `cfg` is always true there.
2. **Group the Rust modules into `core/`, `app/` and `desktop/` folders** (moves only, plus `pub(crate)` paths). *Why:* makes the platform boundary visible and enforced by `cfg` at the folder level, so new code lands in the right place. *Impact:* import paths change; behaviour doesn't. Tests unchanged.
3. **Split `commands.rs` and `actions.rs` into shared and desktop halves**, and register desktop commands only on desktop. *Why:* the IPC surface per platform becomes explicit. *Impact:* none on desktop.
4. **Add `capabilities` to the snapshot or backend** (`island`, `tray`, `autostart`, `updater`, `reconstruction`, `idleDetection`, `chime`). Settings hides unsupported rows. *Why:* removes dead toggles on mobile, and on desktop it's already useful (for example the reconstruction availability check). *Impact on desktop:* every capability is `true` (reconstruction keeps its runtime check), so the UI is identical.
5. **Add a CI check:** `cargo check --target aarch64-apple-ios` on the macOS runner (the iOS SDK ships with Xcode on GitHub's macOS images). *Why:* stops desktop-only code leaking into the shared core again. *Impact:* about 1 minute of CI. Android `cargo check` needs the NDK in CI, so it waits until M1.
6. **Document the platform rule** in `ARCHITECTURE.md`: shared code may not call desktop-gated APIs, and platform code goes in `desktop/` or `mobile/`.

Explicitly **not** done now: frontend folder moves. The island and dashboard are tightly coupled today, so splitting them is best done together with building the mobile shell in M3, when the right seams are visible.

## 10. Changes to postpone until mobile development

| Change | Why wait |
|---|---|
| `tauri ios init` / `tauri android init` and committing `gen/` | Adds generated native projects and toolchain requirements for every contributor before there's a mobile app to run |
| Extracting a `minums-core` workspace crate | No second consumer yet (see §5) |
| `scheduler::upcoming` and the notification planner | Unused on desktop; would be dead code. Design it alongside device testing in M2 |
| Mobile app shell, navigation and touch layouts | Needs real devices to get right |
| Frontend `desktop/` vs `shared/` folder split | Best done when the mobile shell defines the seams (M3) |
| Camera plugin or approach | Depends on the M5 spike results |
| iOS Object Capture provider | Large, device-specific, unverified requirements |
| Widgets / Live Activities / Android widgets | Native extension targets; product decision |
| Haptics, deep links | Only meaningful with a mobile UI |
| Export/import and sync | Product decision; no backend needed now |
| Store distribution, signing, privacy manifests | Only when shipping |
