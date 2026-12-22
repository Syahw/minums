// How much a held pour button has poured.

/** Less than this is a tap, not a pour: nothing is logged. */
export const MIN_POUR = 30;
/** The most a single pour logs. */
export const MAX_POUR = 750;

/** Amount (ml, in tens) after `seconds`: slow enough to stop on a sip, quick enough for a glass. */
export function pourAmount(seconds: number, max: number): number {
  const ml = 60 * seconds + 35 * seconds * seconds;
  return ml >= max ? max : Math.round(ml / 10) * 10;
}
