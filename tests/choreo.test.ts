import { test } from "node:test";
import assert from "node:assert/strict";
import { choreograph, plan, shots, type Stagebook } from "../src/choreo.ts";
import { place } from "../src/decomposition.ts";
import { sample } from "../src/model.ts";
import { schedule } from "../src/story.ts";

const book: Stagebook = {
  name: "KV",
  width: 2000,
  height: 1250,
  plate: "plate",
  original: "original",
  extend: "extend",
  pieces: [
    { asset: "cta", name: "ปุ่ม", role: "CTA", box: { x: 1300, y: 900, width: 400, height: 120 }, locked: false, text: false },
    { asset: "head", name: "ข้อความ", role: "Headline", box: { x: 1200, y: 300, width: 650, height: 150 }, locked: false, text: true },
    { asset: "fine", name: "เงื่อนไข", role: "Headline", box: { x: 100, y: 1180, width: 900, height: 30 }, locked: true, text: true },
    { asset: "logo", name: "โลโก้", role: "Logo", box: { x: 60, y: 50, width: 180, height: 90 }, locked: true, text: false },
    { asset: "bottle", name: "สินค้า", role: "Product", box: { x: 400, y: 250, width: 500, height: 800 }, locked: false, text: false },
  ],
};

for (const seconds of [6, 10, 15, 30])
  for (const ratio of ["16:9", "9:16", "1920x640"] as const)
    for (const look of ["Impact", "Silk", "Neon"] as const)
      test(`${look} ${seconds}s ${ratio}: exact running time and final layout`, () => {
        const scenes = choreograph(book, { look, seconds, ratio, loop: true }, [2.1, 3.3, 6.4]);
        assert.equal(scenes.length, shots(book, seconds).length);
        assert.ok(Math.abs(schedule(scenes).at(-1)!.end - seconds) < 0.002);
        const last = scenes.at(-1)!;
        const [W, H] = ratio === "16:9" ? [1920, 1080] : ratio === "9:16" ? [1080, 1920] : [1920, 640];
        for (const piece of book.pieces) {
          const l = last.layers.find((x) => x.asset === piece.asset)!;
          const want = place(piece.box, book.width, book.height, W, H);
          const end = sample(l, last.duration);
          // Every piece settles at its artwork position (product may hover a little).
          const slack = piece.role === "Product" ? 0.02 * Math.min(W, H) : 0.01;
          assert.ok(Math.abs(end.x - want.x) <= slack + 0.01, piece.name);
          assert.ok(Math.abs(end.y - want.y) <= slack + 0.01, piece.name);
          assert.ok(Math.abs(end.scale - want.scale) < (piece.role === "CTA" ? want.scale * 0.04 : 0.01));
          assert.ok(l.start >= 0 && l.start < last.duration - 0.4);
          if (piece.locked) {
            assert.equal(l.motion.Loop.kind, "None");
            assert.ok(["Fade", "None"].includes(l.motion.In.kind));
            assert.equal(l.rotation, 0);
            assert.equal(l.styles, undefined);
          }
        }
        assert.ok(last.layers.some((l) => l.hidden && l.asset === "original"));
        // OOH: the readable lockup holds at least 55% of the spot.
        const slots = schedule(scenes);
        assert.ok(slots.at(-1)!.end - slots.at(-1)!.start >= seconds * 0.55);
        // Locked logo and fine print never appear in the cropped hero shots.
        for (const s of scenes.slice(0, -1))
          assert.ok(!s.layers.some((l) => l.asset === "logo" || l.asset === "fine"));
      });

test("cut plan snaps to nearby onsets only", () => {
  assert.deepEqual(plan([3.3, 6.6], 15, [3.1, 9]), [0, 3.1, 6.6, 15]);
});

test("without a hero the spot is a single lockup", () => {
  const flat = { ...book, pieces: book.pieces.filter((p) => p.locked) };
  assert.deepEqual(shots(flat, 30), ["lockup"]);
});
