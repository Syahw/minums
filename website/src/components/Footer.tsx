import { ISSUES_URL, RELEASES_URL, REPO_URL } from "../data/content";
import { GitHubIcon } from "./Icons";

export function Footer() {
  return (
    <footer className="border-t border-line bg-bg-soft py-14">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="flex flex-col justify-between gap-8 md:flex-row md:items-center">
          <div className="flex items-start gap-3">
            <img
              src="/minums.svg"
              alt="Minums icon"
              width={32}
              height={32}
              className="h-8 w-8 rounded-[8px]"
            />
            <div>
              <p className="font-display text-[15px] font-bold tracking-tight text-fg">Minums</p>
              <p className="mt-0.5 text-[13px] text-fg-3">
                A little reminder to stay hydrated. Built with Tauri, React &amp; Rust.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[13.5px] font-medium text-fg-2">
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 transition-colors hover:text-fg"
            >
              <GitHubIcon className="h-4 w-4" />
              <span>GitHub</span>
            </a>
            <a
              href={RELEASES_URL}
              target="_blank"
              rel="noreferrer"
              className="transition-colors hover:text-fg"
            >
              Releases
            </a>
            <a
              href={ISSUES_URL}
              target="_blank"
              rel="noreferrer"
              className="transition-colors hover:text-fg"
            >
              Support &amp; Issues
            </a>
            <a
              href={`${REPO_URL}/blob/main/LICENSE`}
              target="_blank"
              rel="noreferrer"
              className="transition-colors hover:text-fg"
            >
              MIT License
            </a>
          </div>
        </div>

        <div className="mt-10 flex flex-col justify-between gap-3 border-t border-line pt-6 text-[12.5px] text-fg-3 sm:flex-row">
          <p>MIT License © Minums contributors. Offline &amp; privacy-first.</p>
          <p>minums.pages.dev</p>
        </div>
      </div>
    </footer>
  );
}
