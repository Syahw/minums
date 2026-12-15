import { AnimatePresence, motion } from "motion/react";
import { lazy, Suspense, useCallback, useRef, useState } from "react";
import { BottleSilhouette } from "../components/bottle/BottleSilhouette";
import type { ViewerHandle, ViewerState } from "../components/bottle/BottleViewer";
import { BottleIcon, EyeIcon, FocusIcon, RotateIcon, WavesIcon } from "../components/ui/Icons";
import { rememberProfile, selected, setStudio, updateBottle, useStudio } from "./state";

// three.js is only fetched once the stage mounts.
const BottleViewer = lazy(() => import("../components/bottle/BottleViewer"));

export function ViewerStage() {
  const bottle = useStudio((s) => selected(s));
  const seeThrough = useStudio((s) => s.seeThrough);
  const autoRotate = useStudio((s) => s.autoRotate);
  const viewer = useStudio((s) => s.viewer);
  const handle = useRef<ViewerHandle>(null);
  const [attempt, setAttempt] = useState(0);
  const fill = bottle.capacityMl ? bottle.currentMl / bottle.capacityMl : 0;

  const onState = useCallback(
    (v: ViewerState) => {
      setStudio({ viewer: v });
      if (v.status === "ready" && bottle.origin !== "sample") {
        // The shape of a reconstructed or imported model is only known once it has loaded
        // (and changes with its orientation).
        updateBottle(bottle.id, { outline: v.outline, cavity: v.cavity });
        rememberProfile(bottle, v.outline, v.cavity, v.orientation);
      }
    },
    [bottle],
  );

  const failed = viewer.status === "error";
  const noWebgl = failed && !viewer.webgl;

  return (
    <main className="studio-stage relative min-w-0 flex-1 overflow-hidden" aria-label={`${bottle.name} preview`}>
      {!noWebgl && (
        <Suspense fallback={null}>
          <BottleViewer
            key={attempt}
            ref={handle}
            source={bottle.source}
            fill={fill}
            seeThrough={seeThrough}
            autoRotate={autoRotate}
            pan
            onState={onState}
            className="absolute inset-0"
            label={`${bottle.name}, ${Math.round(fill * 100)}% full. Drag to rotate.`}
          />
        </Suspense>
      )}

      <AnimatePresence>
        {(viewer.status === "loading" || failed) && (
          <motion.div
            key={failed ? "error" : "loading"}
            className="pointer-events-none absolute inset-0 grid place-items-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.25 } }}
          >
            <div className="flex flex-col items-center gap-4">
              {bottle.outline.length > 1 ? (
                <BottleSilhouette outline={bottle.outline} cavity={bottle.cavity} fill={fill} width={120} height={260} tint={bottle.swatch} />
              ) : failed ? (
                <BottleIcon size={40} className="text-fg-3" />
              ) : (
                <div className="spinner" aria-hidden />
              )}
              {viewer.status === "loading" && <span className="text-fg-3 text-[12px]">Loading model…</span>}
              {failed && (
                <div className="pointer-events-auto flex max-w-[320px] flex-col items-center gap-2 text-center">
                  <span className="text-[13px] font-semibold">{noWebgl ? "Showing a 2D preview" : "This model couldn't be shown"}</span>
                  <span className="text-fg-2 text-[12px]">{viewer.message}</span>
                  {!noWebgl && (
                    <button className="ghost mt-1" onClick={() => setAttempt((n) => n + 1)}>
                      Try again
                    </button>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {!failed && (
        <div className="absolute top-3 right-3 flex gap-1 rounded-full p-1" style={toolbarStyle} role="toolbar" aria-label="View">
          <ToolButton label="Turntable" active={autoRotate} onClick={() => setStudio({ autoRotate: !autoRotate })}>
            <RotateIcon size={15} />
          </ToolButton>
          {viewer.status === "ready" && viewer.opaque && (
            <ToolButton label="See-through (shows the water inside an opaque bottle)" active={seeThrough} onClick={() => setStudio({ seeThrough: !seeThrough })}>
              <EyeIcon size={15} />
            </ToolButton>
          )}
          <ToolButton label="Swirl the water" onClick={() => handle.current?.swirl()}>
            <WavesIcon size={15} />
          </ToolButton>
          <ToolButton label="Reset view" onClick={() => handle.current?.resetView()}>
            <FocusIcon size={15} />
          </ToolButton>
        </div>
      )}

      <div className="text-fg-3 pointer-events-none absolute inset-x-0 bottom-3 text-center text-[11px]">
        Drag to rotate · Scroll to zoom · Right-drag to pan · Click to swirl
      </div>
    </main>
  );
}

const toolbarStyle = {
  background: "color-mix(in srgb, var(--surface-2) 82%, transparent)",
  boxShadow: "inset 0 0 0 1px var(--line), 0 6px 18px -10px rgba(0,0,0,.5)",
  backdropFilter: "blur(10px)",
} as const;

function ToolButton({ label, active, onClick, children }: { label: string; active?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      className="icon-btn"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      title={label}
      style={active ? { background: "color-mix(in srgb, var(--aqua) 20%, transparent)", color: "var(--aqua)" } : undefined}
    >
      {children}
    </button>
  );
}
