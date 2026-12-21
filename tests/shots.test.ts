import { test } from "node:test";
import assert from "node:assert/strict";
import { cuts } from "../src/shots.ts";

const frame = (t: number, level: number, wobble = 0) => ({
  t,
  sig: Array.from({ length: 48 }, (_, i) => Math.max(0, Math.min(255, level + ((i * 7 + t * 40) % 9) * wobble))),
});
test("finds hard cuts and ignores in-shot motion", () => {
  const frames = [];
  for (let i = 0; i < 60; i++) {
    const t = i / 6;
    frames.push(frame(t, t < 3 ? 40 : t < 7 ? 200 : 110, 2));
  }
  assert.deepEqual(cuts(frames), [3, 7]);
});
test("a single continuous shot has no cuts", () => {
  const frames = Array.from({ length: 30 }, (_, i) => frame(i / 6, 80 + i, 3));
  assert.deepEqual(cuts(frames), []);
});
test("flash frames closer than the gap count once", () => {
  const frames = Array.from({ length: 30 }, (_, i) => frame(i / 6, i === 12 || i === 13 ? 250 : 30));
  assert.equal(cuts(frames, 0.5).length, 1);
});
