import { test } from "node:test";
import assert from "node:assert/strict";
import { applyMove, chooser, direct, library, span } from "../src/library.ts";
import { valueAt } from "../src/keys.ts";

const rest = { x: 960, y: 540, scale: 100, rotation: 0, opacity: 100 };
const size = { w: 1920, h: 1080 };

test("library has 30–50 unique moves in every category and look", () => {
  assert.ok(library.length >= 30 && library.length <= 50);
  assert.equal(new Set(library.map((m) => m.name)).size, library.length);
  for (const c of ["Entrance", "Emphasis", "Exit"])
    for (const look of ["Impact", "Silk", "Neon"])
      assert.ok(library.some((m) => m.category === c && m.looks.includes(look as never)), c + " " + look);
});
test("every entrance and emphasis lands on the rest pose, exits leave from it", () => {
  for (const m of library) {
    const keys = applyMove(m, rest, 4, size);
    const { start, length } = span(m, 4);
    for (const [p, ks] of Object.entries(keys)) {
      assert.ok(ks!.every((k) => k.t >= -1e-9 && k.t <= 4 + 1e-9), m.name + " in range");
      const v = (t: number) => valueAt(ks!, t);
      const r = rest[p as keyof typeof rest];
      if (m.category === "Exit") assert.ok(Math.abs(v(start) - r) < 1e-6, m.name + " " + p);
      else if (m.category === "Entrance" || m.duration)
        assert.ok(Math.abs(v(start + length) - r) < 1e-6, m.name + " " + p + " ends at rest");
    }
  }
});
test("applying merges with keys outside the move", () => {
  const pop = library.find((m) => m.name === "Pop")!,
    beat = library.find((m) => m.name === "Heartbeat")!;
  const a = applyMove(pop, rest, 4, size);
  const b = applyMove(beat, rest, 4, size, a, { at: 2 });
  assert.equal(valueAt(b.scale!, 0), 0);
  assert.ok(valueAt(b.scale!, 2.12) > 105);
  assert.equal(valueAt(b.scale!, 1), 100);
});
test("chooser varies moves and respects role and look", () => {
  const pick = chooser("Impact");
  const names = Array.from({ length: 6 }, () => pick("Entrance", "Headline")!);
  assert.ok(new Set(names.map((m) => m.name)).size >= 4);
  for (const m of names) {
    assert.ok(m.looks.includes("Impact"));
    assert.ok(!m.roles || m.roles.includes("Headline"));
  }
  assert.ok(chooser("Silk")("Entrance", "Product")!.energy <= 2);
});
test("direct replaces lively entrances, keeps fades and background", () => {
  const motion = (kind: string) => ({
    In: { kind, duration: 0.7, amount: 50, ease: "Ease Out", angle: 0 },
    Loop: { kind: "None", duration: 2, amount: 10, ease: "Linear", angle: 0 },
    Out: { kind: "None", duration: 0.7, amount: 50, ease: "Ease In", angle: 0 },
  });
  const layer = (name: string, kind: string) =>
    ({ ...rest, id: name, name, asset: "a", start: 0, end: 4, hidden: false, color: 0, motion: motion(kind) }) as never;
  const scene = {
    version: 1, name: "s", ratio: "16:9", duration: 4,
    layers: [layer("CTA · buy", "Pop"), layer("Headline · h", "Fade"), layer("Background · bg", "Zoom"), layer("Product · p", "Slide")],
  } as never;
  const [out] = direct([scene], "Neon", size);
  const [cta, h, bg, product] = (out as { layers: { keys?: object; motion: { In: { kind: string } } }[] }).layers;
  assert.ok(cta.keys && cta.motion.In.kind === "None");
  assert.ok(product.keys);
  assert.equal(h.keys, undefined);
  assert.equal(bg.keys, undefined);
});
