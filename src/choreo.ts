// Motion direction for a decomposed key visual that keeps its original layout.
// Pure: produces Project scenes from pieces already stored as assets.
//
// Shot plan (OOH reading first):
//   reveal  – clean plate + hero, framed closer, hero arrives
//   detail  – slow push on the hero against a counter-drifting plate (parallax)
//   lockup  – the full key visual assembles in its exact original positions,
//             then holds long enough to read; locked pieces only fade.
import type { Role } from "./auto.ts";
import type { Look } from "./direction.ts";
import type { Box } from "./decomposition.ts";
import {
  dimensions,
  empty,
  layer,
  preset,
  round,
  type Aspect,
  type Layer,
  type Project,
} from "./model.ts";
import type { Transition } from "./story.ts";

export type Piece = {
  asset: string;
  name: string;
  role: Role;
  /** Source-pixel box of the cutout. */
  box: Box;
  locked: boolean;
  text: boolean;
};
export type Stagebook = {
  name: string;
  width: number;
  height: number;
  pieces: Piece[]; // front first
  plate: string;
  original: string;
  /** Blurred cover fill for screens whose shape differs from the artwork. */
  extend?: string;
};
export type Direction = {
  look: Look;
  seconds: number;
  ratio: Aspect;
  loop: boolean;
};

const area = (b: Box) => b.width * b.height;

/** Snap planned cut times to nearby music onsets. */
export function plan(targets: number[], seconds: number, cues: number[]) {
  const points = [0];
  targets.forEach((t, i) => {
    const room = Math.min(0.5, (t - points[i]) / 3);
    const hit = cues
      .filter((c) => Math.abs(c - t) <= room)
      .sort((a, b) => Math.abs(a - t) - Math.abs(b - t))[0];
    points.push(round(hit ?? t));
  });
  points.push(seconds);
  return points;
}

export function shots(book: Stagebook, seconds: number) {
  const hero = heroOf(book);
  if (!hero || seconds <= 6) return ["lockup"] as const;
  if (seconds <= 10 || hero.text) return ["reveal", "lockup"] as const;
  return ["reveal", "detail", "lockup"] as const;
}
function heroOf(book: Stagebook) {
  const products = book.pieces.filter((p) => p.role === "Product");
  const pool = products.length
    ? products
    : book.pieces.filter((p) => p.role === "Headline" && !p.locked);
  return pool.sort((a, b) => area(b.box) - area(a.box))[0];
}

export function choreograph(
  book: Stagebook,
  d: Direction,
  cues: number[] = [],
): Project[] {
  const [W, H] = dimensions(d.ratio),
    small = Math.min(W, H),
    k = Math.min(W / book.width, H / book.height);
  const hero = heroOf(book);
  const list = shots(book, d.seconds);
  const n = list.length;
  // Lockup keeps the majority of the spot so the board is readable.
  const targets =
    n === 3
      ? [d.seconds * 0.22, d.seconds * 0.44]
      : n === 2
        ? [d.seconds * 0.36]
        : [];
  const points = plan(targets, d.seconds, cues);
  const look = d.look;
  const fades = list.map((_, i) =>
    !i ? 0 : look === "Impact" && i === 1 ? 0 : look === "Silk" ? 0.6 : 0.42,
  );
  const kinds: Transition["kind"][] = list.map((s, i) =>
    !fades[i]
      ? "Cut"
      : look === "Silk"
        ? "Dissolve"
        : look === "Impact"
          ? "Sweep"
          : s === "lockup"
            ? "Iris"
            : "Zoom",
  );
  const at = (box: Box) => {
    const x = (W - book.width * k) / 2 + (box.x + box.width / 2) * k,
      y = (H - book.height * k) / 2 + (box.y + box.height / 2) * k;
    return { x, y, scale: 100 * k };
  };
  const full = { x: 0, y: 0, width: book.width, height: book.height };
  const covers = Math.abs(book.width / book.height - W / H) < 0.02;
  function base(p: Project, extra = 1, fill = false) {
    const out: Layer[] = [];
    const plate = layer(book.plate, "Background · Clean Plate", 0, 0, 0, p.duration, 3);
    Object.assign(plate, at(full));
    // The plate has no objects left, so hero shots may fill the screen with it.
    if (fill) {
      plate.x = W / 2;
      plate.y = H / 2;
      plate.scale = 100 * Math.max(W / book.width, H / book.height);
    }
    plate.scale *= extra;
    out.push(plate);
    if (book.extend && !covers && !fill) {
      const ext = layer(book.extend, "Background · ขยายขอบจอ", W / 2, H / 2, 100, p.duration, 3);
      out.push(ext);
    }
    return out;
  }
  const scenes: Project[] = [];
  list.forEach((shot, i) => {
    const p = empty(d.ratio);
    p.name = book.name;
    p.sweepLoop = n > 1 && look === "Impact";
    p.duration = round(points[i + 1] - points[i] + (fades[i] + (fades[i + 1] ?? 0)) / 2);
    p.transition = { kind: kinds[i], duration: fades[i] };
    p.sceneName =
      { reveal: "เปิดตัว", detail: "รายละเอียด", lockup: "ปิดท้าย · Key Visual" }[shot] +
      (hero && shot !== "lockup" ? " · " + hero.name : "");
    const enter = i ? fades[i] / 2 : 0.1; // motion starts as the scene becomes visible
    const end = p.duration;
    if (shot !== "lockup" && hero) {
      // Frame the hero, keeping the plate filling the screen.
      const h0 = at(hero.box);
      const fit = Math.min((0.7 * W) / (hero.box.width * k), (0.7 * H) / (hero.box.height * k));
      const zoom =
        shot === "reveal"
          ? Math.max(1, Math.min(1.3, fit))
          : Math.max(1.15, Math.min(hero.locked ? fit * 0.92 : 1.85, fit * 1.3));
      const h1 = layer(hero.asset, hero.role + " · " + hero.name, W / 2, H / 2, h0.scale * zoom, end, 0);
      if (hero.locked) h1.locked = true;
      // Move toward centre but never more than the zoom allows.
      h1.x = W / 2 + (h0.x - W / 2) * (shot === "reveal" ? 0.45 : 0.2);
      h1.y = H / 2 + (h0.y - H / 2) * (shot === "reveal" ? 0.45 : 0.2);
      if (shot === "reveal") {
        h1.motion.In = hero.locked
          ? { ...preset("In", "Fade"), duration: 0.6 }
          : look === "Impact"
            ? { ...preset("In", "Rush"), amount: 138, duration: Math.min(1.1, end * 0.5) }
            : look === "Silk"
              ? { ...preset("In", "Pull"), amount: 116, duration: Math.min(1.8, end * 0.7) }
              : { ...preset("In", "Zoom"), amount: 55, duration: 0.8 };
        h1.start = round(Math.min(enter + 0.05, end / 3));
        if (!hero.locked && !hero.text)
          h1.motion.Loop = {
            ...preset("Loop", "Hover"),
            amount: Math.round(small * 0.012),
            duration: look === "Silk" ? 4.2 : 3.2,
          };
      } else {
        // Continuous push-in for the whole shot.
        h1.motion.In = {
          ...preset("In", "Pull"),
          amount: 90,
          ease: "Ease In Out",
          duration: end,
        };
      }
      const [plate, ...rest] = base(p, shot === "reveal" ? 1.08 : 1.12, true);
      plate.motion.In = {
        ...preset("In", "Pull"),
        amount: shot === "reveal" ? 110 : 96,
        ease: shot === "reveal" ? "Ease Out" : "Ease In Out",
        duration: shot === "reveal" ? Math.min(3, end) : end,
      };
      p.layers = [h1, plate, ...rest];
      scenes.push(p);
      return;
    }
    // Lockup: everything lands in its original place.
    const order = [...book.pieces];
    const reading = order
      .filter((x) => x.role === "Headline" || x.role === "Logo")
      .sort((a, b) => a.box.y - b.box.y);
    const step = look === "Impact" ? 0.09 : look === "Silk" ? 0.16 : 0.12;
    const solo = n === 1;
    const layers: Layer[] = order.map((piece) => {
      const l = layer(piece.asset, piece.role + " · " + piece.name, 0, 0, 0, end, 0);
      Object.assign(l, at(piece.box));
      const lift = Math.round(small * (look === "Silk" ? 0.025 : 0.04));
      if (piece.locked) {
        l.locked = true;
        l.start = round(enter + 0.2);
        l.motion.In = { ...preset("In", "Fade"), duration: 0.5 };
        return l;
      }
      switch (piece.role) {
        case "Product":
          l.start = round(enter);
          l.motion.In =
            look === "Impact"
              ? { ...preset("In", "Rush"), amount: solo ? 132 : 116, duration: solo ? 1 : 0.7 }
              : look === "Silk"
                ? { ...preset("In", "Pull"), amount: 112, duration: 1.4 }
                : { ...preset("In", "Pop"), amount: 10, duration: 0.7 };
          if (!piece.text)
            l.motion.Loop = {
              ...preset("Loop", "Hover"),
              amount: Math.max(1, Math.round(small * 0.008)),
              duration: look === "Silk" ? 4.4 : 3.6,
            };
          break;
        case "Headline":
        case "Logo": {
          const rank = reading.indexOf(piece);
          l.start = round(enter + (solo ? 0.35 : 0.2) + rank * step);
          l.motion.In = {
            ...preset("In", "Rise"),
            amount: piece.role === "Logo" ? Math.round(lift * 0.6) : lift,
            angle: piece.role === "Logo" && piece.box.y < book.height / 3 ? 270 : 90,
            duration: look === "Silk" ? 0.9 : 0.55,
          };
          break;
        }
        case "CTA":
          l.start = round(enter + (solo ? 0.35 : 0.2) + reading.length * step + 0.25);
          l.motion.In =
            look === "Silk"
              ? { ...preset("In", "Rise"), amount: lift, duration: 0.8 }
              : { ...preset("In", "Pop"), amount: 12, duration: 0.5 };
          l.motion.Loop = { ...preset("Loop", "Pulse"), amount: 3, duration: 1.6 };
          if (look === "Neon")
            l.styles = {
              glow: { enabled: true, color: "#ffffff", opacity: 45, size: Math.round(small * 0.02) },
            };
          break;
        default:
          l.start = round(enter + 0.15);
          l.motion.In =
            look === "Neon"
              ? { ...preset("In", "Zoom"), amount: 60, duration: 0.7 }
              : { ...preset("In", "Pull"), amount: 118, duration: 0.9 };
      }
      // Clips must start inside the scene.
      l.start = Math.min(l.start, round(end - 0.5));
      return l;
    });
    const [plate, ...rest] = base(p);
    if (solo)
      plate.motion.In = {
        ...preset("In", "Pull"),
        amount: look === "Silk" ? 106 : 109,
        duration: Math.min(look === "Silk" ? 2.8 : 2.2, end),
      };
    const original = layer(book.original, "ต้นฉบับ (อ้างอิง · ซ่อนอยู่)", 0, 0, 0, end, 2);
    Object.assign(original, at(full));
    original.hidden = true;
    p.layers = [...layers, plate, ...rest, original];
    scenes.push(p);
  });
  return scenes;
}
