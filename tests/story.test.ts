import { test } from "node:test";
import assert from "node:assert/strict";
import { empty, layer, markers } from "../src/model.ts";
import {
  migrate,
  filmOf,
  overlap,
  total,
  moment,
  textLayer,
  schedule,
} from "../src/story.ts";

test("old saved artwork remains intact, sample FLOW converts to editable type", () => {
  const old = empty();
  old.layers = [
    layer("asset", "รูป", 1, 2, 100, 5, 0),
    layer("flow", "Flow text", 960, 540, 100, 5, 1),
  ];
  const film = migrate(old);
  assert.deepEqual(film.scenes[0].layers[0], old.layers[0]);
  assert.equal(film.scenes[0].layers[1].text?.value, "FLOW");
  assert.deepEqual(migrate(film), film);
});
test("editable Thai type and styles round-trip with a text marker", () => {
  const p = empty("9:16"),
    l = textLayer(p, "น้ำผึ้ง\nยินดีต้อนรับ");
  l.text!.animation = "Typewriter";
  l.start = 1;
  p.layers = [l];
  assert.equal(l.x, 540);
  assert.deepEqual(markers(l), [1, 2.2, 5]);
  const film = filmOf(p);
  assert.deepEqual(JSON.parse(JSON.stringify(film)), film);
});
test("three scenes overlap only at their joins, including short scenes", () => {
  const a = empty(),
    b = empty(),
    c = empty();
  b.duration = 1;
  c.transition = { kind: "Iris", duration: 2 };
  assert.equal(overlap(b, c), 0.5);
  assert.equal(total({ ...filmOf(a), scenes: [a, b, c] }), 10);
  assert.deepEqual(
    schedule([a, b, c]).map((slot) => slot.start),
    [0, 4.5, 5],
  );
  assert.equal(moment([a, b, c], 4.75).progress, 0.5);
  assert.equal(moment([a, b, c], 5).current.scene, c);
  assert.equal(moment([a, b, c], 5.5).progress, 1);
});
test("Cut starts on the exact boundary and never blends frames", () => {
  const a = empty(),
    b = empty();
  b.transition = { kind: "Cut", duration: 1 };
  assert.equal(overlap(a, b), 0);
  assert.equal(moment([a, b], 5).current.scene, b);
  assert.equal(moment([a, b], 5).progress, 1);
});

import { locate, reorder } from "../src/story.ts";
test("Master playhead maps overlaps and boundaries to local scene time", () => {
  const scenes = [empty(), empty()];
  assert.deepEqual(locate(scenes, 4.399), { index: 0, local: 4.399 });
  assert.deepEqual(locate(scenes, 4.4), { index: 1, local: 0 });
  assert.deepEqual(locate(scenes, 5), { index: 1, local: 0.6 });
  assert.deepEqual(locate(scenes, 30), { index: 1, local: 5 });
});
test("reordering keeps joins in place without modifying the original scenes", () => {
  const p = filmOf(empty());
  p.scenes.push({ ...empty(), transition: { kind: "Iris", duration: 1 } });
  const result = reorder(p, 0, 1);
  assert.equal(result.scenes[1].transition?.kind, "Iris");
  assert.equal(result.scenes[1].sceneName, "ฉาก 1");
  assert.equal(result.index, 1);
  assert.equal(total(result), 9);
  assert.equal(p.scenes[0].sceneName, undefined);
});

import { alignJoin } from "../src/story.ts";
test("align a transition with a music cue and retain whole film length", () => {
  const f = filmOf(empty());
  f.scenes.push(empty(), empty());
  const moved = alignJoin(f, 4.26)!;
  const slots = schedule(moved.scenes);
  assert.equal(slots[1].start + slots[1].fade / 2, 4.26);
  assert.equal(total(moved), total(f));
  assert.equal(slots[2].start, schedule(f.scenes)[2].start);
  assert.equal(alignJoin(f, 0.15), undefined);
});
