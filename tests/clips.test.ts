import { test } from "node:test";
import assert from "node:assert/strict";
import { clipsOf, fromMotion, layer, makeClip, preset, sample, sweeps, type Layer } from "../src/model.ts";

const make = (): Layer => layer("a", "Photo", 960, 540, 100, 5, 1);
const close = (a: object, b: object) =>
  assert.deepEqual(
    Object.fromEntries(Object.entries(a).map(([k, v]) => [k, Math.round(v * 1000) / 1000])),
    Object.fromEntries(Object.entries(b).map(([k, v]) => [k, Math.round(v * 1000) / 1000])),
  );

test("legacy In/Loop/Out become clips that play the same", () => {
  const l = make();
  l.motion = { In: preset("In", "Slide"), Loop: preset("Loop", "Float"), Out: preset("Out", "Whip Left") };
  const clips = fromMotion(l);
  assert.deepEqual(clips.map((c) => c.phase), ["In", "Loop", "Out"]);
  const withClips = { ...l, clips };
  for (const t of [0, 0.2, 1, 2.5, 4.7, 5]) close(sample(l, t), sample(withClips, t));
});

test("clips stack: two loops add up, strength scales movement", () => {
  const l = make();
  const a = makeClip("Loop", "Float", 0, 5), b = makeClip("Loop", "Shake", 0, 5);
  const one = sample({ ...l, clips: [a] }, 0.5), both = sample({ ...l, clips: [a, b] }, 0.5);
  assert.equal(both.y, one.y);
  assert.notEqual(both.x, one.x);
  const half = sample({ ...l, clips: [{ ...a, strength: 50 }] }, 0.5);
  assert.ok(Math.abs((half.y - 540) * 2 - (one.y - 540)) < 1e-6);
});

test("an entrance holds its first pose before it starts; emphasis only inside", () => {
  const l = make();
  const pop = { ...l, clips: [makeClip("In", "Fade", 1, 0.5)] };
  assert.equal(sample(pop, 0.5).opacity, 0);
  assert.equal(sample(pop, 2).opacity, 100);
  const loop = { ...l, clips: [makeClip("Loop", "Shake", 2, 1)] };
  assert.equal(sample(loop, 1).x, 960);
  assert.equal(sample(loop, 4).x, 960);
  const out = { ...l, clips: [makeClip("Out", "Fade", 3, 0.5)] };
  assert.equal(sample(out, 4).opacity, 0);
});

test("Light Sweep is a clip with progress and does not move the layer", () => {
  const l = { ...make(), clips: [makeClip("Loop", "Light Sweep", 1, 1)] };
  assert.equal(sweeps(l, 0.5).length, 0);
  const [s] = sweeps(l, 1.5);
  assert.ok(s.p > 0.3 && s.p < 0.7 && s.strength > 0);
  close(sample(l, 1.5), { x: 960, y: 540, scale: 100, opacity: 100, rotation: 0 });
  assert.equal(clipsOf(l).length, 1);
});
