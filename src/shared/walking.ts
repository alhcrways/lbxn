/** Pure movement calculation in Electron DIP coordinates, including narrow screens. */
export function walkingStep(x: number, min: number, max: number, direction: -1 | 1, distance: number) {
  if (max <= min) return { x: min, direction, moved: false };
  const next = Math.max(min, Math.min(max, x + direction * distance));
  const facing: -1 | 1 = next <= min ? 1 : next >= max ? -1 : direction;
  return { x: next, direction: facing, moved: next !== x };
}
