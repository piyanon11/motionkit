import { PanelsTopLeft } from "lucide-react";
import { useLayoutEffect, useState, useRef, type PointerEvent } from "react";
import {
  Type,
  Plus,
  Minus,
  Monitor,
  Smartphone,
  Maximize,
  Minimize,
  SkipBack,
  SkipForward,
  Play,
  Pause,
  Repeat,
  GripVertical,
  Eye,
  EyeOff,
  Upload,
  Layers,
  Clock,
  Trash2,
} from "lucide-react";
import {
  base,
  dimensions,
  markers,
  round,
  clamp,
  type Project,
  type Layer,
  type Aspect,
} from "./model.ts";
import { Master, type MasterProps } from "./master.tsx";
import { ClipLane, MOTION_TYPE, clipRows, dropMotion } from "./clipLane.tsx";
import { keyTimes, near } from "./keys.ts";
import "./master.css";
import { useComposition } from "./media.ts";
import { hit, type Assets } from "./assets.ts";
import { Icon, Select, Slider, drag } from "./controls.tsx";
export type Studio = {
  p: Project;
  assets: Assets;
  id: string;
  /** Every selected layer, front-first; the primary `id` is one of them. */
  ids: string[];
  select: (id: string) => void;
  pick: (ids: string[], primary: string) => void;
  /** Selected motion clip id ("" for none) and how to select one. */
  clip: string;
  pickClip: (layer: string, clip: string) => void;
  update: (patch: Partial<Layer>, id?: string) => void;
  change: (p: Project) => void;
};
type Player = { time: number; seek: (time: number) => void };
function Label({ s, l }: { s: Studio; l: Layer }) {
  return (
    <>
      <GripVertical className="grip" />
      {l.text ? (
        <span className="textThumbnail">
          <Type />
        </span>
      ) : (
        <img alt="" draggable={false} src={s.assets[l.asset].thumb} />
      )}
      <span className="truncate">{l.name}</span>
      {Object.values(l.styles ?? {}).some((v) => v.enabled) && (
        <em aria-hidden="true" className="fxMark">
          fx
        </em>
      )}
    </>
  );
}
export function LayerList({
  s,
  add,
  addText,
  remove,
}: {
  s: Studio;
  add: () => void;
  addText: () => void;
  remove: (ids: string[]) => void;
}) {
  // Drop marker: the row and whether the drop goes below it.
  const [over, setOver] = useState<{ id: string; after: boolean } | null>(null);
  const layers = s.p.layers,
    many = s.ids.length > 1;
  function click(e: React.MouseEvent, l: Layer) {
    if (e.metaKey || e.ctrlKey) {
      const next = s.ids.includes(l.id) ? s.ids.filter((x) => x !== l.id) : [...s.ids, l.id];
      if (next.length) s.pick(next, next.includes(s.id) ? s.id : next[0]);
    } else if (e.shiftKey && s.id) {
      const a = layers.findIndex((x) => x.id === s.id),
        b = layers.indexOf(l);
      const range = layers.slice(Math.min(a, b), Math.max(a, b) + 1).map((x) => x.id);
      s.pick(range, s.id);
    } else s.select(l.id);
  }
  function drop(target: Layer, after: boolean, dragged: string) {
    // Dragging a selected row moves the whole selection, keeping its order.
    const moving = s.ids.includes(dragged) ? s.ids : [dragged];
    if (moving.includes(target.id)) return;
    const rest = layers.filter((x) => !moving.includes(x.id)),
      block = layers.filter((x) => moving.includes(x.id));
    const at = rest.indexOf(target) + (after ? 1 : 0);
    rest.splice(at, 0, ...block);
    s.change({ ...s.p, layers: rest });
  }
  const hiddenAll = many && layers.filter((l) => s.ids.includes(l.id)).every((l) => l.hidden);
  return (
    <aside className="layers">
      <div className="row">
        <h2>Layers</h2>
        <Icon name="Add layers" onClick={add}>
          <Plus />
        </Icon>
      </div>
      <button
        title="เพิ่มข้อความที่แก้ไขและใส่แอนิเมชันได้"
        className="addText"
        onClick={addText}
      >
        <Type />
        เพิ่มข้อความ
      </button>
      {many && (
        <div className="multi">
          <span>เลือก {s.ids.length} เลเยอร์</span>
          <Icon
            name={hiddenAll ? "Show selected layers" : "Hide selected layers"}
            onClick={() => s.update({ hidden: !hiddenAll })}
          >
            {hiddenAll ? <EyeOff /> : <Eye />}
          </Icon>
          <Icon name="Delete selected layers" onClick={() => remove(s.ids)}>
            <Trash2 />
          </Icon>
        </div>
      )}
      <div className="layerRows">
        {layers.map((l) => (
          <div
            className={
              "layer " +
              (s.ids.includes(l.id) ? "selected " : "") +
              (l.id === s.id && many ? "primary " : "") +
              (over?.id === l.id ? (over.after ? "overBelow" : "overAbove") : "")
            }
            key={l.id}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData("layer-id", l.id);
              e.dataTransfer.effectAllowed = "move";
            }}
            onDragOver={(e) => {
              if (!e.dataTransfer.types.includes("layer-id")) return;
              e.preventDefault();
              const r = e.currentTarget.getBoundingClientRect();
              const after = e.clientY > r.top + r.height / 2;
              if (over?.id !== l.id || over.after !== after) setOver({ id: l.id, after });
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null);
            }}
            onDragEnd={() => setOver(null)}
            onDrop={(e) => {
              const dragged = e.dataTransfer.getData("layer-id");
              const r = e.currentTarget.getBoundingClientRect();
              if (dragged) drop(l, e.clientY > r.top + r.height / 2, dragged);
              setOver(null);
            }}
          >
            <button
              className="label"
              title={l.name + "\nคลิก: เลือก · ⌘/Ctrl: เพิ่มทีละอัน · Shift: เลือกช่วง · ลากเพื่อเรียงลำดับ"}
              onClick={(e) => click(e, l)}
            >
              <Label s={s} l={l} />
            </button>
            <Icon
              name={"Delete " + l.name}
              className="del"
              onClick={() => remove(s.ids.includes(l.id) ? s.ids : [l.id])}
            >
              <Trash2 />
            </Icon>
            <Icon
              name={(l.hidden ? "Show " : "Hide ") + l.name}
              onClick={() =>
                s.ids.includes(l.id) && many
                  ? s.update({ hidden: !l.hidden })
                  : s.update({ hidden: !l.hidden }, l.id)
              }
            >
              {l.hidden ? <EyeOff /> : <Eye />}
            </Icon>
          </div>
        ))}
      </div>
      <button className="drop" onClick={add}>
        <Upload />
        วางภาพ วิดีโอ หรือเพลง
      </button>
    </aside>
  );
}
export function Stage({
  loopBack,
  mock,
  s,
  time,
  seek,
  playing,
  play,
  loop,
  toggleLoop,
  ratio,
  focus,
  setFocus,
  scenes,
  length,
  local,
}: {
  loopBack?: boolean;
  mock: () => void;
  scenes?: Project[];
  length: number;
  local: number;
  s: Studio;
  playing: boolean;
  play: () => void;
  loop: boolean;
  toggleLoop: () => void;
  ratio: (r: Aspect) => void;
  focus: boolean;
  setFocus: (v: boolean) => void;
} & Player) {
  const canvas = useRef<HTMLCanvasElement>(null),
    [zoom, setZoom] = useState(1);
  const [safe, setSafe] = useState(false);
  const [w, h] = dimensions(s.p.ratio);
  useComposition(canvas, scenes ?? [s.p], s.assets, time, loopBack);
  function move(e: PointerEvent<HTMLCanvasElement>) {
    const box = e.currentTarget.getBoundingClientRect(),
      k = w / box.width;
    const l = hit(
      s.p,
      s.assets,
      local,
      (e.clientX - box.x) * k,
      (e.clientY - box.y) * k,
    );
    if (!l) return;
    seek(time);
    s.select(l.id);
    const x0 = base(l, "x", local),
      y0 = base(l, "y", local);
    drag(e, (x, y) =>
      s.update({ x: round(x0 + x * k), y: round(y0 + y * k) }, l.id),
    );
  }
  return (
    <main>
      <div className="row toolbar">
        <Select
          name="Aspect ratio"
          value={s.p.ratio}
          values={[
            ...new Set(["16:9", "9:16", "1080x1080", "1920x640", s.p.ratio]),
          ]}
          change={(r) => {
            setZoom(1);
            ratio(r as Aspect);
          }}
        >
          {w > h ? <Monitor /> : <Smartphone />}
        </Select>
        <span className="dimensions">
          {w} × {h}
        </span>
        <button
          className="mockOpen"
          aria-label="Auto Mock up"
          title="Auto Mock up"
          onClick={mock}
        >
          <PanelsTopLeft size={16} />
          <span>Auto Mock up</span>
        </button>
        <button
          className="safeBtn"
          aria-pressed={safe}
          title="พื้นที่ปลอดภัย 5%"
          onClick={() => setSafe(!safe)}
        >
          Safe
        </button>
        <div className="zoom">
          <Icon
            name="Zoom out"
            onClick={() => setZoom(Math.max(0.5, zoom - 0.25))}
          >
            <Minus />
          </Icon>
          <button onClick={() => setZoom(1)}>
            {zoom === 1 ? "Fit" : zoom * 100 + "%"}
          </button>
          <Icon
            name="Zoom in"
            onClick={() => setZoom(Math.min(3, zoom + 0.25))}
          >
            <Plus />
          </Icon>
        </div>
        <Icon
          name={focus ? "Exit focus" : "Focus canvas"}
          onClick={() => setFocus(!focus)}
        >
          {focus ? <Minimize /> : <Maximize />}
        </Icon>
      </div>
      <div className="mat">
        <div
          className={safe ? "frame guide" : "frame"}
          style={{
            width:
              "min(" + 100 * zoom + "cqw, " + (100 * zoom * w) / h + "cqh)",
            aspectRatio: w + "/" + h,
          }}
        >
          <canvas
            ref={canvas}
            width={w}
            height={h}
            onPointerDown={move}
            aria-label="Composition preview"
          />
        </div>
      </div>
      <div className="transport">
        <span>
          <b>{time.toFixed(scenes ? 2 : 1)} s</b> /{" "}
          {length.toFixed(scenes ? 2 : 1)} s
        </span>
        <div>
          <Icon name="Go to start" onClick={() => seek(0)}>
            <SkipBack />
          </Icon>
          <Icon
            className="play"
            name={playing ? "Pause" : "Play"}
            onClick={play}
          >
            {playing ? <Pause /> : <Play />}
          </Icon>
          <Icon name="Go to end" onClick={() => seek(length)}>
            <SkipForward />
          </Icon>
        </div>
        <Icon name="Loop playback" aria-pressed={loop} onClick={toggleLoop}>
          <Repeat />
        </Icon>
      </div>
    </main>
  );
}
export function Timeline({
  s,
  time,
  seek,
  setDuration,
  children,
  master,
  m,
  inert,
}: {
  inert: boolean;
  master: boolean;
  m: MasterProps;
  children: React.ReactNode;
  s: Studio;
  setDuration: (v: number) => void;
} & Player) {
  const [zoom, setZoom] = useState(1),
    d = s.p.duration;
  const spacing = d > 15 ? 5 : d > 8 ? 2 : 1;
  const ticks = Array.from(
    { length: Math.floor(d / spacing) + 1 },
    (_, i) => i * spacing,
  );
  const percent = (v: number) => (v / d) * 100 + "%";
  function scrub(e: PointerEvent) {
    const r = e.currentTarget.getBoundingClientRect();
    const go = (dx: number) =>
      seek(round(clamp(((e.clientX + dx - r.x) * d) / r.width, 0, d)));
    go(0);
    drag(e, go);
  }
  function trim(e: PointerEvent, l: Layer, mode: string) {
    e.stopPropagation();
    s.select(l.id);
    seek(time);
    const width = e.currentTarget
      .closest(".track")!
      .getBoundingClientRect().width;
    drag(e, (x) => {
      const delta = (x * d) / width;
      if (mode === "start")
        s.update(
          { start: round(clamp(l.start + delta, 0, l.end - 0.1)) },
          l.id,
        );
      else if (mode === "end")
        s.update({ end: round(clamp(l.end + delta, l.start + 0.1, d)) }, l.id);
      else {
        const move = clamp(delta, -l.start, d - l.end);
        s.update(
          { start: round(l.start + move), end: round(l.end + move) },
          l.id,
        );
      }
    });
  }
  return (
    <footer
      className={master ? "globalTimeline" : "localTimeline"}
      inert={inert}
    >
      <div className="timelineBar">
        <div className="modes">
          {["Scene", "Master"].map((mode, i) => (
            <button
              key={mode}
              aria-label={mode + " Timeline"}
              aria-pressed={master === !!i}
              onClick={() => {
                if (master !== !!i) m.toggle();
              }}
            >
              {i === 0 && <Layers />}
              {mode}
              <span>Timeline</span>
            </button>
          ))}
        </div>
        <Select
          name="Scene duration"
          values={Array.from(new Set([1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30, d]))
            .sort((a, b) => a - b)
            .map((n) => n.toFixed(Number.isInteger(n * 10) ? 1 : 2) + " s")}
          value={d.toFixed(Number.isInteger(d * 10) ? 1 : 2) + " s"}
          change={(v) => setDuration(parseFloat(v))}
        >
          <Clock />
        </Select>
        {children}
        <div className="stretch" />
        <Icon
          name="Shorten timeline view"
          onClick={() => setZoom(Math.max(1, zoom - 0.5))}
        >
          <Minus />
        </Icon>
        <Slider
          name="Timeline zoom"
          min={1}
          max={4}
          step={0.1}
          value={zoom}
          change={setZoom}
        />
        <Icon
          name="Expand timeline view"
          onClick={() => setZoom(Math.min(4, zoom + 0.5))}
        >
          <Plus />
        </Icon>
      </div>
      {master ? (
        <Master m={m} assets={s.assets} zoom={zoom} />
      ) : (
        <div className="tracks">
          <div
            className="scrollWidth"
            style={{
              width: "calc(var(--left) + (100% - var(--left)) * " + zoom + ")",
            }}
          >
            <div className="axis" onPointerDown={scrub}>
              {ticks.map((t) => (
                <span key={t} style={{ left: percent(t) }}>
                  {t}s
                </span>
              ))}
            </div>
            {s.p.layers.map((l) => (
              <div
                key={l.id}
                className={"lane " + (s.id === l.id ? "current" : "")}
                style={{ ["--rows" as string]: clipRows(l) }}
              >
                <button className="label" onClick={() => s.select(l.id)}>
                  <Label s={s} l={l} />
                </button>
                <div
                  className="track"
                  onPointerDown={scrub}
                  onDragOver={(e) => {
                    if (e.dataTransfer.types.includes(MOTION_TYPE)) {
                      e.preventDefault();
                      e.currentTarget.classList.add("dropping");
                    }
                  }}
                  onDragLeave={(e) => e.currentTarget.classList.remove("dropping")}
                  onDrop={(e) => {
                    e.currentTarget.classList.remove("dropping");
                    if (dropMotion(e, l, s, e.currentTarget.querySelector(".clip")))
                      e.preventDefault();
                  }}
                >
                  <div
                    className={"clip c" + l.color}
                    style={{
                      left: percent(l.start),
                      width: percent(l.end - l.start),
                      opacity: l.hidden ? 0.35 : 1,
                    }}
                    title={l.name + " • " + l.start + " – " + l.end + " s"}
                    onPointerDown={(e) => trim(e, l, "move")}
                  >
                    <ClipLane l={l} s={s} />
                    {keyTimes(l.keys).map((k) => (
                      <i
                        key={k}
                        className="key"
                        style={{ left: (k / (l.end - l.start)) * 100 + "%" }}
                      />
                    ))}
                    <div
                      className="handle"
                      onPointerDown={(e) => trim(e, l, "start")}
                    />
                    <div
                      className="handle end"
                      onPointerDown={(e) => trim(e, l, "end")}
                    />
                  </div>
                </div>
              </div>
            ))}
            <div
              className="needle"
              style={{
                left:
                  "calc(var(--left) + (100% - var(--left) - var(--pad)) * " +
                  time / d +
                  ")",
              }}
            />
          </div>
        </div>
      )}
    </footer>
  );
}
