import { Camera, Cpu, Info, ScanLine } from "lucide-react";

const SCAN_STEPS = [
  {
    icon: Camera,
    step: "01",
    title: "Guided 3-ring capture",
    description:
      "Take roughly 36 photos across eye-level, angled-above, and flipped rings using your webcam—or import photos shot on your phone.",
  },
  {
    icon: ScanLine,
    step: "02",
    title: "Live photo quality validation",
    description:
      "Minums inspects every frame as you capture for blur, uneven lighting, and redundant angles before reconstruction starts.",
  },
  {
    icon: Cpu,
    step: "03",
    title: "On-device 3D reconstruction",
    description:
      "Builds your textured .glb model right on your Mac with Apple Object Capture. Photos never leave your computer.",
  },
];

export function SmartScanner() {
  return (
    <section id="scanner" className="scroll-mt-20 border-t border-line bg-bg-soft py-24 sm:py-32">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="text-[12.5px] font-semibold uppercase tracking-[0.12em] text-aqua">
              Smart Scanner
            </p>
            <h2 className="font-display mt-3 text-3xl font-semibold tracking-[-0.03em] text-fg sm:text-4xl">
              Bring your physical bottle onto your desk.
            </h2>
            <p className="mt-4 text-[15px] leading-relaxed text-fg-2">
              Photograph your everyday water bottle from around the rim and turn it into a
              textured 3D companion inside Minums—complete with a procedural water volume
              matched to its real capacity.
            </p>

            <div className="mt-8 space-y-5">
              {SCAN_STEPS.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.step} className="flex items-start gap-4">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-white text-aqua shadow-xs">
                      <Icon className="h-[18px] w-[18px]" strokeWidth={1.9} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11.5px] text-fg-3">{item.step}</span>
                        <h3 className="font-display text-[15.5px] font-semibold text-fg">
                          {item.title}
                        </h3>
                      </div>
                      <p className="mt-1 text-[13.5px] leading-relaxed text-fg-2">
                        {item.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="surface-card mt-8 rounded-2xl p-4 text-[13px] leading-relaxed text-fg-2">
              <div className="flex items-start gap-2.5">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-aqua" />
                <div>
                  <p className="font-semibold text-fg">Platform &amp; surface note</p>
                  <p className="mt-1">
                    On-device scanning uses Apple Object Capture and requires{" "}
                    <span className="font-medium text-fg">macOS 13+ on Apple Silicon</span>. Matte,
                    printed, or powder-coated bottles scan best (shiny steel or clear plastic
                    reflect light). On Windows and Intel Macs, you can still use all built-in
                    bottles or import any{" "}
                    <code className="rounded bg-surface-3 px-1 py-0.5 font-mono text-[12px] text-fg">
                      .glb
                    </code>{" "}
                    model.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="app-frame overflow-hidden rounded-[24px]">
              <div className="flex h-9 items-center justify-between border-b border-black/[0.06] bg-[#f4f6f9] px-4">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-black/15" />
                  <span className="h-2.5 w-2.5 rounded-full bg-black/15" />
                  <span className="h-2.5 w-2.5 rounded-full bg-black/15" />
                </div>
                <span className="truncate px-2 text-[11.5px] font-medium text-fg-3">
                  Bottle Studio — Scan your bottle
                </span>
                <span className="w-10" aria-hidden="true" />
              </div>

              <img
                src="/images/screenshots/scanner.webp"
                alt="Minums Smart Scanner Prepare screen in Light Mode showing the 3-ring 36-photo guide"
                width={1920}
                height={1200}
                loading="lazy"
                className="block h-auto w-full"
              />
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="surface-card rounded-xl px-4 py-3.5">
                <p className="tabular font-display text-lg font-semibold text-fg">3 rings</p>
                <p className="mt-0.5 text-[12.5px] text-fg-3">
                  Eye level, angled above, and flipped base
                </p>
              </div>
              <div className="surface-card rounded-xl px-4 py-3.5">
                <p className="tabular font-display text-lg font-semibold text-fg">0 uploads</p>
                <p className="mt-0.5 text-[12.5px] text-fg-3">
                  Reconstructed locally via Object Capture
                </p>
              </div>
              <div className="surface-card rounded-xl px-4 py-3.5">
                <p className="tabular font-display text-lg font-semibold text-fg">glTF / .glb</p>
                <p className="mt-0.5 text-[12.5px] text-fg-3">
                  Import existing 3D bottles on macOS &amp; Windows
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
