const STEPS = [
  {
    number: "01",
    title: "Set your daily rhythm",
    description:
      "Pick your daily goal, glass size, active hours, quiet hours, and late-night rollover.",
  },
  {
    number: "02",
    title: "Sip when nudged",
    description:
      "Log in one click, snooze, or dismiss from the floating pill without losing focus.",
  },
  {
    number: "03",
    title: "Watch your bottle level",
    description:
      "Drinks empty your active 3D bottle in real time—tap Refill whenever you top up.",
  },
  {
    number: "04",
    title: "Unlock 3D charms",
    description:
      "Build streaks, review local Insights, and hang newly earned charms on your bottle.",
  },
];

export function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-20 border-t border-line bg-bg py-20 sm:py-24">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div className="max-w-xl">
            <p className="text-[12.5px] font-semibold uppercase tracking-[0.12em] text-aqua">
              How It Works
            </p>
            <h2 className="font-display mt-2.5 text-2xl font-semibold tracking-[-0.03em] text-fg sm:text-3xl">
              Four quiet habits that run in the background.
            </h2>
          </div>
          <p className="max-w-sm text-[13.5px] text-fg-2">
            No onboarding maze—install, set your goal once, and let Minums stay out of your way.
          </p>
        </div>

        <ol className="relative mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {/* Subtle connecting hairline on desktop */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-4 right-12 left-12 hidden h-px bg-gradient-to-r from-aqua/40 via-black/10 to-aqua/40 lg:block"
          />
          {STEPS.map((step) => (
            <li key={step.number} className="relative flex flex-col">
              <div className="flex items-center gap-3">
                <span className="relative z-10 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-aqua/25 bg-[#e7f8fd] font-mono text-[11.5px] font-bold text-[#0891c7]">
                  {step.number}
                </span>
                <h3 className="font-display text-[15.5px] font-semibold tracking-[-0.015em] text-fg">
                  {step.title}
                </h3>
              </div>
              <p className="mt-2.5 pl-11 text-[13.5px] leading-relaxed text-fg-2 lg:pl-0">
                {step.description}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
