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
  In: ["None", "Fade", "Slide", "Pop", "Zoom", "Turn", "Rush", "Pull", "Rise", "Wipe", "Iris"],
  Loop: ["None", "Float", "Pulse", "Spin", "Swing", "Shake", "Hover", "Light Sweep", "Beat Hit", "Path"],
  Out: ["None", "Fade", "Slide", "Pop", "Zoom", "Turn", "Wipe", "Iris"],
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
  /** Beat Hit: beat times in seconds from the layer start (music onsets). */
  hits?: number[];
  /** Path: points the layer travels through, in px from where it stands. */
  path?: PathPoint[];
  /** Path: turn the layer to follow the direction of travel. */
  orient?: boolean;
};
/**
 * A point on a motion path, as an offset in project pixels from the layer's
 * own position. `i` / `o` are Bézier handles relative to the point; a point
 * without handles makes straight segments.
 */
export type PathPoint = { x: number; y: number; i?: [number, number]; o?: [number, number] };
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
  /** Shear in degrees (transform box side handles); AE: Transform effect skew. */
  skewX?: number;
  skewY?: number;
  /** Pivot in image pixels from the image centre; (x, y) is where it sits. */
  anchor?: { x: number; y: number };
  /** Camera depth: 0 = far (moves least), 1 = screen plane; auto by stacking when unset. */
  depth?: number;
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
  /** Scene camera clips (kinds from cameraMoves); start/duration in scene time. */
  camera?: Clip[];
  /** Motion blur on fast moves; on unless set to false. */
  motionBlur?: boolean;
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
  Wipe: ["Softness", "%", 0, 50, 10],
  Iris: ["Softness", "%", 0, 50, 10],
  "Beat Hit": ["Punch", "%", 1, 60, 14],
  Path: ["", "", 0, 1, 0],
};
/** Scene camera moves (clips on the Camera lane), name → designed pose at the end. */
export const cameraMoves = ["Cam Push In", "Cam Pull Out", "Cam Pan Left", "Cam Pan Right", "Cam Drift", "Cam Rise", "Cam Shake"] as const;
export const cameraNotes: Record<string, string> = {
  "Cam Push In": "กล้องดันเข้า ชั้นหน้าขยายมากกว่าชั้นหลัง",
  "Cam Pull Out": "กล้องถอยออกเผยภาพทั้งหมด",
  "Cam Pan Left": "กล้องแพนไปซ้าย ชั้นหน้าเลื่อนเร็วกว่าชั้นหลัง",
  "Cam Pan Right": "กล้องแพนไปขวา เกิด Parallax",
  "Cam Drift": "ลอยเฉียงช้า ๆ ให้ความลึกแบบ 2.5D",
  "Cam Rise": "กล้องเงยขึ้นช้า ๆ",
  "Cam Shake": "กล้องสั่นแรงแบบแรงกระแทก",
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
    angle: kind === "Light Sweep" ? 20 : kind === "Wipe" ? 0 : phase === "Out" ? 0 : 90,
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
    ...(phase === "Loop" && !lib && kind !== "Light Sweep" && kind !== "Beat Hit" && kind !== "Path" && !kind.startsWith("Cam ") ? { period: p.duration } : {}),
    ...(kind === "Path" ? { path: defaultPath(), ease: "Ease In Out" as const } : {}),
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
  if (c.kind === "Path") {
    // Holds the first point before the block and stays at the end after it.
    const pts = c.path?.length ? c.path : defaultPath();
    const u = ease(clamp(local / d, 0, 1), c.ease ?? "Ease In Out");
    const at = pathAt(pts, u);
    // Strength scales the route; the heading should not be scaled with it.
    const turn = c.orient ? (at.angle - pathAt(pts, 0).angle) / (c.strength / 100 || 1) : 0;
    return { x: at.x, y: at.y, ...(c.orient ? { rotation: turn } : {}) };
  }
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
  if (c.kind === "Beat Hit") {
    // A punch on every beat: a snap up in 40 ms, then a springy settle that
    // dips below rest once, with a lift and a kick of rotation that alternates.
    const hits = c.hits ?? Array.from({ length: Math.ceil(d / 0.5) }, (_, i) => c.start + i * 0.5);
    let pulse = 0,
      sign = 1;
    // The latest beat that has started (or is about to) drives the pose.
    for (let i = hits.length - 1; i >= 0; i--) {
      const h = hits[i],
        dt = t - h;
      if (h < c.start - 1e-6 || h > c.start + d + 1e-6 || dt < -0.04) continue;
      if (dt > 0.7) break;
      pulse = dt < 0 ? (dt + 0.04) / 0.04 : Math.exp(-dt / 0.15) * Math.cos(dt * Math.PI * 2 * 1.6);
      sign = i % 2 ? -1 : 1;
      break;
    }
    const k = m.amount / 100;
    v.scale *= 1 + k * 2.2 * pulse;
    v.y -= k * 140 * Math.max(0, pulse);
    v.rotation += sign * pulse * m.amount * 0.3;
    return v;
  }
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
export const defaultPath = (): PathPoint[] => [
  { x: 0, y: 0, o: [160, -160] },
  { x: 480, y: 0, i: [-160, -160] },
];
const segment = (a: PathPoint, b: PathPoint) =>
  [
    [a.x, a.y],
    [a.x + (a.o?.[0] ?? 0), a.y + (a.o?.[1] ?? 0)],
    [b.x + (b.i?.[0] ?? 0), b.y + (b.i?.[1] ?? 0)],
    [b.x, b.y],
  ] as [number, number][];
export function bezier(s: [number, number][], t: number): [number, number] {
  const u = 1 - t;
  return [
    u * u * u * s[0][0] + 3 * u * u * t * s[1][0] + 3 * u * t * t * s[2][0] + t * t * t * s[3][0],
    u * u * u * s[0][1] + 3 * u * u * t * s[1][1] + 3 * u * t * t * s[2][1] + t * t * t * s[3][1],
  ];
}
const tables = new WeakMap<PathPoint[], { pts: [number, number][]; len: number[] }>();
/** Samples along the path with running length, so speed is even along it. */
function table(path: PathPoint[]) {
  let t = tables.get(path);
  if (t) return t;
  const pts: [number, number][] = [[path[0].x, path[0].y]],
    len = [0];
  for (let k = 0; k < path.length - 1; k++) {
    const s = segment(path[k], path[k + 1]);
    for (let j = 1; j <= 32; j++) {
      const p = bezier(s, j / 32),
        q = pts[pts.length - 1];
      pts.push(p);
      len.push(len[len.length - 1] + Math.hypot(p[0] - q[0], p[1] - q[1]));
    }
  }
  t = { pts, len };
  tables.set(path, t);
  return t;
}
/** Position (and heading in degrees) at fraction `u` of the path's length. */
export function pathAt(path: PathPoint[], u: number) {
  if (path.length < 2) return { x: path[0]?.x ?? 0, y: path[0]?.y ?? 0, angle: 0 };
  const { pts, len } = table(path),
    total = len[len.length - 1];
  if (!total) return { x: path[0].x, y: path[0].y, angle: 0 };
  const want = clamp(u, 0, 1) * total;
  let i = 1;
  while (i < len.length - 1 && len[i] < want) i++;
  const f = (want - len[i - 1]) / (len[i] - len[i - 1] || 1),
    a = pts[i - 1],
    b = pts[i];
  return {
    x: a[0] + (b[0] - a[0]) * f,
    y: a[1] + (b[1] - a[1]) * f,
    angle: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI,
  };
}
/** Wipe / Iris reveals at `time`: shown fraction 0..1 (1 = fully visible). */
export function reveals(l: Layer, time: number) {
  const t = time - l.start,
    out: { kind: "Wipe" | "Iris"; shown: number; angle: number; soft: number }[] = [];
  for (const c of clipsOf(l)) {
    if (c.kind !== "Wipe" && c.kind !== "Iris") continue;
    const p = ease(clamp((t - c.start) / Math.max(0.01, c.duration), 0, 1), c.ease ?? (c.phase === "In" ? "Ease Out" : "Ease In"));
    out.push({
      kind: c.kind as "Wipe" | "Iris",
      shown: c.phase === "Out" ? 1 - p : p,
      angle: c.angle ?? (c.phase === "Out" ? 0 : 0),
      soft: ((c.amount ?? 10) / 100) * Math.min(2, c.strength / 100),
    });
  }
  return out;
}
/** Camera pose at scene time `t`: offset in px, zoom factor and rotation. */
export function cameraAt(p: Pick<Project, "camera" | "ratio">, t: number) {
  const [w, h] = dimensions(p.ratio);
  const cam = { x: 0, y: 0, zoom: 1, rotation: 0 };
  for (const c of p.camera ?? []) {
    const local = t - c.start,
      d = Math.max(0.05, c.duration);
    if (local < 0 && c.kind !== "Cam Pull Out") continue;
    const s = c.strength / 100,
      u = ease(clamp(local / d, 0, 1), c.ease ?? "Ease In Out");
    switch (c.kind) {
      case "Cam Push In":
        cam.zoom *= 1 + 0.16 * s * u;
        break;
      case "Cam Pull Out":
        cam.zoom *= 1 + 0.16 * s * (1 - u);
        break;
      case "Cam Pan Left":
        cam.x -= w * 0.08 * s * (u - 0.5);
        break;
      case "Cam Pan Right":
        cam.x += w * 0.08 * s * (u - 0.5);
        break;
      case "Cam Drift":
        cam.x += w * 0.05 * s * (u - 0.5);
        cam.y -= h * 0.03 * s * (u - 0.5);
        cam.zoom *= 1 + 0.05 * s * u;
        break;
      case "Cam Rise":
        cam.y -= h * 0.07 * s * (u - 0.5);
        break;
      case "Cam Shake":
        if (local <= d) {
          const fall = Math.exp(-local / (d * 0.45));
          cam.x += Math.sin(local * 63) * w * 0.012 * s * fall;
          cam.y += Math.cos(local * 51) * h * 0.012 * s * fall;
          cam.rotation += Math.sin(local * 37) * 0.8 * s * fall;
        }
        break;
    }
  }
  return cam;
}
export function cameraClip(kind: string, start: number, duration: number): Clip {
  return { id: crypto.randomUUID(), phase: "Loop", kind, start: round(Math.max(0, start)), duration: round(duration), strength: 100, ease: kind === "Cam Shake" ? "Linear" : "Ease In Out" };
}
/** How strongly the camera moves a layer: front layers more, background less. */
export function depthOf(p: Project, index: number) {
  const l = p.layers[index];
  if (l?.depth !== undefined) return l.depth;
  const n = p.layers.length;
  return n < 2 ? 1 : 1.25 - (0.9 * index) / (n - 1);
}
/** A layer's pose with the scene camera applied (what the screen shows). */
export function posed(p: Project, index: number, t: number): Transform {
  const l = p.layers[index],
    v = sample(l, t);
  if (!p.camera?.length) return v;
  const cam = cameraAt(p, t),
    d = depthOf(p, index),
    [w, h] = dimensions(p.ratio);
  const z = 1 + (cam.zoom - 1) * d;
  v.x = w / 2 + (v.x - w / 2) * z + cam.x * d;
  v.y = h / 2 + (v.y - h / 2) * z + cam.y * d;
  v.scale *= z;
  v.rotation += cam.rotation * d;
  return v;
}
/**
 * Image-to-project matrix [a, b, c, d, e, f] for a pose: translate to (x, y),
 * rotate, shear, scale, then move the pivot (anchor) to the origin.
 */
export function matrixOf(v: Transform, l: Pick<Layer, "skewX" | "skewY" | "anchor">) {
  const r = (v.rotation * Math.PI) / 180,
    s = v.scale / 100,
    cos = Math.cos(r),
    sin = Math.sin(r),
    kx = Math.tan(((l.skewX ?? 0) * Math.PI) / 180),
    ky = Math.tan(((l.skewY ?? 0) * Math.PI) / 180);
  // R · K · S where K = [[1, kx], [ky, 1]]
  const a = (cos - sin * ky) * s,
    b = (sin + cos * ky) * s,
    c = (cos * kx - sin) * s,
    d = (sin * kx + cos) * s;
  const ax = l.anchor?.x ?? 0,
    ay = l.anchor?.y ?? 0;
  return [a, b, c, d, v.x - a * ax - c * ay, v.y - b * ax - d * ay] as [number, number, number, number, number, number];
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
export function bake(l: Layer, fps = 30, at: (t: number) => Transform = (t) => sample(l, t)): Layer {
  const n = Math.max(2, Math.round((l.end - l.start) * fps) + 1);
  const series: Record<keyof Transform, number[]> = {
    x: [],
    y: [],
    scale: [],
    rotation: [],
    opacity: [],
  };
  for (let f = 0; f < n; f++) {
    const v = at(Math.min(l.end, l.start + f / fps));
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
    // Light Sweep, Wipe and Iris are effects, not transforms: they stay clips.
    clips: clipsOf(l).filter((c) => !moves(c)),
    motion: {
      In: preset("In", "None"),
      Loop: preset("Loop", "None"),
      Out: preset("Out", "None"),
    },
  };
}
const moves = (c: Clip) => c.kind !== "Light Sweep" && c.kind !== "Wipe" && c.kind !== "Iris";
export const animated = (l: Layer) => clipsOf(l).some(moves);
