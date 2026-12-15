export const fmtMl = (ml: number) => Math.round(ml).toLocaleString("en-US");

/** "1.25 L" for big numbers, "750 ml" otherwise. */
export function fmtVolume(ml: number): string {
  if (ml >= 10_000) return `${(ml / 1000).toFixed(0)} L`;
  if (ml >= 1000) return `${(ml / 1000).toFixed(ml % 1000 === 0 ? 0 : 2).replace(/0$/, "")} L`;
  return `${Math.round(ml)} ml`;
}

export const pct = (total: number, goal: number) =>
  goal <= 0 ? 0 : Math.round((total / goal) * 100);

export const progress = (total: number, goal: number) =>
  goal <= 0 ? 0 : Math.min(1, total / goal);

/** Compact countdown: "18m", "1h 05m", "now". */
export function fmtCountdown(ms: number): string {
  if (ms <= 30_000) return "now";
  const totalMin = Math.round(ms / 60_000);
  if (totalMin < 60) return `${totalMin}m`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m === 0 ? `${h}h` : `${h}h ${String(m).padStart(2, "0")}m`;
}

/** Long countdown: "in 18 min", "in 1 h 5 min". */
export function fmtIn(ms: number): string {
  if (ms <= 30_000) return "any moment";
  const totalMin = Math.round(ms / 60_000);
  if (totalMin < 60) return `in ${totalMin} min`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m === 0 ? `in ${h} h` : `in ${h} h ${m} min`;
}

export function fmtTime(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** "14:30", "tomorrow 08:00", "Fri 08:00". */
export function fmtWhen(ms: number, now = Date.now()): string {
  const d = new Date(ms);
  const n = new Date(now);
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(d) - startOf(n)) / 86_400_000);
  if (days <= 0) return fmtTime(ms);
  if (days === 1) return `tomorrow ${fmtTime(ms)}`;
  return `${d.toLocaleDateString("en-US", { weekday: "short" })} ${fmtTime(ms)}`;
}

export const minToHHMM = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

export function hhmmToMin(s: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mm = Number(m[2]);
  if (h > 23 || mm > 59) return null;
  return h * 60 + mm;
}

export function fmtDayLong(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

export function weekdayInitial(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "narrow" });
}

/** Expected fraction of the goal by now if intake were spread over the active window. */
export function expectedPace(nowMs: number, startMin: number, endMin: number): number {
  const d = new Date(nowMs);
  const m = d.getHours() * 60 + d.getMinutes();
  const span = endMin > startMin ? endMin - startMin : endMin + 1440 - startMin;
  const into = m >= startMin ? m - startMin : m + 1440 - startMin;
  if (span <= 0) return 0;
  return Math.max(0, Math.min(1, into / span));
}

/** File sizes: 512 B, 84 KB, 3.2 MB. */
export function fmtBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1048576).toFixed(1)} MB`;
}
