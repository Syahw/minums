// Date and number labels for the Insights views.

const date = (k: string) => {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const opts = (o: Intl.DateTimeFormatOptions) => (k: string) => date(k).toLocaleDateString("en-US", o);

/** "Mon" */
export const weekday = opts({ weekday: "short" });
/** "16" */
export const dayNum = (k: string) => String(date(k).getDate());
/** "16 Dec" */
export const dayMonth = (k: string) => `${date(k).getDate()} ${opts({ month: "short" })(k)}`;
/** "Wed, 16 Dec" */
export const dayLabel = (k: string) => `${weekday(k)}, ${dayMonth(k)}`;
/** "Dec" */
export const monthShort = opts({ month: "short" });
/** "December 2026" */
export const monthYear = opts({ month: "long", year: "numeric" });

/** "14 – 20 Dec", "29 Dec – 4 Jan" */
export function range(a: string, b: string): string {
  const sameMonth = a.slice(0, 7) === b.slice(0, 7);
  return sameMonth ? `${dayNum(a)} – ${dayMonth(b)}` : `${dayMonth(a)} – ${dayMonth(b)}`;
}

/** "Oct – Dec 2026", "Jan – Dec 2026", "Nov 2025 – Apr 2026" */
export function monthRange(a: string, b: string): string {
  const ya = a.slice(0, 4);
  const yb = b.slice(0, 4);
  return ya === yb ? `${monthShort(a)} – ${monthShort(b)} ${yb}` : `${monthShort(a)} ${ya} – ${monthShort(b)} ${yb}`;
}

export const percent = (r: number | null) => (r == null ? "–" : `${Math.round(r * 100)}%`);

/** "08:00" for an hour of the day. */
export const hourLabel = (h: number) => `${String(h).padStart(2, "0")}:00`;

/** "1 h 45 min" */
export function minutes(m: number): string {
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h === 0 ? `${r} min` : r === 0 ? `${h} h` : `${h} h ${r} min`;
}
