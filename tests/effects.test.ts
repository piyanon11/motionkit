import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cameraAt,
  cameraClip,
  empty,
  layer,
  makeClip,
  matrixOf,
  posed,
  reveals,
  sample,
  type Layer,
  type Project,
} from "../src/model.ts";
import { group, moveInto, moveTo, runs, ungroup } from "../src/groups.ts";
import { planLocal, applyPlan, type Brief, type Cast } from "../src/director.ts";
import { aeWipes } from "../src/aescript.ts";

const make = (name = "Photo"): Layer => layer("a", name, 960, 540, 100, 5, 1);

test("Wipe In reveals from hidden to shown; Out hides again", () => {
  const l = { ...make(), clips: [makeClip("In", "Wipe", 0, 1), makeClip("Out", "Wipe", 4, 1)] };
  assert.equal(reveals(l, 0)[0].shown, 0);
  assert.ok(reveals(l, 0.5)[0].shown > 0.3 && reveals(l, 0.5)[0].shown < 1);
  assert.equal(reveals(l, 2)[0].shown, 1);
  assert.equal(reveals(l, 5)[1].shown, 0);
  // Wipe does not move the layer.
  assert.deepEqual(sample(l, 0.5), sample(make(), 0.5));
});

test("Beat Hit punches on its beats and rests between them", () => {
  const l = { ...make(), clips: [{ ...makeClip("Loop", "Beat Hit", 1, 3), hits: [1.5, 2.5] }] };
  const rest = sample(l, 1.2).scale,
    on = sample(l, 1.52).scale,
    later = sample(l, 2.2).scale;
  assert.equal(rest, 100);
  assert.ok(on > 110, String(on));
  assert.ok(Math.abs(later - 100) < 1, String(later));
  // Beats outside the clip are ignored.
  const out = { ...l, clips: [{ ...l.clips[0], hits: [0.5] }] };
  assert.equal(sample(out, 0.52).scale, 100);
});

test("camera push-in gives parallax: front layers move more than back ones", () => {
  const p: Project = {
    ...empty("16:9"),
    duration: 4,
    layers: [layer("a", "Front", 1500, 540, 100, 4, 1), layer("b", "Back", 1500, 540, 100, 4, 2)],
    camera: [cameraClip("Cam Push In", 0, 4)],
  };
  assert.equal(cameraAt(p, 0).zoom, 1);
  assert.ok(cameraAt(p, 4).zoom > 1.1);
  const front = posed(p, 0, 4).x - 1500,
    back = posed(p, 1, 4).x - 1500;
  assert.ok(front > back && back > 0, `${front} ${back}`);
  // Without a camera the pose is the plain sample.
  assert.deepEqual(posed({ ...p, camera: [] }, 0, 2), sample(p.layers[0], 2));
});

test("pivot stays put while the layer rotates and scales around it", () => {
  const l = { anchor: { x: 100, y: -40 } };
  for (const rotation of [0, 37, 180])
    for (const scale of [50, 100, 220]) {
      const [a, b, c, d, e, f] = matrixOf({ x: 300, y: 200, scale, rotation, opacity: 100 }, l);
      const px = a * 100 + c * -40 + e,
        py = b * 100 + d * -40 + f;
      assert.ok(Math.abs(px - 300) < 1e-9 && Math.abs(py - 200) < 1e-9);
    }
  // Skew X shears horizontally: the top edge shifts, the centre line does not.
  const [, , c] = matrixOf({ x: 0, y: 0, scale: 100, rotation: 0, opacity: 100 }, { skewX: 45 });
  assert.ok(Math.abs(c - 1) < 1e-9);
});

test("groups: gather, move as one, join by drop, ungroup", () => {
  const [a, b, c, d] = ["A", "B", "C", "D"].map((n) => ({ ...make(n), id: n }));
  let list = group([a, b, c, d], ["B", "D"], "Pack");
  assert.deepEqual(list.map((l) => l.id), ["A", "B", "D", "C"]);
  assert.deepEqual(list.map((l) => l.group), [undefined, "Pack", "Pack", undefined]);
  assert.deepEqual(runs(list).map((r) => r.head), [false, true, false, false]);
  // The whole group dragged below C keeps its name.
  list = moveTo(list, ["B", "D"], "C", true);
  assert.deepEqual(list.map((l) => l.id + (l.group ?? "")), ["A", "C", "BPack", "DPack"]);
  // A layer dropped between members joins; dropped outside it does not.
  list = moveTo(list, ["A"], "B", true);
  assert.equal(list.find((l) => l.id === "A")!.group, "Pack");
  list = moveTo(list, ["A"], "C", false);
  assert.equal(list.find((l) => l.id === "A")!.group, undefined);
  list = moveInto(list, ["C"], "Pack");
  assert.deepEqual(list.map((l) => l.id + (l.group ?? "")), ["A", "CPack", "BPack", "DPack"]);
  assert.ok(ungroup(list, ["B"]).every((l) => !l.group));
});

const cast = (id: string, role: Cast["role"], extra: Partial<Cast> = {}): Cast => ({
  id, role, chars: 4, area: 0.1, start: 0, end: 6, locked: false, keyed: false, ...extra,
});
const brief = (look: Brief["look"], beats: number[]): Brief => ({
  look, ratio: "16:9", beats, seed: 3,
  shots: [{ start: 0, duration: 6, cut: false, last: true, cast: [cast("logo", "Logo"), cast("head", "Headline"), cast("cta", "CTA")] }],
});

test("director adds a camera move, beat hits on music, and Silk wipes headlines", () => {
  const beats = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5];
  const neon = planLocal(brief("Neon", beats));
  assert.deepEqual(neon.camera![0].map((f) => f.kind), ["Cam Push In", "Cam Shake"]);
  const hit = neon.shots[0].find((c) => c.id === "cta")!.fx!.find((f) => f.kind === "Beat Hit")!;
  assert.ok(hit.hits!.length >= 2);
  const silk = planLocal(brief("Silk", beats));
  assert.equal(silk.camera![0][0].kind, "Cam Drift");
  assert.equal(silk.shots[0].find((c) => c.id === "head")!.In.kind, "Wipe");
  assert.ok(!silk.shots[0].some((c) => c.fx?.some((f) => f.kind === "Beat Hit")));
  // applyPlan writes the camera onto the scene and hits onto the clip.
  const scene: Project = {
    ...empty("16:9"),
    duration: 6,
    layers: ["logo", "head", "cta"].map((id) => ({ ...layer("a", id, 960, 540, 100, 6, 1), id })),
  };
  const out = applyPlan({ scenes: [scene] }, neon).scenes[0];
  assert.equal(out.camera?.length, 2);
  assert.ok(out.layers.find((l) => l.id === "cta")!.clips!.some((c) => c.kind === "Beat Hit" && c.hits?.length));
});

test("AE kit: Wipe keys run from hidden (100%) to shown (0%)", () => {
  const l = { ...make(), clips: [makeClip("In", "Wipe", 0, 1)] };
  const [w] = aeWipes(l, 400, 200);
  assert.equal(w.kind, "Wipe");
  assert.equal(w.keys[0].v, 100);
  assert.equal(w.keys.at(-1)!.v, 0);
});

test("Path: follows straight and curved routes at even speed, holds at the ends", async () => {
  const { pathAt } = await import("../src/model.ts");
  const { insertAt, moveHandle, removePoint, smoothAll, straighten, toggleCurve } = await import("../src/paths.ts");
  const route = [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 400 }];
  const l = { ...layer("a", "x", 100, 100, 100, 4, 1), start: 0, end: 4, clips: [{ ...makeClip("Loop", "Path", 1, 2), path: route, ease: "Linear" as const }] };
  assert.deepEqual([sample(l, 0.5).x, sample(l, 0.5).y], [100, 100]); // holds the first point
  const mid = sample(l, 1 + (2 * 300) / 700); // 300 px into a 700 px route
  assert.ok(Math.abs(mid.x - 400) < 1 && Math.abs(mid.y - 100) < 1);
  assert.deepEqual([Math.round(sample(l, 3.5).x), Math.round(sample(l, 3.5).y)], [400, 500]); // stays at the end
  // Auto-orient turns with the route: right, then down (+90°).
  l.clips[0] = { ...l.clips[0], orient: true };
  assert.ok(Math.abs(sample(l, 2.9).rotation - 90) < 1);
  // Curves bend away from the chord; straighten puts them back.
  const bent = smoothAll([{ x: 0, y: 0 }, { x: 400, y: 0 }]);
  assert.ok(pathAt(bent, 0.5).y < -50);
  assert.equal(pathAt(straighten(bent), 0.5).y, 0);
  // Editing: toggle a corner, mirror handles, insert and remove points.
  const smooth = toggleCurve(route, 1);
  assert.ok(smooth[1].i && smooth[1].o);
  const moved = moveHandle(smooth, 1, "o", 0, 100);
  const [ix, iy] = moved[1].i!;
  assert.ok(Math.abs(ix) < 0.2 && iy < 0); // the in-handle mirrors to point up
  const added = insertAt(route, 150, 2);
  assert.equal(added.index, 1);
  assert.equal(added.path.length, 4);
  assert.equal(removePoint(removePoint(added.path, 1), 1).length, 2);
  assert.equal(removePoint([route[0], route[1]], 0).length, 2); // keeps at least two
});
