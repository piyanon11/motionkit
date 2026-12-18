import {
  clamp,
  dimensions,
  durationChange,
  layer,
  round,
  type Project,
  type Layer,
} from "./model.ts";
export const fonts = [
  "Noto Sans Thai",
  "Kanit",
  "Sarabun",
  "Mali",
  "Inter",
] as const;
export const textMotions = [
  "None",
  "Typewriter",
  "Rise",
  "Pop",
  "Wave",
  "Wipe",
] as const;
export type Caption = {
  value: string;
  font: (typeof fonts)[number];
  bold: boolean;
  italic: boolean;
  size: number;
  tracking: number;
  leading: number;
  color: string;
  align: "left" | "center" | "right";
  animation: (typeof textMotions)[number];
  speed: number;
  depth: number;
};
export function caption(value = "ข้อความของคุณ"): Caption {
  return {
    value,
    font: "Noto Sans Thai",
    size: 112,
    bold: true,
    italic: false,
    tracking: 0,
    leading: 1.4,
    color: "#18233c",
    align: "center",
    animation: "None",
    speed: 1.2,
    depth: 35,
  };
}
export function headline(): Caption {
  return {
    ...caption("FLOW"),
    font: "Inter",
    size: 600,
    italic: true,
    tracking: -35,
    color: "#ffffff",
  };
}
export function textLayer(p: Project, value?: string): Layer {
  const [w, h] = dimensions(p.ratio);
  const text = caption(value);
  if (p.layers.length || (p.background && p.background !== "#ffffff"))
    text.color = "#ffffff";
  return {
    ...layer("text", text.value, w / 2, h / 2, 100, p.duration, 4),
    text,
    styles: { shadow: { ...defaults.shadow, enabled: true } },
  };
}
export const defaults = {
  shadow: {
    enabled: false,
    color: "#061529",
    opacity: 65,
    size: 18,
    x: 5,
    y: 9,
  },
  stroke: { enabled: false, color: "#ffffff", opacity: 100, size: 6 },
  glow: { enabled: false, color: "#65ffcf", opacity: 92, size: 38 },
  overlay: { enabled: false, color: "#ff6b28", opacity: 80 },
  gradient: {
    enabled: false,
    color: "#ffce48",
    second: "#ff4667",
    opacity: 100,
    angle: 90,
  },
};
export type Styles = Partial<typeof defaults>;
export const transitions = [
  "Cut",
  "Dissolve",
  "Push left",
  "Push up",
  "Wipe",
  "Zoom",
  "Iris",
  "Flash",
  "Sweep",
] as const;
export type Transition = {
  kind: (typeof transitions)[number];
  duration: number;
};
export const dissolve: Transition = { kind: "Dissolve", duration: 0.6 };
export type Film = {
  boardId?: string;
  loopBack?: boolean;
  music?: import("./media.ts").Music;
  version: 2;
  scenes: Project[];
  index: number;
};
export function filmOf(scene: Project): Film {
  return { version: 2, scenes: [scene], index: 0 };
}
export function migrate(data: Project | Film): Film {
  if (data.version === 2) return data;
  return filmOf({
    ...data,
    layers: data.layers.map((l) =>
      l.asset === "flow" && !l.text ? { ...l, text: headline() } : l,
    ),
  });
}
export function overlap(before: Project, after: Project) {
  const t = after.transition ?? dissolve;
  return t.kind === "Cut"
    ? 0
    : Math.min(t.duration, before.duration / 2, after.duration / 2);
}
export function schedule(scenes: Project[]) {
  let cursor = 0;
  return scenes.map((scene, i) => {
    const fade = i ? overlap(scenes[i - 1], scene) : 0;
    const start = round(cursor - fade);
    cursor = round(start + scene.duration);
    return { start, end: cursor, fade, scene };
  });
}
export function total(film: Film) {
  return schedule(film.scenes).at(-1)!.end;
}
export function moment(scenes: Project[], time: number) {
  const slots = schedule(scenes);
  const i = slots.findLastIndex((s) => s.start <= Math.max(0, time));
  const current = slots[i];
  return {
    current,
    previous: slots[i - 1],
    progress: current.fade
      ? clamp((time - current.start) / current.fade, 0, 1)
      : 1,
  };
}

// A transition belongs to the join, so moving a scene never loses a chosen effect.
export function reorder(film: Film, from: number, to: number): Film {
  const scenes = film.scenes.slice();
  const [item] = scenes.splice(from, 1);
  scenes.splice(to, 0, item);
  return {
    ...film,
    index: to,
    scenes: scenes.map((scene, i) => ({
      ...scene,
      sceneName: scene.sceneName || "ฉาก " + (film.scenes.indexOf(scene) + 1),
      transition: film.scenes[i].transition,
    })),
  };
}
export function locate(scenes: Project[], time: number) {
  const slots = schedule(scenes);
  const at = round(clamp(time, 0, slots.at(-1)!.end));
  const index = slots.findLastIndex((slot) => slot.start <= at);
  return { index, local: round(at - slots[index].start) };
}

// Move the nearest transition center without changing the film's running time
// or disturbing the neighboring transitions.
export function alignJoin(film: Film, time: number) {
  const slots = schedule(film.scenes);
  if (slots.length < 2) return;
  const center = (i: number) => slots[i].start + slots[i].fade / 2;
  let i = 1;
  for (let j = 2; j < slots.length; j++)
    if (Math.abs(center(j) - time) < Math.abs(center(i) - time)) i = j;
  const delta = Math.round((time - center(i)) * 100) / 100;
  const scenes = film.scenes.slice();
  for (const k of [i - 1, i]) {
    const duration = round(scenes[k].duration + (k === i ? -delta : delta));
    if (duration < 1 || duration > 30) return;
    scenes[k] = durationChange(scenes[k], duration);
  }
  const edited = schedule(scenes);
  if (edited.some((s, k) => s.fade !== slots[k].fade)) return;
  return { ...film, scenes, index: locate(scenes, time).index };
}
