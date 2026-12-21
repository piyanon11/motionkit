// Keyframes that map one-to-one onto After Effects.
// Each key stores the curve of the segment that leaves it as a CSS-style
// cubic-bezier in normalized (time, value) space. For one-dimensional
// properties this is exactly AE's temporal bezier: influence = handle x,
// speed = handle slope × segment slope (see aeEase).
export const props = ["x", "y", "scale", "rotation", "opacity"] as const;
export type Prop = (typeof props)[number];
export type Bezier = [number, number, number, number];
export type Curve = Bezier | "hold";
// Times are seconds from the layer's start, so moving a clip moves its keys.
export type Key = { t: number; v: number; ease: Curve };
export type Keys = Partial<Record<Prop, Key[]>>;

export const curves: Record<string, Curve> = {
  Linear: [0, 0, 1, 1],
  "Easy Ease": [0.333, 0, 0.667, 1],
  "Ease Out": [0.16, 0.84, 0.3, 1],
  "Ease In": [0.7, 0, 0.84, 0.16],
  Snappy: [0.8, 0, 0.12, 1],
  Overshoot: [0.34, 1.56, 0.64, 1],
  Anticipate: [0.5, -0.45, 0.4, 1],
  Hold: "hold",
};
export const curveName = (c: Curve) =>
  Object.keys(curves).find(
    (k) => JSON.stringify(curves[k]) === JSON.stringify(c),
  ) ?? "Custom";

/** y for x on a cubic-bezier with P0=(0,0) and P3=(1,1). */
export function bezier([x1, y1, x2, y2]: Bezier, x: number) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const at = (a: number, b: number, s: number) =>
    3 * (1 - s) * (1 - s) * s * a + 3 * (1 - s) * s * s * b + s * s * s;
  // x(s) is monotonic for x1,x2 in [0,1]; bisection is exact enough and robust.
  let lo = 0,
    hi = 1,
    s = x;
  for (let i = 0; i < 40; i++) {
    s = (lo + hi) / 2;
    if (at(x1, x2, s) < x) lo = s;
    else hi = s;
  }
  return at(y1, y2, s);
}

export function valueAt(keys: Key[], t: number) {
  if (t <= keys[0].t) return keys[0].v;
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i],
      b = keys[i + 1];
    if (t < b.t) {
      if (a.ease === "hold") return a.v;
      const f = (t - a.t) / Math.max(1e-6, b.t - a.t);
      return a.v + (b.v - a.v) * bezier(a.ease, f);
    }
  }
  return keys[keys.length - 1].v;
}

export const near = (a: number, b: number) => Math.abs(a - b) < 1 / 120;
export const keyed = (keys: Keys | undefined, prop: Prop) =>
  !!keys?.[prop]?.length;

/** Add or replace the key at t, keeping the list in time order. */
export function setKey(
  keys: Keys | undefined,
  prop: Prop,
  t: number,
  v: number,
  ease?: Curve,
): Keys {
  const list = (keys?.[prop] ?? []).slice();
  const i = list.findIndex((k) => near(k.t, t));
  const key = {
    t: Math.round(t * 1000) / 1000,
    v: Math.round(v * 1000) / 1000,
    ease: ease ?? (i >= 0 ? list[i].ease : curves["Easy Ease"]),
  };
  if (i >= 0) list[i] = key;
  else list.push(key);
  list.sort((a, b) => a.t - b.t);
  return { ...keys, [prop]: list };
}
export function dropKey(keys: Keys | undefined, prop: Prop, t: number): Keys {
  const list = (keys?.[prop] ?? []).filter((k) => !near(k.t, t));
  const next = { ...keys };
  if (list.length) next[prop] = list;
  else delete next[prop];
  return next;
}
export function easeAt(keys: Keys | undefined, t: number, ease: Curve): Keys {
  const next: Keys = {};
  for (const p of props)
    if (keys?.[p])
      next[p] = keys[p]!.map((k) => (near(k.t, t) ? { ...k, ease } : k));
  return next;
}
/** Times of every key of a layer, merged. */
export function keyTimes(keys: Keys | undefined) {
  const out: number[] = [];
  for (const p of props)
    for (const k of keys?.[p] ?? [])
      if (!out.some((t) => near(t, k.t))) out.push(k.t);
  return out.sort((a, b) => a - b);
}

/**
 * Fit a sampled curve with as few keys as possible. Each segment is a cubic
 * whose time handles sit at 1/3 and 2/3, which makes y a cubic polynomial in
 * time: the value handles then come from a linear least-squares fit, and AE
 * reproduces the segment exactly (influence 33.3 %, speeds from the slopes).
 */
export function fit(values: number[], fps: number, tolerance: number): Key[] {
  const n = values.length;
  if (!n) return [];
  const flat = values.every((v) => Math.abs(v - values[0]) <= tolerance / 4);
  if (flat) return [{ t: 0, v: values[0], ease: [0, 0, 1, 1] }];
  const keys: Key[] = [];
  let a = 0;
  while (a < n - 1) {
    let best: Bezier = [1 / 3, 0, 2 / 3, 1],
      b = Math.min(n - 1, a + 1);
    for (let end = a + 1; end < n; end++) {
      const c = segment(values, a, end);
      // Three points underdetermine the two handles; keep growing past them.
      if (!c.ok(tolerance)) {
        if (end > a + 3) break;
        continue;
      }
      best = c.curve;
      b = end;
    }
    keys.push({ t: a / fps, v: values[a], ease: best });
    a = b;
  }
  keys.push({ t: (n - 1) / fps, v: values[n - 1], ease: [0, 0, 1, 1] });
  return keys;
}
function segment(values: number[], a: number, b: number) {
  const v0 = values[a],
    v3 = values[b],
    span = v3 - v0;
  // Least squares for p1, p2 in y(s) = B0 v0 + B1 p1 + B2 p2 + B3 v3.
  let s11 = 0,
    s12 = 0,
    s22 = 0,
    r1 = 0,
    r2 = 0;
  for (let i = a; i <= b; i++) {
    const s = (i - a) / (b - a),
      b0 = (1 - s) ** 3,
      b1 = 3 * (1 - s) ** 2 * s,
      b2 = 3 * (1 - s) * s * s,
      b3 = s ** 3;
    const r = values[i] - b0 * v0 - b3 * v3;
    s11 += b1 * b1;
    s12 += b1 * b2;
    s22 += b2 * b2;
    r1 += b1 * r;
    r2 += b2 * r;
  }
  const det = s11 * s22 - s12 * s12;
  let p1 = v0 + span / 3,
    p2 = v0 + (2 * span) / 3;
  if (Math.abs(det) > 1e-9) {
    p1 = (r1 * s22 - r2 * s12) / det;
    p2 = (r2 * s11 - r1 * s12) / det;
  }
  const at = (s: number) =>
    (1 - s) ** 3 * v0 +
    3 * (1 - s) ** 2 * s * p1 +
    3 * (1 - s) * s * s * p2 +
    s ** 3 * v3;
  // Express handles in normalized value space; a zero span becomes a bump
  // that normalization cannot express, so such segments must stay short.
  const usable = Math.abs(span) > 1e-6;
  const curve: Bezier = usable
    ? [1 / 3, (p1 - v0) / span, 2 / 3, (p2 - v0) / span]
    : [1 / 3, 0, 2 / 3, 1];
  return {
    curve,
    ok(tol: number) {
      if (!usable)
        return values.slice(a, b + 1).every((v) => Math.abs(v - v0) <= tol);
      for (let i = a; i <= b; i++)
        if (Math.abs(at((i - a) / (b - a)) - values[i]) > tol) return false;
      return true;
    },
  };
}

/**
 * AE temporal ease for the segment a→b: [outgoing of a, incoming of b] as
 * {speed (units/s), influence (%)}.
 */
export function aeEase(a: Key, b: Key) {
  if (a.ease === "hold") return undefined;
  const [x1, y1, x2, y2] = a.ease,
    slope = (b.v - a.v) / Math.max(1e-6, b.t - a.t);
  const ox = Math.max(0.001, Math.min(1, x1)),
    ix = Math.max(0.001, Math.min(1, 1 - x2));
  return {
    out: { speed: (y1 / ox) * slope, influence: ox * 100 },
    in: { speed: ((1 - y2) / ix) * slope, influence: ix * 100 },
  };
}
