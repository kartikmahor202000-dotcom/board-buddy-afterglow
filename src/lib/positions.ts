const STEP = 1000;

/** Sort position for an item placed between two neighbours (either may be missing). */
export function positionBetween(before: number | undefined, after: number | undefined): number {
  if (before === undefined && after === undefined) return STEP;
  if (before === undefined) return (after ?? 0) - STEP;
  if (after === undefined) return before + STEP;
  return (before + after) / 2;
}

/**
 * Position for dropping an item at `index` in a list whose other items have `positions`
 * (ascending, without the moved item).
 */
export function positionAtIndex(positions: number[], index: number): number {
  const clamped = Math.max(0, Math.min(index, positions.length));
  return positionBetween(positions[clamped - 1], positions[clamped]);
}
