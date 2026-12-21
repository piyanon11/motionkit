// Inspector → Motion: the layer's motion clips, the selected clip's settings
// and the picker that adds or swaps a move (click, or drag to the timeline).
import { Plus, RotateCcw, Spline, Trash2, TrendingUp } from "lucide-react";
import { amountOf, clamp, clipsOf, defaultPath, easing, round, type Clip, type Kind, type Layer, type Motion, type Phase } from "./model.ts";
import { extend, smoothAll, straighten } from "./paths.ts";
import { byName } from "./library.ts";
import { drop, edit, place } from "./clipOps.ts";
import { MotionPicker } from "./motionPicker.tsx";
import { Field, Icon, Select } from "./controls.tsx";

const labels: Record<Phase, string> = { In: "In · เข้า", Loop: "Loop · เน้น", Out: "Out · ออก" };

export function MotionTab({
  l,
  phase,
  setPhase,
  count,
  clip,
  setClip,
  each,
  update,
  preview,
  time,
  seek,
}: {
  l: Layer;
  phase: Phase;
  setPhase: (p: Phase) => void;
  count: number;
  clip?: string;
  setClip?: (id: string) => void;
  each?: (fn: (l: Layer) => Partial<Layer>) => void;
  update: (patch: Partial<Layer>) => void;
  preview: (phase: Phase, duration: number, from?: number) => void;
  time: number;
  seek: (t: number) => void;
}) {
  const clips = clipsOf(l),
    length = round(l.end - l.start),
    selected = clips.find((c) => c.id === clip);
  const value =
    selected?.phase === phase
      ? selected.kind
      : phase !== "Loop"
        ? (clips.find((c) => c.phase === phase)?.kind ?? "None")
        : "";
  function pick(kind: Kind) {
    const local = clamp(time - l.start, 0, length);
    const at = phase === "Loop" && selected?.phase !== "Loop" ? local : undefined;
    if (count > 1 && each) {
      each((layer) => ({ clips: place(layer, phase, kind, at === undefined ? undefined : clamp(time - layer.start, 0, layer.end - layer.start)).clips }));
      return;
    }
    const r = place(l, phase, kind, at, clip);
    update({ clips: r.clips });
    setClip?.(r.id ?? "");
    const made = r.clips.find((c) => c.id === r.id);
    if (made) preview(phase, made.duration, made.start);
  }
  const change = (patch: Partial<Clip>) => selected && update({ clips: edit(l, selected.id, patch) });
  const lib = selected && byName(selected.kind);
  const [name, unit, min, max] = amountOf(selected?.kind ?? "None");
  return (
    <section>
      <div className="segments">
        {(["In", "Loop", "Out"] as Phase[]).map((v) => (
          <button className={phase === v ? "active" : ""} key={v} onClick={() => setPhase(v)}>
            {labels[v]}
          </button>
        ))}
      </div>
      {count > 1 && <p className="note multiNote">ท่าที่เลือกจะใส่ให้ทั้ง {count} เลเยอร์ที่เลือกไว้</p>}
      <div className="clipList" aria-label="Motion clips">
        {clips.length ? (
          [...clips]
            .sort((a, b) => a.start - b.start)
            .map((c) => (
              <button
                key={c.id}
                className={"chip ph" + c.phase + (c.id === clip ? " on" : "") + (c.kind === "Light Sweep" ? " fx" : "")}
                onClick={() => {
                  setClip?.(c.id);
                  setPhase(c.phase);
                  seek(l.start + c.start);
                }}
              >
                <b>{c.kind}</b>
                <span>
                  {round(c.start)}–{round(c.start + c.duration)}s
                </span>
              </button>
            ))
        ) : (
          <p className="note">ยังไม่มีก้อน Motion · คลิกการ์ดด้านล่าง หรือลากการ์ดไปวางบนแถบเลเยอร์ในไทม์ไลน์</p>
        )}
      </div>
      {selected && (
        <div className="settings" key={selected.id}>
          <div className="row">
            <h3>{selected.kind}</h3>
            <Icon
              name="Reset clip"
              onClick={() => change({ strength: 100, amount: undefined, ease: undefined, angle: undefined, ...(selected.kind === "Path" ? { path: defaultPath(), orient: false } : {}) })}
            >
              <RotateCcw />
            </Icon>
            <Icon
              name="Delete clip"
              onClick={() => {
                update({ clips: drop(l, selected.id) });
                setClip?.("");
              }}
            >
              <Trash2 />
            </Icon>
          </div>
          <Field name="Start" unit="s" value={selected.start} min={0} max={length} step={0.05} change={(start) => change({ start })} />
          <Field name="Duration" unit="s" value={selected.duration} min={0.1} max={length} step={0.05} change={(duration) => change({ duration })} />
          <Field name="Strength" unit="%" value={selected.strength} min={0} max={200} change={(strength) => change({ strength })} />
          {selected.kind === "Path" && (() => {
            const path = selected.path?.length ? selected.path : defaultPath();
            return (
              <>
                <p className="note">
                  ลากจุดสี่เหลี่ยมบนภาพเพื่อกำหนดเส้นทาง ลากจุดกลมเพื่อดัดโค้ง · ดับเบิลคลิกบนเส้น: เพิ่มจุด · ดับเบิลคลิกที่จุด: ตรง ↔ โค้ง · Alt+คลิกที่จุด: ลบ
                </p>
                <div className="pathTools">
                  <button onClick={() => change({ path: straighten(path) })} title="ทำให้ทุกช่วงเป็นเส้นตรง">
                    <TrendingUp />
                    เส้นตรง
                  </button>
                  <button onClick={() => change({ path: smoothAll(path) })} title="ทำให้เส้นทางโค้งนุ่มผ่านทุกจุด">
                    <Spline />
                    เส้นโค้ง
                  </button>
                  <button onClick={() => change({ path: extend(path) })} title="เพิ่มจุดต่อท้ายเส้นทาง">
                    <Plus />
                    เพิ่มจุด ({path.length})
                  </button>
                  <label title="ให้เลเยอร์หมุนตามทิศที่กำลังเคลื่อนที่ เหมือน Auto-Orient ใน After Effects">
                    <input type="checkbox" checked={!!selected.orient} onChange={(e) => change({ orient: e.target.checked })} />
                    หันตามเส้นทาง
                  </label>
                </div>
                <div className="field">
                  <span>Easing</span>
                  <Select
                    name="Easing"
                    values={easing}
                    value={selected.ease ?? "Ease In Out"}
                    change={(ease) => change({ ease: ease as Motion["ease"] })}
                  />
                </div>
              </>
            );
          })()}
          {!lib && selected.kind !== "None" && selected.kind !== "Path" && (
            <>
              <Field
                {...{ name, unit, min, max }}
                value={selected.amount ?? amountOf(selected.kind)[4]}
                change={(amount) => change({ amount })}
              />
              {["Slide", "Rise", "Light Sweep", "Wipe"].includes(selected.kind) && (
                <Field
                  name="Angle"
                  unit="°"
                  value={selected.angle ?? (selected.kind === "Light Sweep" ? 20 : selected.kind === "Wipe" ? 0 : 90)}
                  min={0}
                  max={360}
                  change={(angle) => change({ angle })}
                />
              )}
              {selected.period !== undefined && (
                <Field
                  name="Cycle"
                  unit="s"
                  value={selected.period}
                  min={0.1}
                  max={Math.max(4, selected.period)}
                  step={0.1}
                  change={(period) => change({ period })}
                />
              )}
              <div className="field">
                <span>Easing</span>
                <Select
                  name="Easing"
                  values={easing}
                  value={selected.ease ?? (selected.phase === "In" ? "Ease Out" : selected.phase === "Out" ? "Ease In" : "Ease In Out")}
                  change={(ease) => change({ ease: ease as Motion["ease"] })}
                />
              </div>
            </>
          )}
        </div>
      )}
      <MotionPicker phase={phase} value={value} pick={pick} />
    </section>
  );
}
