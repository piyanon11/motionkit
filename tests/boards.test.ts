import { test } from "node:test";
import assert from "node:assert/strict";
import {
  defaults,
  convex,
  inverse,
  validSize,
  outputSize,
} from "../src/boards.ts";
test("all media faces are convex and map each photo corner back into the ad", () => {
  for (const b of defaults) {
    assert.ok(validSize(b.width, b.height));
    for (const face of b.faces) {
      assert.ok(convex(face));
      const [a, b, c, d, e, f, g, h, i] = inverse(face);
      face.forEach(([x, y], k) => {
        const z = g * x + h * y + i;
        assert.ok(Math.abs((a * x + b * y + c) / z - [0, 1, 1, 0][k]) < 1e-8);
        assert.ok(Math.abs((d * x + e * y + f) / z - [0, 0, 1, 1][k]) < 1e-8);
      });
    }
  }
});
test("crossed handles and odd dimensions are rejected", () => {
  assert.equal(
    convex([
      [0, 0],
      [10, 10],
      [0, 10],
      [10, 0],
    ]),
    false,
  );
  assert.equal(validSize(1081, 1920), false);
});
test("export keeps photo orientation and rounds to encoder dimensions", () => {
  assert.deepEqual(
    outputSize(
      { naturalWidth: 1500, naturalHeight: 844 } as HTMLImageElement,
      1920,
    ),
    [1920, 1080],
  );
  assert.deepEqual(
    outputSize(
      { naturalWidth: 844, naturalHeight: 1500 } as HTMLImageElement,
      1280,
    ),
    [720, 1280],
  );
});
