import "@fontsource-variable/noto-sans-thai";
import "@fontsource/kanit/400.css";
import "@fontsource/kanit/700.css";
import "@fontsource/sarabun/400.css";
import "@fontsource/sarabun/700.css";
import "@fontsource/mali/400.css";
import "@fontsource/mali/700.css";
import { fonts, type Caption, type Styles } from "./story.ts";
import { clamp, maskBox, type Layer, type Mask } from "./model.ts";
import type { Assets } from "./assets.ts";
export function bitmap(w: number, h: number, willReadFrequently = false) {
  const c = document.createElement("canvas");
  c.width = Math.ceil(w);
  c.height = Math.ceil(h);
  return c.getContext("2d", { willReadFrequently })!;
}
const family = (name: string) =>
  '"' +
  name +
  (["Inter", "Noto Sans Thai"].includes(name) ? " Variable" : "") +
  '", "Noto Sans Thai Variable", sans-serif';
export async function loadFonts() {
  await Promise.all(
    fonts.flatMap((name) =>
      [400, name === "Inter" ? 900 : 700].map((weight) =>
        document.fonts.load(weight + " 64px " + family(name), "Motion สวัสดี"),
      ),
    ),
  );
}
const segments = new Intl.Segmenter("th", { granularity: "grapheme" });
const measure = bitmap(1, 1);
function layout(t: Caption) {
  const font =
    (t.bold ? (t.font === "Inter" ? 900 : 700) : 400) +
    " " +
    t.size +
    "px " +
    family(t.font);
  measure.font = font;
  measure.letterSpacing = t.tracking + "px";
  const lines = t.value.split("\n").map((value) => {
    const width = measure.measureText(value).width;
    const chars = Array.from(segments.segment(value), (part) => part.segment);
    return { value, width, chars };
  });
  const width = Math.max(1, ...lines.map((x) => x.width)),
    height = t.size * (1.45 + (lines.length - 1) * t.leading);
  const skew = t.italic ? 0.32 : 0;
  const pad = t.size * 0.2 + Math.abs(t.tracking);
  const boxWidth = width + pad * 2 + skew * height;
  const boxHeight = height + pad * 2 + t.depth * 2;
  const density = Math.min(1, 4096 / boxWidth, 4096 / boxHeight);
  return {
    font,
    lines,
    width,
    skew,
    density,
    w: boxWidth * density,
    h: boxHeight * density,
  };
}
export function fitText(l: Layer, w: number, h: number) {
  const t = l.text!;
  const { width, skew, density } = layout(t);
  const height = t.size * (1.45 + (t.value.split("\n").length - 1) * t.leading);
  const scale = Math.min(
    100,
    (w * 90) / ((width + skew * height) * density),
    (h * 90) / (height * density),
  );
  return {
    x: w / 2,
    y: h / 2,
    scale: Math.max(0.1, Math.floor(scale * 10) / 10),
  };
}
const layouts = new WeakMap<Caption, ReturnType<typeof layout>>();
function paintText(t: Caption, time: number, ctx?: CanvasRenderingContext2D) {
  if (!layouts.has(t)) layouts.set(t, layout(t));
  const { font, lines, width, skew, density, w, h } = layouts.get(t)!;
  const c = ctx ?? bitmap(w, h);
  c.clearRect(0, 0, c.canvas.width, c.canvas.height);
  c.save();
  c.translate(c.canvas.width / 2, c.canvas.height / 2);
  c.scale(density, density);
  c.transform(1, 0, -skew, 1, 0, 0);
  c.font = font;
  c.fillStyle = t.color;
  c.letterSpacing = t.tracking + "px";
  const count = lines.reduce((n, l) => n + l.chars.length, 0);
  const p = clamp(time / t.speed + 1e-9, 0, 1);
  const mode = t.animation;
  if (mode === "Wipe" && p < 1) {
    c.beginPath();
    c.rect(-w / density / 2, -h / density / 2, (w / density) * p, h / density);
    c.clip();
  }
  let i = 0;
  for (const [index, line] of lines.entries()) {
    const x =
      t.align === "center"
        ? -line.width / 2
        : t.align === "left"
          ? -width / 2
          : width / 2 - line.width;
    const y =
      (index - (lines.length - 1) / 2) * t.size * t.leading + t.size * 0.36;
    if (mode === "Typewriter") {
      c.fillText(
        line.chars.slice(0, Math.max(0, Math.floor(count * p) - i)).join(""),
        x,
        y,
      );
      i += line.chars.length;
    } else if (
      mode === "Wave" ||
      (p < 1 && (mode === "Pop" || mode === "Rise"))
    ) {
      let offset = x;
      for (const ch of line.chars) {
        const advance = c.measureText(ch).width;
        const f = clamp((p - (0.7 * i) / Math.max(1, count - 1)) / 0.3, 0, 1);
        c.save();
        c.translate(offset + advance / 2, y);
        if (mode === "Wave")
          c.translate(
            0,
            -Math.sin((2 * Math.PI * time) / t.speed - i * 0.6) * t.depth,
          );
        else {
          c.globalAlpha = f;
          if (mode === "Rise") c.translate(0, t.depth * (1 - f) ** 2);
          else {
            const scale = f + (Math.sin(f * Math.PI) * t.depth) / 65;
            c.scale(scale, scale);
          }
        }
        c.fillText(ch, -advance / 2, 0);
        c.restore();
        offset += advance;
        i++;
      }
    } else c.fillText(line.value, x, y);
  }
  c.restore();
  return c.canvas;
}
function styled(
  im: HTMLCanvasElement,
  styles: Styles,
  old?: CanvasRenderingContext2D,
) {
  const { shadow, glow, stroke, overlay, gradient } = styles;
  const pad = Math.ceil(
    Math.max(
      stroke?.enabled ? stroke.size : 0,
      glow?.enabled ? glow.size * 2 : 0,
      shadow?.enabled
        ? shadow.size * 2 + Math.max(Math.abs(shadow.x), Math.abs(shadow.y))
        : 0,
    ),
  );
  const c = old ?? bitmap(im.width + pad * 2, im.height + pad * 2);
  c.clearRect(0, 0, c.canvas.width, c.canvas.height);
  c.save();
  c.translate(pad, pad);
  for (const fx of [shadow, glow]) {
    if (!fx?.enabled) continue;
    c.save();
    c.shadowColor = fx.color;
    c.globalAlpha = fx.opacity / 100;
    c.shadowBlur = fx.size;
    c.shadowOffsetX = c.canvas.width + (fx === shadow ? shadow.x : 0);
    c.shadowOffsetY = fx === shadow ? shadow.y : 0;
    c.drawImage(im, -c.canvas.width, 0);
    c.restore();
  }
  if (stroke?.enabled) {
    const mask = bitmap(c.canvas.width, c.canvas.height);
    const n = Math.max(16, Math.ceil(stroke.size * 3));
    for (let i = 0; i < n; i++) {
      const a = (i * 2 * Math.PI) / n;
      mask.drawImage(
        im,
        pad + Math.cos(a) * stroke.size,
        pad + Math.sin(a) * stroke.size,
      );
    }
    mask.globalCompositeOperation = "source-in";
    mask.fillStyle = stroke.color;
    mask.fillRect(0, 0, mask.canvas.width, mask.canvas.height);
    c.save();
    c.globalAlpha = stroke.opacity / 100;
    c.drawImage(mask.canvas, -pad, -pad);
    c.restore();
  }
  if (overlay?.enabled || gradient?.enabled) {
    const face = bitmap(im.width, im.height);
    face.drawImage(im, 0, 0);
    face.globalCompositeOperation = "source-atop";
    if (overlay?.enabled) {
      face.fillStyle = overlay.color;
      face.globalAlpha = overlay.opacity / 100;
      face.fillRect(0, 0, im.width, im.height);
    }
    if (gradient?.enabled) {
      const a = (gradient.angle * Math.PI) / 180,
        x = im.width / 2,
        y = im.height / 2;
      const dx = x * Math.cos(a),
        dy = y * Math.sin(a);
      const g = face.createLinearGradient(x - dx, y - dy, x + dx, y + dy);
      g.addColorStop(0, gradient.color);
      g.addColorStop(1, gradient.second);
      face.fillStyle = g;
      face.globalAlpha = gradient.opacity / 100;
      face.fillRect(0, 0, im.width, im.height);
    }
    c.drawImage(face.canvas, 0, 0);
  } else c.drawImage(im, 0, 0);
  c.restore();
  return c.canvas;
}
// Keep a single frame per layer, reusing canvases for text animation.
type Cache = {
  text?: Caption;
  styles?: Styles;
  source?: HTMLCanvasElement;
  stamp: number;
  raw: HTMLCanvasElement;
  image: HTMLCanvasElement;
};
const cache = new Map<string, Cache>();
const masks = new Map<
  string,
  { mask: Mask; source: HTMLCanvasElement; stamp: unknown; out: CanvasRenderingContext2D }
>();
function masked(id: string, im: HTMLCanvasElement, m: Mask, stamp: unknown) {
  const old = masks.get(id);
  if (old && old.mask === m && old.source === im && old.stamp === stamp)
    return old.out.canvas;
  const out =
    old && old.out.canvas.width === im.width && old.out.canvas.height === im.height
      ? old.out
      : bitmap(im.width, im.height);
  out.save();
  out.clearRect(0, 0, im.width, im.height);
  const b = maskBox(m, im.width, im.height);
  // AE feathers both ways around the edge; a blur of half the feather matches it closely.
  if (m.feather > 0) out.filter = "blur(" + m.feather / 2 + "px)";
  out.fillStyle = "#000";
  if (m.invert) {
    out.fillRect(-im.width, -im.height, im.width * 3, im.height * 3);
    out.globalCompositeOperation = "destination-out";
  }
  out.beginPath();
  if (m.shape === "Ellipse")
    out.ellipse(b.x + b.w / 2, b.y + b.h / 2, Math.abs(b.w / 2), Math.abs(b.h / 2), 0, 0, Math.PI * 2);
  else out.rect(b.x, b.y, b.w, b.h);
  out.fill();
  out.filter = "none";
  out.globalCompositeOperation = "source-in";
  out.drawImage(im, 0, 0);
  out.restore();
  masks.set(id, { mask: m, source: im, stamp, out });
  if (masks.size > 24) masks.delete(masks.keys().next().value!);
  return out.canvas;
}
export function pixels(l: Layer, assets: Assets, time: number) {
  const im = unmasked(l, assets, time);
  if (!l.mask) return im;
  // Video frames repaint the same canvas, so they need a fresh mask every frame.
  const live = !!(assets[l.id] ?? assets[l.asset])?.movie;
  return masked(l.id, im, l.mask, live ? time : cache.get(l.id)?.stamp);
}
function unmasked(l: Layer, assets: Assets, time: number) {
  const text = l.text,
    styles = l.styles,
    source = text ? undefined : (assets[l.id]??assets[l.asset]).image;
  const fx = styles && Object.values(styles).some((v) => v.enabled);
  if (!text && !fx) return source!;
  const stamp =
    !text || text.animation === "None"
      ? 0
      : text.animation === "Wave"
        ? time - l.start
        : Math.min(text.speed, time - l.start);
  let old = cache.get(l.id);
  if (
    old &&
    (old.styles !== styles || old.text !== text || source !== old.source)
  )
    old = undefined;
  if (old && old.stamp === stamp) return old.image;
  const raw = text
    ? paintText(text, stamp, old?.raw.getContext("2d")!)
    : source!;
  const image = fx ? styled(raw, styles!, old?.image.getContext("2d")!) : raw;
  cache.set(l.id, { text, styles, source, stamp, raw, image });
  if (cache.size > 24) cache.delete(cache.keys().next().value!);
  return image;
}
