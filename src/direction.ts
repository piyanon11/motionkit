import { asset, bitmap, type Assets } from "./assets.ts";
import { dimensions, layer, preset, type Project } from "./model.ts";

export const looks = ["Impact", "Silk", "Neon"] as const;
export type Look = (typeof looks)[number];
export type Shot = "reveal" | "detail" | "lockup";

export function paletteHue(image: HTMLCanvasElement) {
  const c = bitmap(64, 64);
  c.drawImage(image, 0, 0, 64, 64);
  const d = c.getImageData(0, 0, 64, 64).data;
  let x = 0,
    y = 0;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i],
      g = d[i + 1],
      b = d[i + 2],
      a = d[i + 3] / 255;
    x += a * (2 * r - g - b);
    y += a * Math.sqrt(3) * (g - b);
  }
  return Math.hypot(x, y) < 10000
    ? 26
    : Math.round((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

// Stage lighting and graphic elements are ordinary raster layers. Keep them
// separate from the supplied artwork so the editor and AE kit can reuse them.
export function artDirection(
  p: Project,
  assets: Assets,
  look: Look,
  hue: number,
  shot: Shot,
  x: number,
  y: number,
  dark: boolean,
  shadow: boolean,
) {
  const [w, h] = dimensions(p.ratio),
    k = Math.min(1, 1800 / Math.max(w, h)),
    W = Math.ceil(w * k),
    H = Math.ceil(h * k),
    s = Math.min(W, H);
  const ink = (light: number, saturation = 96, shift = 0, a = 1) =>
    `hsla(${hue + shift},${saturation}%,${light}%,${a})`;
  const add = (
    c: CanvasRenderingContext2D,
    name: string,
    scale = 1,
    cx = 0.5,
    cy = 0.5,
  ) => {
    const id = crypto.randomUUID();
    assets[id] = asset(c.canvas);
    const l = layer(id, name, cx * w, cy * h, (100 * scale) / k, p.duration, 5);
    l.sourceRatio = p.ratio;
    p.layers.push(l);
    return l;
  };
  const detail = shot === "detail",
    end = shot === "lockup";
  const base = bitmap(W, H);
  const fill = base.createLinearGradient(0, H, W, 0);
  const colors =
    look === "Silk"
      ? dark
        ? ["#1a1515", "#64534c", "#242022"]
        : ["#cfbbab", "#fff9f1", "#d8c2b2"]
      : look === "Impact"
        ? dark
          ? [ink(12, 96, 12), ink(32), ink(18, 98, 24)]
          : [ink(79, 90, -24), ink(98), ink(70)]
        : dark
          ? ["#060508", ink(9, 64), "#030407"]
          : [ink(72, 68), ink(96, 70), "#faf7f3"];
  colors.forEach((v, i) => fill.addColorStop(i / 2, v));
  base.fillStyle = fill;
  base.fillRect(0, 0, W, H);
  function glow(
    ctx: CanvasRenderingContext2D,
    X: number,
    Y: number,
    r: number,
    color: string,
  ) {
    const g = ctx.createRadialGradient(X, Y, 0, X, Y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, "transparent");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  glow(
    base,
    x * W,
    y * H,
    s * 0.88,
    look === "Silk"
      ? "#fffaf3bc"
      : ink(
          look === "Neon" ? 48 : 67,
          100,
          look === "Impact" ? -34 : 0,
          dark ? 0.83 : 0.62,
        ),
  );
  if (look === "Impact")
    glow(
      base,
      (1 - x) * W,
      0.1 * H,
      s * 0.8,
      ink(dark ? 34 : 77, 100, 36, 0.54),
    );
  // Fine monochromatic grain breaks up banding in broad LED gradients.
  const noise = base.getImageData(0, 0, W, H);
  let seed = 327;
  for (let i = 0; i < noise.data.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const n = (seed / 4294967296 - 0.5) * 8;
    for (let j = 0; j < 3; j++) noise.data[i + j] += n;
  }
  base.putImageData(noise, 0, 0);
  const field = bitmap(W, H);
  const dir = detail ? -1 : 1;
  if (look === "Impact") {
    // A twisting sheet of light, drawn strand by strand.
    const strands = 112;
    for (let i = 0; i < strands; i++) {
      const t = i / (strands - 1);
      const g = field.createLinearGradient(0, 0, W, 0);
      g.addColorStop(0, ink(83, 98, -28, 0.68));
      g.addColorStop(0.24, ink(56, 98, 28, 0.25));
      g.addColorStop(0.58, ink(94, 95, -15, 0.94));
      g.addColorStop(0.76, ink(56, 98, -38, 0.7));
      g.addColorStop(1, ink(85, 98, 20, 0.72));
      field.strokeStyle = g;
      field.lineWidth = s * (i % 12 === 0 ? 0.0026 : 0.0012);
      field.beginPath();
      field.moveTo(-0.1 * W, H * (0.96 - 0.44 * t));
      field.bezierCurveTo(
        0.35 * W,
        H * (1.3 - 0.31 * t),
        W * (0.44 + 0.25 * t),
        H * (-0.75 + 0.94 * t),
        W * 1.1,
        H * (0.12 + 0.57 * t),
      );
      field.stroke();
    }
  } else if (look === "Neon") {
    field.save();
    field.translate(x * W, y * H);
    field.rotate(detail ? 0.45 : -0.5);
    field.scale(1, 0.73);
    for (let i = 0; i < 9; i++) {
      const r = s * (0.54 + i * 0.047);
      field.beginPath();
      field.arc(0, 0, r, 0, Math.PI * 2);
      const g = field.createLinearGradient(-r, 0, r, 0);
      g.addColorStop(0, ink(56, 95, 0, 0.05));
      g.addColorStop(0.25, ink(80, 98, -8));
      g.addColorStop(0.6, ink(57));
      g.addColorStop(1, ink(84, 99, 14));
      field.strokeStyle = g;
      field.globalAlpha = 1 - i / 9;
      field.lineWidth = i === 0 ? s * 0.009 : s * 0.002;
      field.shadowBlur = i < 3 ? s * 0.025 : 0;
      field.shadowColor = ink(60);
      field.stroke();
    }
    field.restore();
  } else {
    for (const i of [-1, 0, 1]) {
      const start = (i * 0.34 + 0.34) * W;
      const g = field.createLinearGradient(
        start,
        0,
        start + W * 0.22,
        H * 0.14,
      );
      g.addColorStop(0, "#53331c00");
      g.addColorStop(0.46, "#6d40242b");
      g.addColorStop(0.5, "#fffbec61");
      g.addColorStop(1, "#fff9ef00");
      field.fillStyle = g;
      field.fillRect(0, 0, W, H);
    }
  }
  // Attenuate the graphic behind the copy, leaving a clean reading area.
  field.globalCompositeOperation = "destination-in";
  const mask = field.createRadialGradient(
    x * W,
    y * H,
    s * 0.22,
    x * W,
    y * H,
    s * 1.05,
  );
  mask.addColorStop(0, "#fff");
  mask.addColorStop(0.68, look === "Silk" ? "#ffffffbb" : "#ffffff20");
  mask.addColorStop(1, look === "Silk" ? "#ffffff88" : "#ffffff16");
  field.fillStyle = mask;
  field.fillRect(0, 0, W, H);
  if (shadow && !detail) {
    const c = bitmap(800, 110);
    c.scale(1, 110 / 800);
    const g = c.createRadialGradient(400, 400, 0, 400, 400, 400);
    g.addColorStop(0, "#130c1c99");
    g.addColorStop(0.45, "#130c1c44");
    g.addColorStop(1, "#130c1c00");
    c.fillStyle = g;
    c.fillRect(0, 0, 800, 800);
    const floor = add(
      c,
      "Contact shadow",
      (s * 0.67) / 800,
      x,
      Math.min(0.94, y + (0.43 * s) / H),
    );
    floor.motion.Loop = {
      ...preset("Loop", "Pulse"),
      amount: 9,
      duration: p.duration,
    };
  }
  const fx = add(
    field,
    look === "Neon"
      ? "Light rings"
      : look === "Impact"
        ? "Wave field"
        : "Window light",
    1.18,
    0.5 + (0.5 - x) * -0.18,
    0.5 + (0.5 - y) * -0.18,
  );
  fx.motion.In = {
    ...preset("In", "Slide"),
    amount: (0.069 * s) / k,
    angle: dir > 0 ? 90 : 270,
    duration: Math.min(1.2, p.duration * 0.62),
  };
  fx.motion.Loop = {
    ...preset("Loop", "Pulse"),
    amount: end ? 4 : 11,
    duration: p.duration * 1.35,
  };
  add(base, "Studio light", 1.003);
}
