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
  macArmSize: string | null;
  macIntelSize: string | null;
  winExeSize: string | null;
  winMsiSize: string | null;
  publishedAt: string | null;
  stars: number | null;
}

function formatMegabytes(bytes?: number): string | null {
  if (!bytes || bytes <= 0) return null;
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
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
    macArmSize: null,
    macIntelSize: null,
    winExeSize: null,
    winMsiSize: null,
    publishedAt: null,
    stars: null,
  };
}

interface GithubAsset {
  name: string;
  browser_download_url: string;
  size?: number;
}

interface GithubReleaseResponse {
  tag_name?: string;
  html_url?: string;
  published_at?: string;
  assets?: GithubAsset[];
}

interface GithubRepoResponse {
  stargazers_count?: number;
}

export function useLatestRelease(): ReleaseDownloads {
  const [release, setRelease] = useState<ReleaseDownloads>(() => buildFallback(FALLBACK_VERSION));

  useEffect(() => {
    const controller = new AbortController();
    const headers = { Accept: "application/vnd.github+json" };

    const releasePromise = fetch(
      `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases/latest`,
      { headers, signal: controller.signal }
    )
      .then((res) => (res.ok ? (res.json() as Promise<GithubReleaseResponse>) : null))
      .catch(() => null);

    const repoPromise = fetch(`https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}`, {
      headers,
      signal: controller.signal,
    })
      .then((res) => (res.ok ? (res.json() as Promise<GithubRepoResponse>) : null))
      .catch(() => null);

    Promise.all([releasePromise, repoPromise]).then(([data, repo]) => {
      if (controller.signal.aborted) return;

      const stars =
        typeof repo?.stargazers_count === "number" ? repo.stargazers_count : null;

      if (!data?.tag_name) {
        if (stars !== null) {
          setRelease((prev) => ({ ...prev, stars }));
        }
        return;
      }

      const version = data.tag_name.replace(/^v/, "");
      const fallback = buildFallback(version);
      const assets = data.assets ?? [];

      const findAsset = (pattern: RegExp) => assets.find((a) => pattern.test(a.name));
      const macArmAsset = findAsset(/Apple-Silicon\.dmg$|aarch64\.dmg$/i);
      const macIntelAsset = findAsset(/Intel\.dmg$|x64\.dmg$/i);
      const winExeAsset = findAsset(/Windows-Setup\.exe$|setup\.exe$/i);
      const winMsiAsset = findAsset(/\.msi$/i);

      setRelease({
        version,
        tag: data.tag_name,
        releaseUrl: data.html_url ?? fallback.releaseUrl,
        macArm: macArmAsset?.browser_download_url ?? fallback.macArm,
        macIntel: macIntelAsset?.browser_download_url ?? fallback.macIntel,
        winExe: winExeAsset?.browser_download_url ?? fallback.winExe,
        winMsi: winMsiAsset?.browser_download_url ?? fallback.winMsi,
        macArmSize: formatMegabytes(macArmAsset?.size),
        macIntelSize: formatMegabytes(macIntelAsset?.size),
        winExeSize: formatMegabytes(winExeAsset?.size),
        winMsiSize: formatMegabytes(winMsiAsset?.size),
        publishedAt: data.published_at ?? null,
        stars,
      });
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
