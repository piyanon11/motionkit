import { useEffect, useRef, useState } from "react";
import {
  Plus,
  Copy,
  Trash2,
  ArrowLeft,
  ArrowRight,
  Pause,
  Play,
  Ellipsis,
  Blend,
  Scissors,
} from "lucide-react";
import { Dialog } from "./dialogs.tsx";
import { Icon, Field, Slider } from "./controls.tsx";
import { Swatch } from "./layerTools.tsx";
import { drawFilm, type Assets } from "./assets.ts";
import { dimensions, empty, type Project } from "./model.ts";
import {
  dissolve,
  transitions,
  schedule,
  total,
  type Film,
  type Transition,
} from "./story.ts";
type Props = {
  film: Film;
  apply: (film: Film) => void;
  openSettings: () => void;
  pick: (i: number) => void;
};
export function Scenes({ film, apply, openSettings, pick }: Props) {
  const { index, scenes } = film;
  const active = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    active.current?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [index, scenes.length]);
  return (
    <div className="sceneStrip">
      <div className="sceneList">
        {scenes.map((scene, i) => (
          <div key={i} className="sceneItem">
            {i > 0 && (
              <button
                title={"Transition " + i + " → " + (i + 1)}
                aria-label={"Transition " + i + " → " + (i + 1)}
                className="join"
                onClick={() => pick(i)}
              >
                {scene.transition?.kind === "Cut" ? <Scissors /> : <Blend />}
                <span>{(scene.transition ?? dissolve).kind}</span>
              </button>
            )}
            <button
              ref={index === i ? active : null}
              title={
                index === i
                  ? "ตั้งค่า ทำสำเนา หรือย้ายฉาก"
                  : scene.sceneName || "เปิดฉาก"
              }
              className={"sceneName " + (index === i ? "active" : "")}
              onClick={() =>
                index === i ? openSettings() : apply({ ...film, index: i })
              }
            >
              {scene.sceneName || "ฉาก " + (i + 1)}
              {index === i && <Ellipsis />}
            </button>
          </div>
        ))}
      </div>
      <button
        className="addScene"
        onClick={() => {
          const scene = { ...empty(scenes[0].ratio), name: scenes[0].name };
          apply({ ...film, index: scenes.length, scenes: [...scenes, scene] });
        }}
      >
        <Plus />
        เพิ่มฉาก
      </button>
    </div>
  );
}
export function SceneSettings({
  film,
  apply,
  close,
}: {
  film: Film;
  apply: (f: Film) => void;
  close: () => void;
}) {
  const { index: i, scenes } = film;
  const p = scenes[i];
  const [name, rename] = useState(p.sceneName || "ฉาก " + (i + 1)),
    [bg, color] = useState(p.background ?? "#ffffff");
  const [loopBack, loop] = useState(!!film.loopBack);
  const updated = { ...p, sceneName: name.trim() || undefined, background: bg };
  function move(to: number) {
    const list = scenes.slice();
    list.splice(i, 1);
    list.splice(to, 0, updated);
    apply({ ...film, loopBack, index: to, scenes: list });
  }
  return (
    <Dialog title="ตั้งค่าฉาก" close={close}>
      <input
        className="rename"
        aria-label="Scene name"
        value={name}
        maxLength={28}
        onChange={(e) => rename(e.target.value)}
      />
      <div className="row">
        สีพื้นหลัง
        <Swatch label="Scene background" value={bg} change={color} />
      </div>
      <label className="cycleEnd">
        <input
          type="checkbox"
          checked={loopBack}
          onChange={() => loop(!loopBack)}
        />{" "}
        วนภาพท้ายงานกลับไปฉากแรก
      </label>
      <div className="row sceneButtons">
        <Icon name="Move scene left" disabled={!i} onClick={() => move(i - 1)}>
          <ArrowLeft />
        </Icon>
        <Icon
          name="Move scene right"
          disabled={i === scenes.length - 1}
          onClick={() => move(i + 1)}
        >
          <ArrowRight />
        </Icon>
        <button
          onClick={() => {
            const list = scenes.slice();
            list.splice(i, 1, updated, {
              ...updated,
              sceneName: (updated.sceneName || "ฉาก") + " สำเนา",
              layers: p.layers.map((l) => ({ ...l, id: crypto.randomUUID() })),
            });
            apply({ ...film, index: i + 1, scenes: list });
          }}
        >
          <Copy />
          ทำสำเนา
        </button>
        <button
          disabled={scenes.length === 1}
          onClick={() =>
            apply({
              ...film,
              index: Math.max(0, i - 1),
              scenes: scenes.filter((_, k) => k !== i),
            })
          }
        >
          <Trash2 />
          ลบฉาก
        </button>
      </div>
      <button className="full primary" onClick={() => move(i)}>
        บันทึก
      </button>
    </Dialog>
  );
}
import { useComposition, useSound } from "./media.ts";
export function Player({
  stage,
  present,
  loopBack,
  music,
  offset = 0,
  scenes,
  assets,
  from = 0,
  to,
}: {
  loopBack?: boolean;
  present?: (ctx: CanvasRenderingContext2D) => void;
  stage?: (canvas: React.ReactNode) => React.ReactNode;
  music?: Film["music"];
  offset?: number;
  scenes: Project[];
  assets: Assets;
  from?: number;
  to: number;
}) {
  const [t, set] = useState(from),
    [run, play] = useState(true);
  const ref = useRef<HTMLCanvasElement>(null);
  const [w, h] = dimensions(scenes[0].ratio);
  useEffect(() => {
    if (!run) return;
    const start = performance.now() - 1000 * (t - from);
    let id = 0;
    const animate = (now: number) => {
      const v = from + ((Math.max(0, now - start) / 1000) % (to - from));
      set(Math.floor(v * 30) / 30);
      id = requestAnimationFrame(animate);
    };
    id = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(id);
  }, [run, from, to]);
  useComposition(ref, scenes, assets, t, loopBack, present);
  useSound(music, assets, run, t + offset);
  return (
    <>
      {(stage ?? ((node) => node))(
        <canvas
          className="filmPreview"
          ref={ref}
          width={w / 2}
          height={h / 2}
        />,
      )}
      <div className="row filmControls">
        <Icon
          name={run ? "Pause preview" : "Play preview"}
          onClick={() => play(!run)}
        >
          {run ? <Pause /> : <Play />}
        </Icon>
        <Slider
          name="Preview time"
          min={from}
          max={to}
          value={t}
          step={0.01}
          change={(v) => {
            play(false);
            set(v);
          }}
        />
        <span>
          {(t - from).toFixed(1)} / {(to - from).toFixed(1)} s
        </span>
      </div>
    </>
  );
}
export function Preview({
  film,
  assets,
  close,
}: {
  film: Film;
  assets: Assets;
  close: () => void;
}) {
  return (
    <Dialog title="เล่นทุกฉาก" close={close}>
      <Player
        music={film.music}
        loopBack={film.loopBack}
        scenes={film.scenes}
        assets={assets}
        to={total(film)}
      />
    </Dialog>
  );
}
export function TransitionDialog({
  film,
  index: i,
  apply,
  assets,
  close,
}: {
  film: Film;
  index: number;
  apply: (f: Film) => void;
  assets: Assets;
  close: () => void;
}) {
  const a = film.scenes[i - 1],
    b = film.scenes[i];
  const limit = Math.min(3, a.duration / 2, b.duration / 2);
  const [choice, choose] = useState<Transition>(b.transition ?? dissolve);
  const transition = { ...choice, duration: Math.min(limit, choice.duration) };
  const scenes = [a, { ...b, transition }];
  const slots = schedule(scenes);
  return (
    <Dialog title={"Transition · " + i + " → " + (i + 1)} close={close}>
      <Player
        music={film.music}
        offset={schedule(film.scenes)[i - 1].start}
        key={choice.kind + choice.duration}
        scenes={scenes}
        assets={assets}
        from={Math.max(0, slots[1].start - 0.5)}
        to={Math.min(slots[1].end, a.duration + 0.55)}
      />
      <div className="transitionChoices">
        {transitions.map((kind, i) => (
          <button
            key={kind}
            aria-pressed={choice.kind === kind}
            onClick={() => choose({ ...choice, kind })}
          >
            <i className={"tr" + i} />
            {kind}
          </button>
        ))}
      </div>
      {choice.kind !== "Cut" && (
        <Field
          name="Duration"
          min={0.1}
          max={limit}
          step={0.1}
          unit="s"
          value={transition.duration}
          change={(duration) => choose({ ...choice, duration })}
        />
      )}
      <button
        className="primary full apply"
        onClick={() =>
          apply({
            ...film,
            scenes: film.scenes.map((p, k) =>
              i === k ? { ...p, transition } : p,
            ),
          })
        }
      >
        ใช้ Transition
      </button>
    </Dialog>
  );
}
