// Photoshop import that keeps what a designer expects to survive: groups,
// layer and clipping masks, blend modes, common layer styles and the text of
// type layers (the pixels stay exact; the words become editable on request).
import type { Color, Layer as PSDLayer, LayerEffectsInfo, Psd } from "ag-psd";
import { bitmap } from "./paint.ts";
import { defaults, type Styles } from "./story.ts";
import type { Blend, Layer } from "./model.ts";

export type Add = (
  image: HTMLCanvasElement,
  name: string,
  x: number,
  y: number,
  hidden: boolean,
  opacity: number,
) => Layer;

const blends: Record<string, Blend> = {
  multiply: "multiply",
  screen: "screen",
  overlay: "overlay",
  darken: "darken",
  lighten: "lighten",
  "color dodge": "color-dodge",
  "color burn": "color-burn",
  "hard light": "hard-light",
  "soft light": "soft-light",
  difference: "difference",
  exclusion: "exclusion",
  hue: "hue",
  saturation: "saturation",
  color: "color",
  luminosity: "luminosity",
  "linear dodge": "lighter",
};

export function hex(c?: Color) {
  if (!c) return "#000000";
  const v = c as unknown as Record<string, number>;
  const rgb =
    "r" in v
      ? [v.r, v.g, v.b]
      : "fr" in v
        ? [v.fr * 255, v.fg * 255, v.fb * 255]
        : [0, 0, 0];
  return (
    "#" +
    rgb
      .map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0"))
      .join("")
  );
}
const px = (u?: { value: number }) => u?.value ?? 0;

/** Map Photoshop layer styles onto the editor's (and AE's) layer styles. */
export function styles(fx?: LayerEffectsInfo): { styles?: Styles; lost: boolean } {
  if (!fx || fx.disabled) return { lost: false };
  const out: Styles = {};
  let lost = false;
  const shadow = fx.dropShadow?.find((s) => s.enabled !== false);
  if (shadow) {
    const a = ((shadow.angle ?? 120) * Math.PI) / 180,
      d = px(shadow.distance);
    out.shadow = {
      ...defaults.shadow,
      enabled: true,
      color: hex(shadow.color),
      opacity: Math.round((shadow.opacity ?? 0.75) * 100),
      size: px(shadow.size),
      x: Math.round(-Math.cos(a) * d),
      y: Math.round(Math.sin(a) * d),
    };
  }
  const glow = fx.outerGlow;
  if (glow && glow.enabled !== false)
    out.glow = {
      ...defaults.glow,
      enabled: true,
      color: hex(glow.color),
      opacity: Math.round((glow.opacity ?? 0.75) * 100),
      size: px(glow.size),
    };
  const stroke = fx.stroke?.find((s) => s.enabled !== false);
  if (stroke) {
    out.stroke = {
      ...defaults.stroke,
      enabled: true,
      color: hex(stroke.color),
      opacity: Math.round((stroke.opacity ?? 1) * 100),
      size: px(stroke.size),
    };
    if (stroke.fillType && stroke.fillType !== "color") lost = true;
  }
  const fill = fx.solidFill?.find((s) => s.enabled !== false);
  if (fill)
    out.overlay = {
      ...defaults.overlay,
      enabled: true,
      color: hex(fill.color),
      opacity: Math.round((fill.opacity ?? 1) * 100),
    };
  if (
    fx.innerShadow?.some((s) => s.enabled !== false) ||
    fx.gradientOverlay?.some((s) => s.enabled !== false) ||
    fx.bevel?.enabled ||
    fx.innerGlow?.enabled ||
    fx.satin?.enabled ||
    fx.patternOverlay?.enabled
  )
    lost = true;
  return { styles: Object.keys(out).length ? out : undefined, lost };
}

type Placed = { canvas: HTMLCanvasElement; left: number; top: number };
/** Multiply a layer's pixels by its raster mask (outside = defaultColor). */
function applyMask(l: PSDLayer, p: Placed) {
  const m = l.mask;
  if (!m?.canvas || m.disabled) return p;
  const c = bitmap(p.canvas.width, p.canvas.height);
  const out = !m.defaultColor; // 0 hides everything outside the mask's box
  const alpha = bitmap(p.canvas.width, p.canvas.height);
  if (!out) {
    alpha.fillStyle = "#fff";
    alpha.fillRect(0, 0, p.canvas.width, p.canvas.height);
    alpha.clearRect((m.left ?? 0) - p.left, (m.top ?? 0) - p.top, m.canvas.width, m.canvas.height);
  }
  // Mask pixels are grey; turn luminance into alpha.
  const g = bitmap(m.canvas.width, m.canvas.height);
  g.drawImage(m.canvas, 0, 0);
  const d = g.getImageData(0, 0, m.canvas.width, m.canvas.height);
  for (let i = 0; i < d.data.length; i += 4) {
    d.data[i + 3] = d.data[i];
    d.data[i] = d.data[i + 1] = d.data[i + 2] = 255;
  }
  g.putImageData(d, 0, 0);
  alpha.drawImage(g.canvas, (m.left ?? 0) - p.left, (m.top ?? 0) - p.top);
  c.drawImage(p.canvas, 0, 0);
  c.globalCompositeOperation = "destination-in";
  c.drawImage(alpha.canvas, 0, 0);
  return { ...p, canvas: c.canvas };
}
function clipTo(p: Placed, base: Placed) {
  const c = bitmap(p.canvas.width, p.canvas.height);
  c.drawImage(p.canvas, 0, 0);
  c.globalCompositeOperation = "destination-in";
  c.drawImage(base.canvas, base.left - p.left, base.top - p.top);
  return { ...p, canvas: c.canvas };
}

export type Report = { lost: Set<string> };
export function psdLayers(doc: Psd, k: number, w: number, h: number, add: Add, report: Report) {
  function walk(items: PSDLayer[], prefix: string, hide: boolean, opacity: number, group?: string) {
    let base: Placed | undefined;
    // ag-psd lists children bottom-up; clipped layers sit above their base.
    // Groups stay in the list and are expanded in the second pass, so a
    // group sits between its siblings exactly where Photoshop stacks it.
    const made: ([PSDLayer, Placed, string, boolean, number] | [PSDLayer, null, string, boolean, number])[] = [];
    for (const l of items) {
      const name = prefix + (l.name || "Layer"),
        hidden = hide || !!l.hidden,
        alpha = opacity * (l.opacity ?? 1);
      if (l.adjustment) report.lost.add("Adjustment layers");
      if (l.vectorMask && !l.mask?.canvas) report.lost.add("Vector masks");
      if (l.children) {
        if (l.blendMode && !["normal", "pass through"].includes(l.blendMode))
          report.lost.add("Group blend modes");
        made.push([l, null, name, hidden, alpha]);
        base = undefined;
        continue;
      }
      if (!l.canvas?.width || !l.canvas.height) continue;
      let placed: Placed = applyMask(l, { canvas: l.canvas, left: l.left ?? 0, top: l.top ?? 0 });
      if (l.clipping && base) placed = clipTo(placed, base);
      else if (!l.clipping) base = placed;
      made.push([l, placed, name, hidden, alpha]);
    }
    // Front-first order for the editor: walk the stack from the top.
    for (const [l, p, name, hidden, alpha] of made.reverse()) {
      if (!p) {
        walk(l.children!, name + " / ", hidden, alpha, group ?? l.name ?? "Group");
        continue;
      }
      const layer = add(
        p.canvas,
        l.text?.text ? l.text.text.replace(/\s+/g, " ").slice(0, 40) : name,
        w / 2 + (p.left + (p.canvas.width - doc.width) / 2) * k,
        h / 2 + (p.top + (p.canvas.height - doc.height) / 2) * k,
        hidden,
        alpha,
      );
      if (group) layer.group = group;
      const mode = l.blendMode && blends[l.blendMode];
      if (mode) layer.blend = mode;
      else if (l.blendMode && !["normal", "pass through"].includes(l.blendMode))
        report.lost.add("Blend mode " + l.blendMode);
      const fx = styles(l.effects);
      if (fx.styles) layer.styles = fx.styles;
      if (fx.lost) report.lost.add("Some layer styles");
      if (l.text) {
        const s = l.text.style ?? {},
          t = l.text.transform ?? [1, 0, 0, 1];
        layer.origin = {
          text: l.text.text,
          font: s.font?.name ?? "",
          size: (s.fontSize ?? 48) * Math.hypot(t[0], t[1]),
          color: hex(s.fillColor),
          align:
            l.text.paragraphStyle?.justification === "left" ||
            l.text.paragraphStyle?.justification === "right"
              ? l.text.paragraphStyle.justification
              : "center",
        };
      }
    }
  }
  walk(doc.children ?? [], "", false, 1);
}
