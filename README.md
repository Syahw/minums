<div align="center">

<img src="public/minums.png" width="96" alt="Minums icon" />

# Minums

**A little reminder to stay hydrated.**

A Dynamic Island–style hydration companion for macOS and Windows.
It lives quietly at the top of your screen, nudges you to drink and grows into a full dashboard when you want one.

<img src="docs/screenshots/compact.png" width="340" alt="Compact island" />

</div>

---

## Why Minums?

Most water reminders are notification spam. Minums is a small, living desktop companion instead:

- **One click to log.** The **+** on the island logs your usual glass. No window to open.
- **Reminders that read the room.** It never fires outside your hours or during quiet time. It waits while you're away from the keyboard and doesn't ambush you the moment you wake your Mac.
- **Never steals focus.** Reminders expand the island without taking the keyboard from whatever you're typing.
- **Offline and private.** No account, no cloud. Everything is in a local SQLite file. The only network request is an optional, anonymous check for a newer version (you can turn it off).

## Features

| | |
|---|---|
| <img src="docs/screenshots/reminder.png" width="380" alt="Reminder" /> | **Reminder state.** The island expands with a friendly, rotating nudge: morning, welcome-back, deep-focus and almost-there variants. It shows your progress, a suggested amount spread evenly across the rest of your day, **+100 / +200 / +300**, **Snooze** and **Already drank**. |
| <img src="docs/screenshots/logged.png" width="380" alt="Logged" /> | **Satisfying confirmation.** The droplet fills, a check pops in, and there's a one-tap **Undo**. Reaching your goal or unlocking an achievement gets a small celebration, then the island tucks itself away. |
| <img src="docs/screenshots/dashboard.png" width="300" alt="Dashboard" /> | **Dashboard.** An interactive glass (it tilts toward your cursor, ripples on click and bubbles when you pour), today's total, remaining amount, a custom amount field, reminder status, an *on-pace* timeline, a 7-day streak row and drink history with per-entry delete. |
| <img src="docs/screenshots/awards.png" width="300" alt="Awards" /> | **Streaks & achievements.** Ten collectible medals: First Sip, Halfway There, Hydration Hero, Early Bird, Steady Flow, Consistency, Water Warrior, Overflow, Fortnight Flow and Ocean. Plus current and longest streaks and lifetime stats. |
| <img src="docs/screenshots/summary.png" width="380" alt="Daily summary" /> | **Daily wrap-up.** When your active hours end you get a short summary of the day. If you missed it, you get a recap of yesterday the next morning. |
| <img src="docs/screenshots/settings-light.png" width="300" alt="Settings (light)" /> | **Thoughtful settings.** Your own goal (2,000 ml is only a default, not medical advice), one-click amount, a configurable day rollover for night owls, interval presets or a custom interval, active hours and days, quiet hours, snooze length, away detection, system notifications, theme (dark, light or auto) and launch at login. |

### Desktop behaviour

- Frameless, transparent, always-on-top island that's visible on every Space and desktop.
- **Drag it anywhere.** Its position is remembered per display. Near the bottom of a screen it expands *upward*.
- If its display is unplugged, the island moves back to your primary screen.
- Menu bar extra on macOS (template icon, no Dock icon) and a system tray icon on Windows. Use them to log a drink, open the dashboard, pause reminders (30 min, 1 h, 2 h, until tomorrow or indefinitely), hide the island, re-centre it, toggle launch at login or quit.
- Sleep/wake aware: no backlog of missed reminders after the lid opens, just a gentle "welcome back" a couple of minutes later.
- Single instance: launching Minums again opens the dashboard of the running copy.

### Your bottle, in 3D

- **Bottle Studio** (the bottle button on the dashboard) is where your bottles live: three sample designs, models you import (`.glb`) and bottles you scan.
- **Charms**: collectible 3D keychain charms earned by hydrating (first goal, 3-, 7-, 14- and 30-day streaks). In Bottle Studio's **Charms** mode, drag them onto your bottle, adjust and save looks as named designs; the dashboard bottle wears the active one. See [docs/CHARMS_PLAN.md](docs/CHARMS_PLAN.md).
- **Scan a bottle.** A guided capture walks you round the bottle (or the bottle round on a turntable) and checks each photo for blur, light and overlap. Minums then builds the model on your Mac with Apple's Object Capture. Nothing is uploaded. This needs macOS 13 or later on a Mac that supports Object Capture; elsewhere you can still import a `.glb`. A textured, matte bottle works best: shiny steel and clear plastic are hard for photogrammetry.
- **Track what's in it.** Pick the bottle you're using. Drinks you log come out of it, *Refill* tops it up, and the dashboard shows it in 3D with the water at its real level. Not every drink comes from your bottle: switch to *Other* when logging, or mark a drink *Not from bottle* afterwards. Your daily intake counts either way.
- Settings → *3D bottle* switches the dashboard to a flat drawing.

See [docs/3D_SCAN_PLAN.md](docs/3D_SCAN_PLAN.md) for the design, measurements and what has and hasn't been verified.

## Install

> Pre-built installers are produced by the [Release workflow](.github/workflows/release.yml) when a `v*` tag is pushed.

**macOS** (11 Big Sur or later, Apple Silicon and Intel): download the `.dmg`, then drag **Minums** to Applications.
Builds aren't notarized unless you configure signing, so on first launch **right-click → Open**, or run:

```sh
xattr -dr com.apple.quarantine /Applications/Minums.app
```

**Windows** (10 and 11): run the `-setup.exe` (per-user, no admin rights needed) or the `.msi`.
The WebView2 runtime is installed automatically if it's missing. SmartScreen may warn about an unsigned app; choose **More info → Run anyway**.

## Updates

Minums updates itself. A few seconds after launch, and every six hours after that, it asks GitHub Releases whether a newer version exists. If one does, the dashboard shows **"Minums 0.2.0 is available"** and the menu bar / tray gets **Install Update and Restart**. One click downloads, verifies the signature, installs and relaunches. Your data stays put; database migrations run on first launch of the new version.

- **Settings → General → Updates** has **Check now** and a switch to turn automatic checks off.
- Updates are signed. Only a release signed with the maintainer's private key is accepted, even if the download is tampered with.
- Nothing is sent but the request itself (no identifiers, no analytics).

### Publishing a release (maintainers)

One-time setup:

```sh
npx tauri signer generate -w ~/.tauri/minums-updater.key   # prints a public key
```

1. Put the public key in `src-tauri/tauri.conf.json` → `plugins.updater.pubkey`.
2. In the same file, point `plugins.updater.endpoints` at your own repo (it is already set to `Syahw/minums`; change it if you fork).
3. Add repo secrets `TAURI_SIGNING_PRIVATE_KEY` (the *contents* of the key file) and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` (empty if none).
4. Keep a backup of the private key. If you lose it, existing installs can't be updated.

For every release: bump `version` in `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` and `package.json`, then push a tag (`git tag v0.2.0 && git push --tags`). The [Release workflow](.github/workflows/release.yml) builds signed installers and a `latest.json`, and attaches them to a **draft** release. **Publish the draft**. The updater reads `releases/latest`, which ignores drafts.

Local builds don't need the key. Signed updater artifacts are switched on only by `src-tauri/tauri.release.conf.json`, which CI passes with `--config`.

## Development

### Prerequisites

| Tool | Version | Notes |
|---|---|---|
| [Node.js](https://nodejs.org) | 20+ | npm is used for scripts |
| [Rust](https://rustup.rs) | stable (1.85+) | `rustup component add clippy rustfmt` |
| macOS | Xcode Command Line Tools | `xcode-select --install` |
| Windows | [Visual Studio C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) + WebView2 | WebView2 ships with Windows 11 |

See the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for details.

### Run it

```sh
git clone https://github.com/Syahw/minums.git
cd minums
npm install

npm run app:dev      # the real desktop app, with hot reload
npm run dev          # UI only, in the browser, backed by an in-memory mock
```

`npm run dev` is the fastest way to work on visuals. It shows the island over a fake wallpaper with a **dev bar** to trigger a reminder, a summary or the dashboard, seed a week of data and flip themes. The same helpers are on `window.minums` in the console.

### Test

```sh
npm run check        # TypeScript typecheck + frontend tests + Rust tests
npm run lint:rust    # clippy, warnings as errors
```

To run a real Object Capture reconstruction (macOS, about a minute), point the ignored smoke test at a folder of photos:

```sh
MINUMS_RECON_PHOTOS=~/Pictures/bottle cargo test --manifest-path src-tauri/Cargo.toml object_capture_smoke -- --ignored
```

The reminder scheduler, streak logic, achievements and persistence are covered by Rust unit tests that use an in-memory database. They include quiet hours, windows that cross midnight, inactive weekdays, away detection, snooze and pause expiry, sleep/wake with no backlog, and day rollover.

### Build

```sh
npm run app:build                                   # installers for the current OS
npm run tauri build -- --target universal-apple-darwin   # macOS universal binary
```

Output lands in `src-tauri/target/release/bundle/` (`.app` and `.dmg` on macOS, `.msi` and `-setup.exe` on Windows).
You can't build Windows installers on macOS or the reverse, so use the GitHub Actions workflows for cross-platform releases.

To regenerate icons after editing `scripts/render-icons.mjs`, run `npm run icons`.

## Architecture

```
┌──────────────────────── React UI (src/) ─────────────────────────┐
│  Island (morphing shell) → Compact · Quick · Reminder · Logged · │
│  Summary · Dashboard (Today / Awards / Settings)                 │
│  store.ts — snapshot + presentation state                        │
└───────────────▲──────────────────────────────┬───────────────────┘
       events   │ minums://snapshot|logged|…   │ invoke("log_drink"…)
┌───────────────┴──────── Rust (src-tauri/) ───▼───────────────────┐
│ commands · actions · tray · window (geometry) · runtime (5 s)    │
│ ───────────── core.rs (no Tauri) ─────────────                   │
│ scheduler.rs (pure) · hydration.rs (pure) · messages · db.rs     │
│                       SQLite (WAL) in the app data dir           │
└──────────────────────────────────────────────────────────────────┘
```

Rust is the single source of truth. The UI renders snapshots and sends intents.
For the reasoning behind that, the island window and click-through, focus handling and the threading model, see **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

## Platform notes

| | macOS | Windows |
|---|---|---|
| Island window | Transparent `NSWindow`, floating level, all Spaces, `canBecomeKey = NO` until the dashboard opens | Transparent WebView2, `WS_EX_NOACTIVATE` until the dashboard opens |
| Tray | Menu bar template icon; left click opens the menu | Coloured tray icon; left click opens the dashboard, right click opens the menu |
| Away detection | `CGEventSourceSecondsSinceLastEventType` | `GetLastInputInfo` |
| Launch at login | LaunchAgent | `HKCU\…\Run` registry entry |
| Notifications | Notification Center | Toast notifications |
| Bottle scanning | Object Capture via the bundled `minums-reconstruct` helper, macOS 13+. Verified on Apple silicon only | Not available yet; `.glb` import only (not yet tested on Windows) |

Known limitations:

- **Notification actions.** Tauri's desktop notifications can't carry action buttons (Log / Snooze) on both platforms. Minums treats the island as the interactive surface and uses OS notifications as a fallback (always when the island is hidden, optionally otherwise).
- **Sound.** Reminders play a soft chime (macOS "Bottle", or your Windows system sound), toggled in Settings. Notifications themselves are silent so you never hear it twice.
- **Full-screen apps on macOS.** The island floats above normal windows on every Space, but not over another app's native full-screen Space.
- **Notch integration.** The island sits just below the menu bar rather than merging with the MacBook notch. That's on the roadmap.
- **Transparent windows on macOS** use Tauri's `macos-private-api` feature, which is fine for direct distribution but not for the Mac App Store.

## Roadmap

- [ ] Drink types in the UI (tea, coffee and so on) with hydration factors. The data model already stores `drink_type`.
- [ ] fl oz units
- [ ] Global keyboard shortcut to log a glass
- [ ] Notch-aware placement on MacBooks
- [ ] History view beyond 7 days, and CSV export
- [ ] Custom sounds and haptics (Force Touch trackpads)
- [ ] Localisation
- [ ] Linux support (the code compiles; it needs tray, transparency and idle testing)

## Contributing

PRs are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE) © Minums contributors
