import { test } from "node:test";
import assert from "node:assert/strict";
import {
  layer,
  choices,
  preset,
  resized,
  empty,
  durationChange,
  markers,
  sample,
  type Phase,
} from "../src/model.ts";

const make = () => layer("a", "Photo", 350, 250, 80, 5, 1);
test("19 presets produce finite transforms, including trimmed clips", () => {
  let count = 0;
  for (const phase of Object.keys(choices) as Phase[]) {
    for (const name of choices[phase].slice(1)) {
      count++;
      const l = make();
      l.start = 4.9;
      l.motion[phase] = preset(phase, name);
      for (const t of [4.9, 4.95, 5])
        assert.ok(Object.values(sample(l, t)).every(Number.isFinite));
      assert.ok(markers(l).every((t) => t >= l.start && t <= l.end));
    }
  }
  assert.equal(count, 19);
});
test("stacking envelopes does not change the source transforms", () => {
  const l = make();
  l.motion.In = preset("In", "Fade");
  l.motion.Out = preset("Out", "Zoom");
  l.motion.Loop = preset("Loop", "Float");
  assert.equal(sample(l, 0).opacity, 0);
  assert.equal(sample(l, 1).y, 210);
  assert.equal(sample(l, 2).y, 250);
  assert.equal(sample(l, 5).opacity, 0);
  assert.equal(l.y, 250);
});
test("changing ratios keeps the stack aligned and is reversible", () => {
  const p = empty();
  const l = make();
  l.sourceRatio = "16:9";
  p.layers = [l];
  const other = resized(p, "9:16");
  assert.equal(other.layers[0].scale, 45);
  assert.deepEqual(resized(other, "16:9"), p);
});
test("shortening keeps clips inside the composition", () => {
  const p = empty();
  const l = make();
  l.start = 4.7;
  p.layers = [l];
  const short = durationChange(p, 2);
  assert.equal(short.layers[0].end, 2);
  assert.equal(short.layers[0].start, 1.9);
  assert.equal(durationChange(short, 8).layers[0].end, 8);
});
test("Rush and Pull settle at the authored transform without going transparent", () => {
  for (const kind of ["Rush", "Pull"] as const) {
    const l = make();
    l.motion.In = preset("In", kind);
    assert.ok(sample(l, 0).scale > l.scale);
    assert.equal(sample(l, 0).opacity, 100);
    assert.equal(sample(l, 1).scale, l.scale);
    assert.equal(sample(l, 1).rotation, l.rotation);
  }
});
test("Hover returns to the anchor each cycle", () => {
  const l = make();
  l.motion.Loop = preset("Loop", "Hover");
  assert.ok(sample(l, 1).y < l.y);
  assert.equal(sample(l, 2).y, l.y);
});
