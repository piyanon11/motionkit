import { test } from "node:test";
import assert from "node:assert/strict";
import { resolution, empty } from "../src/model.ts";
import { beats, cuts } from "../src/rhythm.ts";
import { schedule } from "../src/story.ts";
test("native custom screens keep exact pixels, reduced sizes are even", () => {
  assert.deepEqual(resolution("1536x512", 1536), [1536, 512]);
  assert.deepEqual(resolution("9:16", 1920), [1080, 1920]);
  assert.deepEqual(resolution("1920x640", 1280), [1280, 426]);
});
test("onsets follow offset and ignore sustained sound", () => {
  const data = new Float32Array(6000);
  data.fill(0.5, 1000, 1800);
  data.fill(1, 4050, 4100);
  const audio = {
    numberOfChannels: 1,
    sampleRate: 1000,
    getChannelData: () => data,
  } as unknown as AudioBuffer;
  assert.deepEqual(beats(audio, 0.25, 6), [1.25, 4.3]);
  assert.deepEqual(beats(audio, -2, 6), [2.05]);
  assert.deepEqual(cuts(3, 6, [2.05, 4.3]), [0, 2.05, 4.3, 6]);
});
test("dissolve centers match cues and preserve spot length", () => {
  for (const duration of [6, 10, 15, 30])
    for (let n = 1; n <= duration / 1.5; n++) {
      const points = cuts(n, duration, [1.8, 3.51, 5.2, 9.82, 11.9]);
      const scenes = points.slice(1).map((t, i) => ({
        ...empty(),
        transition: { kind: "Dissolve" as const, duration: 0.4 },
        duration: t - points[i] + (i ? 0.2 : 0) + (i < n - 1 ? 0.2 : 0),
      }));
      const slots = schedule(scenes);
      assert.equal(slots.at(-1)!.end, duration);
      for (const [i, s] of slots.entries()) {
        assert.ok(s.scene.duration >= 1 && s.scene.duration <= 30);
        assert.ok(Math.abs(s.start + s.fade / 2 - points[i]) < 0.001);
      }
    }
});
test("a three-shot spot leaves time for the closing CTA and snaps cuts to music", () => {
  assert.deepEqual(cuts(3, 6, [1.5, 3.5, 4.5], true), [0, 1.5, 3.5, 6]);
  for (const duration of [6, 10, 15, 30]) {
    const pts = cuts(3, duration, [], true);
    assert.ok(duration - pts[2] > pts[1]);
    for (const fades of [
      [0, 0, 0.42],
      [0, 0.52, 0.52],
      [0, 0.38, 0.38],
    ]) {
      const scenes = pts
        .slice(1)
        .map((t, i) => ({
          ...empty(),
          transition: {
            kind: fades[i] ? ("Sweep" as const) : ("Cut" as const),
            duration: fades[i],
          },
          duration: t - pts[i] + (fades[i] + (fades[i + 1] ?? 0)) / 2,
        }));
      const slots = schedule(scenes);
      assert.equal(slots[2].end, duration);
      slots.forEach((s, i) =>
        assert.ok(Math.abs(s.start + s.fade / 2 - pts[i]) < 0.001),
      );
    }
  }
});
