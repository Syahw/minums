# Minums Charms: implementation plan

Virtual 3D keychain charms that hang from your bottle, unlocked by hydrating.

## 1. What exists (audit)

| Area | What's there | Consequence for charms |
|---|---|---|
| 3D | Plain **three.js** (no React Three Fiber). `BottleScene` (`src/bottle3d/scene.ts`) renders on demand, stops when idle and disposes fully. Bottles are normalised: base at y = 0, height 1, axis +Y, with an exterior **profile** (`outline`). The camera orbits; the bottle never moves. | Charms are built into `BottleScene`. No second engine and no R3F dependency. Attachment points come from the profile, so they work for samples, imports and scans alike. "Turning the bottle" is the camera's azimuth change, which drives the swing. |
| Windows | The island (tiny, always loaded) and **Bottle Studio** (its own window, three.js lazy-loaded). | Customisation lives in Bottle Studio. The island never loads charm code. The dashboard bottle shows equipped charms (same scene). |
| Storage | SQLite via rusqlite, migrations at **v3**. `bottles` table (sample, scan or import) with a measured `profile` JSON. kv table. | Migration **v4** adds designs and equipped charms; **v5** adds earned charms. |
| Achievements | 10, computed in Rust from real drinks when one is logged (`hydration::qualifying_achievements`), stored once (`INSERT OR IGNORE`). Streak tiers at 3, 7 and 14 days. | Charm rewards hang off achievements in Rust, in the same transaction-free unlock step. A new 30-day achievement unlocks Teddy. |
| UI | Tailwind 4 + CSS variables (`--aqua`, `--surface*`, `--text*`), `panel`/`chip`/`ghost` classes, motion springs, Zustand-style stores, an in-browser mock backend for previews. | Reuse all of it. No new UI library. |

## 2. Decisions

- **Charm art is procedural three.js geometry.** No finished 3D assets exist, and the brief allows procedural models. Each charm is real modelled geometry (lathe surfaces, extruded and bevelled shapes, merged forms, instanced details) with a face, keyring hardware and a defined hook origin. It isn't primitives stuck together. The catalog also accepts GLB charms (`model: { kind: "glb", path }`) so artist-made assets can drop in later without code changes.
- **The catalog lives in code, not the database.** Names, categories, rarity and unlock rules ship with the app and change with it. The database stores only what's per-user: unlocks, designs and placements. This adapts the brief's `charms` table to avoid a second copy of static data that would drift.
- **Attachment points are derived from the bottle's profile**, plus explicit ones from the model (Summit's carry loop) and user-defined points. There are no per-bottle hardcoded positions.
- **Placements are stored in bottle space** (normalised), as a hook position snapped to an anchor, plus twist, tilt and scale. On load they re-snap to the bottle's current anchors, so a rebuilt scan keeps its charms.
- **Hanging is a damped two-axis pendulum per charm**, stepped at a fixed 240 Hz inside each frame, so it behaves the same at any frame rate. No physics engine. A clearance constraint keeps the charm outside the bottle's profile. Motion sleeps when settled, so the render loop stops (0% CPU idle). Reduced motion means a static hang.

## 3. Phases

1. **Foundation**: catalog, five charms, anchors, pendulum, CharmManager in `BottleScene`, rendered on the sample bottles.
2. **Customisation**: a Customise mode in Bottle Studio with the collection (categories, rarity, locked states, 3D thumbnails), preview, drag onto the bottle with snapping, twist, tilt and size, remove and replace, and user-defined anchors for scans.
3. **Animation**: equip bounce, swing from turning, settling, secondary motion (Moonlight's star), and performance passes.
4. **Persistence**: migration v4, designs (save, rename, duplicate, delete, switch), restore after restart, dashboard shows the active design.
5. **Unlocks**: achievement → charm rewards, a new 30-day achievement, backfill from achievements already earned, unlock toast and animation, requirement text on locked charms.
6. **QA**: tests, regression checks, memory and CPU measurements, docs, and a hands-on review in the real app.

## 4. Starter charms

| Charm | Category | Rarity | Unlock |
|---|---|---|---|
| Droplet | Minums Originals | Common | First daily goal (`hydration_hero`) |
| Berry | Food | Common | 3-day streak (`consistency`) |
| Cloudy | Nature | Rare | 7-day streak (`water_warrior`) |
| Moonlight | Fantasy | Epic | 14-day streak (`fortnight`) |
| Teddy | Animals | Legendary | 30-day streak (new `monthly`) |

## 5. Phase 1 status (foundation): done

- `src/charms/catalog.ts` holds the five charms and the categories. `src/charms/art/*` holds the procedural models; all share `kit.ts` (materials, face, keyring hardware).
- `src/charms/anchors.ts` derives anchors from any profile:
  - **Neck**: the first narrowing above the body. The cord rests at its bottom, on the shoulder, below the cap. A straight tumbler has none.
  - **Body strap**: the top of the full-width body, never on a sloping shoulder.
  - **Lid rim**: the cap's widest edge above the neck.
  - **Carry loop**: from the model, when it has one.
  - **User points**: for scans.
- Charms on a point above the lid (the carry loop) don't lie on the cap. A short cord runs from the loop over the lid's edge, and the charm hangs from there.
- `src/charms/manager.ts` (`CharmManager`) owns the charms in a `BottleScene`:
  - Diffs placements.
  - Re-snaps them when the bottle changes.
  - Draws a satin cord round each ring anchor in use.
  - Computes a clearance tilt (using the charm's front-to-back depth) so charms rest against the bottle rather than inside it.
- `src/charms/library.ts` builds each charm once, caches it, and hands out clones that share geometry and materials. Disposal frees them.
- Swinging comes from turning the view (the bottle's apparent spin): the charms lag behind and settle in about 5 s. Then the loop sleeps and the scene stops rendering.
- Tests: `anchors.test.ts` and `pendulum.test.ts` cover anchors on every sample, a neckless tumbler, snapping, clearance, settling and sleep, wall and side limits, and frame-rate independence.
- Checked by rendering on Trail, Summit and a reconstructed scan. All charm code ships only in the lazy `BottleViewer` chunk; the island's `main` chunk is unchanged.

## 6. Phase 2 status (customisation): done

- **Charms mode in Bottle Studio.** The header's **Charms** button opens it and **Done** leaves it. The bottle list stays, so you can switch bottles while customising. The right panel becomes `src/studio/charms/CharmPanel.tsx`.
- **Collection.**
  - Category tabs.
  - Cards with a 3D thumbnail, name, rarity, and status: try it on, previewing, on bottle, or locked with its requirement.
  - Locked charms stay visible but can't be picked.
  - Thumbnails are rendered once each by `src/charms/thumbnails.ts`, using an offscreen renderer that is released when idle.
- **Preview, then equip.** Click a card to try the charm on (it appears on the bottle but isn't part of the design). Click again, or press **Equip**, to put it on. New charms land facing the camera, spaced about a charm's width apart round a ring.
- **Drag and drop.**
  - Drag a card onto the bottle: every anchor glows faintly, and the one it will snap to glows brightly.
  - Drag a charm already on the bottle to move it. It walks round rings and jumps between anchors, and orbiting is paused while you hold it.
  - Charms dropped on a taken spot slide to the nearest free one.
  - Code: `src/charms/editor.ts` (scene side) and `src/studio/charms/drag.ts` (card side). The snapping maths is in `src/charms/snapping.ts` and unit-tested.
- **Inspector** for the selected charm (shown with a soft halo on the bottle):
  - Where it hangs from.
  - Its angle round the bottle.
  - Twist, tilt and size (60–160%).
  - Swing: still, calm, normal or lively.
  - Replace (keeps its spot and size) and Remove.
  - Keys: Delete removes, Esc backs out, ⌘/Ctrl-S saves.
- **Your hook points.** **Add point**, then click the bottle; up to 4 per bottle. They become anchors like the built-in ones. Removing a point moves its charms to free spots.
- **Equip animation.** A springy pop plus a swing kick. Skipped with reduced motion.
- **Save and Reset.**
  - Each bottle has a saved design and a working draft. Reset goes back to the saved design.
  - Unsaved drafts are kept per bottle when you switch bottles or leave the mode.
  - View mode shows the saved design.
  - (Phase 4 replaced the in-memory saved designs with the database.)
- **Unlocks** already follow the user's real achievements (`syncUnlocks`). Phase 5 adds the unlock moment, notifications and the 30-day achievement.
- Tests: `design.test.ts` and `store.test.ts` cover preview, equip, no duplicates, locked charms refused, replace, overlap avoidance, save/reset/dirty, per-bottle drafts, and hook points.

## 7. Phase 4 status (persistence): done

- **Database (migration v4).**
  - `bottle_designs`: named designs per bottle, at most one `active` (a partial unique index), plus the user's hook points as JSON.
  - `bottle_equipped_charms`: one row per charm (anchor, position, rotation, size, swing, order).
  - Both cascade when a bottle is deleted. The brief's `charms` table stays in code (the catalog), and `user_charms` comes with the unlocks in Phase 5.
- **Rust.**
  - `db.rs`: design CRUD, each change in one transaction.
  - `core.rs`: input is sanitised (ids, finite numbers, sizes 60–160%, at most 6 charms and 4 points), and names are tidied and kept unique ("Design 2", "… copy", "… 2").
  - Six IPC commands: `charm_designs`, `charm_design_save`, `charm_design_rename`, `charm_design_duplicate`, `charm_design_delete`, `charm_design_activate`.
  - Every bottle in the snapshot carries the design it wears (`charms`), so other windows update on any change.
- **Rules.**
  - **Save** writes into the design being edited, or creates "Design N" the first time.
  - **Save as new** keeps the look as another design, which the bottle then wears; the original stays as it was saved.
  - Switching designs makes the bottle wear the chosen one. Unsaved changes are kept per design.
  - A duplicate isn't worn.
  - Deleting the worn design wears the most recently changed other one.
- **Bottles that aren't saved** (built-in samples, unsaved imports) keep designs in memory with the same rules (`src/charms/designBook.ts`), and the panel says so. Keeping the bottle carries its charms into the database.
- **Studio.**
  - A **Designs** list at the top of the panel: wear, rename (pencil or double-click), duplicate, delete (with confirmation), and **New**.
  - The footer has Save, Save as new and Reset.
  - The store reaches storage only through `DesignRepo` (`src/studio/charms/repo.ts`).
- **Dashboard:** the bottle in use shows the charms it wears.
- **Browser preview:** the mock backend follows the same rules, using `designBook.ts`.
- **Tests.**
  - Rust: designs round trip, one worn per bottle, switching, ownership, cascade, sanitising, naming.
  - TS: `designBook.test.ts`, plus store tests for save, save as new, restore after reopening, switching with drafts, rename, duplicate and delete.

## 8. Phase 3 status (animation and performance): done

Already in from Phases 1–2: swing from turning the view, damped settling, sleep when still, Moonlight's star trailing its moon, the equip pop, reduced motion.

- **Taking a charm off** (Remove, Delete, Replace, cancelling a preview, switching designs):
  - It lifts slightly, shrinks away over 0.3 s with a little flick, then is freed.
  - It can't be clicked while leaving.
  - Its cord stays until it's gone.
- **Moving a charm with a control** (the "Around the bottle" slider, a different anchor, sliding off a taken spot after a drop):
  - It glides round the bottle (radius, angle and height are interpolated, so it never cuts through the bottle) in 0.2–0.5 s.
  - It swings, lagging behind the way it went.
  - Dragging a charm still follows the pointer directly.
- **Reduced motion:** charms appear, disappear and move instantly.
- **Builds are spread out:** each procedural charm is built in its own task (a queue shared by viewers and thumbnails), so loading several at once doesn't stall a frame.
- **Measured** (browser preview, dev build, Summit sample, 4 charms):

| | Result |
|---|---|
| Idle (settled) | 0 frames rendered; the loop is asleep |
| Swinging | ~60 fps, 1.3–1.5 ms CPU per frame (worst 3 ms), 72 draw calls, 65k triangles |
| Settling | asleep again within ~6 s |
| GPU memory | 8 geometries bare → 66 with 4 charms; remove all → 64 (cached shapes, freed with the viewer); re-add → 66 (no growth) |
| Building charms | 3–18 ms each; loading all five at once: longest frame gap ~35–56 ms with the queue, ~85–93 ms without |
| Island bundle | unchanged; charm code stays in the lazy viewer chunk |

- Not measured yet: the real app's process CPU and memory, and Windows. Both are in Phase 6.

## 9. Phase 5 status (unlocks): done

- **New achievement:** "Full Moon Month" (`monthly`) for reaching your goal 30 days in a row. It has a star medal and earns Teddy.
- **Rewards:**
  - `src-tauri/src/charms.rs` lists which achievement earns which charm.
  - `src/charms/rewards.test.ts` fails if that table, the catalog or the achievement lists drift apart.
- **Granting (Rust, `core.rs`):**
  - When a drink earns achievements, their charms are granted once each (`user_charms`, migration v5), and `LoggedPayload.charms` lists them.
  - At startup, achievements earned before charms existed are granted too, dated when the achievement was earned, so existing users don't lose credit.
  - Nothing is granted for launching: no achievement, no charm.
- **Enforced:** saving a design drops any charm you haven't earned, both natively and in the browser mock. The UI already prevents it.
- **Snapshot:** `charms` lists earned charms with `seen`. The Studio follows it (`syncUnlocks`); unseen ones are "New".
- **Unlock moments:**
  - **Island:** after the drink's other celebrations, a "Charm unlocked" step shows the charm swinging in on its keyring with a burst, and an **Open** button for Bottle Studio. The island uses static pictures (`public/charms/*.png`, about 17 KB each), so it never loads three.js.
  - **Bottle Studio, if open:** a reveal card at the top of the panel (the charm swings in, with a burst and **Try it on**) and a notice.
  - **Collection:** earned charms not yet seen get a **New** badge, a glow and a banner. Leaving charms mode marks them seen (`charms_mark_seen`).
  - **Awards tab:** each achievement with a reward shows its charm.
  - Reduced motion is respected everywhere: the island and Studio run inside `MotionConfig reducedMotion="user"`.
- **Static charm pictures:** these are the Studio's own 3D thumbnails, saved once. If a charm's artwork changes, render `charmThumbnail(def)` from `src/charms/thumbnails.ts` in the browser preview and save the PNG over `public/charms/<id>.png`.
- **Tests:**
  - Rust: the 30-day rule, the reward table, grant once, the first goal giving Droplet, 3/7/14/30-day streaks giving Berry, Cloudy, Moonlight and Teddy, backfill dated when earned, nothing at launch, and locked charms not saved.
  - TS: the rewards agreement test, and store tests for new and celebrate.

## 10. Phase 6 status (QA): done, except a hands-on pass in the real window

**Automated** (`npm run check`, `npm run lint:rust`, `npm run build`):
- TypeScript: 86 tests.
- Rust: 60 tests (1 ignored, as before).
- Clippy with `-D warnings`, rustfmt and the production build are all clean.

**Real app** (the running `tauri dev` build, on the user's own data):
- Migrations v4 and v5 ran on the existing database. `PRAGMA integrity_check` returns ok and there are no foreign-key violations.
- The user's existing bottles and achievements are intact. Droplet was backfilled from an earlier Hydration Hero, dated when it was earned.
- Idle, with only the island open, over 60 s (debug build): the app process used 2.2% CPU and the web view 1.7%, with 33 MB resident.
  - The app process's share is the island's pointer tracking from the uncommitted island click-through fix (up to ~8 main-thread round trips a second while the pointer is away), not charms. See "Next steps".
- Not done: clicking through the real windows. This environment has no Screen Recording or Accessibility permission, so the real UI couldn't be seen or driven. Every UI flow was checked in the browser preview, which runs the same React and three.js code against the mock backend.

**Regression sweep** (browser preview), with no console errors or warnings:
- Island drink flow: bottle versus other, detach, refill, contents.
- Reminder, summary (it waits for an open reminder, as designed) and compact modes.
- Dashboard Today, Awards and Settings tabs.
- Studio: all three samples, bottle switching, and opening the scanner (the viewer is released while scanning).
- Charms mode toggled 4 times: GPU memory unchanged (6 geometries, 3 textures).

**Fixed in QA:** charms are hidden until the bottle's shape is known, so a charm can't flash at the bottle's base while a model loads.

## 11. Adding a charm

1. **Model.** Either:
   - **Procedural:** add `src/charms/art/<id>.ts` returning a `CharmArt` (build with `kit.ts`: materials, face, keyring hardware; hook at the origin, hanging along −Y, facing +Z, in cm) and register it in `art/index.ts`.
   - **Artist-made:** put a GLB in `public/charms/` with the same conventions, and use `model: { kind: "glb", path: "/charms/<id>.glb" }`. No code changes.
2. **Catalog.** Add a `CharmDef` to `src/charms/catalog.ts`: id, name, description, category, rarity, accent, and `unlock` (an achievement id plus its requirement text).
3. **Reward.** Add `("<id>", "<achievement>")` to `CHARM_REWARDS` in `src-tauri/src/charms.rs`. `rewards.test.ts` fails until the catalog and this table agree. A new achievement also goes in `hydration.rs` (`ACHIEVEMENTS` and `qualifying_achievements`), `src/lib/achievements.ts` and the mock's rules.
4. **Picture.** Render the island and Awards picture: run `charmThumbnail(def)` (`src/charms/thumbnails.ts`) in the browser preview and save it as `public/charms/<id>.png`.
5. **Check.** Run `npm run check`. Users who already hold the achievement get the charm at their next launch, marked New.

Anchors, snapping, swing, clearance, thumbnails, saving and unlocking need no per-charm code.

## 12. Known limitations

- **Windows:** not built or run. The new code is platform-neutral (Rust and SQL, React, WebGL through WebView2), but per the project rule nothing is claimed until it's tested there.
- **Real-window UI:** not driven by hand here (see Phase 6).
- **New badges:** closing the Studio window directly, rather than pressing Done, leaves them until next time.
- **Charm pictures:** `public/charms/*.png` are saved renders and must be re-rendered if the artwork changes.
- **Catalog:** the five charms are procedural models. The Seasonal category is empty until new charms ship.
- **Charm builds:** one charm still takes up to ~18 ms to build in the dev build (less in release), so the first open of a bottle with charms can drop a frame.

## 13. Next steps

- A hands-on pass in the real app on macOS, then build and run on Windows.
- Cut the island hit-tester's idle cost: cache the window position and scale (update them on move and scale events) and poll less often while the pointer is far away. This belongs to the uncommitted island fix, not charms.
- More charms (Seasonal) and artist GLBs.
- Optionally, use the static pictures for Studio cards as well, so the collection doesn't need an offscreen WebGL context.
