import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef } from "react";
import { XIcon } from "../../components/ui/Icons";
import { isUsable } from "../../scanner/quality";
import { issuesOf, removePhoto, useScan, type ScanPhoto } from "../../scanner/session";
import type { Issue } from "../../scanner/quality";

/** Badge colour for a photo's worst issue. */
export function issueTone(issues: Issue[], p: Pick<ScanPhoto, "status">) {
  if (p.status === "saving") return "var(--text-3)";
  if (!isUsable(issues)) return "var(--danger)";
  if (issues.length > 0) return "var(--warm)";
  return "var(--mint)";
}

/** The most recent photos, newest last, while capturing. */
export function PhotoStrip() {
  const photos = useScan((s) => s.photos);
  const issues = issuesOf(photos);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => end.current?.scrollIntoView({ behavior: "smooth", inline: "end", block: "nearest" }), [photos.length]);

  return (
    <div className="flex h-[92px] shrink-0 items-center gap-2 overflow-x-auto border-t border-[var(--line)] px-3" aria-label="Photos taken">
      {photos.length === 0 && <span className="text-fg-3 px-1 text-[12px]">Photos appear here as you take or import them.</span>}
      <AnimatePresence initial={false}>
        {photos.map((p, i) => {
          const list = issues.get(p.key) ?? [];
          return (
            <motion.div
              key={p.key}
              layout
              className="group relative h-[68px] w-[68px] shrink-0 overflow-hidden rounded-[10px]"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              title={list.map((x) => x.message).join("\n") || `Photo ${i + 1}`}
            >
              <img src={p.thumbUrl} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
              <span className="absolute top-1 left-1 h-2 w-2 rounded-full" style={{ background: issueTone(list, p), boxShadow: "0 0 0 1.5px rgba(0,0,0,0.5)" }} />
              <span className="num absolute right-1 bottom-0.5 text-[10px] font-semibold text-white" style={{ textShadow: "0 1px 2px #000" }}>
                {i + 1}
              </span>
              <button
                className="absolute top-0.5 right-0.5 grid h-5 w-5 place-items-center rounded-full bg-black/60 text-white opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
                onClick={() => void removePhoto(p.key)}
                aria-label={`Delete photo ${i + 1}`}
              >
                <XIcon size={11} />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
      <div ref={end} />
    </div>
  );
}
