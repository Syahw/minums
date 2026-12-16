import { useState } from "react";
import { ArrowDownToLine, Menu, X } from "lucide-react";
import { REPO_URL } from "../data/content";
import { GitHubIcon } from "./Icons";

const NAV_LINKS = [
  { href: "#island", label: "Overview" },
  { href: "#features", label: "Features" },
  { href: "#bottle-studio", label: "Studio" },
  { href: "#scanner", label: "Scanner" },
  { href: "#faq", label: "FAQ" },
];

export function Navbar() {
  const [open, setOpen] = useState(false);

  return (
    <header className="fixed inset-x-0 top-0 z-50 px-4 pt-3.5 sm:px-8">
      <div className="mx-auto flex h-12 max-w-6xl items-center justify-between">
        {/* Left: minimal brand mark */}
        <a
          href="#"
          className="glass-pill inline-flex h-10 items-center gap-2 rounded-full px-3.5 text-fg transition-transform hover:scale-[1.01]"
        >
          <img
            src="/minums.svg"
            alt="Minums icon"
            width={22}
            height={22}
            className="h-[22px] w-[22px] rounded-[6px]"
          />
          <span className="font-display text-[13.5px] font-bold tracking-[0.04em]">MINUMS</span>
        </a>

        {/* Center: floating pill navigation */}
        <nav
          aria-label="Primary"
          className="glass-pill hidden h-10 items-center gap-1 rounded-full p-1 md:flex"
        >
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="rounded-full px-3.5 py-1.5 text-[12.5px] font-medium text-fg-2 transition-colors hover:bg-black/[0.05] hover:text-fg"
            >
              {link.label}
            </a>
          ))}
        </nav>

        {/* Right: Download + GitHub */}
        <div className="hidden items-center gap-2 md:flex">
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="glass-pill inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-medium text-fg-2 transition-colors hover:text-fg"
            aria-label="Minums on GitHub"
          >
            <GitHubIcon className="h-3.5 w-3.5" />
            <span>GitHub</span>
          </a>
          <a href="#download" className="btn-ink h-10 px-4 text-[12.5px]">
            <ArrowDownToLine className="h-3.5 w-3.5" />
            <span>Download</span>
          </a>
        </div>

        {/* Mobile menu button */}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="glass-pill inline-flex h-10 w-10 items-center justify-center rounded-full text-fg md:hidden"
          aria-expanded={open}
          aria-label="Toggle navigation menu"
        >
          {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </div>

      {open && (
        <div className="glass-pill mx-auto mt-2 max-w-6xl rounded-2xl p-4 md:hidden">
          <nav className="flex flex-col gap-1" aria-label="Mobile">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="rounded-xl px-3 py-2.5 text-[14px] font-medium text-fg-2 transition-colors hover:bg-black/[0.04] hover:text-fg"
              >
                {link.label}
              </a>
            ))}
          </nav>
          <div className="mt-3 flex items-center gap-2 border-t border-line pt-3">
            <a
              href="#download"
              onClick={() => setOpen(false)}
              className="btn-ink h-10 flex-1 text-[13px]"
            >
              Download
            </a>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary h-10 px-4 text-[13px]"
            >
              <GitHubIcon className="h-4 w-4" />
              GitHub
            </a>
          </div>
        </div>
      )}
    </header>
  );
}
