import { AnimatePresence, motion } from "motion/react";
import { ImagesIcon, XIcon } from "../components/ui/Icons";
import { fmtBytes } from "../lib/format";
import { deleteSet, useScan } from "../scanner/session";
import type { ScanSummary } from "../scanner/storage";
import { ConfirmButton } from "./ConfirmButton";
import { availableProvider, cancelRecon, fmtRemaining, stageLabel, startRecon, useRecon } from "./recon";
import { notify } from "./state";

/** Free memory below which we warn before starting (Object Capture is memory-hungry). */
const LOW_MEMORY = 2.5 * 1024 ** 3;

/** Photo sets that don't have a model yet, with reconstruction controls. */
export function PhotoSets({ label }: { label: (text: string) => React.ReactNode }) {
  const all = useScan((s) => s.sets);
  const sets = all.filter((x) => !x.model);
  const providers = useRecon((s) => s.providers);
  if (sets.length === 0) return null;
  const engine = providers ? (providers.find((p) => p.available) ?? null) : undefined;
  return (
    <>
      {label("Photo sets")}
      {sets.map((x) => (
        <SetRow key={x.id} x={x} />
      ))}
      {engine === null && (
        <p className="text-fg-3 px-1.5 pt-1 text-[11px] leading-[15px]">
          {providers?.[0]?.reason ?? "No 3D reconstruction engine is available on this computer."} You can still preview a .glb made elsewhere.
        </p>
      )}
    </>
  );
}

function SetRow({ x }: { x: ScanSummary }) {
  const when = new Date(x.savedAt);
  const status = useRecon((s) => s.status);
  const engine = useRecon(availableProvider);
  const mine = status?.scanId === x.id ? status : null;
  const running = mine?.state === "running";
  const busyElsewhere = status?.state === "running" && !mine;
  const failed = mine?.state === "failed";

  const start = async (high = false) => {
    try {
      await startRecon(x.id, high);
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e), "error");
    }
  };
  const lowMemory = engine?.freeBytes != null && engine.freeBytes < LOW_MEMORY;

  return (
    <div className="group relative flex flex-col gap-2 rounded-[14px] px-2 py-2">
      <div className="flex items-center gap-3">
        <span className="grid h-[40px] w-[40px] shrink-0 place-items-center rounded-[10px]" style={{ background: "var(--surface-3)", color: "var(--text-2)" }}>
          <ImagesIcon size={17} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold">{x.name}</span>
          <span className="text-fg-3 num block text-[11px]">
            {x.usableCount} photos · {fmtBytes(x.bytes)}
            {isNaN(when.getTime()) ? "" : ` · ${when.toLocaleDateString(undefined, { day: "numeric", month: "short" })}`}
          </span>
        </span>
        {!running && (
          <ConfirmButton
            className="icon-btn absolute top-1.5 right-1.5 opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
            label={`Delete photo set ${x.name}`}
            confirm={<span className="px-1.5 text-[11px] font-semibold whitespace-nowrap">Delete?</span>}
            onConfirm={() => void deleteSet(x.id).catch((e) => notify(e instanceof Error ? e.message : "The photo set couldn't be deleted.", "error"))}
          >
            <XIcon size={12} />
          </ConfirmButton>
        )}
      </div>

      <AnimatePresence initial={false} mode="popLayout">
        {running ? (
          <motion.div key="running" className="flex flex-col gap-1.5 pl-[52px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="h-1.5 overflow-hidden rounded-full" style={{ background: "var(--surface-3)" }} role="progressbar" aria-valuenow={Math.round(mine.fraction * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Making the 3D model">
              <motion.div
                className="h-full rounded-full"
                style={{ background: "linear-gradient(90deg, var(--aqua), var(--blue))" }}
                animate={{ width: `${Math.max(3, mine.fraction * 100)}%` }}
                transition={{ type: "spring", stiffness: 120, damping: 24 }}
              />
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="text-fg-2 min-w-0 truncate">
                {stageLabel(mine.stage)} · <span className="num">{Math.round(mine.fraction * 100)}%</span>
              </span>
              <button className="text-fg-3 hover:text-fg shrink-0 font-semibold" onClick={() => void cancelRecon()}>
                Cancel
              </button>
            </div>
            {fmtRemaining(mine.remainingSecs) && <span className="text-fg-3 text-[10.5px]">{fmtRemaining(mine.remainingSecs)}</span>}
          </motion.div>
        ) : (
          <motion.div key="idle" className="flex flex-col gap-1.5 pl-[52px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            {failed && (
              <p className="text-[11px] leading-[15px]" style={{ color: "var(--danger)" }} role="alert">
                {mine.message}
              </p>
            )}
            {engine && (
              <div className="flex flex-wrap gap-1">
                <button className="chip h-7! px-2.5! text-[11.5px]!" data-accent={failed ? undefined : "true"} disabled={busyElsewhere} onClick={() => void start()}>
                  {failed ? "Try again" : "Make 3D model"}
                </button>
                {failed && mine.code === "insufficient_features" && (
                  <button className="chip h-7! px-2.5! text-[11.5px]!" disabled={busyElsewhere} onClick={() => void start(true)} title="Looks harder for matching detail. Slower.">
                    Try harder
                  </button>
                )}
              </div>
            )}
            {engine && busyElsewhere && <span className="text-fg-3 text-[10.5px]">Another model is being made.</span>}
            {engine && !busyElsewhere && lowMemory && (
              <span className="text-[10.5px] leading-[14px]" style={{ color: "var(--warm)" }}>
                Memory is low. Close other apps first; reconstruction needs a few GB.
              </span>
            )}
            {!engine && <span className="text-fg-3 text-[10.5px]">Waiting for reconstruction</span>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
