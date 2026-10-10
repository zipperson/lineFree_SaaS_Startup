/**
 * Business operating hours (and reservation slots) are stored as
 * minutes-from-midnight in **Philippine local time** (Asia/Manila, UTC+8, no
 * DST). All "is it open now / is this slot valid" math must therefore compare
 * against the current time expressed in Manila wall-clock, NOT UTC.
 *
 * The Philippines has observed a fixed UTC+8 offset with no daylight saving
 * since 1945, so a constant offset is correct and keeps the math simple.
 */
export const PH_OFFSET_MINUTES = 8 * 60; // UTC+8

/**
 * Convert a real instant into Manila wall-clock components.
 * Returns the day-of-week (0=Sun..6=Sat) and minute-of-day (0..1439) as they
 * appear on a clock in the Philippines.
 */
export function toManilaWallClock(instant: Date): {
  dayOfWeek: number;
  minuteOfDay: number;
} {
  // Shift the UTC epoch by the PH offset, then read the shifted value with the
  // UTC getters so no machine-local timezone leaks in.
  const shifted = new Date(instant.getTime() + PH_OFFSET_MINUTES * 60_000);
  return {
    dayOfWeek: shifted.getUTCDay(),
    minuteOfDay: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
  };
}

/** Manila day-of-week (0=Sun..6=Sat) for a real instant. */
export function manilaDayOfWeek(instant: Date): number {
  return toManilaWallClock(instant).dayOfWeek;
}

/** Manila minute-of-day (0..1439) for a real instant. */
export function manilaMinuteOfDay(instant: Date): number {
  return toManilaWallClock(instant).minuteOfDay;
}
