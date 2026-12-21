// Editing motion clips on one layer (pure, no DOM). Times are seconds from
// the layer start; every result stays inside the layer.
import { byName } from "./library.ts";
import { clamp, clipsOf, makeClip, round, type Clip, type Kind, type Layer, type Phase } from "./model.ts";

const MIN = 0.1;
/** Drag-and-drop type for a motion card ("Phase|Kind"). */
export const MOTION_TYPE = "application/x-motion";
const len = (l: Pick<Layer, "start" | "end">) => Math.max(MIN, l.end - l.start);

export function fitClip(c: Clip, length: number): Clip {
  const duration = round(clamp(c.duration, MIN, length));
  return { ...c, duration, start: round(clamp(c.start, 0, length - duration)) };
}
/** Default length of a new clip of `kind`. */
function lengthOf(phase: Phase, kind: Kind, length: number) {
  const move = byName(kind);
  if (phase === "Loop") {
    if (kind === "Light Sweep") return Math.min(1.1, length);
    if (move && !move.duration) return length;
    return Math.min(length, Math.max(2, (move?.duration ?? 0) + 1));
  }
  return makeClip(phase, kind, 0).duration;
}
/**
 * Put `kind` on the layer: replaces the selected clip of the same phase, or
 * the entrance/exit already there; otherwise adds a clip at `at` (Loop) or at
 * the layer's start (In) / end (Out). "None" removes those clips instead.
 */
/**
 * Music onsets in a layer's own time, supplied by the editor (main.tsx) for
 * the scene on screen; Beat Hit clips copy them when placed.
 */
export const beatGrid: { of: (l: Layer) => number[] | undefined } = { of: () => undefined };
const withHits = (l: Layer, c: Clip): Clip => {
  if (c.kind !== "Beat Hit") return c;
  const hits = beatGrid.of(l);
  return hits?.length ? { ...c, hits } : c;
};
export function place(
  l: Layer,
  phase: Phase,
  kind: Kind,
  at?: number,
  selected?: string,
): { clips: Clip[]; id?: string } {
  const clips = clipsOf(l),
    length = len(l);
  const target =
    clips.find((c) => c.id === selected && c.phase === phase) ??
    (phase !== "Loop" && at === undefined ? clips.find((c) => c.phase === phase) : undefined);
  if (kind === "None")
    return {
      clips: target ? clips.filter((c) => c !== target) : clips.filter((c) => c.phase !== phase),
    };
  const d = Math.min(length, lengthOf(phase, kind, length));
  if (target) {
    const fresh = makeClip(phase, kind, target.start, target.duration);
    const next = withHits(l, fitClip({ ...fresh, id: target.id, strength: target.strength }, length));
    return { clips: clips.map((c) => (c === target ? next : c)), id: next.id };
  }
  const start =
    at !== undefined ? at : phase === "In" ? 0 : phase === "Out" ? length - d : 0;
  const next = withHits(l, fitClip(makeClip(phase, kind, start, d), length));
  return { clips: [...clips, next], id: next.id };
}
export function edit(l: Layer, id: string, patch: Partial<Clip>): Clip[] {
  return clipsOf(l).map((c) => (c.id === id ? fitClip({ ...c, ...patch }, len(l)) : c));
}
export function drop(l: Layer, id: string): Clip[] {
  return clipsOf(l).filter((c) => c.id !== id);
}
export function copy(l: Layer, id: string): { clips: Clip[]; id?: string } {
  const all = clipsOf(l),
    c = all.find((v) => v.id === id);
  if (!c) return { clips: all };
  const next = fitClip({ ...c, id: crypto.randomUUID(), start: c.start + c.duration }, len(l));
  return { clips: [...all, next], id: next.id };
}
/** Drag of a clip body or edge by `delta` seconds. */
export function nudge(
  c: Clip,
  mode: "move" | "start" | "end",
  delta: number,
  length: number,
): Clip {
  if (mode === "move")
    return { ...c, start: round(clamp(c.start + delta, 0, length - c.duration)) };
  if (mode === "end")
    return { ...c, duration: round(clamp(c.duration + delta, MIN, length - c.start)) };
  const start = round(clamp(c.start + delta, 0, c.start + c.duration - MIN));
  return { ...c, start, duration: round(c.duration + c.start - start) };
}
/** Rows so overlapping clips sit one above the other (first fit). */
export function rows(clips: Clip[]) {
  const ends: number[] = [],
    out = new Map<string, number>();
  for (const c of [...clips].sort((a, b) => a.start - b.start)) {
    let r = ends.findIndex((e) => e <= c.start + 1e-6);
    if (r < 0) r = ends.push(0) - 1;
    ends[r] = c.start + c.duration;
    out.set(c.id, r);
  }
  return { row: out, count: Math.max(1, ends.length) };
}
