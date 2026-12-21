import { useState, useRef, useEffect, useMemo } from "react";
import { createRoot } from "react-dom/client";
import {
  Upload,
  Download,
  Undo2,
  Redo2,
  ChevronDown,
  FilePlus,
  PlayCircle,
  Save,
  Pencil,
  Sparkles,
} from "lucide-react";
import { applyPlan, briefOf, localDirector } from "./director.ts";
import { beats } from "./rhythm.ts";
import { beatGrid } from "./clipOps.ts";
import { group, ungroup } from "./groups.ts";
import type { MoveLook } from "./library.ts";
import "@fontsource-variable/inter/index.css";
import "./style.css";
import { demo, importArt, type Assets } from "./assets.ts";
import {
  dimensions,
  durationChange,
  empty,
  resized,
  type Project,
  type Layer,
  clipsOf,
} from "./model.ts";
import { LayerList, Stage, Timeline, type Studio } from "./workspace.tsx";
import { Inspector, Icon } from "./controls.tsx";
import { keyed, props, setKey } from "./keys.ts";
import { Dialog, Exporter } from "./dialogs.tsx";
import { save, load } from "./storage.ts";

import {
  schedule,
  locate,
  filmOf,
  textLayer,
  total,
  type Film,
} from "./story.ts";
import { loadFonts, fitText } from "./paint.ts";
import { Scenes, SceneSettings, TransitionDialog, Preview } from "./scenes.tsx";
import "./studio.css";
import { alignJoin } from "./story.ts";
import { audioFile, detectShots, musicAsset, useSound, unlock } from "./media.ts";
import { Setup, Mock } from "./ooh.tsx";
import { compose, prepare, type Smart } from "./auto.ts";
import { LayerReview } from "./LayerReview.tsx";
import { layersFromSplit, splittable, type Approved } from "./split.ts";
import { Layers3 } from "lucide-react";
type Session = { assets: Assets; project: Film };
async function sampleFilm() {
  const { project: p, assets } = await demo();
  const phones = {
    ...p.layers[0],
    id: crypto.randomUUID(),
    x: 965,
    y: 474,
    scale: p.layers[0].scale * 0.72,
    start: 0,
    rotation: -20,
    styles: {
      shadow: {
        enabled: true,
        color: "#7c281d",
        opacity: 45,
        size: 56,
        x: 20,
        y: 40,
      },
    },
  };
  phones.motion = {
    ...phones.motion,
    In: { ...phones.motion.In, kind: "None" },
    Loop: { ...phones.motion.Loop, kind: "Swing", amount: 8, duration: 3 },
  };
  const title = {
    ...p.layers[1],
    id: crypto.randomUUID(),
    name: "Play text",
    start: 0,
    y: 470,
    text: { ...p.layers[1].text!, value: "PLAY", color: "#ff6a23" },
    motion: {
      ...p.layers[1].motion,
      In: { ...p.layers[1].motion.In, kind: "None" as const },
    },
  };
  const line = textLayer(p, "เสียงที่เป็นคุณ");
  line.text = { ...line.text!, size: 88, color: "#3b221b", animation: "Rise" };
  line.styles = {};
  line.y = 951;
  line.start = 0.25;
  const scene = { ...p, background: "#fff1d6", layers: [line, phones, title] };
  return { assets, project: { ...filmOf(p), scenes: [p, scene] } };
}
type Modal =
  | "scene"
  | "transition"
  | "preview"
  | "export"
  | "mock"
  | "import"
  | "rename"
  | "director"
  | "new"
  | "demo"
  | "split"
  | "splitSetup"
  | "";
function Editor({ initial }: { initial: Session }) {
  const [film, set] = useState(initial.project),
    p = film.scenes[film.index],
    [join, pick] = useState(1),
    [id, select] = useState(p.layers[0]?.id || ""),
    [time, setTime] = useState(Math.min(1.5, p.duration / 2));
  const [master, setMaster] = useState(
    !!initial.project.music || !!initial.project.loopBack,
  );
  const songInput = useRef<HTMLInputElement>(null);
  const [playing, setPlaying] = useState(false),
    [loop, setLoop] = useState(true),
    [focus, setFocus] = useState(false);
  const [menu, setMenu] = useState(false),
    [modal, open] = useState<Modal>(""),
    [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(""),
    [toast, tell] = useState(""),
    [over, dragging] = useState(false);
  const [sequence, replay] = useState(0);
  const [split, setSplit] = useState<Approved>();
  const [panel, show] = useState("Motion");
  const input = useRef<HTMLInputElement>(null),
    assets = useRef(initial.assets);
  const undo = useRef<Film[]>([]),
    redo = useRef<Film[]>([]),
    current = useRef(film),
    action = useRef(true);
  const selected = p.layers.find((l) => l.id === id);
  // Multi-selection: `picked` holds every selected layer while the primary
  // (`id`) is one of them; any plain select() falls back to one layer.
  const [picked, setPicked] = useState<string[]>([]);
  /** The motion clip selected on the timeline (Delete removes it, Inspector edits it). */
  const [clipId, setClipId] = useState("");
  // Apply a per-layer change to every selected layer in one history step.
  function each(fn: (l: Layer) => Partial<Layer>) {
    const v = current.current.scenes[current.current.index];
    change({ ...v, layers: v.layers.map((l) => (ids.includes(l.id) ? { ...l, ...fn(l) } : l)) });
  }
  const ids = picked.includes(id)
    ? p.layers.filter((l) => picked.includes(l.id)).map((l) => l.id)
    : selected
      ? [id]
      : [];
  function change(scene: Project) {
    const f = current.current;
    commit({
      ...f,
      scenes: f.scenes.map((s, i) => (i === f.index ? scene : s)),
    });
  }
  function apply(f: Film) {
    if (f.scenes === film.scenes) {
      set(f);
      current.current = f;
    } else commit(f);
    const scene = f.scenes[f.index];
    select(scene.layers[0]?.id ?? "");
    seek(Math.min(1.5, scene.duration / 2));
    open("");
  }
  function commit(next: Film) {
    if (current.current === next) return;
    if (action.current) {
      undo.current.push(current.current);
      if (undo.current.length > 60) undo.current.shift();
    }
    redo.current = [];
    action.current = false;
    current.current = next;
    set(next);
  }
  const previewEnd = useRef<number | null>(null);
  function seek(t: number) {
    previewEnd.current = null;
    setPlaying(false);
    setTime(t);
  }
  const position = master
    ? Math.round((schedule(film.scenes)[film.index].start + time) * 1000) / 1000
    : time;
  useSound(
    film.music,
    assets.current,
    playing,
    schedule(film.scenes)[film.index].start + time,
  );
  const length = master ? total(film) : p.duration;
  function setPosition(t: number) {
    if (!master) {
      setTime(t);
      return;
    }
    const f = current.current;
    const { index, local } = locate(f.scenes, t);
    if (index !== f.index) {
      const next = { ...f, index };
      current.current = next;
      set(next);
      select(f.scenes[index].layers[0]?.id ?? "");
    }
    setTime(local);
  }
  function scrub(t: number) {
    previewEnd.current = null;
    setPlaying(false);
    setPosition(t);
  }
  function toggle() {
    seek(time);
    if (!master) {
      const point = locate(
        film.scenes,
        schedule(film.scenes)[film.index].start + time,
      );
      if (point.index !== film.index) {
        const f = { ...film, index: point.index };
        current.current = f;
        set(f);
        select(f.scenes[f.index].layers[0]?.id ?? "");
        setTime(point.local);
      }
    }
    setMaster(!master);
  }
  function play() {
    if (film.music) unlock();
    previewEnd.current = null;
    if (position >= length) setPosition(0);
    setPlaying((v) => !v);
  }
  function history(back: boolean) {
    const from = back ? undo : redo,
      to = back ? redo : undo;
    const next = from.current.pop();
    if (!next) return;
    to.current.push(film);
    current.current = next;
    set(next);
    const scene = next.scenes[next.index];
    seek(Math.min(time, scene.duration));
    const restored = scene.layers.find(
      (l) => !p.layers.some((item) => item.id === l.id),
    );
    if (restored) select(restored.id);
    else if (!scene.layers.some((l) => l.id === id))
      select(scene.layers[0]?.id || "");
  }
  function update(patch: Partial<Layer>, key = id) {
    const v = current.current.scenes[current.current.index];
    // Motion, blend and visibility edits apply to every selected layer.
    const shared =
      key === id &&
      ids.length > 1 &&
      Object.keys(patch).every((k) => ["motion", "blend", "hidden"].includes(k))
        ? { ...patch }
        : undefined;
    // A property with keyframes takes edits as a key at the playhead, as in AE.
    const target = v.layers.find((l) => l.id === key);
    if (target?.keys && !("keys" in patch)) {
      let keys = target.keys;
      patch = { ...patch };
      for (const prop of props)
        if (prop in patch && keyed(keys, prop)) {
          keys = setKey(keys, prop, time - target.start, patch[prop]!);
          delete patch[prop];
        }
      patch.keys = keys;
    }
    if (patch.text && selected && patch.text.value !== selected.text?.value) {
      const offset = Math.max(
        ...clipsOf(selected).filter((c) => c.phase === "In").map((c) => c.start + c.duration),
        patch.text.animation === "None" ? 0 : patch.text.speed,
      );
      if (time < selected.start + offset || time >= selected.end)
        seek(
          Math.min(selected.end - 0.04, selected.start + Math.max(0.1, offset)),
        );
    }
    change({
      ...v,
      layers: v.layers.map((l) =>
        l.id === key
          ? { ...l, ...patch }
          : shared && ids.includes(l.id)
            ? { ...l, ...shared }
            : l,
      ),
    });
  }
  // Scene-edit detection: one layer per shot, playing back exactly as before.
  async function splitShots() {
    const l = selected,
      movie = l && assets.current[l.asset]?.movie;
    if (!l || !movie) return;
    tell("กำลังหาจุดตัดช็อต…");
    const cutsAt = await detectShots(movie);
    const off = l.offset ?? 0,
      len = l.end - l.start;
    const bounds = [
      off,
      ...cutsAt.filter((t) => t > off + 0.2 && t < Math.min(movie.duration, off + len) - 0.2),
    ];
    if (bounds.length < 2) {
      tell("ไม่พบจุดตัดช็อตในช่วงนี้ของคลิป");
      return;
    }
    const parts = bounds.map((b, i) => ({
      ...l,
      id: crypto.randomUUID(),
      name: l.name + " · Shot " + (i + 1),
      offset: b,
      keys: undefined,
      start: Math.round((l.start + b - off) * 1000) / 1000,
      end:
        i + 1 < bounds.length
          ? Math.round((l.start + bounds[i + 1] - off) * 1000) / 1000
          : l.end,
    }));
    const v = current.current.scenes[current.current.index];
    change({
      ...v,
      layers: v.layers.flatMap((x) => (x.id === l.id ? parts.slice().reverse() : [x])),
    });
    select(parts[0].id);
    tell(parts.length + " shots");
  }
  function remove(key: string | string[]) {
    const gone = Array.isArray(key) ? key : [key];
    const layers = p.layers.filter((l) => !gone.includes(l.id));
    change({ ...p, layers });
    if (gone.includes(id)) select(layers[0]?.id || "");
    setPicked([]);
  }
  function duplicate() {
    if (!selected) return;
    const copies = new Map<string, Layer>();
    for (const l of p.layers)
      if (ids.includes(l.id))
        copies.set(l.id, {
          ...l,
          id: crypto.randomUUID(),
          x: l.x + 30,
          y: l.y + 30,
          name: l.name + " copy",
        });
    const layers = p.layers.flatMap((l) => {
      const c = copies.get(l.id);
      return c ? [c, l] : [l];
    });
    const made = [...copies.values()];
    select(copies.get(id)!.id);
    setPicked(made.map((c) => c.id));
    change({ ...p, layers });
  }
  function replace(project: Project, t = 0, fresh = true) {
    if (fresh) commit(filmOf(project));
    else change(project);
    select(project.layers[0]?.id || "");
    seek(t);
    setFocus(false);
    open("");
  }
  // Beat Hit: music onsets mapped into each layer's own time for this scene.
  const grid = useMemo(() => {
    const music = film.music,
      audio = music && !music.muted ? assets.current[music.id]?.audio : undefined;
    return audio ? (beats(audio, music!.offset ?? 0, total(film)) as number[]) : ([] as number[]);
  }, [film.music, film.music && assets.current[film.music.id]?.audio, total(film)]);
  beatGrid.of = (l) => {
    if (!grid.length) return undefined;
    const from = schedule(film.scenes)[film.index].start + l.start;
    return grid.map((b) => Math.round((b - from) * 1000) / 1000).filter((b) => b >= 0 && b <= l.end - l.start);
  };
  const s: Studio = {
    p,
    id,
    ids,
    select: (key) => {
      select(key);
      setPicked([key]);
    },
    clip: clipId,
    pickClip: (layer, clip) => {
      if (layer !== id || !picked.includes(layer)) {
        select(layer);
        setPicked([layer]);
      }
      setClipId(clip);
    },
    pick: (keys, primary) => {
      select(primary);
      setPicked(keys);
    },
    assets: assets.current,
    change,
    update,
  };
  useEffect(() => {
    if (!playing) return;
    const start = performance.now() - position * 1000;
    let frame = 0;
    function advance(now: number) {
      const elapsed = Math.max(0, (now - start) / 1000);
      if (previewEnd.current !== null && elapsed >= previewEnd.current) {
        seek(previewEnd.current);
        return;
      }
      if (elapsed >= length && !loop) {
        scrub(length);
        return;
      }
      setPosition(Math.floor((elapsed % length) * p.fps) / p.fps);
      frame = requestAnimationFrame(advance);
    }
    frame = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(frame);
  }, [playing, loop, length, master, sequence]);
  useEffect(() => {
    function begin() {
      action.current = true;
    }
    function keys(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (modal === "export" || modal === "mock")
          document
            .querySelector<HTMLButtonElement>(".dialog [aria-label=Close]")
            ?.click();
        else if (modal) open("");
        else {
          setFocus(false);
          setMenu(false);
        }
      }
      if (
        modal ||
        busy ||
        ["INPUT", "SELECT", "TEXTAREA"].includes(
          (e.target as HTMLElement).tagName,
        )
      )
        return;
      if (e.code === "Space") {
        e.preventDefault();
        play();
      }
      if ((e.key === "Backspace" || e.key === "Delete") && clipId && p.camera?.some((c) => c.id === clipId)) {
        e.preventDefault();
        change({ ...p, camera: p.camera.filter((c) => c.id !== clipId) });
        setClipId("");
        return;
      }
      if ((e.key === "Backspace" || e.key === "Delete") && selected && clipsOf(selected).some((c) => c.id === clipId)) {
        e.preventDefault();
        update({ clips: clipsOf(selected).filter((c) => c.id !== clipId) });
        setClipId("");
        return;
      }
      if (e.key === "Backspace" || e.key === "Delete") {
        if (selected) {
          e.preventDefault();
          remove(ids);
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a" && p.layers.length) {
        e.preventDefault();
        select(selected ? id : p.layers[0].id);
        setPicked(p.layers.map((l) => l.id));
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "g" && selected) {
        e.preventDefault();
        change({ ...p, layers: e.shiftKey ? ungroup(p.layers, ids) : group(p.layers, ids) });
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d" && selected) {
        e.preventDefault();
        duplicate();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        history(!e.shiftKey);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        persist();
      }
    }
    window.addEventListener("pointerdown", begin, true);
    window.addEventListener("keydown", begin, true);
    window.addEventListener("keydown", keys);
    return () => {
      window.removeEventListener("pointerdown", begin, true);
      window.removeEventListener("keydown", begin, true);
      window.removeEventListener("keydown", keys);
    };
  });
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => tell(""), 5000);
      return () => clearTimeout(timer);
    }
  }, [toast]);
  const writes = useRef(Promise.resolve()),
    firstLoad = useRef(true);
  function persist(quiet = false) {
    writes.current = writes.current
      .then(() => save(film, assets.current))
      .then(() => {
        if (!quiet) tell("Saved in this browser");
      })
      .catch(() => tell("Local save failed. Check browser storage."));
  }
  useEffect(() => {
    if (firstLoad.current) {
      firstLoad.current = false;
      return;
    }
    const keep = new Set(
      [...undo.current, ...redo.current, film].flatMap((x) => [
        x.music?.id,
        ...x.scenes.flatMap((s) => s.layers.map((l) => l.asset)),
      ]),
    );
    const timer = setTimeout(() => {
      for (const k in assets.current)
        if (!busy && !keep.has(k)) delete assets.current[k];
      persist(true);
    }, 700);
    return () => clearTimeout(timer);
  }, [film, busy]);
  function choose(list: FileList | null) {
    if (!list?.length || busy || modal) return;
    seek(time);
    const incoming = Array.from(list);
    if (incoming.filter(audioFile).length > 1) {
      tell("เลือกเพลงหลักได้ครั้งละ 1 ไฟล์");
      return;
    }
    if (incoming.every(audioFile)) {
      void bring(false, incoming);
      return;
    }
    setFiles(incoming);
    open("import");
  }
  function usePreview(
    options: Smart,
    approved: { project: Film; assets: Assets },
  ) {
    const { project } = approved;
    Object.assign(assets.current, approved.assets);
    commit(project);
    select(project.scenes[0].layers[0].id);
    seek(0);
    setLoop(options.loop);
    setMaster(true);
    show("Timeline");
    setFocus(false);
    setFiles([]);
    setSplit(undefined);
    open("");
  }
  function placeSplit(fresh: boolean) {
    if (!split) return;
    const scene = fresh
      ? { ...empty(p.ratio), name: split.name.replace(/\.[^.]+$/, "") }
      : p;
    const result = layersFromSplit(split, scene);
    Object.assign(assets.current, result.assets);
    const next = { ...scene, layers: [...result.layers, ...scene.layers] };
    commit(
      fresh
        ? { ...filmOf(next), music: film.music }
        : {
            ...film,
            scenes: film.scenes.map((x, i) => (i === film.index ? next : x)),
          },
    );
    select(result.layers[0].id);
    seek(0);
    tell(split.pieces.length + " เลเยอร์ + Clean Plate · ต้นฉบับซ่อนอยู่ล่างสุดสำหรับเทียบ");
    setFiles([]);
    setSplit(undefined);
    open("");
  }
  async function bring(fresh: boolean, batch = files, automatic?: Smart) {
    open("");
    setBusy(automatic ? "กำลังวิเคราะห์ภาพและจัดจังหวะ…" : "Reading layers…");
    const visuals = batch.filter((f) => !audioFile(f)),
      song = batch.find(audioFile);
    const project = fresh
      ? { ...empty(p.ratio), name: visuals[0].name.replace(/\.[^.]+$/, "") }
      : p;
    try {
      const music = song
        ? {
            id: crypto.randomUUID(),
            name: song.name,
            offset: 0,
            gain: 1,
            muted: false,
          }
        : film.music;
      if (song && music) assets.current[music.id] = await musicAsset(song);
      let next = film;
      if (automatic) {
        const result = compose(
          await prepare(visuals, automatic),
          automatic,
          music && !music.muted ? assets.current[music.id]?.audio : undefined,
          music?.offset,
        );
        Object.assign(assets.current, result.assets);
        next = result.project;
        setLoop(automatic.loop);
        tell(
          result.project.scenes.length +
            " ฉาก · " +
            automatic.seconds +
            "s" +
            (result.cues ? " · ตรวจพบ " + result.cues + " จังหวะ" : ""),
        );
      } else if (visuals.length) {
        const result = await importArt(visuals, project);
        Object.assign(assets.current, result.assets);
        const scene = {
          ...project,
          layers: [...result.layers, ...project.layers],
        };
        const movie = result.assets[result.layers[0].asset]?.movie;
        if (fresh && movie && result.layers.length === 1)
          scene.duration = Math.max(
            1,
            Math.min(30, Math.ceil(movie.duration * 10) / 10),
          );
        if (movie && fresh) scene.layers[0].end = scene.duration;
        next = fresh
          ? filmOf(scene)
          : {
              ...film,
              scenes: film.scenes.map((s, i) => (i === film.index ? scene : s)),
            };
        tell(
          result.simplified
            ? result.layers.length +
                " layers imported · ยังไม่รองรับ: " +
                (result.lost.join(", ") || "บาง Mask หรือ Effect")
            : result.layers.length + " layers imported",
        );
      } else tell("");
      if (song) next = { ...next, index: 0 };
      commit({ ...next, music });
      select(next.scenes[next.index].layers[0]?.id ?? "");
      seek(fresh || song ? 0 : time);
      if (song || automatic) {
        setMaster(true);
        show("Timeline");
        setFocus(false);
      }
    } catch (e) {
      tell("Import failed · " + (e as Error).message);
    } finally {
      setFiles([]);
      setSplit(undefined);
      setBusy("");
    }
  }
  const add = () => input.current?.click();
  const close = () => open("");
  function addText() {
    const l = textLayer(p);
    select(l.id);
    change({ ...p, layers: [l, ...p.layers] });
    seek(Math.min(time, p.duration - 0.1));
    show("Motion");
  }
  // Motion Director in the editor: re-plans every scene of the film in place
  // (one undo step). Runs on this machine; nothing is uploaded.
  const [directing, setDirecting] = useState<{ look: MoveLook; notes: string[] } | null>(null);
  async function redirect(look: MoveLook) {
    const music = film.music,
      audio = music && !music.muted ? assets.current[music.id]?.audio : undefined;
    const length = total(film);
    const cues = audio ? beats(audio, music!.offset ?? 0, length) : [];
    const [w, h] = dimensions(p.ratio);
    const brief = briefOf(
      film,
      look,
      { w, h },
      (id) => {
        const im = assets.current[id]?.image;
        return im ? [im.width, im.height] : undefined;
      },
      cues,
      Math.floor(Math.random() * 1000),
    );
    const plan = await localDirector.plan(brief);
    action.current = true;
    commit(applyPlan(film, plan));
    setDirecting({ look, notes: plan.notes });
    seek(0);
  }
  function previewAll() {
    if (film.music) unlock();
    seek(time);
    open("preview");
  }
  return (
    <div
      className={"app " + (focus ? "focus " : "") + panel}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          if (!busy && !modal) dragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget) dragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        dragging(false);
        if (!busy && !modal) choose(e.dataTransfer.files);
      }}
    >
      <header inert={!!modal || !!busy}>
        <div className="brand">
          <img src="./mark.svg" alt="" />
          <span>
            ใครๆก็ทำ <b>Motion</b> ได้
          </span>
        </div>
        <button className="project" onClick={() => setMenu(!menu)}>
          <span className="truncate">{p.name || "Untitled"}</span>
          <ChevronDown />
        </button>
        <Icon
          name="Undo"
          disabled={!undo.current.length}
          onClick={() => history(true)}
        >
          <Undo2 />
        </Icon>
        <Icon
          name="Redo"
          disabled={!redo.current.length}
          onClick={() => history(false)}
        >
          <Redo2 />
        </Icon>
        <div className="stretch" />
        <button
          className="allScenes"
          title="เล่นทุกฉาก"
          aria-label="เล่นทุกฉาก"
          onClick={previewAll}
        >
          <PlayCircle />
          <span>เล่นทุกฉาก · {total(film)}s</span>
        </button>
        <button
          className="outline"
          title="Smart Auto Motion: สร้างงานใหม่จากไฟล์ หรือจัด Motion ของงานนี้ใหม่ทั้งหมด (ทำงานในเครื่อง)"
          onClick={() => {
            setDirecting(null);
            open("director");
          }}
        >
          <Sparkles />
          <span>Smart Auto Motion</span>
        </button>
        <button className="outline" aria-label="Import" onClick={add}>
          <Upload />
          <span>Import</span>
        </button>
        <button
          className="primary"
          disabled={!film.scenes.some((s) => s.layers.length)}
          onClick={() => {
            seek(time);
            open("export");
          }}
        >
          <Download />
          Export
        </button>
        <input
          type="file"
          multiple
          hidden
          ref={input}
          accept=".png,.psd,.jpg,.jpeg,.webp,.avif,.ai,.pdf,.mp4,.mov,.m4v,.webm,.mp3,.wav"
          onChange={(e) => {
            choose(e.target.files);
            e.target.value = "";
          }}
        />
        <input
          ref={songInput}
          hidden
          type="file"
          accept=".mp3,.wav"
          onChange={(e) => {
            choose(e.target.files);
            e.target.value = "";
          }}
        />
      </header>
      {menu && (
        <>
          <div className="cover" onClick={() => setMenu(false)} />
          <div
            className="menu"
            onClick={() => {
              setMenu(false);
              setPlaying(false);
            }}
          >
            <button onClick={() => open("new")}>
              <FilePlus />
              New project
            </button>
            <button onClick={() => open("rename")}>
              <Pencil />
              Rename project
            </button>
            <button onClick={() => persist()}>
              <Save />
              Save locally
            </button>
            <button onClick={() => open("demo")}>
              <PlayCircle />
              Open sample
            </button>
          </div>
        </>
      )}
      <div className="body" inert={!!modal || !!busy}>
        <LayerList {...{ s, add, remove, addText }} />
        <Stage
          loopBack={master && film.loopBack}
          mock={() => {
            seek(time);
            open("mock");
          }}
          {...{ s, playing, play, loop, focus, setFocus, length }}
          time={position}
          seek={scrub}
          scenes={master ? film.scenes : undefined}
          local={time}
          ratio={(r) =>
            commit({
              ...film,
              scenes: film.scenes.map((scene) => resized(scene, r)),
            })
          }
          toggleLoop={() => setLoop(!loop)}
        />
        <nav>
          {["Layers", "Motion", "Timeline"].map((k) => (
            <button
              className={k === panel ? "active" : ""}
              key={k}
              onClick={() => show(k)}
            >
              {k}
            </button>
          ))}
        </nav>
        <Inspector
          key={id}
          count={ids.length}
          clip={clipId}
          setClip={setClipId}
          each={each}
          time={time}
          seek={(t) => {
            setMaster(false);
            seek(t);
          }}
          fit={() => {
            if (selected?.text) {
              const [w, h] = dimensions(p.ratio);
              update(fitText(selected, w, h));
            }
          }}
          preview={(phase, duration, from) => {
            if (!selected) return;
            setMaster(false);
            const start =
              from !== undefined
                ? selected.start + from
                : phase === "Out"
                  ? Math.max(selected.start, selected.end - duration)
                  : selected.start;
            previewEnd.current = Math.min(selected.end, start + duration);
            setTime(start);
            replay((v) => v + 1);
            setPlaying(true);
          }}
          l={selected}
          shots={
            selected && assets.current[selected.asset]?.movie
              ? splitShots
              : undefined
          }
          {...{ update, duplicate }}
          remove={() => remove(ids)}
        />
      </div>
      <Timeline
        master={master}
        m={{
          align: () => {
            scrub(position);
            const result = alignJoin(film, position);
            if (!result) {
              tell("ย้ายไม่ได้ ลองเลือกจังหวะที่ไม่ชิดขอบฉาก หรือลดเวลา Transition");
              return;
            }
            commit(result);
            select(result.scenes[result.index].layers[0]?.id ?? "");
            setTime(locate(result.scenes, position).local);
          },
          addSong: () => songInput.current?.click(),
          setSong: (music) => commit({ ...current.current, music }),
          film,
          apply,
          seek: scrub,
          time: position,
          playing,
          toggle,
          pick: (i) => {
            seek(time);
            pick(i);
            open("transition");
          },
          settings: (i) => {
            apply({ ...film, index: i });
            open("scene");
          },
        }}
        inert={!!modal || !!busy}
        {...{ s, time, seek }}
        setDuration={(d) => {
          seek(Math.min(time, d));
          change(durationChange(p, d));
        }}
      >
        <Scenes
          film={film}
          apply={apply}
          openSettings={() => {
            seek(time);
            open("scene");
          }}
          pick={(i) => {
            seek(time);
            pick(i);
            open("transition");
          }}
        />
      </Timeline>
      {modal === "scene" && <SceneSettings {...{ film, apply, close }} />}
      {modal === "preview" && (
        <Preview film={film} close={close} assets={s.assets} />
      )}
      {modal === "transition" && (
        <TransitionDialog
          {...{ film, apply, close }}
          index={join}
          assets={s.assets}
        />
      )}
      {modal === "export" && <Exporter {...{ s, close, film }} />}
      {modal === "mock" && (
        <Mock
          remember={(boardId) => {
            if (boardId !== film.boardId) commit({ ...film, boardId });
          }}
          film={film}
          assets={assets.current}
          close={close}
        />
      )}
      {modal === "import" && (
        <Dialog title="Import media" close={close}>
          <p>{files.map((f) => f.name).join(", ")}</p>
          {files.some((f) => /\.(ai|pdf)$/i.test(f.name)) && (
            <p>AI ต้องบันทึกแบบ PDF Compatible ระบบใช้หน้าแรก ถ้าเปิด Create Acrobat Layers ไว้ จะแยกเลเยอร์ตามไฟล์ AI ให้</p>
          )}
          {files.some((f) => /\.(mp4|mov|m4v|webm)$/i.test(f.name)) && (
            <p>วิดีโอใช้เฉพาะภาพ เพิ่ม MP3 หรือ WAV เป็นเพลงประกอบได้</p>
          )}
          {files.filter((f) => !audioFile(f)).length === 1 &&
            files.some(splittable) && (
              <button className="splitCard" onClick={() => open("split")}>
                <Layers3 />
                <span>
                  <b>แยกเลเยอร์อัตโนมัติ · AI Layer Review</b>
                  <small>
                    แยกสินค้า โลโก้ ข้อความ CTA และพื้นหลังจากภาพเดียว ตรวจและแก้ก่อนใช้
                    ประมวลผลในเครื่อง ไม่ส่งไฟล์ออก
                  </small>
                </span>
              </button>
            )}
          <Setup
            song={files.find(audioFile)}
            currentMusic={film.music}
            currentAssets={assets.current}
            files={files.filter((f) => !audioFile(f))}
            ratio={p.ratio}
            music={(!!film.music && !film.music.muted) || files.some(audioFile)}
            start={(o, approved) =>
              approved ? usePreview(o, approved) : bring(true, files, o)
            }
          />
          <div className="row">
            <button className="outline" onClick={() => bring(true)}>
              New project
            </button>
            <button className="primary" onClick={() => bring(false)}>
              Add layers
            </button>
          </div>
        </Dialog>
      )}
      {modal === "split" && (
        <Dialog title="AI Layer Review" close={() => open("import")}>
          <LayerReview
            file={files.find(splittable)!}
            back={() => open("import")}
            done={(approved) => {
              setSplit(approved);
              open("splitSetup");
            }}
          />
        </Dialog>
      )}
      {modal === "splitSetup" && split && (
        <Dialog
          title="Motion จากเลเยอร์ที่แยก"
          close={() => {
            setSplit(undefined);
            open("import");
          }}
        >
          <Setup
            key="split"
            split={split}
            song={files.find(audioFile)}
            currentMusic={film.music}
            currentAssets={assets.current}
            files={files.filter((f) => !audioFile(f))}
            ratio={p.ratio}
            music={(!!film.music && !film.music.muted) || files.some(audioFile)}
            start={(o, approved) =>
              approved ? usePreview(o, approved) : bring(true, files, o)
            }
          />
          <div className="row">
            <button className="outline" onClick={() => placeSplit(true)}>
              New project · เลเยอร์อย่างเดียว
            </button>
            <button className="primary" onClick={() => placeSplit(false)}>
              Add layers ในฉากนี้
            </button>
          </div>
        </Dialog>
      )}
      {(modal === "new" || modal === "demo") && (
        <Dialog
          title={modal === "new" ? "New project" : "Open sample"}
          close={close}
        >
          <p>
            This will replace the current project saved in this browser. You can
            undo until you reload.
          </p>
          <button
            className="primary full"
            onClick={async () => {
              if (modal === "new") replace(empty(p.ratio));
              else {
                const v = await sampleFilm();
                Object.assign(assets.current, v.assets);
                apply(v.project);
              }
            }}
          >
            Continue
          </button>
        </Dialog>
      )}
      {modal === "director" && (
        <Dialog title="Smart Auto Motion" close={close}>
          <div className="director">
            <button
              className="fromFiles"
              onClick={() => {
                close();
                add();
              }}
            >
              <Upload />
              <span>
                <b>สร้างจากไฟล์</b>
                เลือกภาพ PSD AI หรือวิดีโอ แล้วระบบแบ่งฉาก วางเลย์เอาต์ ตัดตามเพลง และใส่ Motion ให้ทั้งงาน
              </span>
            </button>
            <h3>จัด Motion งานนี้ใหม่</h3>
            <p className="note">
              เลือกแนว แล้วระบบจะจัดลำดับการเข้าของแต่ละชิ้น (พื้นหลัง → สินค้า → โลโก้ → พาดหัว → CTA)
              เลือกท่าจาก Motion Library ตามบทบาท ตั้งจังหวะให้ตรงเพลง และเว้นเวลาให้อ่านข้อความทัน
              ชิ้นที่ล็อกไว้ เลเยอร์ที่มี Keyframe และเลเยอร์ที่ไม่มีบทบาทจะไม่ถูกแตะ กดซ้ำเพื่อสุ่มชุดใหม่ หรือ Undo เพื่อย้อน
              ทำงานในเครื่องนี้ทั้งหมด ไม่ส่งไฟล์ออกไปไหน
            </p>
            <div className="looks">
              {(
                [
                  ["Impact", "แรง เร็ว ชัด"],
                  ["Silk", "นุ่ม หรู ช้า"],
                  ["Neon", "สนุก มีจังหวะ"],
                ] as const
              ).map(([look, hint]) => (
                <button
                  key={look}
                  className={directing?.look === look ? "on" : ""}
                  onClick={() => redirect(look)}
                >
                  <b>{look}</b>
                  <span>{hint}</span>
                </button>
              ))}
            </div>
            {directing && (
              <ul className="directorNotes">
                {directing.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            )}
            <div className="row end">
              <button className="outline" onClick={previewAll}>
                <PlayCircle />
                ดูทั้งงาน
              </button>
              <button className="primary" onClick={close}>
                เสร็จ
              </button>
            </div>
          </div>
        </Dialog>
      )}
      {modal === "rename" && (
        <Dialog title="Rename project" close={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const name = String(
                new FormData(e.currentTarget).get("name"),
              ).trim();
              if (name) {
                commit({
                  ...film,
                  scenes: film.scenes.map((scene) => ({ ...scene, name })),
                });
                close();
              }
            }}
          >
            <input
              autoFocus
              required
              name="name"
              className="rename"
              defaultValue={p.name}
            />
            <button className="primary full">Save</button>
          </form>
        </Dialog>
      )}
      {(busy || over) && (
        <div className="shade busy">{busy || "วางภาพ วิดีโอ หรือเพลง"}</div>
      )}
      {toast && (
        <button role="status" className="toast" onClick={() => tell("")}>
          {toast}
        </button>
      )}
    </div>
  );
}
const root = createRoot(document.getElementById("root")!);
async function init() {
  root.render(<div className="shade busy">ใครๆก็ทำ Motion ได้</div>);
  await loadFonts();
  const session = (await load().catch(() => undefined)) ?? (await sampleFilm());
  root.render(<Editor initial={session} />);
}
init().catch(() =>
  root.render(
    <div className="shade">
      Unable to load the editor. Refresh to try again.
    </div>,
  ),
);
