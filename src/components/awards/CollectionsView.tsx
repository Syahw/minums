// Collections: sets of charms, how many you have, how to get the rest, and
// what completing each one earns.

import { charmById } from "../../charms/catalog";
import { lockedNote } from "../../charms/status";
import type { CharmStatus, Collection } from "../../lib/types";
import { CheckIcon, LockIcon } from "../ui/Icons";
import { ProgressBar } from "../ui/ProgressBar";
import { CharmChip, tryOn } from "./parts";

export function CollectionsView({ collections, owned, status }: { collections: Collection[]; owned: string[]; status: CharmStatus[] }) {
  return (
    <div className="flex flex-col gap-3">
      {collections.map((c) => (
        <CollectionCard key={c.id} c={c} owned={owned} status={status} />
      ))}
    </div>
  );
}

function CollectionCard({ c, owned, status }: { c: Collection; owned: string[]; status: CharmStatus[] }) {
  const done = c.completedAt != null;
  return (
    <section
      className="panel flex flex-col gap-3 p-3.5"
      aria-label={c.name}
      style={done ? { boxShadow: "inset 0 0 0 1px color-mix(in srgb, var(--aqua) 45%, transparent)" } : undefined}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h3 className="text-[14px] font-semibold">{c.name}</h3>
            {c.season && (
              <span
                className="rounded-full px-1.5 py-px text-[10px] font-semibold"
                style={{ color: "#7fb0ff", background: "color-mix(in srgb, #5B8DEF 16%, transparent)" }}
              >
                {c.closed ? "Past season" : "Seasonal"}
              </span>
            )}
          </div>
          <div className="text-fg-3 num text-[11.5px]">
            {done ? `Completed ${new Date(c.completedAt!).toLocaleDateString()}` : `${c.owned.length} of ${c.items.length} collected`}
          </div>
        </div>
        {c.reward ? (
          <CharmChip id={c.reward} owned={owned.includes(c.reward)} label={`Reward: ${charmById(c.reward)?.name ?? c.reward}`} />
        ) : (
          done && (
            <span className="flex items-center gap-1 text-[11px] font-semibold" style={{ color: "var(--aqua)" }}>
              <CheckIcon size={12} strokeWidth={3} /> Complete
            </span>
          )
        )}
      </div>
      <ProgressBar value={c.owned.length / c.items.length} height={4} done={done} />
      <div className="grid grid-cols-4 gap-2">
        {c.items.map((id) => (
          <Item key={id} id={id} have={c.owned.includes(id)} status={status.find((x) => x.id === id)} />
        ))}
      </div>
    </section>
  );
}

function Item({ id, have, status }: { id: string; have: boolean; status?: CharmStatus }) {
  const def = charmById(id);
  if (!def) return null;
  const note = lockedNote(def, status);
  const how = have ? `${def.description} Click to try it on in the Bottle Studio.` : note.full;
  const Tag = have ? "button" : "div";
  return (
    <Tag
      {...(have ? { type: "button" as const, onClick: () => tryOn(def.id), "aria-label": `Try ${def.name} on in the Bottle Studio` } : {})}
      className={`flex flex-col items-center gap-1 rounded-[12px] text-center ${have ? "group focus-visible:outline-2 focus-visible:outline-[var(--aqua)]" : ""}`}
      title={how}
    >
      <div
        className="relative grid aspect-square w-full place-items-center rounded-[12px] transition-[filter] group-hover:brightness-125"
        style={{ background: have ? `radial-gradient(70% 70% at 50% 45%, color-mix(in srgb, ${def.accent} 28%, transparent), transparent 75%), var(--surface-3)` : "var(--surface-3)" }}
      >
        <img src={`/charms/${def.id}.png`} alt="" className="h-[86%] w-[86%] object-contain" style={have ? undefined : { filter: "grayscale(1) brightness(0.6)", opacity: 0.45 }} />
        {!have && (
          <span className="text-fg-2 absolute" aria-hidden>
            <LockIcon size={13} />
          </span>
        )}
      </div>
      <div className={`text-[11px] leading-[13px] font-semibold ${have ? "" : "text-fg-3"}`}>{def.name}</div>
      {have ? (
        <div className="text-[10px] leading-[12px] opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" style={{ color: "var(--aqua)" }}>
          Try it on
        </div>
      ) : (
        <>
          <div className="text-fg-3 line-clamp-2 text-[10px] leading-[12px]">{note.line}</div>
          {note.progress && (
            <div className="num text-fg-2 text-[10px] leading-[12px] font-semibold">{note.progress.label}</div>
          )}
        </>
      )}
    </Tag>
  );
}
