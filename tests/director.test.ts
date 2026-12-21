import { test } from "node:test";
import assert from "node:assert/strict";
import { applyPlan, guessRole, planLocal, readTime, type Brief, type Cast } from "../src/director.ts";
import { byName } from "../src/library.ts";

const cast = (id: string, role: Cast["role"], extra: Partial<Cast> = {}): Cast => ({
  id, role, chars: 0, area: 0.1, start: 0, end: 5, locked: false, keyed: false, ...extra,
});
const brief = (c: Cast[], extra: Partial<Brief> = {}): Brief => ({
  look: "Impact", ratio: "16:9", beats: [], seed: 1,
  shots: [{ start: 0, duration: 5, cut: false, last: true, cast: c }], ...extra,
});

test("reveal order: background, product, logo, headline, CTA", () => {
  const plan = planLocal(brief([
    cast("cta", "CTA", { chars: 7 }), cast("bg", "Background", { area: 1 }),
    cast("head", "Headline", { chars: 10 }), cast("logo", "Logo"), cast("prod", "Product", { area: 0.3 }),
  ]));
  const at = Object.fromEntries(plan.shots[0].map((c) => [c.id, c.start]));
  assert.ok(at.prod <= at.logo && at.logo < at.head && at.head < at.cta);
  assert.equal(plan.shots[0].find((c) => c.id === "bg")!.In.kind, "None");
  for (const c of plan.shots[0]) if (c.id !== "bg") assert.ok(byName(c.In.kind), c.In.kind);
});

test("locked and keyed layers are left alone", () => {
  const plan = planLocal(brief([cast("a", "Logo", { locked: true }), cast("b", "Product", { keyed: true }), cast("c", "CTA")]));
  assert.deepEqual(plan.shots[0].map((c) => c.id), ["c"]);
});

test("text keeps reading time after it lands", () => {
  const plan = planLocal(brief([cast("h", "Headline", { chars: 40, start: 2, end: 5 })]));
  const c = plan.shots[0][0];
  assert.ok(c.start < 2, "starts earlier to make room");
  assert.ok(5 - c.start - c.In.duration >= readTime(40) - 0.05);
  const tight = planLocal(brief([cast("h", "Headline", { chars: 40, end: 2 })]));
  assert.ok(tight.notes.some((n) => n.includes("เวลาอ่าน")), "warns when it cannot fit");
});

test("entrances snap to nearby beats", () => {
  const plan = planLocal(brief([cast("p", "Product"), cast("h", "Headline", { chars: 8 })], { beats: [0.1, 0.42] }));
  assert.ok(plan.notes.some((n) => n.includes("จังหวะ")));
});

test("applyPlan ignores unknown kinds and unmentioned layers", () => {
  const layer = (id: string) => ({
    id, name: "x", asset: "", x: 0, y: 0, scale: 100, rotation: 0, opacity: 100, start: 0, end: 5, hidden: false, color: 0,
    motion: { In: { kind: "Fade", duration: 0.5, amount: 0, ease: "Linear", angle: 0 }, Loop: { kind: "None", duration: 2, amount: 0, ease: "Linear", angle: 0 }, Out: { kind: "None", duration: 0.5, amount: 0, ease: "Linear", angle: 0 } },
  });
  const film = { scenes: [{ layers: [layer("a"), layer("b")] }] } as never;
  const out = applyPlan(film, { by: "t", notes: [], shots: [[{ id: "a", start: 0.3, In: { kind: "Made Up", duration: 1 }, Loop: { kind: "Heartbeat", duration: 2 }, Out: { kind: "None", duration: 0.5 } }]] }) as any;
  const [a, b] = out.scenes[0].layers;
  assert.equal(a.motion.In.kind, "Fade");
  assert.equal(a.motion.Loop.kind, "Heartbeat");
  assert.equal(a.start, 0.3);
  assert.equal(b, (film as any).scenes[0].layers[1]);
});

test("guesses roles for layers without a role prefix", () => {
  const l = (name: string, text?: string) => ({ name, text: text ? { value: text } : undefined }) as never;
  assert.equal(guessRole(l("Background"), 1), "Background");
  assert.equal(guessRole(l("Product / Can"), 0.1), "Product");
  assert.equal(guessRole(l("Brand logo"), 0.01), "Logo");
  assert.equal(guessRole(l("Text", "SALE 50%"), 0.03), "Headline");
  assert.equal(guessRole(l("Button", "ซื้อเลย"), 0.01), "CTA");
  assert.equal(guessRole(l("CTA · x"), 1), "CTA");
  assert.equal(guessRole(l("Layer 7"), 0.2), "Artwork");
});

test("layers in one group share a cue", () => {
  const plan = planLocal(brief([
    cast("can", "Product", { group: "Product", area: 0.2 }),
    cast("label", "Artwork", { group: "Product", area: 0.05 }),
    cast("h", "Headline", { chars: 8 }),
  ]));
  const by = Object.fromEntries(plan.shots[0].map((c) => [c.id, c]));
  assert.deepEqual({ ...by.label, id: "", fx: undefined }, { ...by.can, id: "", fx: undefined });
  assert.equal(by.label.fx, undefined, "sweep stays on the group leader");
  assert.equal(by.can.fx?.[0].kind, "Light Sweep");
});

test("applyPlan writes clips, including a light sweep after the hero lands", () => {
  const plan = planLocal(brief([cast("p", "Product", { area: 0.3 })]));
  const layer = {
    id: "p", name: "Product · can", asset: "", x: 0, y: 0, scale: 100, rotation: 0, opacity: 100, start: 0, end: 5, hidden: false, color: 0,
    motion: { In: { kind: "None", duration: 0.5, amount: 0, ease: "Linear", angle: 0 }, Loop: { kind: "None", duration: 2, amount: 0, ease: "Linear", angle: 0 }, Out: { kind: "None", duration: 0.5, amount: 0, ease: "Linear", angle: 0 } },
  };
  const out = applyPlan({ scenes: [{ layers: [layer] }] } as never, plan) as any;
  const clips = out.scenes[0].layers[0].clips;
  assert.ok(clips.some((c: any) => c.phase === "In" && c.strength === 125));
  const sweep = clips.find((c: any) => c.kind === "Light Sweep");
  assert.ok(sweep && sweep.start > 0);
});
