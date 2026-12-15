import { AnimatePresence, motion } from "motion/react";
import { discardSession, setStep, useScan, type Step } from "../../scanner/session";
import { ConfirmButton } from "../ConfirmButton";
import { XIcon } from "../../components/ui/Icons";
import { setStudio } from "../state";
import { CaptureStep } from "./CaptureStep";
import { PrepareStep } from "./PrepareStep";
import { ReviewStep } from "./ReviewStep";
import { SavedStep } from "./SavedStep";

const STEPS: { id: Exclude<Step, "saved">; label: string }[] = [
  { id: "prepare", label: "Prepare" },
  { id: "capture", label: "Photograph" },
  { id: "review", label: "Review" },
];

/** The guided scanner. It replaces the 3D viewer while open. */
export function ScanView() {
  const step = useScan((s) => s.step);
  const count = useScan((s) => s.photos.length);

  const close = async () => {
    await discardSession();
    setStudio({ mode: "view" });
  };

  return (
    <section className="flex min-w-0 flex-1 flex-col" aria-label="Scan a bottle">
      <div className="flex h-12 shrink-0 items-center gap-1 border-b border-[var(--line)] px-3">
        {step !== "saved" ? (
          <ol className="flex items-center gap-1" aria-label="Steps">
            {STEPS.map((s, i) => {
              const active = s.id === step;
              const reachable = s.id === "prepare" || count > 0 || s.id === "capture";
              return (
                <li key={s.id} className="flex items-center gap-1">
                  {i > 0 && <span className="text-fg-3 px-0.5 text-[11px]">›</span>}
                  <button
                    className="ghost relative"
                    disabled={!reachable}
                    aria-current={active ? "step" : undefined}
                    onClick={() => setStep(s.id)}
                    style={active ? { color: "var(--text)" } : reachable ? undefined : { opacity: 0.4 }}
                  >
                    {active && (
                      <motion.span
                        layoutId="scan-step"
                        className="absolute inset-0 rounded-full"
                        style={{ background: "var(--surface-3)" }}
                        transition={{ type: "spring", stiffness: 500, damping: 40 }}
                      />
                    )}
                    <span className="num relative text-fg-3">{i + 1}</span>
                    <span className="relative">{s.label}</span>
                    {s.id === "review" && count > 0 && <span className="num relative text-fg-3">({count})</span>}
                  </button>
                </li>
              );
            })}
          </ol>
        ) : (
          <span className="px-2 text-[12.5px] font-semibold">Photo set saved</span>
        )}
        <ConfirmButton
          className="ghost ml-auto"
          needsConfirm={step !== "saved" && count > 0}
          confirm={`Discard ${count} photo${count === 1 ? "" : "s"}?`}
          onConfirm={() => void close()}
        >
          <XIcon size={13} /> {step === "saved" ? "Close" : "Cancel scan"}
        </ConfirmButton>
      </div>
      <div className="relative min-h-0 flex-1">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={step}
            className="absolute inset-0 flex"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4, transition: { duration: 0.12 } }}
            transition={{ duration: 0.2 }}
          >
            {step === "prepare" && <PrepareStep />}
            {step === "capture" && <CaptureStep />}
            {step === "review" && <ReviewStep />}
            {step === "saved" && <SavedStep />}
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}
