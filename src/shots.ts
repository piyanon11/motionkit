// Scene-edit detection on tiny frame signatures (pure, testable).
/** Mean absolute difference of two signatures, 0..1. */
export function distance(a: Uint8ClampedArray | number[], b: Uint8ClampedArray | number[]) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return s / (a.length * 255);
}
/**
 * Cut times from consecutive frame signatures. A cut is a jump well above the
 * clip's own motion (median) and above an absolute floor, at least `gap`
 * seconds after the previous cut.
 */
export function cuts(frames: { t: number; sig: ArrayLike<number> }[], gap = 0.5) {
  const d: number[] = [];
  for (let i = 1; i < frames.length; i++)
    d.push(distance(frames[i - 1].sig as number[], frames[i].sig as number[]));
  const sorted = [...d].sort((a, b) => a - b),
    median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  const limit = Math.max(0.1, median * 5);
  const out: number[] = [];
  for (let i = 0; i < d.length; i++) {
    const t = frames[i + 1].t;
    if (d[i] > limit && (d[i] >= (d[i - 1] ?? 0)) && t - (out.at(-1) ?? frames[0].t) >= gap)
      out.push(t);
  }
  return out;
}
