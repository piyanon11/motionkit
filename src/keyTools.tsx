import { useRef } from "react";
import { ChevronLeft, ChevronRight, Diamond, Wand2, Eraser, Type } from "lucide-react";
import { Field, Select, drag } from "./controls.tsx";
import {
  animated,
  bake,
  base,
  blendModes,
  round,
  type Blend,
  type Layer,
  type Mask,
} from "./model.ts";
import { caption, fonts } from "./story.ts";
import {
  curveName,
  curves,
  dropKey,
  easeAt,
  keyTimes,
  keyed,
  near,
  setKey,
  type Bezier,
  type Curve,
  type Prop,
} from "./keys.ts";

type Props = {
  l: Layer;
  time: number;
  update: (patch: Partial<Layer>) => void;
  seek: (t: number) => void;
};

/** A transform field with an AE-style stopwatch: once keyed, edits make keys. */
export function KeyField({
  l,
  time,
  update,
  seek,
  prop,
  name,
  unit,
  min,
  max,
  step = 1,
}: Props & {
  prop: Prop;
  name: string;
  unit: string;
  min: number;
  max: number;
  step?: number;
}) {
  const t = time - l.start,
    list = l.keys?.[prop] ?? [],
    on = list.length > 0,
    here = list.some((k) => near(k.t, t)),
    value = base(l, prop, time);
  const prev = [...list].reverse().find((k) => k.t < t - 1 / 120),
    next = list.find((k) => k.t > t + 1 / 120);
  return (
    <div className={"keyField" + (on ? " on" : "")}>
      <Field
        name={name}
        unit={unit}
        min={min}
        max={Math.max(max, value)}
        step={step}
        value={round(value)}
        change={(v) =>
          update(on ? { keys: setKey(l.keys, prop, t, v) } : { [prop]: v })
        }
      />
      <div className="keyNav">
        <button
          aria-label={"Previous " + name + " keyframe"}
          disabled={!prev}
          onClick={() => prev && seek(l.start + prev.t)}
        >
          <ChevronLeft />
        </button>
        <button
          className={"diamond" + (here ? " here" : "")}
          aria-label={(here ? "Remove " : "Add ") + name + " keyframe"}
          title={
            on
              ? here
                ? "ลบคีย์ที่ตำแหน่งนี้"
                : "เพิ่มคีย์ที่หัวอ่าน"
              : "เริ่มทำ Keyframe ให้ " + name
          }
          onClick={() =>
            update({
              keys: here
                ? dropKey(l.keys, prop, t)
                : setKey(l.keys, prop, t, value),
            })
          }
        >
          <Diamond />
        </button>
        <button
          aria-label={"Next " + name + " keyframe"}
          disabled={!next}
          onClick={() => next && seek(l.start + next.t)}
        >
          <ChevronRight />
        </button>
      </div>
    </div>
  );
}

/** Curve editor for the keys under the playhead (the segment that leaves them). */
export function KeyEase({ l, time, update }: Props) {
  const t = time - l.start;
  const at = Object.values(l.keys ?? {})
    .flat()
    .find((k) => near(k.t, t));
  const times = keyTimes(l.keys);
  const last = times.length > 0 && near(times[times.length - 1], t);
  if (!at || last) return null;
  const set = (ease: Curve) => update({ keys: easeAt(l.keys, t, ease) });
  return (
    <div className="keyEase">
      <div className="field">
        <span>Easing</span>
        <Select
          name="Keyframe easing"
          value={curveName(at.ease)}
          values={[...Object.keys(curves), ...(curveName(at.ease) === "Custom" ? ["Custom"] : [])]}
          change={(n) => n !== "Custom" && set(curves[n])}
        />
      </div>
      {at.ease !== "hold" && <CurveEditor curve={at.ease} change={set} />}
      <p className="note">
        เส้นโค้งของช่วงจากคีย์นี้ไปคีย์ถัดไป ส่งออกไป After Effects เป็น Speed/Influence แบบตรงตัว
      </p>
    </div>
  );
}

function CurveEditor({
  curve,
  change,
}: {
  curve: Bezier;
  change: (c: Bezier) => void;
}) {
  const box = useRef<SVGSVGElement>(null);
  const [x1, y1, x2, y2] = curve;
  // Values from -0.5 to 1.5 fit, so overshoot and anticipation stay visible.
  const S = 160,
    px = (x: number) => 20 + x * (S - 40),
    py = (y: number) => S - 50 - y * (S - 100);
  function grab(e: React.PointerEvent, which: 1 | 2) {
    const r = box.current!.getBoundingClientRect(),
      k = S / r.width;
    const start = which === 1 ? [x1, y1] : [x2, y2];
    drag(e, (dx, dy) => {
      const x = Math.min(1, Math.max(0, start[0] + (dx * k) / (S - 40))),
        y = Math.min(2, Math.max(-1, start[1] - (dy * k) / (S - 100)));
      const r3 = (v: number) => Math.round(v * 1000) / 1000;
      change(
        which === 1
          ? [r3(x), r3(y), x2, y2]
          : [x1, y1, r3(x), r3(y)],
      );
    });
  }
  const path = `M${px(0)} ${py(0)} C${px(x1)} ${py(y1)} ${px(x2)} ${py(y2)} ${px(1)} ${py(1)}`;
  return (
    <svg ref={box} className="curve" viewBox={`0 0 ${S} ${S}`}>
      <rect x={px(0)} y={py(1)} width={px(1) - px(0)} height={py(0) - py(1)} />
      <line x1={px(0)} y1={py(0)} x2={px(x1)} y2={py(y1)} />
      <line x1={px(1)} y1={py(1)} x2={px(x2)} y2={py(y2)} />
      <path d={path} />
      <circle cx={px(x1)} cy={py(y1)} r={6} onPointerDown={(e) => grab(e, 1)} />
      <circle cx={px(x2)} cy={py(y2)} r={6} onPointerDown={(e) => grab(e, 2)} />
    </svg>
  );
}

export function KeyActions({ l, update }: Pick<Props, "l" | "update">) {
  const has = keyTimes(l.keys).length > 0;
  return (
    <div className="row actions">
      <button
        disabled={!animated(l)}
        title="แปลง In/Loop/Out เป็น Keyframe ที่แก้ทีละจุดได้ และส่งออกไป After Effects แบบเดียวกัน"
        onClick={() => update(bake(l))}
      >
        <Wand2 />
        Motion → Keyframes
      </button>
      <button disabled={!has} onClick={() => update({ keys: undefined })}>
        <Eraser />
        Clear keys
      </button>
    </div>
  );
}

const plain: Mask = {
  shape: "Rectangle",
  x: 0,
  y: 0,
  w: 1,
  h: 1,
  feather: 0,
  invert: false,
};
export function MaskTools({ l, update }: Pick<Props, "l" | "update">) {
  const m = l.mask;
  const edit = (patch: Partial<Mask>) => update({ mask: { ...(m ?? plain), ...patch } });
  return (
    <div className="maskTools">
      <div className="field">
        <span>Mask</span>
        <Select
          name="Mask shape"
          value={m?.shape ?? "None"}
          values={["None", "Rectangle", "Ellipse"]}
          change={(s) =>
            update({
              mask:
                s === "None"
                  ? undefined
                  : { ...(m ?? { ...plain, x: 0.1, y: 0.1, w: 0.8, h: 0.8, feather: 20 }), shape: s as Mask["shape"] },
            })
          }
        />
      </div>
      {m && (
        <>
          {(
            [
              ["Left", "x"],
              ["Top", "y"],
              ["Width", "w"],
              ["Height", "h"],
            ] as const
          ).map(([name, key]) => (
            <Field
              key={key}
              name={name}
              unit="%"
              min={key === "w" || key === "h" ? 1 : -50}
              max={key === "w" || key === "h" ? 200 : 100}
              value={round(m[key] * 100)}
              change={(v) => edit({ [key]: v / 100 })}
            />
          ))}
          <Field
            name="Feather"
            unit="px"
            min={0}
            max={400}
            value={m.feather}
            change={(feather) => edit({ feather })}
          />
          <label className="check">
            <input
              type="checkbox"
              checked={m.invert}
              onChange={(e) => edit({ invert: e.target.checked })}
            />
            Inverted
          </label>
        </>
      )}
    </div>
  );
}
const fontFor = (name: string): (typeof fonts)[number] =>
  fonts.find((f) => name.replace(/\s/g, "").toLowerCase().includes(f.replace(/\s/g, "").toLowerCase())) ??
  "Noto Sans Thai";
/** Blend mode, and turning a Photoshop type layer into editable text. */
export function LayerSource({ l, update }: Pick<Props, "l" | "update">) {
  const o = l.origin;
  return (
    <div className="maskTools">
      <div className="field">
        <span>Blend</span>
        <Select
          name="Blend mode"
          value={l.blend ?? "normal"}
          values={blendModes}
          change={(b) => update({ blend: b === "normal" ? undefined : (b as Blend) })}
        />
      </div>
      {o && !l.text && (
        <>
          <button
            className="wide"
            onClick={() =>
              update({
                text: {
                  ...caption(o.text.replace(/\r/g, "\n")),
                  font: fontFor(o.font),
                  bold: /bold|black|heavy|semibold|extra/i.test(o.font),
                  size: Math.round(o.size),
                  color: o.color,
                  align: o.align,
                },
              })
            }
          >
            <Type />
            แก้ข้อความ ({o.font || "Photoshop"})
          </button>
          <p className="note">
            ตอนนี้เป็นพิกเซลตรงตาม Photoshop กดแล้วจะกลายเป็นข้อความที่พิมพ์แก้ได้
            โดยใช้ฟอนต์ใกล้เคียงที่มีในแอป ส่วน AE kit จะได้เลเยอร์ข้อความด้วยฟอนต์เดิม
          </p>
        </>
      )}
    </div>
  );
}
export const hasKeys = (l: Layer, p: Prop) => keyed(l.keys, p);
