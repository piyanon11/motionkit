// Motion library: hand-made keyframe moves with the metadata a director
// needs (what it is for, how energetic, which look). Applying a move writes
// real keyframes, so the result stays editable and exports to After Effects
// key for key. Pure: no DOM, testable in Node.
import { curves, valueAt, type Curve, type Key, type Keys, type Prop } from "./keys.ts";
import type { Layer, Project } from "./model.ts";

export type Category = "Entrance" | "Emphasis" | "Exit";
export type MoveLook = "Impact" | "Silk" | "Neon";
export type MoveRole = "Product" | "Logo" | "Headline" | "CTA" | "Background" | "Artwork";
export type Rest = { x: number; y: number; scale: number; rotation: number; opacity: number };
type Ctx = { r: Rest; u: number; w: number; h: number; d: number };
type Track = [number, number, Curve?][]; // time, value, outgoing ease
export type Move = {
  name: string;
  category: Category;
  /** 1 calm … 3 punchy */
  energy: 1 | 2 | 3;
  looks: MoveLook[];
  roles?: MoveRole[];
  /** Seconds the move takes (Emphasis: 0 = the whole layer). */
  duration: number;
  note: string;
  build: (c: Ctx) => Partial<Record<Prop, Track>>;
};

const E = curves["Easy Ease"],
  OUT = curves["Ease Out"],
  IN = curves["Ease In"],
  SNAP = curves.Snappy,
  OVER = curves.Overshoot,
  ANT = curves.Anticipate,
  LIN = curves.Linear,
  HOLD = curves.Hold;
const show = (t = 0.4, c: Curve = OUT): Track => [[0, 0, c], [t, 100]];
const text: MoveRole[] = ["Headline", "CTA", "Logo"];
const things: MoveRole[] = ["Product", "Artwork", "Logo"];

export const library: Move[] = [
  // ── Entrance ────────────────────────────────────────────────
  { name: "Fade Up", category: "Entrance", energy: 1, looks: ["Silk", "Impact"], duration: 0.7,
    note: "จางเข้าพร้อมลอยขึ้นเล็กน้อย อ่านง่าย",
    build: ({ r, u }) => ({ opacity: show(0.6), y: [[0, r.y + 0.04 * u, OUT], [0.7, r.y]] }) },
  { name: "Drift In Left", category: "Entrance", energy: 1, looks: ["Silk"], duration: 1,
    note: "ไหลเข้าจากซ้ายช้า ๆ",
    build: ({ r, u }) => ({ opacity: show(0.5), x: [[0, r.x - 0.08 * u, OUT], [1, r.x]] }) },
  { name: "Drift In Right", category: "Entrance", energy: 1, looks: ["Silk"], duration: 1,
    note: "ไหลเข้าจากขวาช้า ๆ",
    build: ({ r, u }) => ({ opacity: show(0.5), x: [[0, r.x + 0.08 * u, OUT], [1, r.x]] }) },
  { name: "Bloom", category: "Entrance", energy: 1, looks: ["Silk"], roles: things, duration: 1,
    note: "ขยายจาก 85% อย่างนุ่มนวล",
    build: ({ r }) => ({ opacity: show(0.6), scale: [[0, r.scale * 0.85, OUT], [1, r.scale]] }) },
  { name: "Focus Pull", category: "Entrance", energy: 1, looks: ["Silk", "Neon"], duration: 1.2,
    note: "หดจากใหญ่เข้าที่ เหมือนกล้องโฟกัส",
    build: ({ r }) => ({ opacity: show(0.8, E), scale: [[0, r.scale * 1.12, E], [1.2, r.scale]] }) },
  { name: "Unfold", category: "Entrance", energy: 1, looks: ["Silk"], duration: 1,
    note: "จางเข้าช้าและขยายนิดเดียว เหมาะกับข้อความยาว",
    build: ({ r }) => ({ opacity: show(1, E), scale: [[0, r.scale * 0.95, E], [1, r.scale]] }) },
  { name: "Swing In", category: "Entrance", energy: 2, looks: ["Silk", "Impact"], duration: 0.9,
    note: "เหวี่ยงเข้าพร้อมเอียงแล้วตั้งตรง",
    build: ({ r, u }) => ({ opacity: show(0.3), rotation: [[0, r.rotation - 12, OVER], [0.9, r.rotation]],
      y: [[0, r.y - 0.05 * u, OUT], [0.9, r.y]] }) },
  { name: "Pop Overshoot", category: "Entrance", energy: 3, looks: ["Impact", "Neon"], duration: 0.45,
    note: "เด้งจากศูนย์ เกินนิดแล้วเข้าที่",
    build: ({ r }) => ({ opacity: show(0.12, LIN), scale: [[0, 0, OVER], [0.45, r.scale]] }) },
  { name: "Slam", category: "Entrance", energy: 3, looks: ["Impact"], roles: [...text, "Product"], duration: 0.45,
    note: "ตกกระแทกจากใหญ่ แล้วสะท้อนเข้าที่",
    build: ({ r }) => ({ opacity: show(0.08, LIN),
      scale: [[0, r.scale * 1.6, IN], [0.28, r.scale * 0.96, OUT], [0.45, r.scale]] }) },
  { name: "Whip Left", category: "Entrance", energy: 3, looks: ["Impact", "Neon"], duration: 0.45,
    note: "พุ่งเข้าจากซ้ายเร็ว เอียงตามแรง",
    build: ({ r, w }) => ({ x: [[0, r.x - 0.6 * w, SNAP], [0.45, r.x]],
      rotation: [[0, r.rotation - 8, SNAP], [0.45, r.rotation]] }) },
  { name: "Whip Right", category: "Entrance", energy: 3, looks: ["Impact", "Neon"], duration: 0.45,
    note: "พุ่งเข้าจากขวาเร็ว เอียงตามแรง",
    build: ({ r, w }) => ({ x: [[0, r.x + 0.6 * w, SNAP], [0.45, r.x]],
      rotation: [[0, r.rotation + 8, SNAP], [0.45, r.rotation]] }) },
  { name: "Drop In", category: "Entrance", energy: 2, looks: ["Impact"], roles: things, duration: 0.65,
    note: "ตกจากด้านบน กระดอนเล็กน้อย",
    build: ({ r, u, h }) => ({ opacity: show(0.1, LIN),
      y: [[0, r.y - 0.5 * h, IN], [0.45, r.y + 0.02 * u, OUT], [0.65, r.y]] }) },
  { name: "Spring Up", category: "Entrance", energy: 2, looks: ["Impact", "Neon"], duration: 0.6,
    note: "เด้งขึ้นจากล่างแบบสปริง",
    build: ({ r, h }) => ({ opacity: show(0.15, LIN), y: [[0, r.y + 0.3 * h, OVER], [0.6, r.y]] }) },
  { name: "Slide Up Snap", category: "Entrance", energy: 2, looks: ["Impact", "Neon"], roles: text, duration: 0.45,
    note: "ข้อความสไลด์ขึ้นแล้วหยุดคม",
    build: ({ r, h }) => ({ opacity: show(0.2), y: [[0, r.y + 0.15 * h, SNAP], [0.45, r.y]] }) },
  { name: "Anticipate Pop", category: "Entrance", energy: 2, looks: ["Impact"], duration: 0.6,
    note: "ย่อตัวก่อนแล้วขยายออก",
    build: ({ r }) => ({ opacity: show(0.1, LIN), scale: [[0, r.scale * 0.6, ANT], [0.6, r.scale]] }) },
  { name: "Spin In", category: "Entrance", energy: 3, looks: ["Neon"], roles: things, duration: 0.7,
    note: "หมุนครึ่งรอบพร้อมขยายเข้าที่",
    build: ({ r }) => ({ opacity: show(0.2), rotation: [[0, r.rotation - 180, OUT], [0.7, r.rotation]],
      scale: [[0, r.scale * 0.2, OVER], [0.7, r.scale]] }) },
  { name: "Flip Tilt", category: "Entrance", energy: 2, looks: ["Neon", "Impact"], duration: 0.6,
    note: "เอียงเข้าแล้วดีดตั้งตรง",
    build: ({ r }) => ({ opacity: show(0.2), rotation: [[0, r.rotation + 15, OVER], [0.6, r.rotation]],
      scale: [[0, r.scale * 0.8, OUT], [0.6, r.scale]] }) },
  { name: "Zoom Through", category: "Entrance", energy: 3, looks: ["Neon", "Impact"], duration: 0.5,
    note: "พุ่งจากหน้าจอเข้ามาเร็ว",
    build: ({ r }) => ({ opacity: show(0.2, LIN), scale: [[0, r.scale * 3, SNAP], [0.5, r.scale]] }) },
  { name: "Glitch In", category: "Entrance", energy: 3, looks: ["Neon"], duration: 0.32,
    note: "กะพริบสะดุดแบบดิจิทัล (keyframe แบบ Hold)",
    build: ({ r, u }) => ({
      opacity: [[0, 0, HOLD], [0.05, 100, HOLD], [0.1, 0, HOLD], [0.16, 100, HOLD], [0.22, 35, HOLD], [0.3, 100]],
      x: [[0, r.x + 0.02 * u, HOLD], [0.1, r.x - 0.015 * u, HOLD], [0.2, r.x + 0.008 * u, HOLD], [0.3, r.x]] }) },
  { name: "Strobe In", category: "Entrance", energy: 3, looks: ["Neon"], roles: text, duration: 0.4,
    note: "กะพริบสามครั้งแล้วติดค้าง",
    build: () => ({ opacity: [[0, 0, HOLD], [0.08, 100, HOLD], [0.16, 0, HOLD], [0.24, 100, HOLD], [0.32, 0, HOLD], [0.4, 100]] }) },
  // ── Emphasis (play while the layer holds) ───────────────────
  { name: "Ken Burns", category: "Emphasis", energy: 1, looks: ["Silk", "Impact"], roles: ["Product", "Background", "Artwork"], duration: 0,
    note: "ซูมเข้าช้า ๆ ตลอดช็อต ให้ภาพนิ่งมีชีวิต",
    build: ({ r, u, d }) => ({ scale: [[0, r.scale, LIN], [d, r.scale * 1.08]], x: [[0, r.x, LIN], [d, r.x + 0.02 * u]] }) },
  { name: "Push In", category: "Emphasis", energy: 2, looks: ["Impact", "Neon"], roles: ["Product", "Background", "Artwork"], duration: 0,
    note: "ดันกล้องเข้าแรงขึ้นเรื่อย ๆ",
    build: ({ r, d }) => ({ scale: [[0, r.scale, IN], [d, r.scale * 1.15]] }) },
  { name: "Heartbeat", category: "Emphasis", energy: 2, looks: ["Impact", "Neon"], roles: ["CTA", "Logo"], duration: 0.7,
    note: "เต้นสองจังหวะกลางช็อต เรียกสายตาไปที่ปุ่ม",
    build: ({ r }) => ({ scale: [[0, r.scale, OUT], [0.12, r.scale * 1.12, E], [0.3, r.scale, OUT], [0.42, r.scale * 1.08, E], [0.7, r.scale]] }) },
  { name: "Wiggle", category: "Emphasis", energy: 3, looks: ["Neon", "Impact"], roles: ["CTA", "Logo", "Product"], duration: 0.6,
    note: "ส่ายซ้ายขวาสั้น ๆ",
    build: ({ r }) => ({ rotation: [[0, r.rotation, E], [0.1, r.rotation - 6, E], [0.22, r.rotation + 6, E], [0.34, r.rotation - 4, E], [0.46, r.rotation + 3, E], [0.6, r.rotation]] }) },
  { name: "Float Drift", category: "Emphasis", energy: 1, looks: ["Silk"], roles: ["Product", "Logo", "Artwork"], duration: 0,
    note: "ลอยขึ้นลงช้า ๆ ตลอดช็อต",
    build: ({ r, u, d }) => {
      const y: Track = [];
      for (let t = 0, i = 0; t <= d + 1e-6; t += 1.5, i++)
        y.push([Math.min(t, d), r.y + (i % 2 ? -0.015 * u : 0), E]);
      return { y };
    } },
  { name: "Breath", category: "Emphasis", energy: 1, looks: ["Silk", "Neon"], duration: 0,
    note: "ขยายหดเบา ๆ เหมือนหายใจ",
    build: ({ r, d }) => {
      const scale: Track = [];
      for (let t = 0, i = 0; t <= d + 1e-6; t += 1, i++) scale.push([Math.min(t, d), r.scale * (i % 2 ? 1.03 : 1), E]);
      return { scale };
    } },
  { name: "Hero Tilt", category: "Emphasis", energy: 2, looks: ["Impact", "Silk"], roles: ["Product"], duration: 0,
    note: "เอียงสินค้าช้า ๆ แล้วกลับมาตรง",
    build: ({ r, d }) => ({ rotation: [[0, r.rotation, E], [d / 2, r.rotation - 4, E], [d, r.rotation]] }) },
  { name: "Nudge", category: "Emphasis", energy: 2, looks: ["Impact"], roles: ["CTA"], duration: 0.6,
    note: "ดันไปทางขวาสองครั้ง ชวนให้กด",
    build: ({ r, u }) => ({ x: [[0, r.x, SNAP], [0.12, r.x + 0.02 * u, OUT], [0.3, r.x, SNAP], [0.42, r.x + 0.015 * u, OUT], [0.6, r.x]] }) },
  { name: "Orbit", category: "Emphasis", energy: 2, looks: ["Neon"], roles: ["Product", "Artwork"], duration: 0,
    note: "วนเป็นวงรีเล็ก ๆ ตลอดช็อต",
    build: ({ r, u, d }) => {
      const x: Track = [], y: Track = [], a = 0.012 * u;
      for (let i = 0; i <= 8; i++) {
        const t = (d * i) / 8, q = (i * Math.PI) / 2;
        x.push([t, r.x + Math.cos(q) * a - a, E]);
        y.push([t, r.y + Math.sin(q) * a * 0.6, E]);
      }
      return { x, y };
    } },
  { name: "Glow Pulse", category: "Emphasis", energy: 2, looks: ["Neon"], roles: ["CTA", "Logo", "Headline"], duration: 0.8,
    note: "ความทึบหรี่แล้วสว่างกลับ เหมือนไฟนีออน",
    build: () => ({ opacity: [[0, 100, HOLD], [0.1, 55, HOLD], [0.18, 100, HOLD], [0.5, 70, E], [0.8, 100]] }) },
  // ── Exit (ends with the layer) ──────────────────────────────
  { name: "Fade Down", category: "Exit", energy: 1, looks: ["Silk", "Impact"], duration: 0.5,
    note: "จางออกพร้อมลงเล็กน้อย",
    build: ({ r, u }) => ({ opacity: [[0, 100, IN], [0.5, 0]], y: [[0, r.y, IN], [0.5, r.y + 0.03 * u]] }) },
  { name: "Dissolve Up", category: "Exit", energy: 1, looks: ["Silk"], duration: 0.6,
    note: "จางออกและขยายเล็กน้อย",
    build: ({ r }) => ({ opacity: [[0, 100, E], [0.6, 0]], scale: [[0, r.scale, E], [0.6, r.scale * 1.06]] }) },
  { name: "Shrink Away", category: "Exit", energy: 3, looks: ["Impact", "Neon"], duration: 0.35,
    note: "หดหายเร็ว",
    build: ({ r }) => ({ scale: [[0, r.scale, ANT], [0.35, 0]], opacity: [[0.25, 100, LIN], [0.35, 0]] }) },
  { name: "Whip Out Left", category: "Exit", energy: 3, looks: ["Impact", "Neon"], duration: 0.4,
    note: "พุ่งออกซ้าย",
    build: ({ r, w }) => ({ x: [[0, r.x, IN], [0.4, r.x - 0.7 * w]] }) },
  { name: "Drop Out", category: "Exit", energy: 2, looks: ["Impact"], duration: 0.45,
    note: "ร่วงลงจากจอ",
    build: ({ r, h }) => ({ y: [[0, r.y, IN], [0.45, r.y + 0.8 * h]], rotation: [[0, r.rotation, IN], [0.45, r.rotation + 10]] }) },
  { name: "Glitch Out", category: "Exit", energy: 3, looks: ["Neon"], duration: 0.3,
    note: "กะพริบสะดุดแล้วหาย",
    build: () => ({ opacity: [[0, 100, HOLD], [0.08, 0, HOLD], [0.14, 100, HOLD], [0.2, 30, HOLD], [0.3, 0]] }) },
];

const named = new Map(library.map((m) => [m.name, m]));
export const byName = (name: string) => named.get(name);
/** Which phase of a layer's Motion a category plays in. */
export const phaseOf = { Entrance: "In", Emphasis: "Loop", Exit: "Out" } as const;
export const movesFor = (phase: "In" | "Loop" | "Out") =>
  library.filter((m) => phaseOf[m.category] === phase);

// A move evaluated as an offset from a neutral pose on a 1920×1080 reference,
// so it layers on top of keyframes and presets like any other Motion.
const neutral: Rest = { x: 0, y: 0, scale: 100, rotation: 0, opacity: 100 };
const built = new Map<string, Partial<Record<Prop, Key[]>>>();
function tracksOf(m: Move, length: number) {
  const id = m.name + "|" + length.toFixed(3);
  let out = built.get(id);
  if (out) return out;
  const own = m.duration || length,
    k = length / own;
  out = {};
  for (const [p, track] of Object.entries(m.build({ r: neutral, u: 1080, w: 1920, h: 1080, d: own })) as [Prop, Track][])
    out[p] = track.map(([t, v, ease]) => ({ t: t * k, v, ease: ease ?? E }));
  if (built.size > 400) built.clear();
  built.set(id, out);
  return out;
}
/** Offsets of move `m` at `local` seconds into a run of `length` seconds. */
export function moveAt(m: Move, local: number, length: number) {
  const out: Partial<Record<Prop, number>> = {};
  if (!(length > 0) || local < 0 || local > length) return out;
  for (const [p, keys] of Object.entries(tracksOf(m, length)) as [Prop, Key[]][])
    out[p] = valueAt(keys, local);
  return out;
}
/** Apply offsets from moveAt to a pose; strength 1 = as designed. */
export function shift(
  v: Rest,
  d: Partial<Record<Prop, number>>,
  strength: number,
) {
  if (d.x !== undefined) v.x += d.x * strength;
  if (d.y !== undefined) v.y += d.y * strength;
  if (d.rotation !== undefined) v.rotation += d.rotation * strength;
  if (d.scale !== undefined) v.scale *= Math.max(0, 1 + (d.scale / 100 - 1) * strength);
  if (d.opacity !== undefined)
    v.opacity *= Math.max(0, Math.min(1, 1 - (1 - d.opacity / 100) * Math.min(1, strength)));
}

/** Where a move sits inside a layer of length `d`, and how much it is stretched. */
export function span(m: Move, d: number, stretch = 1, at?: number) {
  if (m.category === "Emphasis" && !m.duration) return { start: 0, length: d };
  const length = Math.min(m.duration * stretch, d * (m.category === "Emphasis" ? 0.9 : 0.6));
  const start =
    m.category === "Entrance"
      ? 0
      : m.category === "Exit"
        ? d - length
        : Math.max(0, Math.min(d - length, at ?? d / 2 - length / 2));
  return { start, length };
}

/**
 * Keyframes for `m` on a layer at rest `r` lasting `d` seconds, merged into
 * `keys`: inside the move's span its tracks replace what was there.
 */
export function applyMove(
  m: Move,
  r: Rest,
  d: number,
  canvas: { w: number; h: number },
  keys: Keys = {},
  options: { stretch?: number; at?: number } = {},
): Keys {
  const { start, length } = span(m, d, options.stretch, options.at);
  const own = m.duration || d;
  const k = length / own;
  const tracks = m.build({ r, u: Math.min(canvas.w, canvas.h), w: canvas.w, h: canvas.h, d: own });
  const out: Keys = { ...keys };
  for (const [p, track] of Object.entries(tracks) as [Prop, Track][]) {
    const made: Key[] = track.map(([t, v, ease]) => ({
      t: Math.round((start + t * k) * 1000) / 1000,
      v: Math.round((p === "opacity" ? (v * r.opacity) / 100 : v) * 1000) / 1000,
      ease: ease ?? E,
    }));
    const a = made[0].t - 1e-6,
      b = made.at(-1)!.t + 1e-6;
    let kept = (keys[p] ?? []).filter((x) => x.t < a || x.t > b);
    // A static property gets a rest key so time outside the move stays put.
    if (!keys[p]?.length) {
      const rest = r[p];
      kept = [];
      if (made[0].t > 0.001 && made[0].v !== rest) kept.push({ t: 0, v: rest, ease: HOLD });
    }
    out[p] = [...kept, ...made].sort((x, y) => x.t - y.t);
  }
  return out;
}

/** Pick moves for one film: fit the role and look, keep energy, avoid repeats. */
export function chooser(look: MoveLook, seed = 0, energy?: number) {
  const used = new Map<string, number>();
  const want = energy ?? (look === "Silk" ? 1 : look === "Neon" ? 2.5 : 2.6);
  let n = seed;
  return (category: Category, role: MoveRole, avoid: string[] = []) => {
    const pool = library.filter(
      (m) =>
        m.category === category &&
        m.looks.includes(look) &&
        (!m.roles || m.roles.includes(role)) &&
        !avoid.includes(m.name),
    );
    if (!pool.length) return undefined;
    const score = (m: Move) =>
      (used.get(m.name) ?? 0) * 3 + Math.abs(m.energy - want) + ((hash(m.name) + n) % 7) / 10;
    const best = pool.reduce((a, b) => (score(b) < score(a) ? b : a));
    used.set(best.name, (used.get(best.name) ?? 0) + 1);
    n += 3;
    return best;
  };
}
function hash(s: string) {
  let h = 7;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 997;
  return h;
}

const roles: MoveRole[] = ["Product", "Logo", "Headline", "CTA", "Background", "Artwork"];
export const roleOf = (l: Layer) => {
  const r = l.name.split(" · ")[0] as MoveRole;
  return roles.includes(r) ? r : undefined;
};
/** Entrances that a generator may swap for a library move (calm fades stay). */
const lively = new Set(["Slide", "Pop", "Zoom", "Turn", "Rush", "Pull", "Rise"]);

/**
 * Motion Director pass over generated scenes: replace preset entrances with
 * library moves picked per role and look, vary them across shots, and add
 * one emphasis beat to CTA/Logo/Product when the shot holds long enough.
 * Layers already keyed, fading or unnamed by role are left alone.
 */
export function direct(scenes: Project[], look: MoveLook, _size?: { w: number; h: number }, seed = 0) {
  const pick = chooser(look, seed);
  return scenes.map((p) => {
    const inScene: string[] = [];
    return {
      ...p,
      layers: p.layers.map((l) => {
        const role = roleOf(l);
        if (!role || role === "Background" || l.keys || !lively.has(l.motion.In.kind)) return l;
        const d = l.end - l.start;
        const move = pick("Entrance", role, inScene);
        if (!move || d < 0.6) return l;
        inScene.push(move.name);
        const duration = Math.max(move.duration * 0.7, Math.min(move.duration * 1.4, l.motion.In.duration, d * 0.6));
        const motion = { ...l.motion, In: { ...l.motion.In, kind: move.name, duration, amount: 100, ease: "Linear" as const } };
        if (["CTA", "Logo", "Product"].includes(role) && d - duration > 1.6) {
          const emphasis = pick("Emphasis", role, inScene);
          if (emphasis)
            motion.Loop = {
              ...l.motion.Loop,
              kind: emphasis.name,
              duration: emphasis.duration ? Math.max(2, emphasis.duration + 1) : 2,
              amount: 100,
              ease: "Linear",
            };
        }
        return { ...l, motion };
      }),
    };
  });
}
