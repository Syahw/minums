# Contributing to Minums

Thanks for helping make hydration a little more delightful! 💧

## Getting started

1. Follow the setup in the [README](README.md#development).
2. Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). In particular, the **locking rule** and the **window choreography** sections prevent the two classes of bugs that are easiest to introduce: deadlocks and island flicker.
3. For UI work, `npm run dev` gives you the island in a browser with a dev bar. Then confirm in the real app with `npm run app:dev`.

## Before opening a PR

```sh
npm run check                                            # typecheck + tests (TS & Rust)
npm run lint:rust                                        # clippy -D warnings
cargo fmt --manifest-path src-tauri/Cargo.toml           # format Rust
```

- Keep components small and focused. Prefer a new file to a 400-line component.
- Business logic belongs in Rust (`hydration.rs`, `scheduler.rs`, `core.rs`), with tests.
- Test on both macOS and Windows if you touch `window.rs`, `tray.rs` or `idle.rs`. If you can only test one, say so in the PR.
- Animations should feel good on day 30, not just day 1: short, springy, and quiet when idle.
- No telemetry, no accounts, and no network calls other than the update check (which users can turn off). Minums is offline-first by design.

## Reporting bugs

Please include your OS and version, display setup (number of monitors and scaling) and steps to reproduce.
For placement bugs, run with `MINUMS_DEBUG_GEOMETRY=1` and attach the `[minums] frame …` lines.

## Code of conduct

Be kind. Assume good intent. Help newcomers.
