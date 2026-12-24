/**
 * How long a prop takes to reclaim, as FAF computes it (Prop.lua,
 * GetReclaimCosts): the larger of mass and energy / build rate / 10.
 * The blueprint's own ReclaimTime is not read by the game.
 */
export const RECLAIM_PER_BUILD_POWER = 10;   // resources per second and build power
export const T1_ENGINEER_BUILD_POWER = 5;    // the same for all four factions

/** Seconds for one T1 engineer, or null for a prop that is worth nothing. */
export function reclaimSeconds({ reclaimMass, reclaimEnergy }) {
  const value = Math.max(reclaimMass || 0, reclaimEnergy || 0);
  return value > 0 ? value / (RECLAIM_PER_BUILD_POWER * T1_ENGINEER_BUILD_POWER) : null;
}

/** "0.5 s", "12 s": as many decimals as the size needs. */
export function formatSeconds(seconds) {
  const digits = seconds < 1 ? 2 : seconds < 10 ? 1 : 0;
  return `${Number(seconds.toFixed(digits))} s`;
}
