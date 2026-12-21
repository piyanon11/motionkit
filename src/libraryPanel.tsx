// Motion library picker for the selected layer (Motion tab).
import { useState } from "react";
import { applyMove, library, type Category, type MoveLook } from "./library.ts";
import { base, type Layer } from "./model.ts";

const phaseOf = { Entrance: "In", Emphasis: "Loop", Exit: "Out" } as const;
export function MoveLibrary({
  l,
  size,
  update,
  seek,
}: {
  l: Layer;
  size: { w: number; h: number };
  update: (patch: Partial<Layer>) => void;
  seek: (t: number) => void;
}) {
  const [category, setCategory] = useState<Category>("Entrance"),
    [look, setLook] = useState<MoveLook | "All">("All");
  const moves = library.filter(
    (m) => m.category === category && (look === "All" || m.looks.includes(look)),
  );
  const d = l.end - l.start,
    hold = l.start + d / 2;
  return (
    <div className="library">
      <div className="row">
        <h3>Motion Library</h3>
        <span className="note">{library.length} moves · เป็น Keyframe แก้ต่อได้</span>
      </div>
      <div className="segment">
        {(["Entrance", "Emphasis", "Exit"] as const).map((c) => (
          <button key={c} className={c === category ? "on" : ""} onClick={() => setCategory(c)}>
            {c}
          </button>
        ))}
      </div>
      <div className="segment small">
        {(["All", "Impact", "Silk", "Neon"] as const).map((c) => (
          <button key={c} className={c === look ? "on" : ""} onClick={() => setLook(c)}>
            {c}
          </button>
        ))}
      </div>
      <div className="moves">
        {moves.map((m) => (
          <button
            key={m.name}
            title={m.note}
            onClick={() => {
              const rest = {
                x: base(l, "x", hold),
                y: base(l, "y", hold),
                scale: base(l, "scale", hold),
                rotation: base(l, "rotation", hold),
                opacity: base(l, "opacity", hold),
              };
              const phase = phaseOf[m.category];
              update({
                keys: applyMove(m, rest, d, size, l.keys),
                motion: { ...l.motion, [phase]: { ...l.motion[phase], kind: "None" } },
              });
              seek(m.category === "Exit" ? Math.max(l.start, l.end - m.duration - 0.2) : l.start);
            }}
          >
            <b>{m.name}</b>
            <i>{"●".repeat(m.energy)}</i>
          </button>
        ))}
      </div>
    </div>
  );
}
