// 2D representation of a bottle drawn from its lathe profile: used for gallery
// cards (no WebGL context per card), when WebGL is unavailable, and when a
// model fails to load. Costs nothing at idle.

import { useId } from "react";
import { drinkStyle } from "../../look/drinks";
import { bottom, clipProfile, heightForFraction, maxRadius, silhouettePath, top, type Profile } from "../../bottle3d/profile";

interface Props {
  outline: Profile;
  cavity: Profile;
  /** 0…1 by volume. */
  fill: number;
  width: number;
  height: number;
  tint?: string;
  /** What's in it (water when left out). */
  drink?: string;
  className?: string;
}

export function BottleSilhouette({ outline, cavity, fill, width, height, tint = "var(--surface-3)", drink, className }: Props) {
  const id = useId();
  if (outline.length < 2) return null;
  const liquid = drinkStyle(drink);
  const extent = { r: maxRadius(outline), y0: bottom(outline), y1: top(outline) };
  const body = silhouettePath(outline, width, height, 2, extent);
  const h = cavity.length > 1 ? heightForFraction(cavity, fill) : 0;
  const water = fill > 0.002 && cavity.length > 1 ? clipProfile(cavity, h) : [];
  const waterPath = water.length > 1 ? silhouettePath(water, width, height, 2, extent) : null;
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      className={className}
      role="img"
      aria-label={`Bottle, ${Math.round(fill * 100)}% full`}
    >
      <defs>
        <linearGradient id={`${id}w`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={liquid.top} />
          <stop offset="1" stopColor={liquid.bottom} />
        </linearGradient>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0.22" />
          <stop offset="0.4" stopColor="#fff" stopOpacity="0.02" />
          <stop offset="1" stopColor="#000" stopOpacity="0.12" />
        </linearGradient>
      </defs>
      <path d={body} fill={tint} opacity={0.5} />
      {waterPath && <path d={waterPath} fill={`url(#${id}w)`} opacity={0.92} />}
      <path d={body} fill={`url(#${id}s)`} />
      <path d={body} fill="none" stroke="var(--text)" strokeOpacity={0.18} strokeWidth={1} />
    </svg>
  );
}
