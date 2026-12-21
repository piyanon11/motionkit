import {
  dimensions,
  empty,
  layer,
  preset,
  matrixOf,
  posed,
  reveals,
  sweeps,
  type Project,
  type Transform,
  type Layer,
} from "./model.ts";
import { illustrator, movieAsset, type Movie } from "./media.ts";
import { psdLayers } from "./psd.ts";
export type Asset = {
  file?: Blob;
  audio?: AudioBuffer;
  movie?: Movie;
  image: HTMLCanvasElement;
  thumb: string;
};
export type Assets = Record<string, Asset>;
import { bitmap, pixels } from "./paint.ts";
export { bitmap };
import { headline, moment, dissolve, schedule } from "./story.ts";
export function asset(image: HTMLCanvasElement, blue = false): Asset {
  const t = bitmap(88, 80);
  if (blue) {
    const g = t.createLinearGradient(0, 0, 0, 80);
    g.addColorStop(0, "#125ce3");
    g.addColorStop(1, "#76c2ff");
    t.fillStyle = g;
    t.fillRect(0, 0, 88, 80);
  }
  t.imageSmoothingQuality = "high";
  const k = Math.min(88 / image.width, 80 / image.height);
  if (blue && image.width > 2000)
    t.drawImage(image, 0, 0, image.height, image.height, 0, 0, 88, 80);
  else
    t.drawImage(
      image,
      (88 - image.width * k) / 2,
      (80 - image.height * k) / 2,
      image.width * k,
      image.height * k,
    );
  return { image, thumb: t.canvas.toDataURL() };
}
async function decode(src: string) {
  const im = new Image();
  im.src = src;
  await im.decode();
  if (im.width * im.height > 45e6) throw Error("Image exceeds 45 megapixels.");
  const ctx = bitmap(im.width, im.height);
  ctx.drawImage(im, 0, 0);
  return ctx.canvas;
}
export async function demo() {
  const [phones, clouds] = await Promise.all([
    decode("./headphones.png"),
    decode("./clouds.png"),
    document.fonts.load('900 500px "Inter Variable"'),
  ]);
  const sky = bitmap(1920, 1080),
    gradient = sky.createLinearGradient(0, 0, 0, 1080);
  gradient.addColorStop(0, "#105eeb");
  gradient.addColorStop(0.5, "#227cf6");
  gradient.addColorStop(1, "#86d3ff");
  sky.fillStyle = gradient;
  sky.fillRect(0, 0, 1920, 1080);
  const a = layer(
    "phones",
    "Headphones",
    1010,
    560,
    105000 / phones.height,
    5,
    0,
  );
  a.start = 0.12;
  a.motion.In = preset("In", "Pop");
  a.motion.Loop = preset("Loop", "Float");
  const b = layer("flow", "Flow text", 960, 480, 100, 5, 1);
  b.text = headline();
  b.start = 0.55;
  b.motion.In = { ...preset("In", "Slide"), amount: 650, angle: 180 };
  const c = layer("clouds", "Clouds", 960, 905, 202000 / clouds.width, 5, 2);
  c.motion.Loop = { ...preset("Loop", "Float"), duration: 4, amount: 25 };
  const d = layer("sky", "Sky", 960, 540, 100, 5, 3);
  const project = { ...empty(), name: "Flow Campaign", layers: [a, b, c, d] };
  return {
    project,
    assets: {
      phones: asset(phones, true),

      clouds: asset(clouds, true),
      sky: asset(sky.canvas, true),
    } as Assets,
  };
}
export function draw(
  ctx: CanvasRenderingContext2D,
  p: Project,
  assets: Assets,
  time: number,
) {
  const [w, h] = dimensions(p.ratio);
  ctx.setTransform(ctx.canvas.width / w, 0, 0, ctx.canvas.height / h, 0, 0);
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = p.background ?? "#ffffff";
  ctx.fillRect(0, 0, w, h);
  const blur = p.motionBlur !== false;
  for (let i = p.layers.length - 1; i >= 0; i--) {
    const l = p.layers[i];
    if (l.hidden || time < l.start || (time >= l.end && l.end !== p.duration))
      continue;
    const im = pixels(l, assets, time),
      v = posed(p, i, time);
    // Motion blur: a 180° shutter at 30 fps (1/60 s) sampled in steps
    // small enough that the trail reads as one smear.
    let steps = 1;
    if (blur && time - SHUTTER >= l.start) {
      const before = posed(p, i, time - SHUTTER),
        size = (Math.max(im.width, im.height) * v.scale) / 200;
      const travel =
        Math.hypot(v.x - before.x, v.y - before.y) +
        (Math.abs(v.scale - before.scale) / Math.max(1, v.scale)) * size +
        ((Math.abs(v.rotation - before.rotation) * Math.PI) / 180) * size;
      if (travel > 3) steps = Math.min(12, Math.ceil(travel / 4));
    }
    const base = ctx.getTransform();
    for (let k = 0; k < steps; k++) {
      const t = steps === 1 ? time : time - (SHUTTER * k) / (steps - 1);
      const pose = k === 0 ? v : posed(p, i, t);
      // Each copy adds 1/steps of the opacity so overlaps add up to it.
      const alpha = clamp01(pose.opacity / 100);
      paintLayer(ctx, l, im, pose, t, steps === 1 ? alpha : 1 - Math.pow(1 - alpha, 1 / steps), k === 0);
      ctx.setTransform(base);
    }
  }
}
const SHUTTER = 1 / 60;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
function paintLayer(
  ctx: CanvasRenderingContext2D,
  l: Layer,
  im: HTMLCanvasElement,
  v: Transform,
  time: number,
  alpha: number,
  shine = true,
) {
  if (alpha <= 0.001) return;
  const src = masked(im, reveals(l, time));
  if (!src) return;
  ctx.save();
  ctx.transform(...matrixOf(v, l));
  ctx.globalAlpha = alpha;
  if (l.blend && l.blend !== "normal") ctx.globalCompositeOperation = l.blend;
  ctx.drawImage(src, -im.width / 2, -im.height / 2, im.width, im.height);
  if (shine) for (const s of sweeps(l, time)) glint(ctx, src, s);
  ctx.restore();
}
const scratches = new Map<string, HTMLCanvasElement | OffscreenCanvas>();
function canvasOf(w: number, h: number, tag: string) {
  const id = tag + w + "x" + h;
  let c = scratches.get(id);
  if (!c) {
    if (scratches.size > 12) scratches.clear();
    c = typeof OffscreenCanvas === "function" ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h });
    scratches.set(id, c);
  }
  return c;
}
/**
 * Wipe / Iris: the image with a soft-edged reveal mask (null = fully hidden,
 * the image itself = nothing to mask).
 */
export function masked(
  im: HTMLCanvasElement,
  list: ReturnType<typeof reveals>,
): HTMLCanvasElement | null {
  if (!list.length || list.every((r) => r.shown >= 1)) return im;
  if (list.some((r) => r.shown <= 0)) return null;
  const w = im.width,
    h = im.height;
  const c = canvasOf(w, h, "mask"),
    g = c.getContext("2d") as CanvasRenderingContext2D;
  g.globalCompositeOperation = "copy";
  g.drawImage(im, 0, 0);
  g.globalCompositeOperation = "destination-in";
  for (const r of list) {
    if (r.shown >= 1) continue;
    const f = Math.max(0.002, r.soft);
    let grad: CanvasGradient;
    if (r.kind === "Iris") {
      const R = Math.hypot(w, h) / 2;
      grad = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, R * (1 + f));
      const e = r.shown;
      grad.addColorStop(0, "#000");
      grad.addColorStop(Math.max(0, Math.min(1, e - f * (1 - e))), "#000");
      grad.addColorStop(Math.max(0.001, Math.min(1, e)), "rgba(0,0,0,0)");
      grad.addColorStop(1, "rgba(0,0,0,0)");
    } else {
      const a = (r.angle * Math.PI) / 180,
        dx = Math.cos(a),
        dy = Math.sin(a),
        reach = Math.abs(w * dx) + Math.abs(h * dy);
      grad = g.createLinearGradient(w / 2 - (dx * reach) / 2, h / 2 - (dy * reach) / 2, w / 2 + (dx * reach) / 2, h / 2 + (dy * reach) / 2);
      const e = r.shown * (1 + f);
      grad.addColorStop(0, e - f > 0 ? "#000" : "rgba(0,0,0,0)");
      if (e - f > 0 && e - f < 1) grad.addColorStop(e - f, "#000");
      if (e > 0 && e < 1) grad.addColorStop(e, "rgba(0,0,0,0)");
      grad.addColorStop(1, e >= 1 ? "#000" : "rgba(0,0,0,0)");
    }
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
  }
  return c as HTMLCanvasElement;
}
let scratch: OffscreenCanvas | HTMLCanvasElement | undefined;
/**
 * Light Sweep: a soft bright band crossing the layer, kept inside its alpha
 * (like AE's CC Light Sweep), added on top with a "lighter" blend.
 */
export function glint(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  im: CanvasImageSource & { width: number; height: number },
  s: { p: number; strength: number; angle: number },
) {
  const w = im.width,
    h = im.height;
  if (!w || !h || s.strength <= 0) return;
  scratch ??= typeof OffscreenCanvas === "function" ? new OffscreenCanvas(w, h) : document.createElement("canvas");
  if (scratch.width < w || scratch.height < h) {
    scratch.width = Math.max(scratch.width, w);
    scratch.height = Math.max(scratch.height, h);
  }
  const g = scratch.getContext("2d") as CanvasRenderingContext2D;
  g.globalCompositeOperation = "copy";
  g.drawImage(im, 0, 0);
  g.globalCompositeOperation = "source-in";
  const r = (s.angle * Math.PI) / 180,
    dx = Math.cos(r),
    dy = Math.sin(r);
  // Band travels along the sweep direction from fully before to fully after.
  const reach = Math.abs(w * dx) + Math.abs(h * dy),
    band = Math.max(24, reach * 0.3),
    c = -reach / 2 - band + s.p * (reach + band * 2);
  const cx = w / 2 + dx * c,
    cy = h / 2 + dy * c;
  const grad = g.createLinearGradient(cx - dx * band, cy - dy * band, cx + dx * band, cy + dy * band);
  const a = Math.min(1, s.strength);
  grad.addColorStop(0, "rgba(255,255,255,0)");
  grad.addColorStop(0.3, `rgba(255,248,230,${a * 0.18})`);
  grad.addColorStop(0.45, `rgba(255,252,240,${a * 0.7})`);
  grad.addColorStop(0.5, `rgba(255,255,255,${a})`);
  grad.addColorStop(0.55, `rgba(255,252,240,${a * 0.7})`);
  grad.addColorStop(0.7, `rgba(255,248,230,${a * 0.18})`);
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  const before = ctx.globalCompositeOperation;
  ctx.globalCompositeOperation = "lighter";
  ctx.drawImage(scratch, 0, 0, w, h, -w / 2, -h / 2, w, h);
  if (s.strength > 1) {
    ctx.globalAlpha *= s.strength - 1;
    ctx.drawImage(scratch, 0, 0, w, h, -w / 2, -h / 2, w, h);
  }
  ctx.globalCompositeOperation = before;
}
export function hit(
  p: Project,
  assets: Assets,
  t: number,
  x: number,
  y: number,
) {
  return p.layers.find((l, i) => {
    if (l.hidden || t < l.start || t > l.end) return false;
    const v = posed(p, i, t),
      im = pixels(l, assets, t);
    if (!v.scale || !v.opacity) return false;
    const [a, b, c, d, e, f] = matrixOf(v, l),
      det = a * d - b * c;
    if (!det) return false;
    const px = x - e,
      py = y - f;
    const ix = Math.floor(im.width / 2 + (d * px - c * py) / det),
      iy = Math.floor(im.height / 2 + (-b * px + a * py) / det);
    return (
      ix >= 0 &&
      iy >= 0 &&
      ix < im.width &&
      iy < im.height &&
      im.getContext("2d")!.getImageData(ix, iy, 1, 1).data[3] > 10
    );
  });
}
export async function importArt(files: File[], p: Project) {
  const [w, h] = dimensions(p.ratio),
    assets: Assets = {},
    layers: Layer[] = [];
  let simplified = false;
  const lost = new Set<string>();
  function add(
    image: HTMLCanvasElement,
    name: string,
    k: number,
    x = w / 2,
    y = h / 2,
    hidden = false,
    opacity = 1,
  ): Layer {
    const id = crypto.randomUUID();
    assets[id] = asset(image);
    layers.push({
      ...layer(
        id,
        name,
        x,
        y,
        100 * k,
        p.duration,
        (layers.length + p.layers.length) % 6,
      ),
      hidden,
      sourceRatio: p.ratio,
      opacity: opacity * 100,
    });
    return layers.at(-1)!;
  }
  for (const file of files) {
    if (file.size > 200e6) throw Error("Phase 1 supports files up to 200 MB.");
    if (/\.(mp4|mov|webm|m4v)$/i.test(file.name)) {
      const a = await movieAsset(file);
      add(a.image, file.name, Math.min(w / a.image.width, h / a.image.height));
      const l = layers.at(-1)!;
      assets[l.asset] = a;
      l.end = Math.min(p.duration, Math.max(0.1, a.movie!.duration));
    } else if (/\.(ai|pdf)$/i.test(file.name)) {
      const { page, sheets } = await illustrator(file);
      const k = Math.min(w / page.width, h / page.height);
      if (!sheets.length) add(page, file.name, k);
      for (const s of sheets)
        add(
          s.canvas,
          s.name,
          k,
          w / 2 + (s.left + (s.canvas.width - page.width) / 2) * k,
          h / 2 + (s.top + (s.canvas.height - page.height) / 2) * k,
          s.hidden,
        ).group = file.name;
    } else if (/\.(png|jpe?g|webp|avif)$/i.test(file.name)) {
      const url = URL.createObjectURL(file);
      try {
        const image = await decode(url);
        add(
          image,
          file.name.replace(/\.png$/i, ""),
          Math.min(1, w / image.width, h / image.height),
        );
      } finally {
        URL.revokeObjectURL(url);
      }
    } else if (/\.psd$/i.test(file.name)) {
      const { readPsd } = await import("ag-psd");
      const data = await file.arrayBuffer();
      const doc = readPsd(data, {
        skipCompositeImageData: true,
        skipThumbnail: true,
        skipLinkedFilesData: true,
        totalMemoryLimit: 384 * 1024 * 1024,
      });
      const k = Math.min(w / doc.width, h / doc.height),
        before = layers.length,
        report = { lost: new Set<string>() };
      psdLayers(doc, k, w, h, (image, name, x, y, hidden, opacity) =>
        add(image, name, k, x, y, hidden, opacity), report);
      if (report.lost.size) {
        simplified = true;
        for (const n of report.lost) lost.add(n);
      }
      if (layers.length === before) {
        const flat = readPsd(data, {
          skipLayerImageData: true,
          totalMemoryLimit: 384 * 1024 * 1024,
        });
        if (!flat.canvas) throw Error("No readable pixels in this PSD.");
        add(flat.canvas, file.name, k);
      }
    } else
      throw Error(
        "ไม่รองรับไฟล์นี้ โปรดใช้ PNG, JPEG, WebP, AI แบบ PDF, PSD, MP4 หรือ MOV",
      );
  }
  return { assets, layers, simplified, lost: [...lost] };
}
// Both export and full playback use the same overlap clock. Layers retain local scene times.
const buffers = new WeakMap<
  CanvasRenderingContext2D,
  CanvasRenderingContext2D[]
>();
function composite(
  ctx: CanvasRenderingContext2D,
  scenes: Project[],
  assets: Assets,
  time: number,
) {
  const { current, previous, progress } = moment(scenes, time);
  if (!previous || progress >= 1) {
    draw(ctx, current.scene, assets, time - current.start);
    return;
  }
  const { width: w, height: h } = ctx.canvas;
  if (
    !buffers.has(ctx) ||
    buffers.get(ctx)![0].canvas.width !== w ||
    buffers.get(ctx)![0].canvas.height !== h
  )
    buffers.set(ctx, [bitmap(w, h), bitmap(w, h)]);
  const [a, b] = buffers.get(ctx)!;
  draw(a, previous.scene, assets, time - previous.start);
  draw(b, current.scene, assets, time - current.start);
  const u = (1 - Math.cos(Math.PI * progress)) / 2;
  const kind = (current.scene.transition ?? dissolve).kind;
  ctx.save();
  ctx.resetTransform();
  ctx.drawImage(a.canvas, 0, 0);
  if (kind === "Push left" || kind === "Push up") {
    const x = kind === "Push left" ? Math.round(w * u) : 0,
      y = kind === "Push up" ? Math.round(h * u) : 0;
    ctx.drawImage(a.canvas, -x, -y);
    ctx.drawImage(b.canvas, x ? w - x : 0, y ? h - y : 0);
    if (!x && !y) ctx.drawImage(a.canvas, 0, 0);
  } else if (kind === "Sweep") {
    sweep(ctx, b.canvas, u);
  } else if (kind === "Flash") {
    if (u >= 0.5) ctx.drawImage(b.canvas, 0, 0);
    ctx.fillStyle = "#fff";
    ctx.globalAlpha = 1 - Math.abs(u * 2 - 1);
    ctx.fillRect(0, 0, w, h);
  } else {
    if (kind === "Wipe" || kind === "Iris") {
      ctx.beginPath();
      if (kind === "Wipe") ctx.rect(0, 0, w * u, h);
      else ctx.arc(w / 2, h / 2, (Math.hypot(w, h) * u) / 2, 0, Math.PI * 2);
      ctx.clip();
    } else ctx.globalAlpha = u;
    if (kind === "Zoom") {
      ctx.translate(w / 2, h / 2);
      ctx.scale(1.4 - 0.4 * u, 1.4 - 0.4 * u);
      ctx.translate(-w / 2, -h / 2);
    }
    ctx.drawImage(b.canvas, 0, 0);
  }
  ctx.restore();
}

function sweep(
  ctx: CanvasRenderingContext2D,
  next: HTMLCanvasElement,
  u: number,
) {
  const { width: w, height: h } = ctx.canvas; // A soft specular edge travels with the diagonal reveal.
  const slant = Math.min(w * 0.36, h * 0.48),
    edge = (w + slant * 1.8) * u - slant * 0.4;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(edge, 0);
  ctx.lineTo(edge - slant, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.save();
  ctx.clip();
  ctx.drawImage(next, 0, 0);
  ctx.restore();
  ctx.transform(1, 0, -slant / h, 1, edge, 0);
  const light = ctx.createLinearGradient(-slant * 0.4, 0, slant * 0.4, 0);
  for (const [pos, alpha] of [
    [0, 0],
    [0.29, 0.32],
    [0.31, 0.04],
    [0.48, 0.56],
    [0.5, 0.96],
    [0.52, 0.21],
    [0.78, 0],
    [0.82, 0.42],
    [0.84, 0],
    [1, 0],
  ])
    light.addColorStop(pos, "rgba(235,250,255," + alpha + ")");
  ctx.fillStyle = light;
  ctx.fillRect(-slant * 0.4, 0, slant * 0.8, h);
}
export function drawFilm(
  ctx: CanvasRenderingContext2D,
  scenes: Project[],
  assets: Assets,
  time: number,
  loopBack = false,
  original = assets,
) {
  composite(ctx, scenes, assets, time);
  if (!loopBack) return;
  const left = schedule(scenes).at(-1)!.end - time;
  if (left >= 0.5) return;
  const first = bitmap(ctx.canvas.width, ctx.canvas.height);
  draw(first, scenes[0], original, 0);
  ctx.save();
  ctx.resetTransform();
  const u =
    (1 + Math.cos((Math.PI * Math.max(0, left - 1 / 30)) / (0.5 - 1 / 30))) / 2;
  if (scenes[0].sweepLoop) sweep(ctx, first.canvas, u);
  else {
    ctx.globalAlpha = u;
    ctx.drawImage(first.canvas, 0, 0);
  }
  ctx.restore();
}
