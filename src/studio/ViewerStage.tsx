import { AnimatePresence, motion } from "motion/react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BottleSilhouette } from "../components/bottle/BottleSilhouette";
import type { CharmProps, StickerEditProps, ViewerHandle, ViewerState } from "../components/bottle/BottleViewer";
import type { Look } from "../look/look";
import type { Anchor } from "../charms/anchors";
import { setDropZone } from "./charms/drag";
import { repoFor } from "./charms/repo";
import * as charms from "./charms/store";
import { asDesign } from "../charms/design";
import { BottleIcon, EyeIcon, FocusIcon, RotateIcon, SoundIcon, SoundOffIcon, WavesIcon } from "../components/ui/Icons";
import { useMood } from "../hooks/useMood";
import { useCheer, usePet } from "../hooks/usePet";
import { changeSettings, rememberProfile, selected, setStudio, updateBottle, useStudio, type StudioBottle } from "./state";

// three.js is only fetched once the stage mounts.
const BottleViewer = lazy(() => import("../components/bottle/BottleViewer"));

export function ViewerStage() {
  const bottle = useStudio((s) => selected(s));
  const seeThrough = useStudio((s) => s.seeThrough);
  const autoRotate = useStudio((s) => s.autoRotate);
  const viewer = useStudio((s) => s.viewer);
  const handle = useRef<ViewerHandle>(null);
  const [attempt, setAttempt] = useState(0);
  const { charms: charmProps, look, stickerEdit } = useCustomise(bottle, handle);
  const snap = useStudio((s) => s.snap);
  const pet = usePet(snap);
  const mood = useMood(snap);
  const cheer = useCheer(snap);
  const pour = useStudio((s) => s.pour);
  const fill = bottle.capacityMl ? Math.max(0, bottle.currentMl - pour.ml) / bottle.capacityMl : 0;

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
            drink={bottle.drinkType}
            ice={bottle.ice}
            pet={pet}
            mood={mood}
            cheer={cheer}
            pouring={pour.holding}
            seeThrough={seeThrough}
            autoRotate={autoRotate}
            pan
            onState={onState}
            charms={charmProps}
            look={look}
            stickerEdit={stickerEdit}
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
                <BottleSilhouette outline={bottle.outline} cavity={bottle.cavity} fill={fill} width={120} height={260} tint={bottle.swatch} drink={bottle.drinkType} />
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
          {snap && (
            <ToolButton label={snap.settings.waterSounds ? "Mute the water" : "Turn the water's sounds on"} onClick={() => void changeSettings({ waterSounds: !snap.settings.waterSounds })}>
              {snap.settings.waterSounds ? <SoundIcon size={15} /> : <SoundOffIcon size={15} />}
            </ToolButton>
          )}
          <ToolButton label="Reset view" onClick={() => handle.current?.resetView()}>
            <FocusIcon size={15} />
          </ToolButton>
        </div>
      )}

      <StageHint />
    </main>
  );
}

function StageHint() {
  const editing = useStudio((s) => s.mode === "charms");
  const section = charms.useCharms((s) => s.section);
  const addingPoint = charms.useCharms((s) => s.addingPoint);
  const dragging = charms.useCharms((s) => !!s.drag);
  const text = !editing
    ? "Drag to rotate · Scroll to zoom · Right-drag to pan · Click to swirl"
    : section === "style"
      ? "Pick a part and a colour or finish · Drag to rotate"
      : section === "stickers"
        ? "Click a sticker to adjust it, drag it to move it · Drag elsewhere to rotate"
        : addingPoint
      ? "Click the bottle where the new hook point should go · Esc to cancel"
      : dragging
        ? "Drop it on a glowing ring or point"
        : "Drag charms onto the bottle · Click a charm to edit it, drag it to move it · Drag elsewhere to rotate";
  return (
    <div className="text-fg-3 pointer-events-none absolute inset-x-0 bottom-3 text-center text-[11px]" aria-live="polite">
      {text}
    </div>
  );
}


/**
 * What's on the stage: the design the bottle wears when viewing, the draft
 * (and a previewed charm) when customising, with editing switched on for the
 * open section (charms or stickers).
 */
function useCustomise(
  bottle: StudioBottle,
  handle: React.RefObject<ViewerHandle | null>,
): { charms: CharmProps; look: Look; stickerEdit: StickerEditProps | null } {
  const editing = useStudio((s) => s.mode === "charms");
  const section = charms.useCharms((s) => s.section);
  const stickerKey = charms.useCharms((s) => s.stickerKey);
  const saved = useMemo(() => asDesign(bottle.charms), [bottle.charms]);
  const draft = charms.useCharms((s) => s.draft);
  const preview = charms.useCharms((s) => s.preview);
  const selectedKey = charms.useCharms((s) => s.selectedKey);
  const addingPoint = charms.useCharms((s) => s.addingPoint);
  const pop = charms.useCharms((s) => s.pop);

  // A kept sample becomes a different (saved) bottle, so the store follows `dbId` too.
  const bottleRef = useRef(bottle);
  bottleRef.current = bottle;
  useEffect(() => {
    if (editing) void charms.openFor(bottle.id, repoFor(bottleRef.current));
    else charms.close();
  }, [editing, bottle.id, bottle.dbId]);

  // Dragging a card from the collection: the stage is where it can land.
  useEffect(() => {
    if (!editing) return;
    charms.setFacingSource(() => handle.current?.facing() ?? 0);
    return () => charms.setFacingSource(null);
  }, [editing, handle]);
  const charmEditing = editing && section === "charms";
  useEffect(() => {
    if (!charmEditing) return;
    const off = setDropZone({
      over: (x, y) => handle.current?.charmDragOver(x, y) ?? null,
      end: () => handle.current?.charmDragEnd(),
    });
    return off;
  }, [charmEditing, handle]);

  const edit = useMemo(
    () =>
      charmEditing
        ? {
            onSelect: (key: string | null) => {
              if (key && key === charms.getCharms().preview?.key) return;
              charms.select(key);
            },
            onMove: (key: string, anchorId: Anchor["id"], position: [number, number, number]) => {
              const s = charms.getCharms();
              if (s.preview?.key === key) charms.setCharms({ preview: { ...s.preview, anchorId, position } });
              else charms.move(key, anchorId, position);
            },
            onAddPoint: charms.addPoint,
          }
        : null,
    [charmEditing],
  );
  const stickerEvents = useMemo(
    () => (editing && section === "stickers" ? { onSelect: charms.selectSticker, onMove: charms.moveSticker } : null),
    [editing, section],
  );
  const stickerEdit = useMemo(() => (stickerEvents ? { events: stickerEvents, selectedKey: stickerKey } : null), [stickerEvents, stickerKey]);

  const design = editing ? draft : saved;
  const placements = useMemo(() => (editing && preview ? [...draft.placements, preview] : design.placements), [editing, preview, draft, design]);
  return {
    charms: {
      placements,
      points: design.points,
      edit,
      selectedKey: charmEditing ? selectedKey : null,
      addingPoint: charmEditing && addingPoint,
      pop: editing ? pop : null,
      onAnchors: (a) => {
        charms.setCharms({ anchors: a });
      },
    },
    look: design.look,
    stickerEdit,
  };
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
