import { useMemo, useState } from "react";
import { ArrowDownToLine, Check, Copy, ExternalLink, ShieldAlert } from "lucide-react";
import { RELEASES_URL } from "../data/content";
import { detectVisitorOs, type ReleaseDownloads } from "../hooks/useLatestRelease";
import { AppleIcon, WindowsIcon } from "./Icons";

interface DownloadSectionProps {
  release: ReleaseDownloads;
}

const QUARANTINE_CMD = "xattr -dr com.apple.quarantine /Applications/Minums.app";

export function DownloadSection({ release }: DownloadSectionProps) {
  const os = useMemo(() => detectVisitorOs(), []);
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard?.writeText(QUARANTINE_CMD).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <section
      id="download"
      className="pastel-stage-soft scroll-mt-20 border-t border-line py-24 sm:py-32"
    >
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-[12.5px] font-semibold uppercase tracking-[0.12em] text-aqua">
            Download
          </p>
          <h2 className="font-display mt-3 text-3xl font-semibold tracking-[-0.03em] text-fg sm:text-4xl">
            Get Minums for your desktop.
          </h2>
          <p className="mt-4 text-[15.5px] leading-relaxed text-fg-2">
            Free, open source, and offline. Currently serving{" "}
            <a
              href={release.releaseUrl}
              target="_blank"
              rel="noreferrer"
              className="tabular font-semibold text-fg underline decoration-black/25 underline-offset-4 transition-colors hover:text-aqua"
            >
              Minums v{release.version}
            </a>{" "}
            from GitHub Releases, with built-in signed updates for future versions.
          </p>
        </div>

        <div className="mt-12 grid gap-5 lg:grid-cols-2">
          {/* macOS card */}
          <div
            className={`surface-card flex flex-col justify-between rounded-[24px] p-7 sm:p-8 ${
              os === "mac" ? "ring-2 ring-aqua/35" : ""
            }`}
          >
            <div>
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-line bg-bg-soft text-fg">
                    <AppleIcon className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="font-display text-xl font-semibold text-fg">macOS</h3>
                    <p className="text-[13px] text-fg-3">macOS 11 Big Sur or later</p>
                  </div>
                </div>
                {os === "mac" && (
                  <span className="rounded-full border border-aqua/25 bg-[#e7f8fd] px-2.5 py-0.5 text-[11.5px] font-semibold text-[#0891c7]">
                    Your OS
                  </span>
                )}
              </div>

              <p className="mt-5 text-[14px] leading-relaxed text-fg-2">
                Download the <code className="font-mono text-[13px] text-fg">.dmg</code> and drag{" "}
                <strong className="font-semibold text-fg">Minums</strong> into Applications. Menu
                bar extra included—no Dock clutter. On-device 3D bottle scanning requires macOS 13+
                on Apple Silicon.
              </p>
            </div>

            <div className="mt-7 space-y-2.5">
              <a
                href={release.macArm}
                className="btn-ink h-11 w-full justify-between px-5 text-[14px]"
              >
                <span className="inline-flex items-center gap-2">
                  <ArrowDownToLine className="h-4 w-4" />
                  Apple Silicon (M1 or newer)
                </span>
                <span className="font-mono text-[12px] opacity-75">.dmg</span>
              </a>

              <a
                href={release.macIntel}
                className="btn-secondary h-11 w-full justify-between px-5 text-[14px]"
              >
                <span className="inline-flex items-center gap-2">
                  <ArrowDownToLine className="h-4 w-4 text-fg-2" />
                  Intel Mac
                </span>
                <span className="font-mono text-[12px] text-fg-3">.dmg</span>
              </a>

              <p className="pt-1 text-[12px] text-fg-3">
                Not sure? Check Apple menu → About This Mac: “Apple M…” means Apple Silicon.
              </p>
            </div>
          </div>

          {/* Windows card */}
          <div
            className={`surface-card flex flex-col justify-between rounded-[24px] p-7 sm:p-8 ${
              os === "windows" ? "ring-2 ring-aqua/35" : ""
            }`}
          >
            <div>
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-line bg-bg-soft text-fg">
                    <WindowsIcon className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="font-display text-xl font-semibold text-fg">Windows</h3>
                    <p className="text-[13px] text-fg-3">Windows 10 &amp; 11 (64-bit)</p>
                  </div>
                </div>
                {os === "windows" && (
                  <span className="rounded-full border border-aqua/25 bg-[#e7f8fd] px-2.5 py-0.5 text-[11.5px] font-semibold text-[#0891c7]">
                    Your OS
                  </span>
                )}
              </div>

              <p className="mt-5 text-[14px] leading-relaxed text-fg-2">
                Per-user installer requires no admin rights and installs the WebView2 runtime
                automatically if needed. Includes Bottle Studio, 3D charms, and{" "}
                <code className="font-mono text-[13px] text-fg">.glb</code> bottle import.
              </p>
            </div>

            <div className="mt-7 space-y-2.5">
              <a
                href={release.winExe}
                className="btn-ink h-11 w-full justify-between px-5 text-[14px]"
              >
                <span className="inline-flex items-center gap-2">
                  <ArrowDownToLine className="h-4 w-4" />
                  Windows Installer (recommended)
                </span>
                <span className="font-mono text-[12px] opacity-75">-Setup.exe</span>
              </a>

              <a
                href={release.winMsi}
                className="btn-secondary h-11 w-full justify-between px-5 text-[14px]"
              >
                <span className="inline-flex items-center gap-2">
                  <ArrowDownToLine className="h-4 w-4 text-fg-2" />
                  Windows MSI (for managed PCs)
                </span>
                <span className="font-mono text-[12px] text-fg-3">.msi</span>
              </a>

              <p className="pt-1 text-[12px] text-fg-3">
                System tray icon included; optional launch at login in Settings.
              </p>
            </div>
          </div>
        </div>

        {/* Honest First-Launch Note */}
        <div className="surface-card mt-5 rounded-2xl p-6 sm:p-7">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex items-start gap-3.5 lg:max-w-xl">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-warm" />
              <div>
                <h4 className="text-[14.5px] font-semibold text-fg">
                  First-launch note (unsigned open-source builds)
                </h4>
                <p className="mt-1 text-[13.5px] leading-relaxed text-fg-2">
                  Minums isn&apos;t signed with a paid Apple or Microsoft certificate yet, so your
                  OS will warn you once after downloading:
                </p>
                <ul className="mt-2.5 space-y-1.5 text-[13px] text-fg-2">
                  <li>
                    <strong className="font-semibold text-fg">macOS:</strong> Apple Silicon Macs
                    may say{" "}
                    <span className="font-medium text-fg">
                      “Minums is damaged and can&apos;t be opened.”
                    </span>{" "}
                    It isn&apos;t damaged—click <span className="font-medium text-fg">Cancel</span>,
                    drag Minums into Applications, and run the Terminal command on the right once.
                  </li>
                  <li>
                    <strong className="font-semibold text-fg">Windows:</strong> If SmartScreen
                    appears, choose <span className="font-medium text-fg">More info → Run anyway</span>.
                  </li>
                </ul>
              </div>
            </div>

            <div className="flex flex-col gap-2 lg:w-[465px] lg:shrink-0">
              <span className="text-[11.5px] font-medium text-fg-3">
                macOS first-launch Terminal command (run once)
              </span>
              <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-bg-soft px-3.5 py-2.5">
                <code className="overflow-x-auto whitespace-nowrap font-mono text-[11.5px] text-fg">
                  {QUARANTINE_CMD}
                </code>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-fg-3 transition-colors hover:bg-black/[0.06] hover:text-fg"
                  aria-label="Copy macOS quarantine command"
                  title="Copy command"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-mint" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
              <a
                href={RELEASES_URL}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex items-center gap-1.5 self-start text-[12.5px] font-medium text-fg-2 transition-colors hover:text-aqua"
              >
                <span>View all releases &amp; notes on GitHub</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
