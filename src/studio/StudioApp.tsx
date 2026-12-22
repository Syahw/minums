import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { GlbError, inspectGlb } from "../bottle3d/glb";
import { useTheme } from "../hooks/useTheme";
import { getBackend } from "../lib/backend";
import type { Snapshot } from "../lib/types";
import { setWaterSounds } from "../lib/waterSound";
import { BottleIcon, ScanIcon, ShareIcon, SparkleIcon, UploadIcon } from "../components/ui/Icons";
import { loadSets, useScan } from "../scanner/session";
import { initRecon } from "./recon";
import { BottleList } from "./BottleList";
import { CharmPanel } from "./charms/CharmPanel";
import { isDirty, getCharms, setSeenSink, syncStatus, syncUnlocks, tryOn } from "./charms/store";
import { SidePanel } from "./SidePanel";
import { addImported, markCharmsSeen, notify, setStudio, syncBottles, useStudio } from "./state";
import { ShareView } from "./share/ShareView";
import { ViewerStage } from "./ViewerStage";

const ScanView = lazy(() => import("./scan/ScanView").then((m) => ({ default: m.ScanView })));

export function StudioApp() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const mode = useStudio((s) => s.mode);
  const scanPhotos = useScan((s) => (s.step === "saved" ? 0 : s.photos.length));
  useTheme(snap?.settings.theme);
  const sounds = snap?.settings.waterSounds ?? false;
  useEffect(() => setWaterSounds(sounds), [sounds]);

  const sets = useScan((s) => s.sets);
  useEffect(() => {
    loadSets().catch((e) => console.error("[minums] couldn't list photo sets", e));
    initRecon().catch((e) => console.error("[minums] couldn't check reconstruction engines", e));
  }, []);
  // Saved bottles come with every snapshot (so drinks logged elsewhere show up live).
  useEffect(() => {
    if (!snap) return;
    setStudio({ snap });
    syncBottles(snap.bottles, snap.activeBottleId, sets);
  }, [snap, sets]);
  // Charms are earned with achievements.
  useEffect(() => {
    if (snap) syncUnlocks(snap.charms ?? []);
  }, [snap]);
  // How far along the locked ones are (changes with drinks, so with snapshots).
  useEffect(() => {
    if (!snap) return;
    let stale = false;
    getBackend()
      .then((b) => b.rewardsBoard())
      .then((board) => !stale && syncStatus(board.charms))
      .catch((e) => console.error("[minums] couldn't load charm progress", e));
    return () => {
      stale = true;
    };
  }, [snap]);
  useEffect(() => setSeenSink((ids) => void markCharmsSeen(ids)), []);

  useEffect(() => {
    let off: (() => void) | undefined;
    let disposed = false;
    (async () => {
      const b = await getBackend();
      // Awards' "Try it on": customise the bottle and show the charm on it.
      const takeRequest = async () => {
        const charm = await b.takeStudioRequest();
        if (!charm || disposed) return;
        setStudio({ mode: "charms" });
        tryOn(charm);
      };
      const unsub = await b.subscribe({
        snapshot: setSnap,
        logged: () => {},
        reminder: () => {},
        summary: () => {},
        navigate: () => {},
        update: () => {},
        studioRequest: () => void takeRequest(),
      });
      if (disposed) return unsub();
      off = unsub;
      setSnap(await b.getSnapshot());
      await takeRequest();
    })().catch((e) => console.error("[minums] studio failed to start", e));
    return () => {
      disposed = true;
      off?.();
    };
  }, []);

  // macOS draws the traffic lights over our header (overlay title bar).
  const mac = snap?.platform === "macos";

  return (
    <MotionConfig reducedMotion="user">
      <div className="studio flex h-full flex-col">
        <header
          data-tauri-drag-region
          className="flex h-[52px] shrink-0 items-center gap-2.5 border-b border-[var(--line)] pr-3"
          style={{ paddingLeft: mac ? 84 : 16 }}
        >
          <span
            data-tauri-drag-region
            className="grid h-7 w-7 place-items-center rounded-[9px]"
            style={{ background: "color-mix(in srgb, var(--aqua) 16%, transparent)", color: "var(--aqua)" }}
          >
            <BottleIcon size={15} />
          </span>
          <div data-tauri-drag-region className="leading-tight">
            <div data-tauri-drag-region className="text-[13.5px] font-semibold tracking-[-0.01em]">
              Bottle Studio
            </div>
            <div data-tauri-drag-region className="text-fg-3 text-[11px]">
              Your hydration companions, in 3D
            </div>
          </div>
          <div className="ml-auto flex items-center gap-1">
            {mode === "charms" && (
              <button
                className="chip h-[30px]"
                data-accent="true"
                onClick={() => {
                  if (isDirty(getCharms())) notify("Your unsaved changes are kept until you save or reset them.");
                  setStudio({ mode: "view" });
                }}
              >
                Done
              </button>
            )}
            {mode === "share" && (
              <button className="chip h-[30px]" data-accent="true" onClick={() => setStudio({ mode: "view" })}>
                Done
              </button>
            )}
            {mode === "view" && (
              <>
                <ImportButton />
                <button className="ghost" onClick={() => setStudio({ mode: "charms" })} title="Colours, finishes, stickers and charms">
                  <SparkleIcon size={14} /> Customise
                </button>
                <button className="ghost" onClick={() => setStudio({ mode: "share" })} title="A picture or short clip of your bottle to share">
                  <ShareIcon size={14} /> Share
                </button>
                <button className="chip ml-1 h-[30px]" data-accent="true" onClick={() => setStudio({ mode: "scan" })}>
                  <ScanIcon size={15} /> {scanPhotos > 0 ? `Resume scan · ${scanPhotos}` : "Scan a bottle"}
                </button>
              </>
            )}
          </div>
        </header>
        <div className="flex min-h-0 flex-1">
          <BottleList />
          {mode === "share" ? (
            <ShareView />
          ) : mode !== "scan" ? (
            <>
              <ViewerStage />
              {mode === "charms" ? <CharmPanel /> : <SidePanel />}
            </>
          ) : (
            <Suspense fallback={<div className="flex-1" />}>
              <ScanView />
            </Suspense>
          )}
        </div>
        <Notice />
      </div>
    </MotionConfig>
  );
}

/** Preview a GLB from disk. It's labelled as an import, never as a scan. */
function ImportButton() {
  const input = useRef<HTMLInputElement>(null);
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const bytes = await f.arrayBuffer();
      const info = inspectGlb(bytes);
      addImported(f.name, bytes);
      if (info.warnings[0]) notify(info.warnings[0]);
    } catch (e) {
      notify(e instanceof GlbError ? e.message : "That file couldn't be opened.", "error");
    }
  };
  return (
    <>
      <button className="ghost" onClick={() => input.current?.click()} title="Preview a binary glTF (.glb) model">
        <UploadIcon size={14} /> Preview a .glb
      </button>
      <input
        ref={input}
        type="file"
        accept=".glb,model/gltf-binary"
        className="hidden"
        onChange={(e) => {
          void onFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </>
  );
}

function Notice() {
  const n = useStudio((s) => s.notice);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-5 z-30 flex justify-center" aria-live="polite">
      <AnimatePresence>
        {n && (
          <motion.div
            key={n.id}
            className="rounded-full px-4 py-2 text-[12.5px] font-medium"
            style={{
              background: "var(--island)",
              color: n.tone === "error" ? "var(--danger)" : "var(--text)",
              boxShadow: "inset 0 0 0 1px var(--island-edge), var(--shadow)",
            }}
            initial={{ opacity: 0, y: 14, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 500, damping: 34 }}
          >
            {n.text}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
