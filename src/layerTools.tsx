import { useState } from "react";
import {
  AlignLeft,
  AlignCenter,
  AlignRight,
  Bold,
  Italic,
  Play,
  RotateCcw,
  ChevronDown,
} from "lucide-react";
import { Icon, Field, Select } from "./controls.tsx";
import {
  defaults,
  fonts,
  textMotions,
  type Caption,
  type Styles,
} from "./story.ts";
import type { Layer } from "./model.ts";
type Props = { l: Layer; update: (v: Partial<Layer>) => void };
export function Swatch({
  value,
  change,
  label,
}: {
  value: string;
  change: (v: string) => void;
  label: string;
}) {
  return (
    <input
      type="color"
      className="swatch"
      value={value}
      aria-label={label}
      title={label}
      onChange={(e) => change(e.target.value)}
    />
  );
}
export function Typography({
  l,
  update,
  play,
  fit,
}: { fit: () => void; play: (duration: number) => void } & Props) {
  const t = l.text!;
  function change(patch: Partial<Caption>) {
    const name =
      l.name === l.text!.value.trim().slice(0, 36) ||
      l.name === "Flow text" ||
      l.name === "Play text" ||
      l.name === "ข้อความ"
        ? (patch.value?.trim().slice(0, 36) ?? l.name)
        : l.name;
    const text = { ...t, ...patch };
    text.tracking = Math.max(-Math.floor(text.size * 0.2), text.tracking);
    update({ text, name: name || "ข้อความ" });
  }
  return (
    <section className="typeTools">
      <textarea
        autoFocus={l.text?.value === "ข้อความของคุณ"}
        onFocus={(e) => {
          if (e.target.value === "ข้อความของคุณ") e.target.select();
        }}
        aria-label="Text content"
        placeholder="พิมพ์ข้อความ"
        maxLength={500}
        rows={2}
        value={t.value}
        onChange={(e) => change({ value: e.target.value })}
      />
      <div className="row">
        <Select
          name="Font"
          value={t.font}
          values={fonts}
          change={(v) => change({ font: v as Caption["font"] })}
        />
        <Swatch
          label="Text color"
          value={t.color}
          change={(color) => change({ color })}
        />
      </div>
      <div className="formats">
        <Icon
          name="Bold"
          aria-pressed={t.bold}
          onClick={() => change({ bold: !t.bold })}
        >
          <Bold />
        </Icon>
        <Icon
          name="Italic"
          aria-pressed={t.italic}
          onClick={() => change({ italic: !t.italic })}
        >
          <Italic />
        </Icon>
        <button
          className="fitText"
          title="จัดกึ่งกลางและย่อข้อความให้พอดีกรอบ"
          onClick={fit}
        >
          พอดีกรอบ
        </button>
        {(["left", "center", "right"] as const).map((align, i) => {
          const Glyph = [AlignLeft, AlignCenter, AlignRight][i];
          return (
            <Icon
              key={align}
              name={"Align " + align}
              aria-pressed={t.align === align}
              onClick={() => change({ align })}
            >
              <Glyph />
            </Icon>
          );
        })}
      </div>
      <Field
        name="Size"
        value={t.size}
        min={12}
        max={700}
        unit="px"
        change={(size) => change({ size })}
      />
      <Field
        name="Spacing"
        value={t.tracking}
        min={-Math.floor(t.size * 0.2)}
        max={60}
        unit="px"
        change={(tracking) => change({ tracking })}
      />
      <Field
        name="Leading"
        value={t.leading}
        min={0.8}
        max={3}
        step={0.1}
        change={(leading) => change({ leading })}
      />
      <div className="toolHeading row">
        <h3>Text motion</h3>
        <Icon
          name="Preview text motion"
          disabled={t.animation === "None"}
          onClick={() => play(t.speed)}
        >
          <Play />
        </Icon>
      </div>
      <div className="textOptions">
        {textMotions.map((animation, i) => (
          <button
            key={animation}
            aria-pressed={t.animation === animation}
            onClick={() => {
              change({ animation });
              if (i) play(t.speed);
            }}
          >
            <b aria-hidden="true" className={"letters letters" + i}>
              {["Ab", "A|", "Ab", "aB", "Ab", "Ab"][i]}
            </b>
            {animation}
          </button>
        ))}
      </div>
      {t.animation !== "None" && (
        <>
          <Field
            name="Duration"
            unit="s"
            value={t.speed}
            min={0.1}
            max={Math.max(0.1, l.end - l.start)}
            step={0.1}
            change={(speed) => change({ speed })}
          />
          {["Pop", "Rise", "Wave"].includes(t.animation) && (
            <Field
              name="Strength"
              value={t.depth}
              min={1}
              max={100}
              change={(depth) => change({ depth })}
            />
          )}
        </>
      )}
    </section>
  );
}
const names = {
  shadow: "Drop Shadow",
  stroke: "Stroke",
  glow: "Outer Glow",
  overlay: "Color Overlay",
  gradient: "Gradient Overlay",
};
export function LayerStyles({ l, update }: Props) {
  const keys = Object.keys(names) as (keyof Styles)[];
  const [open, setOpen] = useState<keyof Styles | undefined>(
    keys.find((k) => l.styles?.[k]?.enabled),
  );
  return (
    <section className="styles">
      <div className="row">
        <h3>Layer styles</h3>
        <Icon
          name="Reset styles"
          onClick={() => {
            update({ styles: {} });
            setOpen(undefined);
          }}
        >
          <RotateCcw />
        </Icon>
      </div>
      {keys.map((k) => {
        const fx = (l.styles?.[k] ??
          defaults[k]) as (typeof defaults)[keyof Styles];
        const edit = (
          patch: Partial<typeof defaults.shadow & typeof defaults.gradient>,
        ) => update({ styles: { ...l.styles, [k]: { ...fx, ...patch } } });
        const toggle = () => {
          edit({ enabled: !fx.enabled });
          setOpen(fx.enabled ? undefined : k);
        };
        return (
          <div className="effect" key={k}>
            <div className="row">
              <input
                aria-label={names[k]}
                type="checkbox"
                checked={fx.enabled}
                onChange={toggle}
              />
              <button
                aria-expanded={open === k}
                onClick={() =>
                  fx.enabled ? setOpen(open === k ? undefined : k) : toggle()
                }
              >
                {names[k]}
                <ChevronDown />
              </button>
              <Swatch
                value={fx.color}
                label={names[k] + " color"}
                change={(color) => {
                  edit({ color, enabled: true });
                  setOpen(k);
                }}
              />
            </div>
            {open === k && fx.enabled && (
              <div className="effectFields">
                {"second" in fx && (
                  <div className="row">
                    End color
                    <Swatch
                      label="End color"
                      value={fx.second}
                      change={(second) => edit({ second })}
                    />
                  </div>
                )}
                <Field
                  name="Opacity"
                  min={0}
                  max={100}
                  unit="%"
                  value={fx.opacity}
                  change={(opacity) => edit({ opacity })}
                />
                {"size" in fx && (
                  <Field
                    name={k === "stroke" ? "Width" : "Blur"}
                    min={1}
                    max={k === "stroke" ? 32 : 90}
                    unit="px"
                    value={fx.size}
                    change={(size) => edit({ size })}
                  />
                )}
                {"angle" in fx && (
                  <Field
                    name="Angle"
                    min={0}
                    max={360}
                    unit="°"
                    value={fx.angle}
                    change={(angle) => edit({ angle })}
                  />
                )}
                {"x" in fx && (
                  <>
                    <Field
                      name="Offset X"
                      min={-150}
                      max={150}
                      value={fx.x}
                      change={(x) => edit({ x })}
                    />
                    <Field
                      name="Offset Y"
                      min={-150}
                      max={150}
                      value={fx.y}
                      change={(y) => edit({ y })}
                    />
                  </>
                )}
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
