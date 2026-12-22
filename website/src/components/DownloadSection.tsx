import { useMemo, useState } from "react";
import {
  ArrowDownToLine,
  Calendar,
  Check,
  Copy,
  ExternalLink,
  ShieldCheck,
} from "lucide-react";
import { RELEASES_URL } from "../data/content";
import { detectVisitorOs, type ReleaseDownloads } from "../hooks/useLatestRelease";
import { AppleIcon, WindowsIcon } from "./Icons";

interface DownloadSectionProps {
  release: ReleaseDownloads;
}

const QUARANTINE_CMD = "xattr -dr com.apple.quarantine /Applications/Minums.app";

function formatReleaseDate(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export function DownloadSection({ release }: DownloadSectionProps) {
  const os = useMemo(() => detectVisitorOs(), []);
  const [guideOs, setGuideOs] = useState<"mac" | "windows">(
    os === "windows" ? "windows" : "mac"
  );
  const [copied, setCopied] = useState(false);
  const formattedDate = useMemo(() => formatReleaseDate(release.publishedAt), [release.publishedAt]);

  const handleCopy = () => {
    navigator.clipboard?.writeText(QUARANTINE_CMD).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <section
      id="download"
      className="pastel-stage-soft scroll-mt-20 border-t border-line py-20 sm:py-28"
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

          {/* Release Metadata & Trust Strip */}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1 text-[12px] font-medium text-fg-2 shadow-2xs">
              <ShieldCheck className="h-3.5 w-3.5 text-mint" />
              <span>MIT Open Source</span>
            </span>
            {formattedDate && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1 text-[12px] font-medium text-fg-2 shadow-2xs">
                <Calendar className="h-3.5 w-3.5 text-aqua" />
                <span>Updated {formattedDate}</span>
              </span>
            )}
            <a
              href={RELEASES_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-3 py-1 text-[12px] font-medium text-fg-2 shadow-2xs transition-colors hover:border-line-strong hover:text-aqua"
            >
              <span>Release notes</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* macOS card */}
          <div
            className={`surface-card flex flex-col justify-between rounded-[24px] p-6 sm:p-8 ${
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
                  <span className="shrink-0 rounded-full border border-aqua/25 bg-[#e7f8fd] px-2.5 py-0.5 text-[11.5px] font-semibold text-[#0891c7]">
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
                className="btn-ink h-11 w-full justify-between px-4 text-[13px] whitespace-nowrap sm:px-5 sm:text-[14px]"
              >
                <span className="inline-flex items-center gap-2">
                  <ArrowDownToLine className="h-4 w-4 shrink-0" />
                  <span>
                    Apple Silicon<span className="hidden sm:inline"> (M1 or newer)</span>
                  </span>
                </span>
                <span className="tabular font-mono text-[11.5px] opacity-75">
                  {release.macArmSize ? `${release.macArmSize} · .dmg` : ".dmg"}
                </span>
              </a>

              <a
                href={release.macIntel}
                className="btn-secondary h-11 w-full justify-between px-4 text-[13px] whitespace-nowrap sm:px-5 sm:text-[14px]"
              >
                <span className="inline-flex items-center gap-2">
                  <ArrowDownToLine className="h-4 w-4 shrink-0 text-fg-2" />
                  <span>Intel Mac</span>
                </span>
                <span className="tabular font-mono text-[11.5px] text-fg-3">
                  {release.macIntelSize ? `${release.macIntelSize} · .dmg` : ".dmg"}
                </span>
              </a>

              <p className="pt-1 text-[12px] text-fg-3">
                Not sure? Check Apple menu → About This Mac: “Apple M…” means Apple Silicon.
              </p>
            </div>
          </div>

          {/* Windows card */}
          <div
            className={`surface-card flex flex-col justify-between rounded-[24px] p-6 sm:p-8 ${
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
                  <span className="shrink-0 rounded-full border border-aqua/25 bg-[#e7f8fd] px-2.5 py-0.5 text-[11.5px] font-semibold text-[#0891c7]">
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
                className="btn-ink h-11 w-full justify-between px-4 text-[13px] whitespace-nowrap sm:px-5 sm:text-[14px]"
              >
                <span className="inline-flex items-center gap-2">
                  <ArrowDownToLine className="h-4 w-4 shrink-0" />
                  <span>
                    Windows Installer<span className="hidden sm:inline"> (recommended)</span>
                  </span>
                </span>
                <span className="tabular font-mono text-[11.5px] opacity-75">
                  {release.winExeSize ? `${release.winExeSize} · .exe` : "-Setup.exe"}
                </span>
              </a>

              <a
                href={release.winMsi}
                className="btn-secondary h-11 w-full justify-between px-4 text-[13px] whitespace-nowrap sm:px-5 sm:text-[14px]"
              >
                <span className="inline-flex items-center gap-2">
                  <ArrowDownToLine className="h-4 w-4 shrink-0 text-fg-2" />
                  <span>
                    Windows MSI<span className="hidden sm:inline"> (for managed PCs)</span>
                  </span>
                </span>
                <span className="tabular font-mono text-[11.5px] text-fg-3">
                  {release.winMsiSize ? `${release.winMsiSize} · .msi` : ".msi"}
                </span>
              </a>

              <p className="pt-1 text-[12px] text-fg-3">
                System tray icon included; optional launch at login in Settings.
              </p>
            </div>
          </div>
        </div>

        {/* Calm OS-Scoped First-Launch Quick Guide */}
        <div className="surface-card mt-5 rounded-[22px] p-6 sm:p-7">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <p className="text-[11.5px] font-semibold uppercase tracking-[0.1em] text-aqua">
                First-launch guide (unsigned open-source builds)
              </p>
              <h4 className="font-display mt-1 text-[16px] font-semibold text-fg">
                {guideOs === "mac"
                  ? "Quick 3-step setup on macOS (run once)"
                  : "Quick 3-step setup on Windows (run once)"}
              </h4>
            </div>

            <div
              role="tablist"
              aria-label="First-launch instructions by operating system"
              className="inline-flex self-start rounded-full border border-line bg-bg-soft p-1 sm:self-auto"
            >
              <button
                type="button"
                role="tab"
                aria-selected={guideOs === "mac"}
                onClick={() => setGuideOs("mac")}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[12.5px] font-medium transition-colors ${
                  guideOs === "mac"
                    ? "bg-white text-fg shadow-xs ring-1 ring-black/[0.06]"
                    : "text-fg-3 hover:text-fg"
                }`}
              >
                <AppleIcon className="h-3.5 w-3.5" />
                <span>macOS</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={guideOs === "windows"}
                onClick={() => setGuideOs("windows")}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[12.5px] font-medium transition-colors ${
                  guideOs === "windows"
                    ? "bg-white text-fg shadow-xs ring-1 ring-black/[0.06]"
                    : "text-fg-3 hover:text-fg"
                }`}
              >
                <WindowsIcon className="h-3.5 w-3.5" />
                <span>Windows</span>
              </button>
            </div>
          </div>

          {guideOs === "mac" ? (
            <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-center">
              <ol className="space-y-2.5 text-[13.5px] text-fg-2 lg:col-span-6">
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#e7f8fd] font-mono text-[11px] font-bold text-[#0891c7]">
                    1
                  </span>
                  <span>
                    Open the <code className="font-mono text-[12.5px] text-fg">.dmg</code> and drag{" "}
                    <strong className="font-semibold text-fg">Minums</strong> into Applications.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#e7f8fd] font-mono text-[11px] font-bold text-[#0891c7]">
                    2
                  </span>
                  <span>
                    If Apple Silicon Gatekeeper says “Minums is damaged”, click{" "}
                    <strong className="font-semibold text-fg">Cancel</strong> (builds aren&apos;t
                    notarized with a paid Apple cert yet).
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#e7f8fd] font-mono text-[11px] font-bold text-[#0891c7]">
                    3
                  </span>
                  <span>Paste this one-liner in Terminal once, then launch Minums normally.</span>
                </li>
              </ol>

              <div className="lg:col-span-6">
                <div className="flex items-center justify-between gap-2 rounded-xl bg-[#0f172a] px-3.5 py-3 text-slate-100 shadow-sm">
                  <code className="overflow-x-auto whitespace-nowrap font-mono text-[11.5px] text-slate-100">
                    {QUARANTINE_CMD}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-[11.5px] font-semibold text-sky-300 transition-colors hover:bg-white/18"
                    aria-label="Copy macOS quarantine command"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <ol className="mt-5 grid gap-3 text-[13.5px] text-fg-2 sm:grid-cols-3">
              <li className="rounded-xl border border-line bg-bg-soft p-3.5">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-[#e7f8fd] font-mono text-[11px] font-bold text-[#0891c7]">
                  1
                </span>
                <p className="mt-2">
                  Run <strong className="font-semibold text-fg">Minums-Setup.exe</strong> (per-user,
                  no admin prompt needed).
                </p>
              </li>
              <li className="rounded-xl border border-line bg-bg-soft p-3.5">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-[#e7f8fd] font-mono text-[11px] font-bold text-[#0891c7]">
                  2
                </span>
                <p className="mt-2">
                  If Windows SmartScreen appears, click{" "}
                  <strong className="font-semibold text-fg">More info</strong>.
                </p>
              </li>
              <li className="rounded-xl border border-line bg-bg-soft p-3.5">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-[#e7f8fd] font-mono text-[11px] font-bold text-[#0891c7]">
                  3
                </span>
                <p className="mt-2">
                  Choose <strong className="font-semibold text-fg">Run anyway</strong>—future
                  in-app updates verify cryptographic signatures automatically.
                </p>
              </li>
            </ol>
          )}
        </div>
      </div>
    </section>
  );
}
