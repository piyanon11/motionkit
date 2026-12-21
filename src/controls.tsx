import {
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
  type PointerEvent,
} from "react";
import { ChevronDown, RotateCcw, Trash2, Copy, Scissors } from "lucide-react";
import {
  amountOf,
  clamp,
  easing,
  matrixOf,
  preset,
  round,
  type Layer,
  type Motion,
  type Phase,
} from "./model.ts";
export function Icon({
  name,
  children,
  className = "",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { name: string }) {
  return (
    <button
      aria-label={name}
      title={name}
      className={"icon " + className}
      {...rest}
    >
      {children}
    </button>
  );
}
export function Select({
  name,
  value,
  values,
  change,
  children,
}: {
  name: string;
  value: string;
  values: readonly string[];
  change: (s: string) => void;
  children?: ReactNode;
}) {
  return (
    <label className="select">
      {children}
      {value}
      <ChevronDown size={15} />
      <select
        aria-label={name}
        value={value}
        onChange={(e) => change(e.target.value)}
      >
        {values.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
    </label>
  );
}
export function drag(
  e: PointerEvent,
  move: (dx: number, dy: number) => void,
  end?: () => void,
) {
  e.preventDefault();
  const target = e.currentTarget as HTMLElement;
  target.setPointerCapture(e.pointerId);
  target.onpointermove = (ev) =>
    move(ev.clientX - e.clientX, ev.clientY - e.clientY);
  target.onlostpointercapture = () => {
    target.onpointermove = null;
    target.onlostpointercapture = null;
    end?.();
  };
}
export function Slider({
  name,
  value,
  min,
  max,
  step = 1,
  change,
}: {
  name: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  change: (v: number) => void;
}) {
  return (
    <input
      aria-label={name}
      type="range"
      min={min}
      max={max}
      value={value}
      step={step}
      style={{
        background:
          "linear-gradient(to right,var(--mint) " +
          clamp(((value - min) / (max - min)) * 100, 0, 100) +
          "%,#51565b 0)",
      }}
      onChange={(e) => change(+e.target.value)}
    />
  );
}
export function Field({
  name,
  value,
  min,
  max,
  step = 1,
  unit = "",
  change,
}: {
  name: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  change: (v: number) => void;
}) {
  const [draft, setDraft] = useState<string>();
  return (
    <div className="field">
      <span>{name}</span>
      <Slider {...{ name, value, min, max, step, change }} />
      <label className="number">
        <input
          type="text"
          inputMode="decimal"
          aria-label={name + " value"}
          value={draft ?? value.toFixed(step < 1 ? 1 : 0)}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          onBlur={() => {
            if (draft?.trim() && Number.isFinite(+draft))
              change(round(clamp(+draft, min, max)));
            setDraft(undefined);
          }}
        />
        {unit}
      </label>
    </div>
  );
}
import { Typography, LayerStyles } from "./layerTools.tsx";
import { MotionTab } from "./motionTab.tsx";
import { byName } from "./library.ts";
import { KeyActions, KeyEase, KeyField, LayerSource, MaskTools } from "./keyTools.tsx";
type Edit = {
  /** How many layers are selected; motion edits apply to all of them. */
  count?: number;
  shots?: () => void;
  l?: Layer;
  time: number;
  seek: (t: number) => void;
  fit: () => void;
  update: (patch: Partial<Layer>) => void;
  remove: () => void;
  duplicate: () => void;
  preview: (phase: Phase, duration: number, from?: number) => void;
  clip?: string;
  setClip?: (id: string) => void;
  /** Apply a change to every selected layer. */
  each?: (fn: (l: Layer) => Partial<Layer>) => void;
};
export function Inspector({
  count = 1,
  clip,
  setClip,
  each,
  shots,
  l,
  time,
  seek,
  fit,
  update,
  remove,
  duplicate,
  preview,
}: Edit) {
  const [tab, setTab] = useState(l?.text ? "Text" : "Motion"),
    [phase, setPhase] = useState<Phase>("Loop");
  const m = l?.motion[phase];
  function edit(patch: Partial<Motion>) {
    if (l && m)
      update({ motion: { ...l.motion, [phase]: { ...m, ...patch } } });
  }
  const [name, unit, min, max] = amountOf(m?.kind ?? "None");
  const fromLibrary = !!byName(m?.kind ?? "");
  return (
    <aside
      className="inspector"
      onClick={(e) => {
        if ((e.target as Element).closest(".tabs button"))
          e.currentTarget.scrollTop = 0;
      }}
    >
      <div className="tabs">
        {[...(l?.text ? ["Text"] : []), "Motion", "Transform", "Style"].map(
          (s) => (
            <button
              key={s}
              className={tab === s ? "active" : ""}
              onClick={() => setTab(s)}
            >
              {s}
            </button>
          ),
        )}
      </div>
      {!l || !m ? (
        <div className="hint">Select a layer to edit</div>
      ) : tab === "Text" && l.text ? (
        <Typography
          fit={fit}
          l={l}
          update={update}
          play={(d) => preview("In", d)}
        />
      ) : tab === "Style" ? (
        <LayerStyles l={l} update={update} />
      ) : tab === "Transform" ? (
        <section key={l.id}>
          <input
            className="rename"
            aria-label="Layer name"
            value={l.name}
            onChange={(e) => update({ name: e.target.value })}
          />
          {(
            [
              ["x", "X", "px", -3000, 3000, 1],
              ["y", "Y", "px", -3000, 3000, 1],
              ["scale", "Scale", "%", 0.1, 500, 0.1],
              ["rotation", "Rotation", "°", -360, 360, 1],
              ["opacity", "Opacity", "%", 0, 100, 1],
            ] as const
          ).map(([prop, name, unit, min, max, step]) => (
            <KeyField
              key={prop}
              {...{ l, time, update, seek, prop, name, unit, min, max, step }}
            />
          ))}
          <Field name="Skew X" unit="°" min={-70} max={70} value={l.skewX ?? 0} change={(v) => update({ skewX: v })} />
          <Field name="Skew Y" unit="°" min={-70} max={70} value={l.skewY ?? 0} change={(v) => update({ skewY: v })} />
          <Field
            name="Depth"
            unit="%"
            min={0}
            max={150}
            value={Math.round((l.depth ?? -1) * 100) < 0 ? 100 : Math.round((l.depth ?? 1) * 100)}
            change={(v) => update({ depth: v / 100 })}
          />
          {(l.anchor || l.skewX || l.skewY) && (
            <div className="row actions">
              <button
                title="ย้ายแกนหมุนกลับกลางภาพ และล้างการเอียง (ภาพไม่ขยับตำแหน่ง)"
                onClick={() => {
                  // Keep the picture's centre where it is on screen.
                  const [, , , , e, f] = matrixOf({ x: l.x, y: l.y, scale: l.scale, rotation: l.rotation, opacity: 100 }, l);
                  update({ anchor: undefined, skewX: undefined, skewY: undefined, x: round(e), y: round(f) });
                }}
              >
                Reset pivot / skew
              </button>
            </div>
          )}
          <KeyEase {...{ l, time, update, seek }} />
          <KeyActions l={l} update={update} />
          <MaskTools l={l} update={update} />
          <LayerSource l={l} update={update} />
          {shots && (
            <div className="row actions">
              <button
                onClick={shots}
                title="หาจุดตัดต่อในวิดีโอ แล้วแยกเป็นเลเยอร์ละช็อต (เหมือน Scene Edit Detection ใน AE)"
              >
                <Scissors />
                แยกช็อตวิดีโอ
              </button>
            </div>
          )}
          <div className="row actions">
            <button onClick={duplicate}>
              <Copy />
              Duplicate
            </button>
            <button onClick={remove}>
              <Trash2 />
              Delete
            </button>
          </div>
        </section>
      ) : (
        <MotionTab
          {...{ l, phase, setPhase, count, clip, setClip, each, update, preview, time, seek }}
        />
      )}
    </aside>
  );
}
