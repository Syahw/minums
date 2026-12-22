# Minums 3D Scan: implementation plan

Status: **Phases 1–4 implemented** (viewer and procedural water; guided scanner; reconstruction with Apple Object Capture; bottles saved in SQLite with contents linked to drinks). Phases 5–6 are planned below and not started.

The goal: a user photographs their own bottle, Minums reconstructs it as a textured 3D model, and that bottle becomes their animated hydration companion.

---

## 1. What exists today (repository audit)

| Area | Finding | Consequence for 3D Scan |
|---|---|---|
| Windows | One window, `island`: transparent, frameless, always on top, **non-focusable** except while the dashboard is open. Rust resizes it around a spring animation. | The scanner and the full viewer need a **separate, normal window** (`studio`). A webcam flow, file pickers and a large canvas can't live in a 400×612 popover that collapses on blur. |
| Hydration tracking | Rust owns the truth (`core.rs`, `hydration.rs`, `scheduler.rs`). The UI renders `Snapshot`s and sends intents. Daily intake = sum of `drinks` for the hydration day. The dashboard hero is the SVG `WaterGlass`. | Bottle *contents* are a new, separate quantity owned by Rust. Daily intake stays exactly as it is. |
| Database | `rusqlite` (bundled), WAL, migrations through `PRAGMA user_version` (currently v1): `drinks`, `days`, `achievements`, `kv`. | Bottles are added as migration v2. Models go on disk; the DB stores relative paths only. |
| IPC | `commands.rs`, all `async` (see the locking rule in `lib.rs`). Events go out on `minums://…`. | New `bottles.rs` / `scan.rs` commands follow the same pattern. Binary payloads (photos, GLB) use Tauri 2 raw IPC bodies and `ipc::Response`, so the asset protocol and its file-system scope aren't needed. |
| Capabilities | `capabilities/default.json`: `core:default` and `core:window:allow-start-dragging` for `island` only. CSP: `img-src 'self' data:`, `connect-src ipc:`. | Add the `studio` window to the capability. Add `blob:` to `img-src` (GLB textures and photo previews use object URLs). Phase 2 adds `NSCameraUsageDescription` and the camera entitlement on macOS. |
| Frontend | React 19, Tailwind 4, Motion; a tiny `useSyncExternalStore` store; `Backend` interface with a Tauri bridge and an in-browser mock (`npm run dev`). | The studio is a second Vite entry (`studio.html`) with its own small store, so the island bundle never contains three.js. |
| Performance stance | The idle island is static: continuous animation only runs while something is happening. | The 3D renderer only runs frames while something moves and then stops completely. It is lazy-loaded and fully disposed. |

## 2. Architecture

```
src/bottle3d/            rendering engine (three.js, no React)
  profile.ts             pure math: lathe profiles, volume, fill height, mesh → profile (unit-tested)
  samples.ts             the three sample bottle definitions (data only)
  buildSample.ts         sample definition → three.js object
  materials.ts           shared PBR materials, procedural textures
  water.ts               procedural water volume (ray-traced refraction, fill level)
  waveSim.ts             the water surface: a wave equation with reflecting walls
  bubbles.ts             air bubbles, fizz and droplets
  inside.ts              shader code for things floating in the ray-traced water
  ice.ts                 ice cubes: buoyancy, sliding, knocking together
  pet.ts, petArt.ts      the bottle pet: behaviour, and the fish and axolotl models
  party.ts               the goal celebration: spilling drops and confetti
  atmosphere.ts          bottle moods around the bottle: snow and the streak's halo
  studioLight.ts         the photo studio that lights everything
  ground.ts              contact shadow and the light the water focuses
  loadModel.ts           GLB/glTF 2.0 loading, validation, normalisation, cavity estimate
  scene.ts               BottleScene: renderer, camera, lights, controls, on-demand loop, dispose
src/components/bottle/   React wrappers: BottleViewer (lazy, WebGL), BottleSilhouette (2D fallback)
src/studio/              Bottle Studio window: gallery, viewer, contents, (later) scanner
src-tauri/src/studio.rs  opens and focuses the studio window

Planned:
src/scanner/             capture (webcam, import), quality analysis (blur, exposure, overlap), session state
src-tauri/src/bottles.rs bottle profiles, storage paths, GLB validation (no Tauri dependency, tested)
src-tauri/src/recon/     ReconstructionProvider trait + providers (mock, apple_object_capture, …)
src-tauri/helpers/reconstruct/main.swift   Object Capture sidecar (macOS)
```

The four concerns stay independent:

- **Scanner** produces a *scan session*: a folder of validated JPEGs plus metadata. It knows nothing about reconstruction.
- **Reconstruction** turns a session into a GLB through a `ReconstructionProvider` that is chosen at runtime. Each provider reports whether it's available and why.
- **Bottle management** owns profiles (name, capacity, contents, model path, orientation) in SQLite and model files on disk.
- **Rendering** takes either a sample definition or GLB bytes and draws them. It has no knowledge of where they came from.

## 3. Reconstruction providers (research)

| Provider | Platforms | Requirements | Verdict |
|---|---|---|---|
| **Apple RealityKit Object Capture** (`PhotogrammetrySession`) | macOS 12+ | Apple silicon, or an Intel Mac with a capable GPU. Must be checked at runtime with `PhotogrammetrySession.isSupported`. Outputs USDZ, or OBJ+MTL+textures when given a folder. | **First real provider.** It returns `isSupported == true` on the dev machine (M1, 8 GB, macOS 26). It runs as a small Swift **sidecar** process (`minums-reconstruct`) that writes JSON progress lines, so a crash or out-of-memory kill can't take Minums down. On 8 GB we use `detail: .reduced` (about 25k triangles, 2K textures), `sampleOrdering: .sequential` and object masking. |
| **COLMAP** (+ OpenMVS for meshing and texturing) | macOS, Windows, Linux | COLMAP's dense MVS needs **CUDA**, so it isn't available on Apple silicon. CPU-only SfM is slow. A textured mesh needs a second tool (OpenMVS). | A good **Windows provider** later, through a user-installed binary detected on `PATH`. Not bundled: the binaries are large and licensing has to be reviewed. |
| **AliceVision / Meshroom** | Windows, Linux (macOS builds are unofficial) | NVIDIA **CUDA** GPU for depth maps. Heavy: several GB of RAM and disk. | Same as COLMAP: an optional external provider for Windows users with NVIDIA GPUs. |
| **Cloud** (for example a photogrammetry API) | any | Upload of the user's photos, an API key, and network access | Conflicts with Minums' "offline and private" promise. Possible only as an explicit opt-in provider. Not planned for v1. |

**Windows in v1:** the scanner UI works and photos are saved, but reconstruction shows *"No reconstruction engine is available on this PC"*, with two honest ways out: install COLMAP (once that provider exists) or **import a GLB** made elsewhere (for example with a phone scanning app). We won't claim Windows reconstruction until it has been tested on Windows.

**Mock provider:** used for UI development only (browser preview and debug builds). Its result is the sample geometry, tagged `source: "sample"`, and it is always labelled **"Sample model, not your bottle"** in the UI.

### Material caveat

Shiny stainless steel, clear plastic and glass are the hardest cases for photogrammetry: they have reflections, transparency and no stable texture. The scanner guidance will recommend a matte, textured bottle for a first test (or a removable matte sleeve or masking tape), diffuse light and a textured background.

## 4. Water visualisation

A scanned mesh is an *outer* surface. Its inside isn't known, so water is never derived from the cavity.

1. Each bottle has a lathe **profile** (radius by height). Samples define it directly. For GLBs it is measured from the mesh: vertices are binned by height, and the radius of each bin is a high percentile of their distance from the axis.
2. The **cavity** is that profile, inset by a wall thickness, from the base thickness up to the neck (the first point above the widest section where the radius drops sharply). A later phase lets the user drag a fill line to correct it.
3. The fill level is **volume-correct**: the fraction of liquid is mapped to a height by integrating π·r² over the cavity, so a half-full carafe isn't drawn half-high.
4. Motion: `WaveSim` solves a damped wave equation on a 64×64 disc with reflecting walls. Turning the bottle, swirling, pouring, bubbles and droplets drive it; slosh and ripples emerge from the simulation.
   Rendering: a lathe water body cut per pixel at the simulated surface, plus a disc displaced by the same heights, so the two stay joined. The fragment shader refracts each view ray into the water, traces it to its exit and absorbs light along the way, with no extra render pass.
5. Opaque bottles (steel) are drawn **see-through** while water is shown. There's a toggle to see the solid bottle.

**Bottle contents ≠ daily intake.** Each bottle has `capacityMl` and `currentMl`. Logging a drink while a bottle is active deducts from the bottle (never below 0) and adds to intake as today. Refilling changes only the bottle. Undoing a drink restores what that drink took from the bottle.

**Drinks.** A bottle also has a `drinkType` (water, sparkling, tea, coffee, juice) and `ice` (migration v8). A drink taken from a bottle is logged as what the bottle holds; every type counts the same toward the goal. How each looks is in `src/look/drinks.ts` (its ids mirror `DRINK_TYPES` in `model.rs`).

**Bottle pet.** `Settings.pet` (`none`, `fish`, `axolotl`; default `none`). Its mood follows today's pace and its size the longest streak (`src/lib/pet.ts`), so it never shrinks or dies. It's only shown in 3D. The pet and the fizz draw at about half the frame rate and rest after a minute without interaction; with reduced motion they hold still.

**Hold to pour** (`src/hooks/usePour.ts`): the amount grows while the button is held and is logged on release (30 to 750 ml, never more than the bottle holds). Sliding off, Escape or switching windows cancels. The camera rolls instead of the bottle, and the water simulation gets the matching tilt.

**Goal celebration.** `BottleScene.celebrate()` makes the water well up to the brim and spill, with confetti in the Studio. On the dashboard the confetti falls over the whole panel (`Confetti.tsx`); on the island, rings spread from it (`Ripples.tsx`). None of it plays with reduced motion.

**Bottle moods** (`Settings.moods`, rules in `src/lib/mood.ts`): sunset colours from 17:00 to 22:00, snow in December, a glow from a 7-day streak and a stronger one from 30 days. Snow follows the same rest-after-a-minute rule as the pet.

**Water sounds** (`Settings.waterSounds`, `src/lib/waterSound.ts`): synthesised with Web Audio, no files. The simulation reports slosh, pop, clink and splash events. Only the focused window plays them, after a first click or key press, and the audio device is released when it's quiet.

**Share card** (`src/studio/share/`): the 3D canvas draws at a fixed size and each frame is copied into a 1080×1350 or 1080×1920 card. Saves a PNG or a 6-second MP4/WebM to Pictures/Minums (`save_share`). Intake is never on it.

**Mystery charm:** the weekly `w_mystery` challenge (sip in 4 different hours on 5 days) reveals one of six secret charms. It counts steadiness, never volume.

## 5. Phases

### Phase 1: viewer and sample bottles ✅

- `three@0.182.0` is the only new dependency. React Three Fiber and drei were rejected: a thin wrapper of our own is smaller and gives full control over the on-demand loop and disposal.
- Three samples: **Trail** (clear tinted sport bottle, 750 ml), **Summit** (powder-coated insulated steel, 1,000 ml), **Carafe** (glass with a wooden stopper, 500 ml).
- Rotate, zoom and pan (studio only), turntable auto-rotate, reset view, see-through toggle. Image-based lighting from a procedural photo studio (no HDR assets) that follows the camera, neutral tone mapping (keeps chosen colours true) and a soft contact shadow.
- Water: volume-correct fill, spring transitions, animated surface, slosh, empty and full states, sip and refill.
- GLB preview (a local file, so the loading, validation and error paths are real code now). It is labelled as an imported model, never as a scan.
- 2D fallback: an SVG silhouette drawn from the same profile, used for gallery cards, when WebGL is unavailable and when a model fails to load.
- A new Bottle Studio window: from the dashboard header, from the tray ("Bottle Studio…"), or at `/studio.html` in the browser preview.
- Phase 1 contents are in-memory (persistence is Phase 4).

### Phase 2: guided scanner UI ✅

Built as planned, with the changes noted in *Deviations* below.

- **Entry:** "Scan a bottle" in the Studio header. The scanner replaces the viewer (one GPU consumer at a time). Leaving it by picking a bottle keeps the photos ("Resume scan · N"); "Cancel scan" discards them after a second click.
- **Steps:** Prepare (material, light, background and turntable advice; the three rings), Photograph, Review, Saved.
- **Camera** (`src/scanner/camera.ts`): `getUserMedia` at the best of 4K, 1080p and 720p, a device picker once permission is granted, and mapped failures (denied, no camera, busy, unsupported, no frames within 8 s). The denied state links to the OS camera privacy settings (`open_camera_settings`).
- **Live guidance** (`guidance.ts`), 5 times a second on a 768 px copy of the preview: too dark, too bright, hold still, out of focus, turn the bottle about 30°, looks good. **Auto-capture** (on by default) takes a photo once the view is steady, sharp and turned enough since the last photo in that ring. Space bar or the shutter takes one manually. After 12 photos the plan moves to the next ring.
- **Import** (`ImportPanel`): drag and drop or file picker, JPEG, PNG and HEIC, sorted by file name, identified by their bytes, not their names. Photos are stored **byte-for-byte** (EXIF intact). Imports go into the selected ring.
- **Per-photo checks** (`quality.ts`, pure and unit-tested): blur (Laplacian variance on a 4×4 tile grid, 75th percentile), relative blur against the set's median, exposure (mean, blown-out share), resolution (≥ 1000 px long edge), near-duplicates (share of a 32×24 brightness-normalised signature that changed). Only blurry, dark, too-small or unsaved photos are excluded. Everything else is a hint.
- **Session checks** (`plan.ts`): at least 20 usable photos (30+ recommended, 200 max), ring coverage, mixed photo sizes (mixed cameras), resolution below 1080p.
- **Review:** grid grouped by ring, filters (all / with hints / unusable), detail panel with metrics, retake (camera photos) and delete, the set check, a name, and "Save N photos".
- **Storage** (`src-tauri/src/scan.rs`): `<app data>/scans/<id>/images/0001.jpg…` and `scan.json` (the manifest: ring, source, size, usable, issue codes per photo). A folder without a manifest is a draft and is removed when the next scan starts. Photo bytes travel as a raw IPC body (`scan_add_photo`, id in a header), are written to a temporary name and renamed, and never reuse a number. Ids and file names are validated (no path traversal). Saved sets are listed in the Studio sidebar under **Photo sets: "Waiting for reconstruction"**. In the browser preview, sets live in memory.
- **macOS:** `src-tauri/Info.plist` (`NSCameraUsageDescription`, merged by Tauri, also embedded in dev builds) and `Entitlements.plist` (`com.apple.security.device.camera`, needed under the hardened runtime of signed builds). The Studio webview allows the camera and denies every other permission (microphone, location). The OS still asks the user the first time.

**Deviations from the plan, and why**

- **No worker.** Decoding is done by the browser's image decoder; the checks themselves take a few ms on a 768 px copy (about 30 ms per 1080p photo including decode, measured in WKWebView). A worker would add complexity for no visible gain.
- **768 px, not 256 px.** At 256 px a blur of several full-resolution pixels disappears (a 10× blur still scored like a sharp photo).
- **No "frames that changed too much" check.** When the photographer walks around the bottle, every photo changes almost entirely, so a thumbnail can't tell good overlap from bad. Spacing is guided by the ring plan (12 per ring = 30°) and near-duplicates are still detected.
- **HEIC is decoded by the webview, not converted in Rust.** WebKit reads HEIC natively, and the original file is what Object Capture wants. Where the webview can't decode HEIC (WebView2 on Windows, typically), the user is asked to export JPEG.
- **Rings** are *eye level*, *from above* and *flipped* (the bottle on its side, so the base gets covered), following Apple's capture guidance, rather than low / eye / high.

**Verified** in WKWebView (the macOS app's engine) at `/studio.html`, with a simulated camera (a rendered turntable bottle fed through `canvas.captureStream`): auto-capture took exactly one photo per 30° turn (11 photos for 10 turns, no duplicates); import of 30 files classified duplicates, blur, dark, too small, a real HEIC and a non-image correctly; review, save, photo-set listing, the denied state, leave/resume and confirm-discard all work. The Rust storage has 4 unit tests (formats, unsafe names, full lifecycle, draft cleanup).

**Not yet verified:** a real webcam and the macOS camera prompt inside the Tauri app; the raw-body IPC path (Rust side unit-tested, the wiring not run); thresholds on real photos (they were calibrated on simulated scenes with sensor noise); Windows.

### Phase 3: real reconstruction ✅

- **Provider abstraction** (`src-tauri/src/recon.rs`): `ReconstructionProvider { id, info_name, info() -> ProviderInfo{available, reason, memory}, start(input, output, opts) -> RunningJob }`, and `RunningJob { next_event, canceller }`. `providers()` lists what this build knows; the UI only offers an engine that reports itself available, and shows the reason otherwise. On Windows the list is empty today, so Windows users see "No 3D reconstruction engine is available on this computer" and can still preview a GLB.
- **Apple Object Capture sidecar** (`src-tauri/helpers/reconstruct/main.swift`, about 400 lines): compiled by `build.rs` with `xcrun swiftc` for the target architecture (macOS 11 deployment target, so it always launches) to `src-tauri/binaries/minums-reconstruct-<triple>`, and bundled through `tauri.macos.conf.json → bundle.externalBin` (Tauri also copies it next to the dev binary).
  - `--probe` reports `PhotogrammetrySession.isSupported` (macOS 13+; on 12 support can't be checked, so it's reported as unsupported rather than assumed), the OS, total and free memory.
  - A run uses `detail: .reduced` (≈ 20–25k triangles, one 2K texture set), object masking on, `sampleOrdering: .sequential` for guided camera sets and `.unordered` for imports, `featureSensitivity: .high` only when the user picks "Try harder" after a feature failure.
  - It prints JSON lines (stage, progress, remaining time and processing stage on macOS 14+, skipped photos, notes, done, error). Rust ignores anything else (RealityKit prints USD warnings on stderr, which is discarded).
  - Object Capture writes OBJ + MTL + PNG textures; the sidecar converts that to one GLB with ImageIO (no new Rust dependencies): positions, normals, UVs (V flipped), 32-bit indices, a base-colour JPEG of at most 2048 px, metallic 0 / roughness 0.8. Normal and AO maps are dropped for now.
  - Fix found in testing: `session.outputs` stays open after `.processingComplete`, so the sidecar leaves the loop itself (it would otherwise hang forever after writing the model).
- **Job** (`recon::start`): one at a time; usable photos are hard-linked into `<set>/input/` (no extra disk), output goes to `<set>/work/`, and on success `model.glb` and `model.json` (engine, time, triangles, texture size, photos used, orientation) are moved into the set. Failure or cancel removes the temporary folders and keeps any earlier model. Status changes are sent to the Studio window as `minums://recon` (throttled to ~5 per second); `recon_status` lets a reopened window pick up a job that kept running. Cancel sends SIGTERM; quitting Minums cancels a running job.
- **Failure messages** map engine codes and exit signals to advice: not enough matching detail (matte, textured bottle; patterned surface; soft light; more overlap), invalid photos, disk full, unsupported Mac, killed by macOS (memory ran out: close other apps), helper crashed.
- **Free memory**: the probe's free-memory figure drives a warning before starting when it's under 2.5 GB.
- **Upright alignment** (`src/bottle3d/orient.ts`, pure and tested): principal-axis analysis stands an elongated model up with its wider end down; squat shapes are left alone. "Tip forward", "Tip sideways", "Upside down" (90°/180° steps) and "Automatic" are stored per model (`scan_set_orientation`).
- **Studio**: photo sets show "Make 3D model", live progress (stage, percentage, time left, Cancel), failures with "Try again" / "Try harder". A finished model moves to **Your scans**, is selected automatically, and is labelled **"Scanned from your photos"** with the engine, photos used and build time. Its GLB is loaded on demand as a raw IPC response (`scan_model`). The water cavity is estimated from the outside, and capacity is entered by the user because photos don't capture real size.
- **Browser preview**: a labelled *simulation* engine shows progress and then a **sample shape** marked "Simulation: sample shape" with a warning that it is not a model of the user's bottle.

**Verified on this M1 MacBook Pro (8 GB, macOS 26.6.2), with only ≈ 1.3–1.6 GB free memory at the time:**

| Photo set (36 photos, 1920×1440, rendered with SceneKit) | Result |
|---|---|
| Camera walking around a textured bottle on a textured table | Model in under a minute; 23,824 triangles; 2048 px texture; 1.7 MB GLB; only the bottle (no table); proportions within 1% of the real object |
| Fixed camera, bottle turning on a plate, plain background (the webcam case) | 20 s; 20,618 triangles; proportions within 1% |
| Fixed camera, bottle turning, textured background that stays still | 21 s; 20,236 triangles; masking coped with the static texture |

- The Rust provider was driven against the real engine in an opt-in test (`MINUMS_RECON_PHOTOS=… cargo test object_capture -- --ignored`): availability, cancellation at the first progress report (reported as "cancelled"), and a full run with 351 status updates.
- The produced GLBs load in the Studio viewer with water; auto-upright left an upright model alone and correctly stood up a copy rotated 90°.
- The job runner, event parsing, failure messages and file handling have unit tests with a fake provider.

**Not yet verified:** photos of a real, physical bottle (all test sets were rendered, so real-world texture, lighting and reflections are untested); the reconstruction running inside the Tauri app (the commands, events and the raw-bytes model response weren't run end to end because the installed Minums was running); an Intel Mac, macOS 13–14, and a signed/notarised build (the sidecar must be signed with the app, which Tauri does for `externalBin`).

### Phase 4: bottle profiles and storage ✅

Stored in Minums' existing SQLite database (`minums.db`, `rusqlite`), so a drink and the bottle it came from change in **one transaction**.

- **Migration v2** (additive):
  - `bottles(id, name, kind sample|scan|import, sample_id, scan_id, model_file, capacity_ml 50–5000, current_ml ≤ capacity, created_at, updated_at)`, with at most one bottle per scan (unique index).
  - `drinks.bottle_id` (`ON DELETE SET NULL`) and `drinks.bottle_ml` (how much that drink took from the bottle).
  - The active bottle is `kv.activeBottle`.
  - A v1 database migrates in place (tested). An older Minums can still open a v2 database: it ignores the new columns, and its inserts get the defaults.
- **Files stay on disk**; the table only refers to them:
  - a scan's model is `scans/<id>/model.glb`, with its orientation in `model.json`, next to the photos;
  - an imported model is copied to `models/import-<time>.glb` (temporary file, then rename; max 50 MB, glTF 2.0 header checked).
  - Deleting a bottle deletes its files: a scan's photos and model, or the imported model. Its drinks still count towards intake.
- **Drinks and contents** (`Core::log_drink_from`, `Db::insert_drink_from` / `delete_drink`):
  - A drink is taken from the active bottle by default, never below empty. Intake always counts the full amount.
  - `log_drink` accepts `fromBottle: false` for "not from my bottle".
  - Undo and delete return what the drink took, capped at capacity, so a refill in between doesn't overfill.
  - Refilling or setting the contents never changes intake.
- **Live everywhere**: the snapshot (broadcast after every change) carries `bottles` and `activeBottleId`, so the Studio updates when a drink is logged from the island or the tray.
- **Creating bottles**:
  - "Keep as my bottle" on a sample design (with its demo contents) or on an imported preview.
  - A finished reconstruction becomes a bottle automatically (750 ml until the user sets the capacity). Photo sets reconstructed before Phase 4 are turned into bottles once, when the Studio opens.
  - The first bottle becomes the one in use.
- **Studio**:
  - The gallery is ordered **Your bottles** (with an "In use" badge), Photo sets, Previews (not kept), then Sample designs.
  - A saved bottle has a name field, "Use for my drinks", and Delete (click twice; scans warn that the photos go too).
  - "Drink 100/250" log real drinks when the bottle is in use. Demo samples keep "Sip" buttons that only move the demo water.
  - The contents slider writes to the database 300 ms after it stops.
- **Commands**: `bottle_create`, `bottle_import` (raw body), `bottle_update`, `bottle_refill`, `bottle_set_active`, `bottle_delete`, `bottle_model` (raw response), and `log_drink(…, fromBottle)`.
- **Tests**:
  - Rust: drinks taking from and returning to bottles (empty bottle, refill in between, deleted bottle), CRUD and constraints, one bottle per scan, the v1 → v2 migration, active-bottle rules in `Core`, header name decoding.
  - WebKit with the in-browser backend (which mirrors the same rules): keep, drink, "not from bottle", undo ×2, slider, rename, reload persistence, keeping an import, delete.

**Deviations from the plan:**
- No separate `scans` table: the photo set's folder and `scan.json` already hold that state, and the reconstruction job reports its status live.
- No `bottles/<id>/` folders: scans keep their model next to their photos.
- Cavity overrides and thumbnails are left for Phase 5 or 6.

**Not yet verified:** the Tauri commands against your real database (the installed Minums was running). **The first dev build will migrate your real `minums.db` to v2**; back it up first if you want to be cautious (`~/Library/Application Support/io.github.minums/minums.db`).

### Phase 5: dashboard integration ✅

- The Today hero shows the active bottle (3D, loaded lazily) with its contents, *Refill* and a fill ring for the daily goal. With no bottle it shows the existing `WaterGlass`.
- The renderer starts only while the dashboard is open, and stops and disposes when the dashboard collapses. The compact island never loads three.js.
- A "3D bottle" setting, which falls back to a 2D silhouette.

**What was built**

- `src/components/dashboard/ActiveBottle.tsx` draws the bottle in use. The water shows what is *in the bottle*, not today's intake (the goal has its own ring next to the percentage).
  - The flat drawing is shown while three.js loads, when 3D is off, and when WebGL or the model fails.
  - The flat drawing needs the bottle's outline without loading three.js. Samples have one built in. For scans and imports, the Studio measures the outline, cavity and chosen orientation the first time it opens the model and stores them in `bottles.profile` (migration v3, `bottle_set_profile`). A model that has never been opened in the Studio falls back to the plain `WaterGlass`.
  - The dashboard stands a scan up with the orientation saved from the Studio, so both views agree.
- The hero bottle is not a button, because dragging turns it. The bottle line under the numbers has *Refill* and an expand button that opens Bottle Studio.
- Quick add has a *Bottle / Other* switch. It resets to *Bottle* every time the dashboard opens, so a one-off "not from my bottle" drink never becomes sticky.
- Today's drinks show which bottle a drink came from. *Not from bottle* (on hover) keeps the drink in your intake and puts its water back into the bottle (`drink_detach_bottle`).
- Settings → Island → *3D bottle* (`bottle3d`, default on).

**Verified** (WebKit, browser preview, M1): the sample bottle in 3D and flat; an imported Object Capture GLB in 3D; +200 from the bottle deducts 200; +100 with *Other* leaves the bottle alone; +300 from a 100 ml bottle deducts only 100; *Not from bottle* returns it; *Refill* fills to capacity without changing intake. `main` stays 58 KB with no three.js.

**Fixed along the way:** the fallback sample id was `"trail"` rather than `"sample-trail"` (dashboard and Studio).

**Not yet verified:** the real Tauri island window (transparent WebGL on top of the desktop), because the installed Minums holds the single-instance lock. A release `.app` builds and bundles the reconstruction helper.

### Phase 6: optimisation, tests and documentation ✅

- Budgets: under 2 MB for the three.js chunk (gzipped under 600 KB); 0% CPU while idle; under 80 MB extra memory while the studio is open; GLB import refused above 50 MB, warned above 15 MB, and Draco, meshopt and KTX2 models rejected with a clear message.
- Tests: profile math, GLB validation, the provider state machine, migrations and persistence, restart recovery. Manual matrix: macOS (Apple silicon, Intel), Windows 10 and 11, camera denied and allowed, invalid and corrupted files, multiple bottles.
- Each platform is marked *verified* only after it has actually been run.

**Budgets, as measured** (production build, WebKit on an M1 at 2×, 1080×720 window; footprint of the page's WebContent process against an empty page at 23 MB):

| Budget | Result | |
|---|---|---|
| three.js chunk < 2 MB, < 600 KB gzipped | 633 KB, 163 KB gzipped. Loaded only by the Studio and the open dashboard | ✅ |
| Island without three.js | `main` 58 KB; the compact island never loads the viewer | ✅ |
| 0% CPU while idle | Rendering is on demand. The loop stops within about 10 s of a drink, once the water settles; collapsing the dashboard disposes the renderer (3 open/close cycles, no canvas left) | ✅ |
| Studio < 80 MB extra, sample bottle | +62 MB (was +103 MB) | ✅ |
| Studio < 80 MB extra, scanned model | +104 MB (was +162 MB) | ❌ over by ~24 MB |
| GLB limits | Refused above 50 MB, warned above 15 MB, Draco, meshopt and KTX2 named and refused (unit-tested) | ✅ |

What brought memory down:
- **No multisampling at 2× and above.** At Retina density edges are already smooth, and 4× multisampled colour and depth buffers were most of the canvas's GPU memory. Below 2× antialiasing stays on.
- **Freeing decoded textures once they're on the GPU** (−16 MB for a 2048² scan texture).
- **Shrinking textures for small viewers.** The dashboard caps them at 512² (`maxTextureSize`); the Studio keeps full size.

The scanned-model case is still over. Capping Studio textures at 1024² saved only 4 MB, so the texture isn't the main cost; the rest wasn't pinned down. The Studio window is destroyed when closed, which releases all of it.

**Restart recovery** (new):
- If Minums crashes or is force-quit during a reconstruction, the helper notices it has been orphaned and exits within a second. Before, only a clean quit stopped it, and a running reconstruction holds gigabytes on an 8 GB Mac. Verified by SIGKILLing the parent mid-job: the helper was reparented to launchd and gone 2 s later.
- At startup, `Scans::recover` removes leftover `input/` and `work/` folders. The photo set survives, shows no model, and can be rebuilt (unit-tested).
- A scan that finished but whose bottle wasn't created (a crash in between) is picked up by the Studio, which creates the bottle the next time it opens (Phase 4).

**Build:** `build.rs` now also makes `minums-reconstruct-universal-apple-darwin` with `lipo` once both architecture helpers exist, so the README's universal build can bundle it. Verified by placing both halves and running `build.rs`, not by a full universal build (the `x86_64-apple-darwin` Rust target isn't installed here). The release workflow builds per architecture and doesn't need it.

**Tests:** 37 frontend tests (profile, GLB, orientation, scanner quality, format), 51 Rust tests (migrations v1→v3, bottles, drinks against bottles, photo sets, recovery, provider state machine with a fake engine, failure advice), plus the ignored `object_capture_smoke` run against real photos (41 s, passing): `MINUMS_RECON_PHOTOS=<folder> cargo test --manifest-path src-tauri/Cargo.toml object_capture_smoke -- --ignored`.

**Platform matrix:**

| | Status |
|---|---|
| macOS 26, Apple silicon (M1, 8 GB) | **Verified**: viewer, scanner (fake camera), Object Capture end to end, Studio and dashboard in WebKit, release `.app` builds and bundles the helper |
| Real Tauri runtime (island + Studio windows, real database) | Not verified: the installed Minums held the single-instance lock |
| Real photographed bottles | Not verified: synthetic renders only |
| Real camera, camera denied | Not verified in the app (fake camera and denied state checked in WebKit) |
| macOS 13–14 | Not verified |
| Intel Mac | Not verified: the Intel helper compiles and runs under Rosetta, which says nothing about Object Capture on Intel GPUs. The helper's probe decides at run time |
| Windows 10 / 11 | Not verified: no reconstruction provider; the Studio offers `.glb` import only. CI builds Windows on push; a local cross-check is blocked by `ring` needing the Windows C headers |
| Signed and notarised builds | Not verified |

## 6. Risks

| Risk | Mitigation |
|---|---|
| 8 GB RAM during Object Capture | Reduced detail, a separate process, one job at a time, a free-memory warning. |
| Reflective or transparent bottles fail to reconstruct | Up-front guidance, and a failure message that suggests a matte sleeve or tape. |
| Arbitrary scale and orientation of photogrammetry output | Normalised height, auto-upright plus manual correction, capacity always entered by the user. |
| WebGL contexts are limited per page | Gallery cards are SVG. One live renderer per view, disposed with `forceContextLoss`. |
