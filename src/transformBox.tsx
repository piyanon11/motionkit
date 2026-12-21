// On-canvas transform box for the selected layer: corner handles scale,
// side handles skew, the knob above rotates, and the crosshair moves the
// pivot (anchor point) without moving the picture.
import type { PointerEvent } from "react";
import { base, dimensions, matrixOf, posed, round, clamp, sample, type Layer, type Project } from "./model.ts";
import { pixels } from "./paint.ts";
import type { Assets } from "./assets.ts";
import { drag } from "./controls.tsx";

type Pt = [number, number];
type M = ReturnType<typeof matrixOf>;
const apply = ([a, b, c, d, e, f]: M, [x, y]: Pt): Pt => [a * x + c * y + e, b * x + d * y + f];
/** Inverse of the linear part: screen delta → image-pixel delta. */
const unapply = ([a, b, c, d]: M, [x, y]: Pt): Pt => {
  const det = a * d - b * c || 1e-9;
  return [(d * x - c * y) / det, (-b * x + a * y) / det];
};
const deg = (r: number) => (r * 180) / Math.PI;

export function TransformBox({
  p,
  assets,
  l,
  time,
  box: showBox,
  pivot: showPivot,
  update,
}: {
  p: Project;
  assets: Assets;
  l: Layer;
  /** Scene time. */
  time: number;
  box: boolean;
  pivot: boolean;
  update: (patch: Partial<Layer>) => void;
}) {
  const [w, h] = dimensions(p.ratio);
  const index = p.layers.indexOf(l);
  if (index < 0 || l.hidden || time < l.start || time > l.end || !assets[l.asset]) return null;
  const im = pixels(l, assets, time),
    v = posed(p, index, time),
    m = matrixOf(v, l);
  const hw = im.width / 2,
    hh = im.height / 2,
    ax = l.anchor?.x ?? 0,
    ay = l.anchor?.y ?? 0;
  const corners = ([[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]] as Pt[]).map((q) => apply(m, q));
  const sides: { at: Pt; axis: "x" | "y"; sign: number; cursor: string }[] = [
    { at: apply(m, [0, -hh]), axis: "x", sign: -1, cursor: "ew-resize" },
    { at: apply(m, [0, hh]), axis: "x", sign: 1, cursor: "ew-resize" },
    { at: apply(m, [-hw, 0]), axis: "y", sign: -1, cursor: "ns-resize" },
    { at: apply(m, [hw, 0]), axis: "y", sign: 1, cursor: "ns-resize" },
  ];
  const pivotAt: Pt = [v.x, v.y];
  // Rotation knob: beyond the top edge, along the layer's up direction.
  const top = apply(m, [0, -hh]),
    up = [top[0] - apply(m, [0, 0])[0], top[1] - apply(m, [0, 0])[1]],
    upLen = Math.hypot(up[0], up[1]) || 1,
    knob: Pt = [top[0] + (up[0] / upLen) * w * 0.035, top[1] + (up[1] / upLen) * w * 0.035];
  const handle = w * 0.0065;
  // Handles work from relative distance and angle, so ones that fall outside
  // the frame (large pictures) are pulled just inside it to stay reachable.
  const inside = ([x, y]: Pt): Pt => [clamp(x, handle * 1.5, w - handle * 1.5), clamp(y, handle * 1.5, h - handle * 1.5)];
  const knobAt = inside(
    knob[0] < 0 || knob[1] < 0 || knob[0] > w || knob[1] > h
      ? [top[0] - (up[0] / upLen) * w * 0.07, top[1] - (up[1] / upLen) * w * 0.07]
      : knob,
  );

  /** Pointer position in project pixels. */
  function where(e: { clientX: number; clientY: number }, svg: SVGSVGElement): Pt {
    const r = svg.getBoundingClientRect();
    return [((e.clientX - r.x) * w) / r.width, ((e.clientY - r.y) * h) / r.height];
  }
  function start(e: PointerEvent<SVGElement>, move: (at: Pt) => void) {
    e.stopPropagation();
    const svg = (e.currentTarget as SVGElement).ownerSVGElement!;
    const r = svg.getBoundingClientRect();
    const from = where(e, svg);
    drag(e as unknown as PointerEvent, (dx, dy) => move([from[0] + (dx * w) / r.width, from[1] + (dy * h) / r.height]));
    return from;
  }
  function scaleFrom(e: PointerEvent<SVGElement>) {
    const s0 = base(l, "scale", time),
      svg = (e.currentTarget as SVGElement).ownerSVGElement!,
      from = where(e, svg),
      d0 = Math.hypot(from[0] - pivotAt[0], from[1] - pivotAt[1]) || 1;
    start(e, (at) => {
      const k = Math.hypot(at[0] - pivotAt[0], at[1] - pivotAt[1]) / d0;
      update({ scale: round(clamp(s0 * k, 1, 2000)) });
    });
  }
  function rotateFrom(e: PointerEvent<SVGElement>) {
    const r0 = base(l, "rotation", time),
      svg = (e.currentTarget as SVGElement).ownerSVGElement!,
      from = where(e, svg),
      a0 = Math.atan2(from[1] - pivotAt[1], from[0] - pivotAt[0]);
    start(e, (at) => {
      let r = r0 + deg(Math.atan2(at[1] - pivotAt[1], at[0] - pivotAt[0]) - a0);
      if (e.shiftKey) r = Math.round(r / 15) * 15;
      update({ rotation: round(r) });
    });
  }
  function skewFrom(e: PointerEvent<SVGElement>, axis: "x" | "y", sign: number) {
    const k0 = Math.tan((((axis === "x" ? l.skewX : l.skewY) ?? 0) * Math.PI) / 180),
      svg = (e.currentTarget as SVGElement).ownerSVGElement!,
      from = where(e, svg),
      // Undo rotation and scale but not the current skew, so the drag reads in
      // the layer's own axes.
      plain = matrixOf(v, { anchor: l.anchor });
    start(e, (at) => {
      const [du, dv] = unapply(plain, [at[0] - from[0], at[1] - from[1]]);
      const k = axis === "x" ? k0 + (sign * du) / hh : k0 + (sign * dv) / hw;
      const a = round(clamp(deg(Math.atan(k)), -70, 70));
      update(axis === "x" ? { skewX: a } : { skewY: a });
    });
  }
  function pivotFrom(e: PointerEvent<SVGElement>) {
    const x0 = base(l, "x", time),
      y0 = base(l, "y", time),
      // The scene camera magnifies positions by the same factor as scale.
      z = v.scale / (sample(l, time).scale || 1) || 1;
    start(e, (at) => {
      // Snap to the centre and corners of the picture when close.
      let target = at;
      for (const q of [[0, 0], [-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]] as Pt[]) {
        const s = apply(m, q);
        if (Math.hypot(s[0] - at[0], s[1] - at[1]) < w * 0.012) target = s;
      }
      const d: Pt = [target[0] - pivotAt[0], target[1] - pivotAt[1]];
      const [dx, dy] = unapply(m, d);
      update({
        anchor: { x: round(ax + dx), y: round(ay + dy) },
        x: round(x0 + d[0] / z),
        y: round(y0 + d[1] / z),
      });
    });
  }
  const stroke = w / 900;
  return (
    <svg className="tbox" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-label="Transform box">
      {showBox && (
        <g>
          <polygon className="outline" points={corners.map((c) => c.join(",")).join(" ")} strokeWidth={stroke} />
          <line className="outline" x1={top[0]} y1={top[1]} x2={knobAt[0]} y2={knobAt[1]} strokeWidth={stroke} />
          <circle
            className="rot"
            cx={knobAt[0]}
            cy={knobAt[1]}
            r={handle * 1.2}
            strokeWidth={stroke}
            onPointerDown={rotateFrom}
          >
            <title>ลากเพื่อหมุน · Shift ทีละ 15°</title>
          </circle>
          {sides.map((side, i) => ({ ...side, at: inside(side.at) })).map((s, i) => (
            <rect
              key={"s" + i}
              className="side"
              x={s.at[0] - handle * 0.8}
              y={s.at[1] - handle * 0.8}
              width={handle * 1.6}
              height={handle * 1.6}
              strokeWidth={stroke}
              style={{ cursor: s.cursor }}
              onPointerDown={(e) => skewFrom(e, s.axis, s.sign)}
            >
              <title>{s.axis === "x" ? "ลากซ้ายขวาเพื่อเอียง (Skew X)" : "ลากขึ้นลงเพื่อเอียง (Skew Y)"}</title>
            </rect>
          ))}
          {corners.map(inside).map((c, i) => (
            <rect
              key={"c" + i}
              className="corner"
              x={c[0] - handle}
              y={c[1] - handle}
              width={handle * 2}
              height={handle * 2}
              strokeWidth={stroke}
              style={{ cursor: i % 2 ? "nesw-resize" : "nwse-resize" }}
              onPointerDown={scaleFrom}
            >
              <title>ลากเพื่อย่อ/ขยายรอบแกนหมุน</title>
            </rect>
          ))}
        </g>
      )}
      {showPivot && (
        <g className="pivot" onPointerDown={pivotFrom}>
          <circle cx={pivotAt[0]} cy={pivotAt[1]} r={handle * 1.6} strokeWidth={stroke * 1.4} />
          <line x1={pivotAt[0] - handle * 3} y1={pivotAt[1]} x2={pivotAt[0] + handle * 3} y2={pivotAt[1]} strokeWidth={stroke * 1.4} />
          <line x1={pivotAt[0]} y1={pivotAt[1] - handle * 3} x2={pivotAt[0]} y2={pivotAt[1] + handle * 3} strokeWidth={stroke * 1.4} />
          <title>แกนหมุน: ลากเพื่อย้ายจุดหมุน/ย่อขยาย (ภาพไม่ขยับ) · ชิดกลางหรือมุมอัตโนมัติ</title>
        </g>
      )}
    </svg>
  );
}
