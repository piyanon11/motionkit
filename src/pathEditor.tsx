// On-canvas editor for a Path motion clip: the route the layer travels, with
// square points (drag to move, double-click for straight ↔ curve, Alt-click to
// remove) and round Bézier handles (drag to bend, Alt-drag to break the
// mirror). Double-click the line to add a point there.
import type { PointerEvent } from "react";
import { base, clamp, defaultPath, dimensions, pathAt, type Clip, type Layer, type PathPoint, type Project } from "./model.ts";
import { edit } from "./clipOps.ts";
import { drag } from "./controls.tsx";
import { insertAt, movePoint, moveHandle, removePoint, svgPath, toggleCurve } from "./paths.ts";

type Pt = [number, number];

export function PathEditor({
  p,
  l,
  clip,
  time,
  update,
}: {
  p: Project;
  l: Layer;
  clip: Clip;
  /** Scene time. */
  time: number;
  update: (patch: Partial<Layer>) => void;
}) {
  const [w, h] = dimensions(p.ratio);
  const path = clip.path?.length ? clip.path : defaultPath();
  // The route starts where the layer stands when the block begins.
  const at = l.start + clip.start,
    ox = base(l, "x", at),
    oy = base(l, "y", at),
    // Strength scales the whole route, so draw what will really play.
    k = clip.strength / 100 || 1;
  const show = path.map((q) => ({ ...q, x: q.x * k, y: q.y * k, i: q.i && ([q.i[0] * k, q.i[1] * k] as Pt), o: q.o && ([q.o[0] * k, q.o[1] * k] as Pt) }));
  const set = (next: PathPoint[]) => update({ clips: edit(l, clip.id, { path: next }) });
  const u = clamp((time - at) / Math.max(0.01, clip.duration), 0, 1);
  const now = pathAt(show, u);
  const size = w * 0.0075,
    stroke = w / 900;

  function where(e: { clientX: number; clientY: number }, svg: SVGSVGElement): Pt {
    const r = svg.getBoundingClientRect();
    return [((e.clientX - r.x) * w) / r.width - ox, ((e.clientY - r.y) * h) / r.height - oy];
  }
  function start(e: PointerEvent<SVGElement>, move: (at: Pt) => void) {
    e.stopPropagation();
    const svg = (e.currentTarget as SVGElement).ownerSVGElement!;
    const r = svg.getBoundingClientRect();
    const from = where(e, svg);
    drag(e as unknown as PointerEvent, (dx, dy) => move([from[0] + (dx * w) / r.width, from[1] + (dy * h) / r.height]));
  }
  function pointFrom(e: PointerEvent<SVGElement>, j: number) {
    if (e.altKey) {
      e.stopPropagation();
      e.preventDefault();
      set(removePoint(path, j));
      return;
    }
    const grab: Pt = [show[j].x, show[j].y];
    const svg = (e.currentTarget as SVGElement).ownerSVGElement!,
      from = where(e, svg);
    start(e, (to) => {
      let x = grab[0] + to[0] - from[0],
        y = grab[1] + to[1] - from[1];
      // Shift keeps the move level or upright from the previous point.
      if (e.shiftKey && j > 0) {
        const pv = show[j - 1];
        if (Math.abs(x - pv.x) > Math.abs(y - pv.y)) y = pv.y;
        else x = pv.x;
      }
      set(movePoint(path, j, x / k, y / k));
    });
  }
  function handleFrom(e: PointerEvent<SVGElement>, j: number, side: "i" | "o") {
    const broken = e.altKey;
    start(e, (to) => set(moveHandle(path, j, side, (to[0] - show[j].x) / k, (to[1] - show[j].y) / k, broken)));
  }

  return (
    <svg className="tbox pathBox" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-label="Motion path">
      <path
        className="route hit"
        d={svgPath(show, ox, oy)}
        strokeWidth={size * 2.4}
        onDoubleClick={(e) => {
          const svg = (e.currentTarget as SVGElement).ownerSVGElement!;
          const [x, y] = where(e, svg);
          set(insertAt(path, x / k, y / k).path);
        }}
      >
        <title>ดับเบิลคลิกบนเส้นเพื่อเพิ่มจุด</title>
      </path>
      <path className="route" d={svgPath(show, ox, oy)} strokeWidth={stroke} />
      {show.map((q, j) => (
        <g key={"h" + j}>
          {(["i", "o"] as const).map((side) =>
            q[side] && (q[side]![0] || q[side]![1]) ? (
              <g key={side}>
                <line className="arm" x1={ox + q.x} y1={oy + q.y} x2={ox + q.x + q[side]![0]} y2={oy + q.y + q[side]![1]} strokeWidth={stroke} />
                <circle
                  className="bend"
                  cx={ox + q.x + q[side]![0]}
                  cy={oy + q.y + q[side]![1]}
                  r={size * 0.75}
                  strokeWidth={stroke}
                  onPointerDown={(e) => handleFrom(e, j, side)}
                >
                  <title>ลากเพื่อดัดโค้ง · Alt+ลาก: ดัดฝั่งเดียว</title>
                </circle>
              </g>
            ) : null,
          )}
        </g>
      ))}
      <circle className="now" cx={ox + now.x} cy={oy + now.y} r={size * 0.6} />
      {show.map((q, j) => (
        <rect
          key={"p" + j}
          className={"node" + (j === 0 ? " first" : j === show.length - 1 ? " last" : "")}
          x={ox + q.x - size}
          y={oy + q.y - size}
          width={size * 2}
          height={size * 2}
          strokeWidth={stroke}
          onPointerDown={(e) => pointFrom(e, j)}
          onDoubleClick={(e) => {
            e.stopPropagation();
            set(toggleCurve(path, j));
          }}
        >
          <title>
            {(j === 0 ? "จุดเริ่ม · " : j === show.length - 1 ? "จุดสุดท้าย · " : "จุดที่ " + (j + 1) + " · ") +
              "ลากเพื่อย้าย (Shift: แนวตรง) · ดับเบิลคลิก: เส้นตรง ↔ โค้ง · Alt+คลิก: ลบจุด"}
          </title>
        </rect>
      ))}
    </svg>
  );
}
