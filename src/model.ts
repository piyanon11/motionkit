import type { Caption, Styles, Transition } from "./story.ts";
// Project v1 is plain JSON. Assets are addressed separately by id. AE and Canvas
// share top-left composition coordinates, center anchors, seconds, degrees and %.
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
  Loop: ["None", "Float", "Pulse", "Spin", "Swing", "Shake", "Hover"],
  Out: ["None", "Fade", "Slide", "Pop", "Zoom", "Turn"],
} as const;
export type Phase = keyof typeof choices;
export type Kind = (typeof choices)[Phase][number];
export const easing = ["Linear", "Ease In", "Ease Out", "Ease In Out"] as const;
export type Motion = {
  kind: Kind;
  duration: number;
  amount: number;
  ease: (typeof easing)[number];
  angle: number;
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
  motion: Record<Phase, Motion>;
};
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
export const amounts: Record<Kind, [string, string, number, number, number]> = {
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
};
export function preset(phase: Phase, kind: Kind): Motion {
  return {
    kind,
    duration: phase === "Loop" ? (kind === "Shake" ? 0.4 : 2) : 0.7,
    amount: amounts[kind][4],
    ease:
      kind === "Spin"
        ? "Linear"
        : phase === "In"
          ? "Ease Out"
          : phase === "Out"
            ? "Ease In"
            : "Ease In Out",
    angle: phase === "Out" ? 0 : 90,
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
      // Keep a Photoshop stack together, fitting its source composition as a unit.
      if (l.sourceRatio) {
        const [sw, sh] = dimensions(l.sourceRatio);
        const factor = Math.min(nw / sw, nh / sh) / Math.min(w / sw, h / sh);
        return {
          ...l,
          x: nw / 2 + (l.x - w / 2) * factor,
          y: nh / 2 + (l.y - h / 2) * factor,
          scale: l.scale * factor,
        };
      }
      const cloud = l.asset === "clouds";
      return {
        ...l,
        x: (l.x * nw) / w,
        y: cloud ? nh + ((l.y - h) * nw) / w : (l.y * nh) / h,
        scale:
          l.scale *
          (l.asset === "sky" ? nh / h : l.asset === "phones" ? 1 : nw / w),
      };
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
export function sample(l: Layer, time: number): Transform {
  const { x, y, scale, opacity, rotation } = l;
  const v = { x, y, scale, opacity, rotation },
    t = time - l.start,
    len = l.end - l.start;
  const { In: i, Loop: m, Out: o } = l.motion;
  envelope(v, i, ease(clamp(t / Math.min(i.duration, len), 0, 1), i.ease));
  envelope(
    v,
    o,
    1 - ease(clamp(1 - (len - t) / Math.min(o.duration, len), 0, 1), o.ease),
  );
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
  return v;
}
export function markers(l: Layer) {
  const { In: i, Loop: m, Out: o } = l.motion;
  const points = [l.start, l.end];
  if (l.text && l.text.animation !== "None")
    points.push(l.start + l.text.speed);
  if (i.kind !== "None") points.push(l.start + i.duration);
  if (o.kind !== "None") points.push(l.end - o.duration);
  if (m.kind !== "None")
    for (let t = l.start + m.duration / 2; t < l.end; t += m.duration / 2)
      points.push(t);
  return [...new Set(points.map(round))]
    .sort((a, b) => a - b)
    .filter((t) => t >= l.start && t <= l.end);
}
