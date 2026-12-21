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
  Video,
  ShieldCheck,
  Wind,
  Scaling,
  Crosshair,
  Folder,
  FolderOpen,
  ChevronRight,
  ChevronDown,
  Group as GroupIcon,
  Ungroup as UngroupIcon,
} from "lucide-react";
import {
  base,
  dimensions,
  markers,
  round,
  clamp,
  cameraClip,
  cameraMoves,
  cameraNotes,
  preset,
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
import { TransformBox } from "./transformBox.tsx";
import { PathEditor } from "./pathEditor.tsx";
import { group as makeGroup, membersOf, moveInto, moveTo, rename, runs, ungroup } from "./groups.ts";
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
  const [closed, setClosed] = useState<string[]>([]);
  const [naming, setNaming] = useState<string | null>(null);
  function drop(target: Layer, after: boolean, dragged: string) {
    // Dragging a selected row moves the whole selection, keeping its order;
    // landing between members of a group puts the layers into it.
    const moving = s.ids.includes(dragged) ? s.ids : [dragged];
    s.change({ ...s.p, layers: moveTo(layers, moving, target.id, after) });
  }
  const groupNow = () => {
    const next = makeGroup(layers, s.ids);
    s.change({ ...s.p, layers: next });
  };
  const anyGrouped = layers.some((l) => s.ids.includes(l.id) && l.group);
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
          <Icon name="Group selected layers (⌘G)" onClick={groupNow}>
            <GroupIcon />
          </Icon>
          <Icon name="Delete selected layers" onClick={() => remove(s.ids)}>
            <Trash2 />
          </Icon>
        </div>
      )}
      {!many && anyGrouped && (
        <div className="multi">
          <span>อยู่ในกลุ่ม {layers.find((l) => l.id === s.id)?.group}</span>
          <Icon name="Ungroup (⇧⌘G)" onClick={() => s.change({ ...s.p, layers: ungroup(layers, s.ids) })}>
            <UngroupIcon />
          </Icon>
        </div>
      )}
      <div className="layerRows">
        {runs(layers).map(({ l, head, inGroup }) => [
          head && l.group ? (
            <div
              key={"g:" + l.group + l.id}
              className={
                "groupRow " +
                (membersOf(layers, l.group).every((x) => s.ids.includes(x)) ? "selected " : "") +
                (over?.id === "g:" + l.group ? "overInto" : "")
              }
              draggable
              onDragStart={(e) => {
                const ids = membersOf(layers, l.group!);
                s.pick(ids, ids[0]);
                e.dataTransfer.setData("layer-id", ids[0]);
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragOver={(e) => {
                if (!e.dataTransfer.types.includes("layer-id")) return;
                e.preventDefault();
                if (over?.id !== "g:" + l.group) setOver({ id: "g:" + l.group, after: false });
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null);
              }}
              onDrop={(e) => {
                const dragged = e.dataTransfer.getData("layer-id");
                setOver(null);
                if (!dragged) return;
                const moving = s.ids.includes(dragged) ? s.ids : [dragged];
                if (moving.every((x) => layers.find((y) => y.id === x)?.group === l.group)) return;
                s.change({ ...s.p, layers: moveInto(layers, moving, l.group!) });
              }}
            >
              <Icon
                name={closed.includes(l.group) ? "Expand group" : "Collapse group"}
                className="fold"
                onClick={() =>
                  setClosed(closed.includes(l.group!) ? closed.filter((g) => g !== l.group) : [...closed, l.group!])
                }
              >
                {closed.includes(l.group) ? <ChevronRight /> : <ChevronDown />}
              </Icon>
              {naming === l.group ? (
                <input
                  className="groupName"
                  autoFocus
                  defaultValue={l.group}
                  aria-label="Group name"
                  onBlur={(e) => {
                    s.change({ ...s.p, layers: rename(layers, l.group!, e.target.value) });
                    setNaming(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                    if (e.key === "Escape") setNaming(null);
                  }}
                />
              ) : (
                <button
                  className="label"
                  title={l.group + "\nคลิก: เลือกทั้งกลุ่ม · ดับเบิลคลิก: เปลี่ยนชื่อ · ลาก: ย้ายทั้งกลุ่ม · ลากเลเยอร์มาวาง: ใส่เข้ากลุ่ม"}
                  onClick={() => {
                    const ids = membersOf(layers, l.group!);
                    s.pick(ids, ids.includes(s.id) ? s.id : ids[0]);
                  }}
                  onDoubleClick={() => setNaming(l.group!)}
                >
                  {closed.includes(l.group) ? <Folder /> : <FolderOpen />}
                  <span className="truncate">{l.group}</span>
                  <em>{membersOf(layers, l.group).length}</em>
                </button>
              )}
              <Icon name="Ungroup" className="del" onClick={() => s.change({ ...s.p, layers: ungroup(layers, [l.id]) })}>
                <UngroupIcon />
              </Icon>
              <Icon
                name={layers.filter((x) => x.group === l.group).every((x) => x.hidden) ? "Show group" : "Hide group"}
                onClick={() => {
                  const hide = !layers.filter((x) => x.group === l.group).every((x) => x.hidden);
                  s.change({ ...s.p, layers: layers.map((x) => (x.group === l.group ? { ...x, hidden: hide } : x)) });
                }}
              >
                {layers.filter((x) => x.group === l.group).every((x) => x.hidden) ? <EyeOff /> : <Eye />}
              </Icon>
            </div>
          ) : null,
          inGroup && closed.includes(l.group!) ? null : (
          <div
            className={
              (inGroup ? "inGroup " : "") +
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
          ),
        ])}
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
  const [guides, setGuides] = useState<{ box: boolean; pivot: boolean }>(() => {
    try {
      return { box: true, pivot: false, ...JSON.parse(localStorage.getItem("motionkit.guides") ?? "{}") };
    } catch {
      return { box: true, pivot: false };
    }
  });
  const toggleGuide = (k: "box" | "pivot") => {
    const next = { ...guides, [k]: !guides[k] };
    setGuides(next);
    localStorage.setItem("motionkit.guides", JSON.stringify(next));
  };
  const chosen = s.p.layers.find((l) => l.id === s.id);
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
    // A click picks the whole group (⌘/Ctrl-click: just this layer); dragging
    // moves every picked layer together.
    const ids =
      e.metaKey || e.ctrlKey
        ? [l.id]
        : s.ids.includes(l.id) && s.ids.length > 1
          ? s.ids
          : l.group
            ? membersOf(s.p.layers, l.group)
            : [l.id];
    if (ids.length > 1) s.pick(ids, l.id);
    else s.select(l.id);
    const start = s.p.layers
      .filter((v) => ids.includes(v.id))
      .map((v) => ({ id: v.id, x: base(v, "x", local), y: base(v, "y", local) }));
    drag(e, (x, y) => {
      for (const v of start) s.update({ x: round(v.x + x * k), y: round(v.y + y * k) }, v.id);
    });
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
          title="Safe: แสดงเส้นพื้นที่ปลอดภัย 5% จากขอบจอ วางข้อความไว้ในเส้นนี้เพื่อไม่ให้ถูกตัด"
          onClick={() => setSafe(!safe)}
        >
          <ShieldCheck />
          <span>Safe</span>
        </button>
        <button
          className="safeBtn"
          aria-pressed={s.p.motionBlur !== false}
          title="Blur: เบลอตามทิศทางตอนชิ้นงานเคลื่อนที่เร็ว ให้ดูลื่นเหมือนถ่ายจริง (ใช้ทั้งพรีวิวและไฟล์ส่งออก)"
          onClick={() => s.change({ ...s.p, motionBlur: s.p.motionBlur === false })}
        >
          <Wind />
          <span>Blur</span>
        </button>
        <button
          className="safeBtn"
          aria-pressed={guides.box}
          title="Box: แสดงกรอบรอบเลเยอร์ที่เลือก ลากมุมเพื่อย่อ/ขยาย ลากจุดกลางขอบเพื่อเอียง ลากปุ่มกลมเพื่อหมุน"
          onClick={() => toggleGuide("box")}
        >
          <Scaling />
          <span>Box</span>
        </button>
        <button
          className="safeBtn"
          aria-pressed={guides.pivot}
          title="Pivot: แสดงแกนหมุน (จุดสีส้ม) ลากไปวางตรงที่อยากให้ภาพหมุนหรือย่อขยายรอบจุดนั้น ภาพไม่ขยับ"
          onClick={() => toggleGuide("pivot")}
        >
          <Crosshair />
          <span>Pivot</span>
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
          {chosen && !scenes && (guides.box || guides.pivot) && (
            <TransformBox
              p={s.p}
              assets={s.assets}
              l={chosen}
              time={local}
              box={guides.box}
              pivot={guides.pivot}
              update={(patch) => s.update(patch, chosen.id)}
            />
          )}
          {chosen && !scenes && (() => {
            const c = chosen.clips?.find((c) => c.id === s.clip && c.kind === "Path");
            return c ? <PathEditor p={s.p} l={chosen} clip={c} time={local} update={(patch) => s.update(patch, chosen.id)} /> : null;
          })()}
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
/** The scene camera: Push In / Pan / Drift … with parallax by layer depth. */
function CameraLane({ s, time }: { s: Studio } & Player) {
  const d = s.p.duration,
    cam = s.p.camera ?? [];
  const lane: Layer = {
    id: "camera",
    name: "Camera",
    asset: "",
    x: 0,
    y: 0,
    scale: 100,
    rotation: 0,
    opacity: 100,
    start: 0,
    end: d,
    hidden: false,
    color: 0,
    clips: cam,
    motion: { In: preset("In", "None"), Loop: preset("Loop", "None"), Out: preset("Out", "None") },
  };
  const studio: Studio = {
    ...s,
    update: (patch) => patch.clips && s.change({ ...s.p, camera: patch.clips }),
    pickClip: (_, clip) => s.pickClip(s.id, clip),
  };
  return (
    <div className="lane camera" style={{ ["--rows" as string]: clipRows(lane) }}>
      <div className="label camLabel">
        <Video size={15} />
        <span className="truncate">Camera</span>
        <select
          aria-label="Add camera move"
          title="เพิ่มการเคลื่อนกล้องทั้งฉากที่หัวอ่าน ชั้นหน้าขยับมากกว่าชั้นหลัง (Parallax)"
          value=""
          onChange={(e) => {
            const kind = e.target.value;
            if (!kind) return;
            const length = kind === "Cam Shake" ? 0.6 : Math.min(d, Math.max(1.5, d * 0.6));
            const start = clamp(kind === "Cam Shake" ? time : Math.min(time, d - length), 0, Math.max(0, d - length));
            const c = cameraClip(kind, start, Math.min(length, d));
            s.change({ ...s.p, camera: [...cam, c] });
            s.pickClip(s.id, c.id);
          }}
        >
          <option value="">+ กล้อง</option>
          {cameraMoves.map((k) => (
            <option key={k} value={k} title={cameraNotes[k]}>
              {k.slice(4)}
            </option>
          ))}
        </select>
      </div>
      <div className="track">
        <div className="clip camBar" style={{ left: 0, width: "100%" }}>
          <ClipLane l={lane} s={studio} />
        </div>
      </div>
    </div>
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
          {["Master", "Scene"].map((mode) => (
            <button
              key={mode}
              aria-label={mode + " Timeline"}
              aria-pressed={master === (mode === "Master")}
              onClick={() => {
                if (master !== (mode === "Master")) m.toggle();
              }}
            >
              {mode === "Scene" && <Layers />}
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
            <CameraLane s={s} time={time} seek={seek} />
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
