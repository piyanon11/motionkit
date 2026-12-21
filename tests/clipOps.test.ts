import { test } from "node:test";
import assert from "node:assert/strict";
import { layer, makeClip, type Layer } from "../src/model.ts";
import { copy, nudge, place, rows } from "../src/clipOps.ts";
import { aeSweeps } from "../src/aescript.ts";

const make = (): Layer => layer("a", "Photo", 960, 540, 100, 5, 1);

test("place: In at start, Out at end, Loop at the playhead; same phase replaces", () => {
  let l = make();
  let r = place(l, "In", "Whip Left");
  assert.equal(r.clips[0].start, 0);
  l = { ...l, clips: r.clips };
  r = place(l, "In", "Slam");
  assert.deepEqual(r.clips.map((c) => c.kind), ["Slam"], "entrance swapped, not added");
  l = { ...l, clips: r.clips };
  r = place(l, "Out", "Fade");
  const out = r.clips.find((c) => c.phase === "Out")!;
  assert.equal(out.start + out.duration, 5);
  l = { ...l, clips: r.clips };
  r = place(l, "Loop", "Light Sweep", 4.5);
  const sweep = r.clips.find((c) => c.kind === "Light Sweep")!;
  assert.ok(sweep.start + sweep.duration <= 5 + 1e-9, "fits inside the layer");
  assert.equal(place({ ...l, clips: r.clips }, "Out", "None").clips.some((c) => c.phase === "Out"), false);
});

test("nudge keeps clips inside the layer and at least 0.1 s long", () => {
  const c = makeClip("Loop", "Shake", 1, 1);
  assert.equal(nudge(c, "move", 10, 5).start, 4);
  assert.equal(nudge(c, "end", -5, 5).duration, 0.1);
  const s = nudge(c, "start", -3, 5);
  assert.equal(s.start, 0);
  assert.equal(s.duration, 2);
});

test("copy puts the duplicate right after; rows stack overlaps", () => {
  const a = makeClip("Loop", "Shake", 0, 1);
  const l = { ...make(), clips: [a] };
  const r = copy(l, a.id);
  assert.equal(r.clips[1].start, 1);
  const b = makeClip("Loop", "Float", 0.5, 2);
  const { row, count } = rows([a, b]);
  assert.equal(count, 2);
  assert.notEqual(row.get(a.id), row.get(b.id));
});

test("AE kit: Light Sweep becomes CC Light Sweep keys, held between passes", () => {
  const l = { ...make(), start: 1, clips: [{ ...makeClip("Loop", "Light Sweep", 0.5, 2), period: 1 }] };
  const s = aeSweeps(l, 400, 200)!;
  assert.equal(s.keys.length, 4);
  assert.equal(s.keys[0].t, 1.5);
  assert.ok(s.keys[1].hold && s.keys[0].x < s.keys[1].x);
  assert.equal(aeSweeps(make(), 400, 200), undefined);
});
