import {
  MousePointerClick,
  Clock,
  Focus,
  Monitor,
  ShieldCheck,
  RefreshCw,
} from "lucide-react";

const FEATURES = [
  {
    icon: MousePointerClick,
    tint: "bg-[#e7f8fd] text-[#0891c7]",
    title: "One click to log",
    description:
      "Tap + on the compact island to log your usual glass. No window to switch to, no form to fill out, and one-tap Undo if you misclick.",
  },
  {
    icon: Clock,
    tint: "bg-[#fff4e6] text-[#d97706]",
    title: "Reminders that read the room",
    description:
      "Never fires outside active hours or during quiet time. Detects when you step away and won't ambush you with a backlog when you wake your laptop.",
  },
  {
    icon: Focus,
    tint: "bg-[#f3eeff] text-[#7c3aed]",
    title: "Never steals keyboard focus",
    description:
      "Reminders expand smoothly above your work without pulling focus from your code editor, browser, or full-flow writing.",
  },
  {
    icon: Monitor,
    tint: "bg-[#e8f9f3] text-[#0d9488]",
    title: "Lives where you put it",
    description:
      "Drag the island anywhere—its position is remembered per display, and near the bottom edge it expands upward. Native menu bar extra on macOS, tray icon on Windows.",
  },
  {
    icon: ShieldCheck,
    tint: "bg-[#ffeef4] text-[#db2777]",
    title: "Offline and private by default",
    description:
      "No account, no cloud, no analytics. Your hydration log, streaks, and bottle designs live in a local SQLite database on your machine.",
  },
  {
    icon: RefreshCw,
    tint: "bg-[#eef4ff] text-[#2563eb]",
    title: "Signed, effortless updates",
    description:
      "Optional automatic checks against GitHub Releases verify the maintainer's cryptographic signature before installing and relaunching.",
  },
];

export function Features() {
  return (
    <section id="features" className="scroll-mt-20 border-t border-line bg-bg-soft py-24 sm:py-32">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="max-w-2xl">
          <p className="text-[12.5px] font-semibold uppercase tracking-[0.12em] text-aqua">
            Thoughtful Desktop Craft
          </p>
          <h2 className="font-display mt-3 text-3xl font-semibold tracking-[-0.03em] text-fg sm:text-4xl">
            A calm companion, not notification spam.
          </h2>
          <p className="mt-4 text-[15.5px] leading-relaxed text-fg-2">
            Built natively with Tauri 2 and Rust so it stays light on memory and CPU while
            behaving like a first-class citizen on macOS and Windows.
          </p>
        </div>

        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <div
                key={feature.title}
                className="surface-card rounded-2xl p-6 transition-shadow hover:shadow-md"
              >
                <div
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-xl ${feature.tint}`}
                >
                  <Icon className="h-[18px] w-[18px]" strokeWidth={1.9} />
                </div>
                <h3 className="font-display mt-5 text-[16.5px] font-semibold tracking-[-0.015em] text-fg">
                  {feature.title}
                </h3>
                <p className="mt-2 text-[14px] leading-relaxed text-fg-2">
                  {feature.description}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
