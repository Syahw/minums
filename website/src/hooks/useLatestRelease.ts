import { useEffect, useState } from "react";
import { FALLBACK_VERSION, REPO_NAME, REPO_OWNER } from "../data/content";

export interface ReleaseDownloads {
  version: string;
  tag: string;
  releaseUrl: string;
  macArm: string;
  macIntel: string;
  winExe: string;
  winMsi: string;
  publishedAt: string | null;
}

function buildFallback(version: string): ReleaseDownloads {
  const tag = `v${version}`;
  const base = `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases/download/${tag}`;
  return {
    version,
    tag,
    releaseUrl: `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases/tag/${tag}`,
    macArm: `${base}/Minums-${version}-macOS-Apple-Silicon.dmg`,
    macIntel: `${base}/Minums-${version}-macOS-Intel.dmg`,
    winExe: `${base}/Minums-${version}-Windows-Setup.exe`,
    winMsi: `${base}/Minums-${version}-Windows.msi`,
    publishedAt: null,
  };
}

interface GithubAsset {
  name: string;
  browser_download_url: string;
}

interface GithubReleaseResponse {
  tag_name?: string;
  html_url?: string;
  published_at?: string;
  assets?: GithubAsset[];
}

export function useLatestRelease(): ReleaseDownloads {
  const [release, setRelease] = useState<ReleaseDownloads>(() => buildFallback(FALLBACK_VERSION));

  useEffect(() => {
    const controller = new AbortController();

    fetch(`https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases/latest`, {
      headers: { Accept: "application/vnd.github+json" },
      signal: controller.signal,
    })
      .then((res) => (res.ok ? (res.json() as Promise<GithubReleaseResponse>) : null))
      .then((data) => {
        if (!data?.tag_name) return;
        const version = data.tag_name.replace(/^v/, "");
        const fallback = buildFallback(version);
        const assets = data.assets ?? [];

        const findAsset = (pattern: RegExp, fallbackUrl: string) =>
          assets.find((a) => pattern.test(a.name))?.browser_download_url ?? fallbackUrl;

        setRelease({
          version,
          tag: data.tag_name,
          releaseUrl: data.html_url ?? fallback.releaseUrl,
          macArm: findAsset(/Apple-Silicon\.dmg$|aarch64\.dmg$/i, fallback.macArm),
          macIntel: findAsset(/Intel\.dmg$|x64\.dmg$/i, fallback.macIntel),
          winExe: findAsset(/Windows-Setup\.exe$|setup\.exe$/i, fallback.winExe),
          winMsi: findAsset(/\.msi$/i, fallback.winMsi),
          publishedAt: data.published_at ?? null,
        });
      })
      .catch(() => {
        // Silently keep the fallback URLs when offline or rate-limited.
      });

    return () => controller.abort();
  }, []);

  return release;
}

export type VisitorOs = "mac" | "windows" | "other";

export function detectVisitorOs(): VisitorOs {
  if (typeof navigator === "undefined") return "mac";
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes("win")) return "windows";
  if (ua.includes("mac")) return "mac";
  return "other";
}
