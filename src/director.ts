// Motion Director: decides who enters when, with which move, how long text
// stays readable, and where the music cuts land. The Brief carries no pixels
// or file names — only roles, sizes, timings and text lengths — so a model
// running elsewhere can replace `localDirector` later through the same
// contract without the artwork leaving the machine.
import { byName, chooser, roleOf, type MoveLook, type MoveRole } from "./library.ts";
import { cameraClip, cameraMoves, choices, fromMotion, makeClip, preset, round, type Layer, type Phase, type Project } from "./model.ts";
import { schedule, type Film } from "./story.ts";

export type Cast = {
  id: string;
  role: MoveRole;
  /** Words on the layer, when known (typed text or a Photoshop type layer). */
  chars: number;
  /** Share of the frame the layer covers, 0..1. */
  area: number;
  start: number;
  end: number;
  locked: boolean;
  keyed: boolean;
  /** Layers sharing a group (e.g. a Photoshop folder) move as one piece. */
  group?: string;
};
export type Shot = {
  start: number; // film time
  duration: number;
  /** The next shot arrives on a hard cut (exits are worth animating). */
  cut: boolean;
  last: boolean;
  cast: Cast[];
};
export type Brief = {
  look: MoveLook;
  ratio: string;
  /** Musical onsets in film time (may be empty). */
  beats: number[];
  shots: Shot[];
  seed: number;
};
export type Step = { kind: string; duration: number; amount?: number };
/** Extra clips (effects) on a layer; start is seconds from the layer start. */
export type Fx = { kind: string; start: number; duration: number; strength?: number; hits?: number[] };
export type Cue = { id: string; start: number; In: Step; Loop: Step; Out: Step; fx?: Fx[] };
/** `camera`: scene camera moves per shot (Cam Push In, Cam Drift …), scene time. */
export type Plan = { by: string; shots: Cue[][]; notes: string[]; camera?: Fx[][] };
export type Director = {
  name: string;
  plan: (brief: Brief, signal?: AbortSignal) => Promise<Plan>;
};

const order: Record<MoveRole, number> = {
  Background: 0,
  Artwork: 1,
  Product: 1,
  Logo: 2,
  Headline: 3,
  CTA: 4,
};
const none: Step = { kind: "None", duration: 0.7 };
const textual = (r: MoveRole) => r === "Headline" || r === "CTA";
/** Seconds a viewer needs to read `chars` characters on a billboard. */
export const readTime = (chars: number) =>
  Math.min(4, Math.max(1.2, 0.6 + chars / 14));

export function planLocal(brief: Brief): Plan {
  const tempo = brief.beats.length
    ? brief.beats.length / Math.max(1, brief.shots.reduce((s, x) => s + x.duration, 0))
    : 0;
  const base = brief.look === "Silk" ? 1.2 : brief.look === "Neon" ? 2.5 : 2.6;
  const want = base + (tempo > 2 ? 0.4 : tempo && tempo < 0.8 ? -0.4 : 0);
  const pick = chooser(brief.look, brief.seed, want);
  const notes: string[] = [];
  let snapped = 0,
    short = 0,
    beatHits = 0;
  const slow = brief.look === "Silk" ? 1.2 : 1;
  const shots = brief.shots.map((shot) => {
    const step = Math.min(0.4, Math.max(0.12, shot.duration * 0.07));
    const free = shot.cast.filter((c) => !c.locked && !c.keyed);
    // One leader per group (largest piece); followers copy its cue.
    const leaders = new Map<string, Cast>();
    for (const c of free)
      if (c.group && c.role !== "Background" && (!leaders.has(c.group) || leaders.get(c.group)!.area < c.area))
        leaders.set(c.group, c);
    const cast = free
      .filter((c) => !c.group || c.role === "Background" || leaders.get(c.group) === c)
      .sort((a, b) => order[a.role] - order[b.role] || b.area - a.area);
    const used: string[] = [];
    let rank = -1,
      lastOrder = -1,
      at = 0;
    const cues = cast.map((c): Cue => {
      if (order[c.role] !== lastOrder) {
        rank++;
        lastOrder = order[c.role];
        at = c.role === "Background" ? 0 : Math.max(0, rank - 1) * step + (rank ? 0.05 : 0);
      }
      let start = c.start;
      // Only re-time layers that open the shot; hand-placed ones keep their time.
      if (c.start < 0.35 && c.role !== "Background") {
        start = at;
        const beat = brief.beats.find(
          (b) => Math.abs(b - (shot.start + at)) < 0.18 && b >= shot.start,
        );
        if (beat !== undefined) {
          start = round(beat - shot.start);
          snapped++;
        }
        start = round(Math.min(start, Math.max(0, c.end - 1)));
      }
      const hold = c.end - start;
      if (c.role === "Background")
        return {
          id: c.id,
          start: c.start,
          In: none,
          Loop:
            shot.duration > 4 && brief.look !== "Neon"
              ? { kind: "Ken Burns", duration: 2 }
              : none,
          Out: none,
        };
      // Silk reveals headlines with a soft wipe instead of moving them.
      const wipe = brief.look === "Silk" && c.role === "Headline";
      const move = wipe ? undefined : pick("Entrance", c.role, used);
      if (move) used.push(move.name);
      let inDur = move ? Math.min(move.duration * slow, hold * 0.4) : wipe ? Math.min(0.9, hold * 0.4) : 0.7;
      // Text must stay still long enough to read after it lands.
      if (textual(c.role)) {
        const need = readTime(c.chars);
        if (hold - inDur < need) {
          const early = Math.min(start, need - (hold - inDur));
          start = round(start - early);
          inDur = Math.max(0.25, Math.min(inDur, c.end - start - need));
          if (c.end - start - inDur < need - 0.05) short++;
        }
      }
      const rest = c.end - start - inDur;
      let loop = none;
      if (c.role === "Product" && c.area > 0.06 && rest > 2.5) {
        const e = pick("Emphasis", "Product", used);
        if (e && !e.duration) loop = { kind: e.name, duration: 2 };
      } else if ((c.role === "CTA" || c.role === "Logo") && rest > 1.6) {
        const e = pick("Emphasis", c.role, used);
        if (e) loop = { kind: e.name, duration: e.duration ? Math.max(2, round(e.duration + 1)) : 2 };
      }
      let out = none;
      if (shot.cut && !shot.last && textual(c.role) && rest > 1.2) {
        const e = pick("Exit", c.role);
        if (e) out = { kind: e.name, duration: Math.min(e.duration, 0.5) };
      }
      // Punchier looks push entrances past their designed strength.
      const punch = brief.look === "Impact" ? 125 : brief.look === "Neon" ? 115 : 100;
      // A light sweep once the hero, logo or CTA has landed.
      const fx: Fx[] = [];
      if ((c.role === "Product" || c.role === "Logo" || c.role === "CTA") && rest > 1.1) {
        fx.push({
          kind: "Light Sweep",
          start: round(Math.max(0, inDur + 0.15)),
          duration: round(Math.min(c.role === "Product" ? 1.1 : 0.8, rest - 0.3)),
          strength: brief.look === "Silk" ? 75 : brief.look === "Neon" ? 110 : 100,
        });
      }
      // On music, the CTA and logo kick on every beat once they have landed.
      if ((c.role === "CTA" || c.role === "Logo") && brief.look !== "Silk" && brief.beats.length && rest > 1.5) {
        const from = inDur + 0.25,
          hits = brief.beats
            .map((b) => round(b - shot.start - start))
            .filter((b) => b >= from && b <= c.end - start);
        if (hits.length >= 2) {
          fx.push({
            kind: "Beat Hit",
            start: round(from),
            duration: round(c.end - start - from),
            strength: brief.look === "Neon" ? 120 : 100,
            hits,
          });
          beatHits++;
        }
      }
      return {
        id: c.id,
        start,
        In: move
          ? { kind: move.name, duration: round(inDur), amount: punch }
          : wipe
            ? { kind: "Wipe", duration: round(inDur) }
            : none,
        Loop: loop,
        Out: out,
        ...(fx.length ? { fx } : {}),
      };
    });
    for (const c of free) {
      const lead = c.group && leaders.get(c.group);
      if (lead && lead !== c && c.role !== "Background") {
        const cue = cues.find((x) => x.id === lead.id)!;
        // Followers move with the leader; the sweep stays on the leader only.
        cues.push({ ...cue, id: c.id, fx: undefined });
      }
    }
    return cues;
  });
  // A slow scene camera gives depth: front layers travel further (parallax).
  const camera = brief.shots.map((shot): Fx[] => {
    const d = shot.duration;
    if (d < 1.5) return [];
    if (brief.look === "Silk") return [{ kind: "Cam Drift", start: 0, duration: round(d), strength: 90 }];
    const list: Fx[] = [{ kind: "Cam Push In", start: 0, duration: round(d), strength: brief.look === "Impact" ? 110 : 90 }];
    const hit = brief.beats.find((b) => b - shot.start > 0.4 && b - shot.start < d - 0.6);
    if (brief.look === "Neon" && hit !== undefined)
      list.push({ kind: "Cam Shake", start: round(hit - shot.start), duration: 0.5, strength: 80 });
    return list;
  });
  if (snapped) notes.push(`ตั้งจังหวะเข้าตรงกับเพลง ${snapped} จุด`);
  if (beatHits) notes.push(`ใส่ Beat Hit ตามเพลง ${beatHits} ชิ้น`);
  notes.push(brief.look === "Silk" ? "กล้องลอยช้า (Cam Drift) ทุกฉาก" : "กล้องดันเข้า (Cam Push In) ทุกฉาก ชั้นหน้าขยับมากกว่าชั้นหลัง");
  if (short)
    notes.push(`มีข้อความ ${short} ชิ้นที่อยู่บนจอสั้นกว่าเวลาอ่าน ลองยืดฉากหรือตัดคำให้สั้นลง`);
  notes.push(
    `แนว ${brief.look}: ${shots.reduce((n, s) => n + s.length, 0)} เลเยอร์ใน ${shots.length} ฉาก`,
  );
  return { by: "Local director", shots, notes, camera };
}

export const localDirector: Director = {
  name: "Local director",
  plan: async (brief, signal) => {
    if (signal?.aborted) throw signal.reason;
    return planLocal(brief);
  },
};

const hints: [RegExp, MoveRole][] = [
  [/\b(bg|back ?ground|backdrop|plate)\b|พื้นหลัง|ฉากหลัง/i, "Background"],
  [/logo|brand|โลโก้/i, "Logo"],
  [/\b(cta|button|btn|buy|shop|order|call)\b|ปุ่ม|สั่งซื้อ|ซื้อเลย/i, "CTA"],
  [/head|title|sale|promo|price|text|copy|พาดหัว|หัวข้อ|ข้อความ|ราคา|ลด/i, "Headline"],
  [/product|pack|can|bottle|item|สินค้า|แพ็ก/i, "Product"],
];
/** Role for a layer: the "Role · name" prefix, else a guess from its name, text and size. */
export function guessRole(l: Layer, area: number): MoveRole | undefined {
  const named = roleOf(l);
  if (named) return named;
  if (area >= 0.8) return "Background";
  const text = l.text?.value ?? l.origin?.text;
  const leaf = l.name.split(" / ").at(-1) ?? l.name;
  if (text) return hints[2][0].test(leaf + " " + text) ? "CTA" : "Headline";
  for (const [re, role] of hints) if (re.test(leaf) || re.test(l.name)) return role;
  return area > 0.002 ? "Artwork" : undefined;
}
/** Summarise a film for a director. `size` gives an asset's pixel size. */
export function briefOf(
  film: Pick<Film, "scenes">,
  look: MoveLook,
  frame: { w: number; h: number },
  size: (asset: string) => [number, number] | undefined,
  beats: number[] = [],
  seed = 0,
): Brief {
  const timeline = schedule(film.scenes);
  return {
    look,
    ratio: film.scenes[0]?.ratio ?? "16:9",
    beats,
    seed,
    shots: timeline.map(({ start, scene }, i) => ({
      start,
      duration: scene.duration,
      cut: (film.scenes[i + 1]?.transition?.kind ?? "") === "Cut",
      last: i === timeline.length - 1,
      cast: scene.layers.flatMap((l): Cast[] => {
        if (l.hidden) return [];
        const [w, h] = size(l.asset) ?? [0, 0];
        const area = Math.min(1, (w * h * (l.scale / 100) ** 2) / (frame.w * frame.h));
        const role = guessRole(l, area);
        if (!role) return [];
        const text = l.text?.value ?? l.origin?.text ?? "";
        return [
          {
            id: l.id,
            role,
            chars: text.replace(/\s+/g, "").length || (textual(role) ? 12 : 0),
            area,
            start: l.start,
            end: l.end,
            locked: !!l.locked,
            group: l.group,
            keyed: !!l.keys && Object.keys(l.keys).length > 0,
          },
        ];
      }),
    })),
  };
}

/** A plan from any director may only name presets or library moves. */
const valid = (phase: Phase, kind: string) =>
  (choices[phase] as readonly string[]).includes(kind) || !!byName(kind);
function motionOf(phase: Phase, s: Step, was: Layer["motion"][Phase]) {
  if (!valid(phase, s.kind)) return was;
  const m = preset(phase, s.kind);
  return { ...m, duration: s.duration || m.duration, amount: s.amount ?? m.amount };
}
/** Write a plan into the scenes; layers it does not mention stay as they are. */
export function applyPlan<T extends { scenes: Project[] }>(film: T, plan: Plan): T {
  return {
    ...film,
    scenes: film.scenes.map((scene, i) => {
      const cues = new Map((plan.shots[i] ?? []).map((c) => [c.id, c]));
      const cam = plan.camera?.[i]
        ?.filter((f) => (cameraMoves as readonly string[]).includes(f.kind) && f.duration > 0)
        .map((f) => ({ ...cameraClip(f.kind, f.start, f.duration), strength: f.strength ?? 100 }));
      return {
        ...scene,
        ...(cam ? { camera: cam } : {}),
        layers: scene.layers.map((l): Layer => {
          const c = cues.get(l.id);
          if (!c) return l;
          const next = {
            ...l,
            start: Math.max(0, Math.min(c.start, l.end - 0.1)),
            motion: {
              In: motionOf("In", c.In, l.motion.In),
              Loop: motionOf("Loop", c.Loop, l.motion.Loop),
              Out: motionOf("Out", c.Out, l.motion.Out),
            },
          };
          const fx = (c.fx ?? [])
            .filter((f) => valid("Loop", f.kind) && f.duration > 0)
            .map((f) => ({
              ...makeClip("Loop", f.kind, f.start, f.duration),
              strength: f.strength ?? 100,
              ...(f.hits ? { hits: f.hits } : {}),
            }));
          return { ...next, clips: [...fromMotion(next), ...fx] };
        }),
      };
    }),
  };
}
