import { test } from "node:test";
import assert from "node:assert/strict";
import {
  analyzeLocal,
  accuracy,
  bounds,
  dilate,
  extract,
  fullPlate,
  mergeParts,
  place,
  pushPull,
  rebuild,
} from "../src/decomposition.ts";
import { keyVisual } from "./artwork.ts";

test("dilation grows a single pixel into a square", () => {
  const m = new Uint8Array(49);
  m[24] = 1;
  const d = dilate(m, 7, 7, 2);
  assert.equal(d.reduce((a, b) => a + b, 0), 25);
  assert.deepEqual(bounds(d, 7, 7), { x: 1, y: 1, width: 5, height: 5 });
});

test("push-pull keeps known pixels and fills a gradient hole smoothly", () => {
  const w = 64,
    h = 32,
    data = new Uint8ClampedArray(w * h * 4),
    hole = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      data.set([x * 4, 100, 200 - y * 2, 255], i);
      if (x > 20 && x < 40 && y > 8 && y < 24) hole[y * w + x] = 1;
    }
  const out = pushPull({ width: w, height: h, data }, hole);
  for (let i = 0; i < w * h; i++) {
    if (!hole[i]) assert.equal(out.data[i * 4], data[i * 4]);
    else {
      assert.ok(Math.abs(out.data[i * 4] - data[i * 4]) < 22, "red follows the gradient");
      assert.equal(out.data[i * 4 + 3], 255);
    }
  }
});

test("a flat key visual splits into product, logo, text and CTA with known positions", () => {
  const t = keyVisual();
  const dec = analyzeLocal(t.raster);
  const roles = dec.parts.map((p) => p.role).sort();
  assert.ok(roles.includes("Product"), roles.join());
  assert.ok(roles.includes("Logo"), roles.join());
  assert.ok(roles.includes("Headline"), roles.join());
  assert.ok(roles.includes("CTA"), roles.join());
  const product = dec.parts.find((p) => p.role === "Product")!;
  const b = bounds(product.mask, dec.work.width, dec.work.height)!;
  assert.ok(Math.abs(b.x + b.width / 2 - t.product.cx) < 3);
  assert.ok(Math.abs(b.width - 2 * t.product.r) < 4);
  const text = dec.parts.find((p) => p.kind === "text" && p.role === "Headline")!;
  // Counters inside the letters are punched back to the background.
  const cx = Math.round(t.text.x + (t.text.w / 5) * 0.375),
    cy = Math.round(t.text.y + t.text.h / 2);
  assert.equal(text.mask[cy * dec.work.width + cx], 0);
  assert.ok(dec.confidence > 0.5);
  assert.ok(accuracy(dec) > 0.995, "recomposition matches the original");
});

test("clean plate approximates the hidden background and leaves the rest exact", () => {
  const t = keyVisual();
  const dec = analyzeLocal(t.raster);
  const { cx, cy } = t.product;
  const i = (Math.round(cy) * dec.work.width + Math.round(cx)) * 4;
  const truth = t.background(cx, cy);
  for (let c = 0; c < 3; c++)
    assert.ok(Math.abs(dec.plate.data[i + c] - truth[c]) < 25, `channel ${c}`);
  const corner = (5 * dec.work.width + dec.work.width - 5) * 4;
  assert.deepEqual(
    [...dec.plate.data.slice(corner, corner + 4)],
    [...t.raster.data.slice(corner, corner + 4)],
  );
});

test("full-resolution cutouts are offset correctly and keep alpha soft only at edges", () => {
  const big = keyVisual(1600, 1000);
  const dec = analyzeLocal(big.raster);
  assert.ok(dec.work.width <= 1024);
  const product = dec.parts.find((p) => p.role === "Product")!;
  const cut = extract(big.raster, dec, product)!;
  const centre = place(cut.box, 1600, 1000, 1920, 1080);
  const want = place(
    { x: big.product.cx - big.product.r, y: big.product.cy - big.product.r, width: 2 * big.product.r, height: 2 * big.product.r },
    1600,
    1000,
    1920,
    1080,
  );
  assert.ok(Math.abs(centre.x - want.x) < 6 && Math.abs(centre.y - want.y) < 6);
  const mid = ((cut.raster.height >> 1) * cut.raster.width + (cut.raster.width >> 1)) * 4;
  assert.equal(cut.raster.data[mid + 3], 255);
  assert.equal(cut.raster.data[3], 0, "corner of the box is transparent");
  const plate = fullPlate(big.raster, dec);
  assert.equal(plate.width, 1600);
  const pi = (Math.round(big.product.cy) * 1600 + Math.round(big.product.cx)) * 4;
  assert.ok(Math.abs(plate.data[pi] - big.background(big.product.cx, big.product.cy)[0]) < 30);
});

test("place() follows the letterbox formula", () => {
  assert.deepEqual(place({ x: 0, y: 0, width: 100, height: 100 }, 200, 100, 1080, 1920), {
    x: 270,
    y: 960,
    scale: 540,
  });
});

test("transparent artwork uses alpha as background and merges parts", () => {
  const t = keyVisual(400, 300, true);
  const dec = analyzeLocal(t.raster);
  assert.ok(dec.transparent);
  assert.ok(dec.parts.length >= 3);
  const merged = mergeParts(dec, dec.parts.slice(0, 2).map((p) => p.id));
  assert.equal(merged.parts.length, dec.parts.length - 1);
  dec.parts.forEach((p) => (p.separate = false));
  rebuild(dec);
  assert.equal(dec.filled.reduce((a, b) => a + b, 0), 0);
});
