// In / Loop / Out picker: built-in presets and Motion Library moves in one
// grid, each with a small looping preview of what the motion does.
import { useEffect, useRef, useState } from "react";
import { byName, movesFor, type MoveLook } from "./library.ts";
import { choices, preset, sample, type Kind, type Layer, type Phase } from "./model.ts";

const W = 76,
  H = 46,
  K = W / 900; // reference pixels → thumbnail pixels (exaggerated a little)
const hold = 1;
/** One preview cycle: [layer length, time to show at seconds into the cycle]. */
function cycle(phase: Phase, kind: Kind) {
  const m = preset(phase, kind);
  if (phase === "Loop") {
    const move = byName(kind);
    const length = move && !move.duration ? 2.4 : Math.max(m.duration * 2, 2);
    return { m, length, period: length };
  }
  return { m, length: m.duration + hold, period: m.duration + hold * 1.6 };
}
function Thumb({ phase, kind }: { phase: Phase; kind: Kind }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!,
      ctx = c.getContext("2d")!,
      dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = W * dpr;
    c.height = H * dpr;
    const { m, length, period } = cycle(phase, kind);
    const none = preset(phase === "In" ? "Loop" : "In", "None");
    const l: Layer = {
      id: "thumb",
      name: "",
      asset: "",
      x: 0,
      y: 0,
      scale: 100,
      rotation: 0,
      opacity: 100,
      start: 0,
      end: length,
      hidden: false,
      color: 0,
      motion: {
        In: phase === "In" ? m : { ...none, kind: "None" },
        Loop: phase === "Loop" ? m : { ...none, kind: "None" },
        Out: phase === "Out" ? m : { ...none, kind: "None" },
      },
    };
    let raf = 0;
    const t0 = performance.now();
    const draw = (now: number) => {
      const s = ((now - t0) / 1000) % period;
      // Out previews sit still first, then leave.
      const t = phase === "Out" ? Math.min(length, Math.max(0, s - (period - length) / 2) + 0) : Math.min(length, s);
      const v = sample(l, t);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = "#7df7ca";
      ctx.fillRect(10, H - 9, W - 20, 1);
      ctx.translate(W / 2 + v.x * K, H / 2 + v.y * K);
      ctx.rotate((v.rotation * Math.PI) / 180);
      ctx.scale(v.scale / 100, v.scale / 100);
      ctx.globalAlpha = Math.max(0, Math.min(1, v.opacity / 100));
      ctx.beginPath();
      ctx.roundRect(-11, -11, 22, 22, 5);
      ctx.fillStyle = "#7df7ca";
      ctx.fill();
      ctx.fillStyle = "#0b1b15";
      ctx.fillRect(-6, -3, 12, 2);
      ctx.fillRect(-6, 2, 8, 2);
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [phase, kind]);
  return <canvas ref={ref} className="thumb" style={{ width: W, height: H }} aria-hidden="true" />;
}

export function MotionPicker({
  phase,
  value,
  pick,
}: {
  phase: Phase;
  value: Kind;
  pick: (kind: Kind) => void;
}) {
  const [look, setLook] = useState<MoveLook | "All">("All");
  const moves = movesFor(phase).filter((m) => look === "All" || m.looks.includes(look));
  const card = (k: Kind, label: string, note?: string, energy?: number) => (
    <button key={k} aria-pressed={value === k} title={note} onClick={() => pick(k)}>
      {k === "None" ? <span className="thumb none">—</span> : <Thumb phase={phase} kind={k} />}
      <b>{label}</b>
      {energy ? <i>{"●".repeat(energy)}</i> : null}
    </button>
  );
  const current = byName(value);
  return (
    <div className="picker">
      <h4>พื้นฐาน</h4>
      <div className="presets">{choices[phase].map((k) => card(k, k))}</div>
      <div className="row libraryHead">
        <h4>Motion Library</h4>
        <div className="chips">
          {(["All", "Impact", "Silk", "Neon"] as const).map((c) => (
            <button key={c} className={c === look ? "on" : ""} onClick={() => setLook(c)}>
              {c}
            </button>
          ))}
        </div>
      </div>
      <div className="presets">{moves.map((m) => card(m.name, m.name, m.note, m.energy))}</div>
      {current && <p className="note moveNote">{current.name}: {current.note}</p>}
    </div>
  );
}
