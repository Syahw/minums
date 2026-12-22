import { motion, useReducedMotion } from "motion/react";
import type { IslandHit } from "../../lib/types";
import { SHELL } from "./geometry";

/** Rings spreading from the island, as if the goal had dropped into water. Mount it anew for each. */
export function Ripples({ rect }: { rect: IslandHit }) {
  if (useReducedMotion()) return null;
  return (
    <>
      {[0, 1, 2].map((i) => (
        <motion.div
          key={i}
          aria-hidden
          className="pointer-events-none absolute"
          style={{ border: "2px solid var(--aqua)", boxShadow: "0 0 14px color-mix(in srgb, var(--aqua) 55%, transparent)" }}
          initial={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h, borderRadius: SHELL.logged.r, opacity: 0 }}
          animate={{
            left: rect.x - 50,
            top: rect.y - 50,
            width: rect.w + 100,
            height: rect.h + 100,
            borderRadius: SHELL.logged.r + 50,
            opacity: [0, 0.75, 0],
          }}
          transition={{ duration: 1.5, delay: i * 0.28, ease: "easeOut", opacity: { duration: 1.5, delay: i * 0.28, times: [0, 0.12, 1] } }}
        />
      ))}
    </>
  );
}
