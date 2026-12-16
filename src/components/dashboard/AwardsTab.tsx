import { motion } from "motion/react";
import { useState } from "react";
import { ChallengesView } from "../awards/ChallengesView";
import { CollectionsView } from "../awards/CollectionsView";
import { HistoryView } from "../awards/HistoryView";
import { Empty, Loading } from "../insights/parts";
import { useInsight } from "../insights/useInsight";
import { Segmented } from "../ui/Controls";
import { CHARMS } from "../../charms/catalog";
import { ACHIEVEMENTS } from "../../lib/achievements";
import { fmtVolume } from "../../lib/format";
import { useStore } from "../../lib/store";
import { Medal } from "../ui/Medal";
import { ProgressBar } from "../ui/ProgressBar";

type View = "challenges" | "medals" | "collections" | "history";
const VIEWS: { value: View; label: string }[] = [
  { value: "challenges", label: "Challenges" },
  { value: "medals", label: "Medals" },
  { value: "collections", label: "Collections" },
  { value: "history", label: "History" },
];

/** Awards: challenges (daily, weekly, monthly, seasonal), medals, charm collections and history. */
export function AwardsTab() {
  const [view, setView] = useState<View>("challenges");
  const board = useInsight((b) => b.rewardsBoard(), []);
  const owned = useStore((s) => s.snapshot?.charms.map((c) => c.charmId).join(",") ?? "").split(",").filter(Boolean);
  return (
    <div className="flex flex-col gap-4">
      <Segmented size="sm" label="Awards view" value={view} options={VIEWS} onChange={setView} />
      {view === "medals" ? (
        <MedalsView />
      ) : board.state === "loading" ? (
        <Loading />
      ) : board.state === "error" ? (
        <Empty title="Awards couldn't be loaded">Try again in a moment.</Empty>
      ) : view === "challenges" ? (
        <ChallengesView board={board.data} owned={owned} />
      ) : view === "collections" ? (
        <CollectionsView collections={board.data.collections} owned={owned} />
      ) : (
        <HistoryView history={board.data.history} />
      )}
    </div>
  );
}

type MedalFilter = "all" | "earned" | "locked";
const MEDAL_FILTERS: { value: MedalFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "earned", label: "Earned" },
  { value: "locked", label: "Still to earn" },
];

function MedalsView() {
  const snap = useStore((s) => s.snapshot);
  const [filter, setFilter] = useState<MedalFilter>("all");
  if (!snap) return null;
  const unlocked = new Map(snap.achievements.map((a) => [a.id, a.unlockedAt]));
  const count = snap.achievements.filter((a) => a.unlockedAt != null).length;
  const shown = ACHIEVEMENTS.filter((m) => filter === "all" || (filter === "earned") === (unlocked.get(m.id) != null));

  return (
    <div className="flex flex-col gap-3">
      <section className="px-1">
        <div className="flex items-baseline justify-between">
          <h3 className="text-[15px] font-semibold">Medals</h3>
          <span className="num text-fg-2 text-[12px]">
            {count} of {ACHIEVEMENTS.length}
          </span>
        </div>
        <ProgressBar value={count / ACHIEVEMENTS.length} height={4} className="mt-2" />
      </section>
      <div className="flex gap-1" role="tablist" aria-label="Show medals">
        {MEDAL_FILTERS.map((f) => {
          const on = f.value === filter;
          return (
            <button
              key={f.value}
              role="tab"
              aria-selected={on}
              onClick={() => setFilter(f.value)}
              className="h-6 rounded-full px-2.5 text-[11.5px] font-medium transition-colors"
              style={
                on
                  ? { background: "color-mix(in srgb, var(--aqua) 18%, transparent)", color: "var(--aqua)", boxShadow: "inset 0 0 0 1px color-mix(in srgb, var(--aqua) 40%, transparent)" }
                  : { color: "var(--text-2)", boxShadow: "inset 0 0 0 1px var(--line)" }
              }
            >
              {f.label}
            </button>
          );
        })}
      </div>

      {shown.length ? (
        <section className="grid grid-cols-3 gap-2">
          {shown.map((meta, i) => {
            const at = unlocked.get(meta.id) ?? null;
            const on = at != null;
            return (
              <motion.div
                key={meta.id}
                className="panel flex flex-col items-center px-2 pt-3 pb-2.5 text-center"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.025 }}
                whileHover={on ? { y: -2 } : undefined}
                title={on ? `Unlocked ${new Date(at).toLocaleDateString()}` : "Locked"}
              >
                <motion.div whileHover={on ? { rotate: [0, -8, 8, 0], transition: { duration: 0.5 } } : undefined}>
                  <Medal meta={meta} unlocked={on} size={52} />
                </motion.div>
                <div className={`mt-1.5 text-[12px] leading-4 font-semibold ${on ? "" : "text-fg-3"}`}>{meta.title}</div>
                <div className="text-fg-3 mt-0.5 text-[10.5px] leading-[13px]">{meta.description}</div>
                <CharmReward achievement={meta.id} earned={on} />
              </motion.div>
            );
          })}
        </section>
      ) : (
        <Empty title={filter === "earned" ? "No medals yet" : "Every medal earned"}>{filter === "earned" ? "Log your first drink to earn one." : "Nice work."}</Empty>
      )}

      <section className="panel num grid grid-cols-2 gap-y-3 px-4 py-3">
        <Stat label="All-time" value={fmtVolume(snap.lifetime.totalMl)} />
        <Stat label="Drinks logged" value={String(snap.lifetime.drinks)} />
        <Stat label="Days tracked" value={String(snap.lifetime.daysTracked)} />
        <Stat label="Longest streak" value={`${snap.streak.longest} day${snap.streak.longest === 1 ? "" : "s"}`} />
      </section>
    </div>
  );
}

/** The charm an achievement earns, as a little keyring tag. */
function CharmReward({ achievement, earned }: { achievement: string; earned: boolean }) {
  const charm = CHARMS.find((c) => c.unlock?.kind === "achievement" && c.unlock.id === achievement);
  if (!charm) return null;
  return (
    <div
      className="mt-1.5 flex items-center gap-1 rounded-full py-0.5 pr-2 pl-0.5 text-[10px] font-medium"
      style={{ background: "var(--surface-3)", color: earned ? "var(--text)" : "var(--text-3)" }}
      title={earned ? `You earned the ${charm.name} charm` : `Earns the ${charm.name} charm`}
    >
      <img src={`/charms/${charm.id}.png`} alt="" className="h-4 w-4 object-contain" style={earned ? undefined : { filter: "grayscale(1)", opacity: 0.5 }} />
      {charm.name}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-fg-3 text-[11px]">{label}</div>
      <div className="text-[16px] font-semibold">{value}</div>
    </div>
  );
}
