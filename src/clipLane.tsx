// Motion clips drawn inside a layer's bar on the Scene Timeline: drag to
// move, drag an edge to stretch, drag the level line to set strength,
// Alt-drag to copy, drop a card from the Motion picker to add one.
import type { PointerEvent, DragEvent } from "react";
import { clamp, clipsOf, round, type Clip, type Layer, type Phase } from "./model.ts";
import { MOTION_TYPE, copy, nudge, place, rows } from "./clipOps.ts";
import { drag } from "./controls.tsx";
import type { Studio } from "./workspace.tsx";

export { MOTION_TYPE };
const glyph: Record<Phase, string> = { In: "→", Loop: "∿", Out: "↗" };

export function clipRows(l: Layer) {
  return rows(clipsOf(l)).count;
}
/** Seconds from the layer start under a pointer over the layer's bar. */
function at(e: { clientX: number }, bar: Element, l: Layer) {
  const r = bar.getBoundingClientRect();
  return round(clamp(((e.clientX - r.x) / r.width) * (l.end - l.start), 0, l.end - l.start));
}
export function dropMotion(e: DragEvent, l: Layer, s: Studio, bar: Element | null) {
  const data = e.dataTransfer.getData(MOTION_TYPE);
  if (!data || !bar) return false;
  const [phase, kind] = data.split("|") as [Phase, string];
  const local = at(e, bar, l);
  const { clips, id } = place(l, phase, kind, local);
  s.update({ clips }, l.id);
  if (id) s.pickClip(l.id, id);
  return true;
}
export function ClipLane({ l, s }: { l: Layer; s: Studio }) {
  const clips = clipsOf(l),
    length = Math.max(0.1, l.end - l.start),
    { row, count } = rows(clips);
  function grab(e: PointerEvent, c: Clip, mode: "move" | "start" | "end" | "level") {
    e.stopPropagation();
    const bar = (e.currentTarget as HTMLElement).closest(".clip")!;
    const width = bar.getBoundingClientRect().width;
    let base = c,
      list = clips;
    if (e.altKey && mode === "move") {
      const made = copy(l, c.id);
      list = made.clips;
      base = list.find((v) => v.id === made.id) ?? c;
      s.update({ clips: list }, l.id);
    }
    s.pickClip(l.id, base.id);
    drag(e, (dx, dy) => {
      const next =
        mode === "level"
          ? { ...base, strength: Math.round(clamp(base.strength - dy * 2, 0, 200)) }
          : nudge(base, mode, (dx * length) / width, length);
      s.update({ clips: list.map((v) => (v.id === base.id ? next : v)) }, l.id);
    });
  }
  return (
    <div className="mclips" style={{ ["--rows" as string]: count }}>
      {clips.map((c) => (
        <div
          key={c.id}
          className={"mclip ph" + c.phase + (s.clip === c.id ? " on" : "") + (c.kind === "Light Sweep" ? " fx" : "")}
          style={{
            left: (c.start / length) * 100 + "%",
            width: (c.duration / length) * 100 + "%",
            top: ((row.get(c.id) ?? 0) / count) * 100 + "%",
            height: 100 / count + "%",
          }}
          title={`${c.kind} · ${round(c.start)}–${round(c.start + c.duration)} s · แรง ${c.strength}%\nลาก: ย้าย · ลากขอบ: ยืด/หด · ลากเส้นขึ้นลง: ความแรง · Alt+ลาก: ทำซ้ำ · Delete: ลบ`}
          onPointerDown={(e) => grab(e, c, "move")}
          onClick={(e) => e.stopPropagation()}
        >
          <span className="mname">
            <b>{glyph[c.phase]}</b>
            {c.kind}
          </span>
          <div className="level" style={{ bottom: `calc(${(c.strength / 200) * 100}% - 1px)` }}>
            <span
              className="knob"
              title="ลากขึ้นลงเพื่อปรับความแรง"
              onPointerDown={(e) => grab(e, c, "level")}
            />
            <em>{c.strength}%</em>
          </div>
          <div className="edge l" onPointerDown={(e) => grab(e, c, "start")} />
          <div className="edge r" onPointerDown={(e) => grab(e, c, "end")} />
        </div>
      ))}
    </div>
  );
}
