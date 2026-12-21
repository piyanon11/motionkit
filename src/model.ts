import type { Caption, Styles, Transition } from "./story.ts";
import { fit, keyTimes, props, valueAt, type Keys } from "./keys.ts";
import { byName, moveAt, shift } from "./library.ts";
// A static mask in the layer's own pixels, as fractions of its image (AE: one
// mask on the layer, Add or Subtract, with feather in pixels).
export type Mask = {
  shape: "Rectangle" | "Ellipse";
  x: number;
  y: number;
  w: number;
  h: number;
  feather: number;
  invert: boolean;
};
// Project v1 is plain JSON. Assets are addressed separately by id. AE and Canvas
// share top-left composition coordinates, center anchors, seconds, degrees and %.
/** Mask path in image pixels; shared by drawing and the AE export. */
export function maskBox(m: Mask, w: number, h: number) {
  return { x: m.x * w, y: m.y * h, w: m.w * w, h: m.h * h };
}
export type Aspect = "16:9" | "9:16" | `${number}x${number}`;
export const dimensions = (ratio: Aspect) =>
  ratio === "16:9"
    ? [1920, 1080]
    : ratio === "9:16"
      ? [1080, 1920]
      : ratio.split("x").map(Number);
export function resolution(ratio: Aspect, long: number): [number, number] {
  const [w, h] = dimensions(ratio),
    k = long / Math.max(w, h);
  const even = (n: number) => Math.max(2, 2 * Math.round((n * k) / 2));
  return [even(w), even(h)];
}
export const choices = {
  In: ["None", "Fade", "Slide", "Pop", "Zoom", "Turn", "Rush", "Pull", "Rise"],
  Loop: ["None", "Float", "Pulse", "Spin", "Swing", "Shake", "Hover", "Light Sweep"],
  Out: ["None", "Fade", "Slide", "Pop", "Zoom", "Turn"],
} as const;
export type Phase = keyof typeof choices;
export type PresetKind = (typeof choices)[Phase][number];
/** A built-in preset, or the name of a Motion Library move (library.ts). */
export type Kind = PresetKind | (string & {});
export const easing = ["Linear", "Ease In", "Ease Out", "Ease In Out"] as const;
export type Motion = {
  kind: Kind;
  duration: number;
  amount: number;
  ease: (typeof easing)[number];
  angle: number;
};
/**
 * A motion clip: one move placed on a layer's timeline. Clips are offsets
 * from the layer's pose, so overlapping clips add up. Entrances hold their
 * first pose before they start; exits hold their last pose after they end.
 */
export type Clip = {
  id: string;
  phase: Phase;
  kind: Kind;
  /** Seconds from the layer start. */
  start: number;
  duration: number;
  /** Movement strength in %, 100 = as designed. */
  strength: number;
  /** Preset parameters (amount in the preset's own unit, easing, angle). */
  amount?: number;
  ease?: Motion["ease"];
  angle?: number;
  /** Repeat length for looping moves; omitted = one pass over the clip. */
  period?: number;
};
export type Transform = {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
};
export type Layer = Transform & {
  text?: Caption;
  styles?: Styles;
  id: string;
  name: string;
  asset: string;
  sourceRatio?: Aspect;
  repeatVideo?: boolean;
  start: number;
  end: number;
  hidden: boolean;
  color: number;
  /** Legacy single In/Loop/Out slots; ignored once `clips` exists. */
  motion: Record<Phase, Motion>;
  /** Motion clips on the layer's timeline (clipsOf derives them from `motion`). */
  clips?: Clip[];
  keys?: Keys;
  mask?: Mask;
  // Canvas composite names; each has an AE blending mode of the same meaning.
  blend?: Blend;
  /** Top-level Photoshop/Illustrator group, so automatic layouts keep it together. */
  group?: string;
  /** Text of a Photoshop type layer kept as pixels, for editing or AE text. */
  origin?: { text: string; font: string; size: number; color: string; align: "left" | "center" | "right" };
  /** Brand-protected piece (AI Layer Review): directors leave its motion alone. */
  locked?: boolean;
  /** Seconds into a video source where this layer starts playing. */
  offset?: number;
};
export const blendModes = [
  "normal",
  "multiply",
  "screen",
  "overlay",
  "darken",
  "lighten",
  "color-dodge",
  "color-burn",
  "hard-light",
  "soft-light",
  "difference",
  "exclusion",
  "hue",
  "saturation",
  "color",
  "luminosity",
  "lighter",
] as const;
export type Blend = (typeof blendModes)[number];
export type Project = {
  background?: string;
  sweepLoop?: boolean;
  sceneName?: string;
  transition?: Transition;
  version: 1;
  name: string;
  ratio: Aspect;
  duration: number;
  fps: number;
  layers: Layer[];
};
export const clamp = (v: number, min: number, max: number) =>
  Math.max(min, Math.min(max, v));
export const round = (v: number) => Math.round(v * 1000) / 1000;
const strength: [string, string, number, number, number] = ["Strength", "%", 10, 200, 100];
export const amountOf = (kind: Kind) =>
  (amounts as Record<string, [string, string, number, number, number]>)[kind] ?? strength;
export const amounts: Record<PresetKind, [string, string, number, number, number]> = {
  None: ["", "", 0, 1, 0],
  Pull: ["Start scale", "%", 100, 200, 125],
  Rush: ["Start scale", "%", 30, 240, 150],
  Hover: ["Lift", "px", 1, 200, 32],
  Float: ["Distance", "px", 1, 100, 40],
  Pulse: ["Strength", "%", 1, 95, 12],
  Spin: ["Rotation", "°", -720, 720, 360],
  Swing: ["Angle", "°", 1, 90, 14],
  Shake: ["Distance", "px", 1, 120, 18],
  Fade: ["Strength", "%", 1, 100, 100],
  Slide: ["Distance", "px", 1, 1920, 480],
  Rise: ["Distance", "px", 0, 1920, 60],
  Pop: ["Bounce", "%", 1, 80, 18],
  Zoom: ["Scale", "%", 0, 300, 30],
  Turn: ["Angle", "°", -360, 360, 90],
  "Light Sweep": ["Brightness", "%", 10, 200, 85],
};
export function preset(phase: Phase, kind: Kind): Motion {
  const move = byName(kind);
  if (move)
    return {
      kind,
      duration:
        phase === "Loop"
          ? move.duration
            ? Math.max(2, Math.round((move.duration + 1) * 10) / 10)
            : 2
          : move.duration,
      amount: 100,
      ease: "Linear",
      angle: 0,
    };
  return {
    kind,
    duration: phase === "Loop" ? (kind === "Shake" ? 0.4 : 2) : 0.7,
    amount: amountOf(kind)[4],
    ease:
      kind === "Spin"
        ? "Linear"
        : phase === "In"
          ? "Ease Out"
          : phase === "Out"
            ? "Ease In"
            : "Ease In Out",
    angle: kind === "Light Sweep" ? 20 : phase === "Out" ? 0 : 90,
  };
}
export const empty = (ratio: Aspect = "16:9"): Project => ({
  version: 1,
  name: "Untitled",
  ratio,
  duration: 5,
  fps: 30,
  layers: [],
});
export function layer(
  asset: string,
  name: string,
  x: number,
  y: number,
  scale: number,
  end: number,
  color: number,
): Layer {
  return {
    id: crypto.randomUUID(),
    asset,
    name,
    x,
    y,
    scale,
    rotation: 0,
    opacity: 100,
    start: 0,
    end,
    color,
    hidden: false,
    motion: {
      In: preset("In", "None"),
      Loop: preset("Loop", "None"),
      Out: preset("Out", "None"),
    },
  };
}
export function resized(p: Project, ratio: Aspect): Project {
  if (ratio === p.ratio) return p;
  const [w, h] = dimensions(p.ratio),
    [nw, nh] = dimensions(ratio);
  return {
    ...p,
    ratio,
    layers: p.layers.map((l) => {
      let fx: (v: number) => number, fy: typeof fx, fs: typeof fx;
      // Keep a Photoshop stack together, fitting its source composition as a unit.
      if (l.sourceRatio) {
        const [sw, sh] = dimensions(l.sourceRatio);
        const factor = Math.min(nw / sw, nh / sh) / Math.min(w / sw, h / sh);
        fx = (x) => nw / 2 + (x - w / 2) * factor;
        fy = (y) => nh / 2 + (y - h / 2) * factor;
        fs = (s) => s * factor;
      } else {
        const cloud = l.asset === "clouds";
        fx = (x) => (x * nw) / w;
        fy = (y) => (cloud ? nh + ((y - h) * nw) / w : (y * nh) / h);
        fs = (s) =>
          s * (l.asset === "sky" ? nh / h : l.asset === "phones" ? 1 : nw / w);
      }
      const keys = l.keys && { ...l.keys };
      for (const [prop, f] of [
        ["x", fx],
        ["y", fy],
        ["scale", fs],
      ] as const)
        if (keys?.[prop]) keys[prop] = keys[prop]!.map((k) => ({ ...k, v: f(k.v) }));
      return { ...l, x: fx(l.x), y: fy(l.y), scale: fs(l.scale), ...(keys && { keys }) };
    }),
  };
}
export function durationChange(p: Project, duration: number): Project {
  return {
    ...p,
    duration,
    layers: p.layers.map((l) => ({
      ...l,
      start: Math.min(l.start, duration - 0.1),
      end: l.end === p.duration ? duration : Math.min(l.end, duration),
    })),
  };
}
function ease(f: number, k: Motion["ease"]) {
  return k === "Ease In"
    ? f * f
    : k === "Ease Out"
      ? 1 - (1 - f) ** 2
      : k === "Ease In Out"
        ? (1 - Math.cos(Math.PI * f)) / 2
        : f;
}
function envelope(v: Transform, m: Motion, t: number) {
  const a = m.amount,
    b = 1 - t;
  switch (m.kind) {
    case "Pull":
      v.scale *= 1 + (a / 100 - 1) * b;
      break;
    case "Rush": {
      const f = b * b;
      v.scale *= 1 + (a / 100 - 1) * f;
      v.rotation += (a - 100) * 0.14 * f;
      break;
    }
    case "Fade":
      v.opacity *= 1 - (b * a) / 100;
      break;
    case "Slide":
      v.x += Math.cos((m.angle * Math.PI) / 180) * a * b;
      v.y += Math.sin((m.angle * Math.PI) / 180) * a * b;
      break;
    case "Rise":
      // Slide with a fade: the standard reveal for type and logos.
      v.x += Math.cos((m.angle * Math.PI) / 180) * a * b;
      v.y += Math.sin((m.angle * Math.PI) / 180) * a * b;
      v.opacity *= 1 - b * b;
      break;
    case "Turn":
      v.rotation += a * b;
      v.opacity *= t;
      break;
    case "Zoom":
      v.scale *= t + (b * a) / 100;
      v.opacity *= t;
      break;
    case "Pop":
      v.scale *=
        t < 0.65
          ? (t / 0.65) * (1 + a / 100)
          : 1 + ((a / 100) * (1 - t)) / 0.35;
      break;
  }
}
/** Value a property holds at a scene time before presets are applied. */
export function base(l: Layer, p: keyof Transform, time: number) {
  const k = l.keys?.[p];
  return k?.length ? valueAt(k, time - l.start) : l[p];
}
export function sample(l: Layer, time: number): Transform {
  const { x, y, scale, opacity, rotation } = l;
  const v = { x, y, scale, opacity, rotation },
    t = time - l.start,
    len = l.end - l.start;
  if (l.keys)
    for (const p of props) {
      const k = l.keys[p];
      if (k?.length) v[p] = valueAt(k, t);
    }
  for (const c of clipsOf(l)) {
    const d = clipDelta(c, t);
    if (d) shift(v, d, c.strength / 100);
  }
  return v;
}
/** Phase-ordered clips from the legacy In/Loop/Out slots. */
export function fromMotion(l: Pick<Layer, "id" | "start" | "end" | "motion">): Clip[] {
  const len = l.end - l.start,
    out: Clip[] = [];
  for (const phase of ["In", "Loop", "Out"] as const) {
    const m = l.motion[phase];
    if (m.kind === "None") continue;
    const lib = !!byName(m.kind),
      d = phase === "Loop" ? len : Math.min(m.duration, len);
    out.push({
      id: l.id + ":" + phase,
      phase,
      kind: m.kind,
      start: round(phase === "Out" ? len - d : 0),
      duration: round(d),
      strength: lib ? m.amount : 100,
      ...(lib ? {} : { amount: m.amount, ease: m.ease, angle: m.angle }),
      ...(phase === "Loop" && (!lib || byName(m.kind)!.duration) ? { period: m.duration } : {}),
    });
  }
  return out;
}
export const clipsOf = (l: Pick<Layer, "id" | "start" | "end" | "motion" | "clips">) =>
  l.clips ?? fromMotion(l);
/** A new clip of `kind` with the preset's defaults. */
export function makeClip(phase: Phase, kind: Kind, start: number, duration?: number): Clip {
  const p = preset(phase, kind),
    lib = !!byName(kind);
  return {
    id: crypto.randomUUID(),
    phase,
    kind,
    start: round(Math.max(0, start)),
    duration: round(duration ?? (phase === "Loop" ? Math.max(p.duration, 1.2) : p.duration)),
    strength: 100,
    ...(lib ? {} : { amount: p.amount, ease: p.ease, angle: p.angle }),
    ...(phase === "Loop" && !lib && kind !== "Light Sweep" ? { period: p.duration } : {}),
  };
}
function motionOf(c: Clip): Motion {
  const p = preset(c.phase, c.kind);
  return {
    kind: c.kind,
    duration: c.period ?? c.duration,
    amount: c.amount ?? p.amount,
    ease: c.ease ?? p.ease,
    angle: c.angle ?? p.angle,
  };
}
const neutral = () => ({ x: 0, y: 0, scale: 100, rotation: 0, opacity: 100 });
/** Offsets (as moveAt gives them) that clip `c` adds at `t` seconds into the layer. */
export function clipDelta(c: Clip, t: number) {
  const local = t - c.start,
    d = Math.max(0.01, c.duration);
  if (c.phase === "Loop" && (local < 0 || local > d)) return undefined;
  const move = byName(c.kind);
  if (move) {
    if (c.phase !== "Loop") return moveAt(move, clamp(local, 0, d), d);
    if (!move.duration) return moveAt(move, local, d);
    const period = Math.max(c.period ?? move.duration, 0.1);
    return moveAt(move, local % period, Math.min(move.duration, period));
  }
  const m = motionOf(c),
    v = neutral();
  if (c.phase === "In") envelope(v, m, ease(clamp(local / d, 0, 1), m.ease));
  else if (c.phase === "Out") envelope(v, m, 1 - ease(clamp(local / d, 0, 1), m.ease));
  else loopShape(v, m, local);
  return v;
}
/** Light Sweep passes active at `t`: progress 0..1 across the layer and strength. */
export function sweeps(l: Layer, time: number) {
  const t = time - l.start,
    out: { p: number; strength: number; angle: number }[] = [];
  for (const c of clipsOf(l)) {
    if (c.kind !== "Light Sweep") continue;
    const local = t - c.start;
    if (local < 0 || local > c.duration) continue;
    const pass = Math.min(c.period ?? c.duration, c.duration),
      p = (local % Math.max(pass, 0.05)) / Math.max(pass, 0.05);
    out.push({
      p: ease(p, c.ease ?? "Ease In Out"),
      strength: ((c.amount ?? 85) / 100) * (c.strength / 100),
      angle: c.angle ?? 20,
    });
  }
  return out;
}
function loopShape(v: Transform, m: Motion, t: number) {
  const cycles = Math.max(t, 0) / m.duration,
    phase = cycles % 1,
    a = m.amount;
  const wave = ease(1 - Math.abs(2 * phase - 1), m.ease);
  switch (m.kind) {
    case "Hover":
      v.y -= wave * a;
      v.rotation += Math.sin(phase * Math.PI * 2) * Math.min(3, a / 6);
      break;
    case "Float":
      v.y -= wave * a;
      break;
    case "Pulse":
      v.scale *= 1 + (wave * a) / 100;
      break;
    case "Spin":
      v.rotation += (Math.floor(cycles) + ease(phase, m.ease)) * a;
      break;
    case "Swing":
      v.rotation += Math.sin(2 * Math.PI * ease(phase, m.ease)) * a;
      break;
    case "Shake":
      v.x += Math.sin(6 * Math.PI * ease(phase, m.ease)) * a;
      break;
  }
}
export function markers(l: Layer) {
  const points = [l.start, l.end, ...keyTimes(l.keys).map((t) => l.start + t)];
  if (l.text && l.text.animation !== "None")
    points.push(l.start + l.text.speed);
  for (const c of clipsOf(l)) points.push(l.start + c.start, l.start + c.start + c.duration);
  return [...new Set(points.map(round))]
    .sort((a, b) => a - b)
    .filter((t) => t >= l.start && t <= l.end);
}
const tolerance: Record<keyof Transform, number> = {
  x: 0.25,
  y: 0.25,
  scale: 0.05,
  rotation: 0.05,
  opacity: 0.2,
};
/**
 * Turn presets into plain keyframes that look the same (within a quarter
 * pixel), so the layer edits and exports like hand-made AE animation.
 */
export function bake(l: Layer, fps = 30): Layer {
  const n = Math.max(2, Math.round((l.end - l.start) * fps) + 1);
  const series: Record<keyof Transform, number[]> = {
    x: [],
    y: [],
    scale: [],
    rotation: [],
    opacity: [],
  };
  for (let f = 0; f < n; f++) {
    const v = sample(l, Math.min(l.end, l.start + f / fps));
    for (const p of props) series[p].push(v[p]);
  }
  const keys: Keys = {},
    statics: Partial<Transform> = {};
  for (const p of props) {
    const k = fit(series[p], fps, tolerance[p]);
    if (k.length > 1) keys[p] = k;
    else statics[p] = round(k[0].v);
  }
  return {
    ...l,
    ...statics,
    keys,
    // Light Sweep is an effect, not a transform: it stays a clip.
    clips: clipsOf(l).filter((c) => c.kind === "Light Sweep"),
    motion: {
      In: preset("In", "None"),
      Loop: preset("Loop", "None"),
      Out: preset("Out", "None"),
    },
  };
}
export const animated = (l: Layer) =>
  clipsOf(l).some((c) => c.kind !== "Light Sweep");
