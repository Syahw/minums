const STEPS = [
  {
    number: "01",
    title: "Set your daily rhythm",
    description:
      "Pick your own daily goal, usual glass size, active hours, quiet hours, and day rollover for late nights.",
  },
  {
    number: "02",
    title: "Sip when nudged",
    description:
      "The compact pill expands at the right moment with a suggested amount. Log in one click, snooze, or dismiss without losing focus.",
  },
  {
    number: "03",
    title: "Watch your bottle level",
    description:
      "Every drink draws from your active 3D bottle. Tap Refill when you top it up, or log coffee and other drinks separately.",
  },
  {
    number: "04",
    title: "Build streaks & unlock charms",
    description:
      "Wrap up each day with a summary, review your drinking patterns in Insights, and hang newly earned 3D charms on your bottle.",
  },
];

export function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-20 border-t border-line bg-bg py-24 sm:py-32">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="max-w-2xl">
          <p className="text-[12.5px] font-semibold uppercase tracking-[0.12em] text-aqua">
            How It Works
          </p>
          <h2 className="font-display mt-3 text-3xl font-semibold tracking-[-0.03em] text-fg sm:text-4xl">
            Four quiet habits that run in the background.
          </h2>
        </div>

        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step) => (
            <div key={step.number} className="surface-card flex flex-col rounded-2xl p-6">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#e7f8fd] font-mono text-[11.5px] font-semibold text-[#0891c7]">
                {step.number}
              </span>
              <h3 className="font-display mt-4 text-[16.5px] font-semibold tracking-[-0.015em] text-fg">
                {step.title}
              </h3>
              <p className="mt-2.5 text-[14px] leading-relaxed text-fg-2">{step.description}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
