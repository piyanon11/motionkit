// Editing operations for motion paths (pure, no DOM). A path is a list of
// points in pixels from the layer's own position; each point may carry
// Bézier handles (`i` in, `o` out) relative to itself.
import { bezier, type PathPoint } from "./model.ts";

type Pt = [number, number];
const r = (n: number) => Math.round(n * 10) / 10;

/** Handles that make a smooth curve through the neighbours (Catmull-Rom). */
function tangent(path: PathPoint[], k: number): Pt {
  const a = path[Math.max(0, k - 1)],
    b = path[Math.min(path.length - 1, k + 1)],
    f = k === 0 || k === path.length - 1 ? 1 / 3 : 1 / 6;
  return [(b.x - a.x) * f, (b.y - a.y) * f];
}
export function smoothPoint(path: PathPoint[], k: number): PathPoint[] {
  const [tx, ty] = tangent(path, k),
    p = path[k];
  const q: PathPoint = { x: p.x, y: p.y };
  if (k > 0) q.i = [r(-tx), r(-ty)];
  if (k < path.length - 1) q.o = [r(tx), r(ty)];
  // An end point with no bend reads as a straight start; give it a small arc.
  return path.map((v, j) => (j === k ? q : v));
}
export function hasCurve(p: PathPoint) {
  return !!(p.i?.[0] || p.i?.[1] || p.o?.[0] || p.o?.[1]);
}
/** Corner ↔ smooth for one point. */
export function toggleCurve(path: PathPoint[], k: number): PathPoint[] {
  return hasCurve(path[k]) ? path.map((v, j) => (j === k ? { x: v.x, y: v.y } : v)) : smoothPoint(path, k);
}
export const straighten = (path: PathPoint[]) => path.map(({ x, y }) => ({ x, y }));
export function smoothAll(path: PathPoint[]) {
  let out: PathPoint[] = straighten(path);
  for (let k = 0; k < out.length; k++) out = smoothPoint(out, k);
  // With only two points the tangents are a straight line: bow it into an arc.
  if (out.length === 2) {
    const dx = out[1].x - out[0].x,
      dy = out[1].y - out[0].y,
      bow: Pt = [dy * 0.35, -dx * 0.35];
    out[0] = { ...out[0], o: [r(dx / 3 + bow[0]), r(dy / 3 + bow[1])] };
    out[1] = { ...out[1], i: [r(-dx / 3 + bow[0]), r(-dy / 3 + bow[1])] };
  }
  return out;
}
/** Moves point k; its handles travel with it. */
export const movePoint = (path: PathPoint[], k: number, x: number, y: number) =>
  path.map((p, j) => (j === k ? { ...p, x: r(x), y: r(y) } : p));
/**
 * Moves one handle. Unless `broken`, the opposite handle mirrors its
 * direction and keeps its own length, so the curve stays smooth.
 */
export function moveHandle(path: PathPoint[], k: number, side: "i" | "o", dx: number, dy: number, broken = false) {
  return path.map((p, j) => {
    if (j !== k) return p;
    const q: PathPoint = { ...p, [side]: [r(dx), r(dy)] };
    const other = side === "i" ? "o" : "i";
    const len = Math.hypot(...(p[other] ?? [0, 0])),
      own = Math.hypot(dx, dy) || 1;
    if (!broken && p[other] && len) q[other] = [r((-dx / own) * len), r((-dy / own) * len)];
    return q;
  });
}
/** Adds a point where the path passes nearest to (x, y). */
export function insertAt(path: PathPoint[], x: number, y: number): { path: PathPoint[]; index: number } {
  let best = Infinity,
    at = 0,
    tAt = 0.5;
  for (let k = 0; k < path.length - 1; k++) {
    const a = path[k],
      b = path[k + 1];
    const s: Pt[] = [
      [a.x, a.y],
      [a.x + (a.o?.[0] ?? 0), a.y + (a.o?.[1] ?? 0)],
      [b.x + (b.i?.[0] ?? 0), b.y + (b.i?.[1] ?? 0)],
      [b.x, b.y],
    ];
    for (let j = 1; j < 40; j++) {
      const [px, py] = bezier(s, j / 40),
        d = Math.hypot(px - x, py - y);
      if (d < best) {
        best = d;
        at = k;
        tAt = j / 40;
      }
    }
  }
  const a = path[at],
    b = path[at + 1];
  const curved = hasCurve(a) || hasCurve(b);
  // Shorten the neighbouring handles so the curve keeps roughly its shape.
  const out = path.map((p, j) =>
    j === at && p.o ? { ...p, o: [r(p.o[0] * tAt), r(p.o[1] * tAt)] as Pt } : j === at + 1 && p.i ? { ...p, i: [r(p.i[0] * (1 - tAt)), r(p.i[1] * (1 - tAt))] as Pt } : p,
  );
  out.splice(at + 1, 0, { x: r(x), y: r(y) });
  return { path: curved ? smoothPoint(out, at + 1) : out, index: at + 1 };
}
export function removePoint(path: PathPoint[], k: number) {
  return path.length <= 2 ? path : path.filter((_, j) => j !== k);
}
/** Appends a point continuing the last direction. */
export function extend(path: PathPoint[]): PathPoint[] {
  const a = path[path.length - 2],
    b = path[path.length - 1];
  const dx = b.x - a.x || 200,
    dy = b.y - a.y;
  const next = { x: r(b.x + dx * 0.6), y: r(b.y + dy * 0.6 + (Math.abs(dy) < 1 ? 160 : 0)) };
  const out = [...path, next];
  return path.some(hasCurve) ? smoothPoint(smoothPoint(out, out.length - 2), out.length - 1) : out;
}
/** SVG path data for the curve, offset to (ox, oy). */
export function svgPath(path: PathPoint[], ox: number, oy: number) {
  let d = `M${ox + path[0].x} ${oy + path[0].y}`;
  for (let k = 0; k < path.length - 1; k++) {
    const a = path[k],
      b = path[k + 1];
    d += ` C${ox + a.x + (a.o?.[0] ?? 0)} ${oy + a.y + (a.o?.[1] ?? 0)} ${ox + b.x + (b.i?.[0] ?? 0)} ${oy + b.y + (b.i?.[1] ?? 0)} ${ox + b.x} ${oy + b.y}`;
  }
  return d;
}
