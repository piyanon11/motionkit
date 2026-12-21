import { test } from "node:test";
import assert from "node:assert/strict";
import {
  aeEase,
  bezier,
  curves,
  fit,
  setKey,
  dropKey,
  valueAt,
  type Bezier,
  type Key,
} from "../src/keys.ts";
import {
  bake,
  choices,
  layer,
  preset,
  resized,
  sample,
  empty,
  type Phase,
} from "../src/model.ts";
import { aeTrack, maskShape, script } from "../src/aescript.ts";

test("bezier endpoints and linear identity", () => {
  assert.equal(bezier([0, 0, 1, 1], 0.37).toFixed(4), "0.3700");
  assert.equal(bezier([0.3, 0, 0.7, 1], 0), 0);
  assert.equal(bezier([0.3, 0, 0.7, 1], 1), 1);
  // Overshoot goes above 1 in the middle.
  assert.ok(bezier(curves.Overshoot as Bezier, 0.6) > 1);
});

test("keys interpolate, hold and clamp", () => {
  let k = setKey(undefined, "x", 0, 0, [0, 0, 1, 1]);
  k = setKey(k, "x", 2, 100);
  assert.equal(valueAt(k.x!, -1), 0);
  assert.ok(Math.abs(valueAt(k.x!, 1) - 50) < 1e-6);
  assert.equal(valueAt(k.x!, 5), 100);
  k = setKey(k, "x", 0, 0, "hold");
  assert.equal(valueAt(k.x!, 1.99), 0);
  k = dropKey(k, "x", 2);
  assert.equal(k.x!.length, 1);
  assert.equal(dropKey(k, "x", 0).x, undefined);
});

// AE draws a 1-D temporal bezier from speed and influence; rebuild that curve
// from aeEase output and compare it with ours.
function aeCurve(a: Key, b: Key, t: number) {
  const e = aeEase(a, b)!,
    dt = b.t - a.t;
  const c1 = [a.t + (e.out.influence / 100) * dt, a.v + (e.out.speed * (e.out.influence / 100) * dt)],
    c2 = [b.t - (e.in.influence / 100) * dt, b.v - e.in.speed * (e.in.influence / 100) * dt];
  let lo = 0,
    hi = 1,
    s = 0.5;
  const at = (p0: number, p1: number, p2: number, p3: number, u: number) =>
    (1 - u) ** 3 * p0 + 3 * (1 - u) ** 2 * u * p1 + 3 * (1 - u) * u * u * p2 + u ** 3 * p3;
  for (let i = 0; i < 50; i++) {
    s = (lo + hi) / 2;
    if (at(a.t, c1[0], c2[0], b.t, s) < t) lo = s;
    else hi = s;
  }
  return at(a.v, c1[1], c2[1], b.v, s);
}
test("AE speed/influence reproduce every curve exactly", () => {
  for (const [name, c] of Object.entries(curves)) {
    if (c === "hold") continue;
    const a: Key = { t: 0.4, v: 120, ease: c },
      b: Key = { t: 1.3, v: -40, ease: [0, 0, 1, 1] };
    for (let t = 0.45; t < 1.3; t += 0.1) {
      const ours = valueAt([a, b], t),
        theirs = aeCurve(a, b, t);
      assert.ok(Math.abs(ours - theirs) < 0.05, name + " at " + t + ": " + ours + " vs " + theirs);
    }
  }
});

test("fit reproduces a sampled curve within tolerance with few keys", () => {
  const values = Array.from({ length: 91 }, (_, f) => 300 * Math.sin(f / 14) + f);
  const keys = fit(values, 30, 0.25);
  assert.ok(keys.length < 20, "keys: " + keys.length);
  for (let f = 0; f < values.length; f++)
    assert.ok(Math.abs(valueAt(keys, f / 30) - values[f]) <= 0.26);
});

test("every preset bakes to keyframes that match the preset", () => {
  for (const phase of Object.keys(choices) as Phase[])
    for (const kind of choices[phase].slice(1)) {
      const l = layer("a", kind, 400, 300, 80, 4, 0);
      l.start = 0.5;
      l.motion[phase] = preset(phase, kind);
      const b = bake(l);
      assert.equal(b.motion.In.kind, "None");
      for (let f = 15; f <= 120; f++) {
        const t = f / 30,
          want = sample(l, t),
          got = sample(b, t);
        for (const p of ["x", "y", "rotation"] as const)
          assert.ok(Math.abs(want[p] - got[p]) < 0.3, `${kind} ${p} @${t}: ${want[p]} vs ${got[p]}`);
        assert.ok(Math.abs(want.scale - got.scale) < 0.06, `${kind} scale @${t}`);
        assert.ok(Math.abs(want.opacity - got.opacity) < 0.25, `${kind} opacity @${t}`);
      }
    }
});

test("resizing a project moves keyframes with the layer", () => {
  const l = layer("a", "A", 960, 540, 100, 5, 0);
  l.keys = setKey(setKey(undefined, "x", 0, 0), "x", 1, 1920);
  const p = resized({ ...empty("16:9"), layers: [l] }, "9:16");
  assert.deepEqual(
    p.layers[0].keys!.x!.map((k) => k.v),
    [0, 1080],
  );
});

test("AE track: keys in comp time, statics for flat props", () => {
  const l = layer("a", "A", 100, 200, 50, 3, 0);
  l.start = 1;
  l.keys = setKey(setKey(undefined, "opacity", 0, 0, curves["Easy Ease"]), "opacity", 1, 100);
  const t = aeTrack(l, 30);
  assert.deepEqual(t.keys.opacity!.map((k) => k.t), [1, 2]);
  assert.equal(t.keys.opacity![0].out[0], 0); // Easy Ease leaves at speed 0
  assert.equal(Math.round(t.keys.opacity![0].out[1]), 33);
  assert.equal(t.statics.x, 100);
  assert.equal(t.keys.x, undefined);
});

test("mask shapes and the generated script parse", () => {
  const r = maskShape({ shape: "Rectangle", x: 0.1, y: 0.2, w: 0.5, h: 0.5, feather: 4, invert: false }, 200, 100);
  assert.deepEqual(r.vertices[0], [20, 20]);
  const e = maskShape({ shape: "Ellipse", x: 0, y: 0, w: 1, h: 1, feather: 0, invert: true }, 100, 100);
  assert.deepEqual(e.vertices[1], [100, 50]);
  const data = JSON.stringify({ width: 1920, height: 1080, duration: 5, fps: 30, name: "A", list: [] });
  assert.doesNotThrow(() => new Function(script(data)));
});
