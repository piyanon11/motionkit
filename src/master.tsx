import {
  memo,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { Blend, GripVertical, Scissors, Ellipsis } from "lucide-react";
import {
  dimensions,
  clamp,
  round,
  durationChange,
  type Project,
} from "./model.ts";
import { draw, type Assets } from "./assets.ts";
import { schedule, reorder, dissolve, type Film } from "./story.ts";
import { drag } from "./controls.tsx";
import { MusicLane } from "./music.tsx";
export type MasterProps = {
  align: () => void;
  addSong: () => void;
  setSong: (song: Film["music"]) => void;
  film: Film;
  apply: (film: Film) => void;
  seek: (t: number) => void;
  time: number;
  playing: boolean;
  pick: (i: number) => void;
  settings: (i: number) => void;
  toggle: () => void;
};
const Strip = memo(function Strip({
  scene,
  assets,
}: {
  scene: Project;
  assets: Assets;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const c = ref.current!,
      ctx = c.getContext("2d")!;
    const frame = document.createElement("canvas");
    const [w, h] = dimensions(scene.ratio);
    frame.height = Math.min(128, Math.max(1, Math.round((512 * h) / w)));
    frame.width = Math.max(1, Math.round((frame.height * w) / h));
    const render = () => {
      const n = Math.max(
        1,
        Math.min(
          18,
          Math.round(
            ((c.clientWidth / c.clientHeight) * frame.height) / frame.width,
          ),
        ),
      );
      c.width = frame.width * n;
      c.height = frame.height;
      for (let i = 0; i < n; i++) {
        draw(
          frame.getContext("2d")!,
          scene,
          assets,
          (scene.duration * (i + 0.5)) / n,
        );
        ctx.drawImage(frame, i * frame.width, 0);
      }
    };
    const observer = new ResizeObserver(() => {
      if (c.clientHeight) render();
    });
    observer.observe(c);
    return () => observer.disconnect();
  }, [scene, assets]);
  return <canvas aria-hidden ref={ref} />;
});
export function Master({
  m,
  assets,
  zoom,
}: {
  m: MasterProps;
  assets: Assets;
  zoom: number;
}) {
  const { film, apply, time, seek, pick, settings } = m;
  const slots = schedule(film.scenes),
    d = slots.at(-1)!.end;
  const [move, setMove] = useState<{ from: number; to: number; dx: number }>();
  const [trim, setTrim] = useState<{ index: number; value: number }>();
  const ref = useRef<HTMLDivElement>(null);
  const pct = (t: number) => (100 * t) / d + "%";
  const minWidth = Math.max(
    0,
    ...slots.map(
      ({ start, end, fade }, i) =>
        (125 * d) / (end - start - fade / 2 - (slots[i + 1]?.fade ?? 0) / 2),
    ),
  );
  const interval =
    [0.5, 1, 2, 5, 10, 20, 30, 60].find(
      (v) => d / v <= Math.max(6 * zoom, minWidth / 65),
    ) ?? 60;
  useLayoutEffect(() => {
    const el = ref.current!;
    const parent = el.parentElement!;
    function follow() {
      if (!parent.clientWidth) return;
      const x = el.offsetLeft + (time / d) * el.clientWidth;
      if (
        !move &&
        !trim &&
        (x > parent.scrollLeft + parent.clientWidth - 10 ||
          x < parent.scrollLeft + 10)
      )
        parent.scrollLeft = Math.max(0, x - parent.clientWidth * 0.3);
    }
    follow();
    const observer = new ResizeObserver(follow);
    observer.observe(parent);
    return () => observer.disconnect();
  }, [time, film.index, zoom, move, trim, d]);
  function scrub(e: PointerEvent) {
    e.stopPropagation();
    const go = (dx: number) => {
      const r = ref.current!.getBoundingClientRect();
      seek(clamp(((e.clientX + dx - r.x) / r.width) * d, 0, d));
    };
    go(0);
    drag(e, go);
  }
  function shift(e: PointerEvent, i: number) {
    const el = ref.current!,
      parent = el.parentElement!,
      scroll = parent.scrollLeft;
    const x = e.clientX;
    let to = i,
      moved = false;
    seek(time);
    drag(
      e,
      (dx) => {
        if (!moved && Math.abs(dx) < 4) return;
        moved = true;
        const bounds = parent.getBoundingClientRect();
        if (x + dx > bounds.right - 30) parent.scrollLeft += 14;
        if (x + dx < bounds.left + 30) parent.scrollLeft -= 14;
        const r = el.getBoundingClientRect();
        const t = ((x + dx - r.x) / r.width) * d;
        to = Math.max(
          0,
          slots.findLastIndex((slot) => slot.start + slot.fade / 2 <= t),
        );
        setMove({ from: i, to, dx: dx + parent.scrollLeft - scroll });
      },
      () => {
        setMove(undefined);
        if (moved && to !== i) apply(reorder(film, i, to));
        else if (!moved) {
          const r = el.getBoundingClientRect();
          seek(clamp(((x - r.x) / r.width) * d, 0, d));
        }
      },
    );
  }
  function resize(e: PointerEvent, i: number) {
    e.stopPropagation();
    seek(time);
    const width = ref.current!.clientWidth,
      scene = slots[i].scene;
    let value = scene.duration;
    drag(
      e,
      (dx) => {
        value = clamp(
          Math.round((scene.duration + (dx * d) / width) * 10) / 10,
          1,
          30,
        );
        setTrim({ index: i, value });
      },
      () => {
        setTrim(undefined);
        if (scene.duration !== value)
          apply({
            ...film,
            index: i,
            scenes: film.scenes.map((s, j) =>
              j === i ? durationChange(s, value) : s,
            ),
          });
      },
    );
  }
  return (
    <div className="masterScroll">
      <div
        className="masterRail"
        ref={ref}
        style={{ width: zoom * 100 + "%", minWidth }}
      >
        <div
          className="axis"
          style={{ backgroundSize: pct(interval) + " 7px" }}
          onPointerDown={scrub}
          aria-label="Master time ruler"
        >
          {Array.from(
            { length: Math.ceil(d / interval) },
            (_, i) => i * interval,
          )
            .filter((t) => d - t > interval * 0.5)
            .map((t) => (
              <span key={t} style={{ left: pct(t) }}>
                {t}s
              </span>
            ))}
          <span style={{ left: "100%" }}>{d}s</span>
        </div>
        <div className="storyTrack">
          {slots.map(({ scene, start, end, fade }, i) => {
            const a = start + fade / 2,
              b = end - (slots[i + 1]?.fade ?? 0) / 2;
            const resizing = trim?.index === i;
            return (
              <div
                className={
                  "storyClip " +
                  (i === film.index ? "selected " : "") +
                  (move?.from === i ? "moving " : "") +
                  (move?.to === i ? "target " : "") +
                  (resizing ? "resizing" : "")
                }
                key={i}
                style={{
                  left: pct(a),
                  width:
                    "calc(" +
                    pct(
                      Math.max(
                        0,
                        b - a + (resizing ? trim.value - scene.duration : 0),
                      ),
                    ) +
                    " - 3px)",
                  transform:
                    move?.from === i
                      ? "translateX(" + move.dx + "px)"
                      : undefined,
                }}
              >
                <div
                  className="storyBody"
                  title="ลากเพื่อย้ายฉาก หรือคลิกเพื่อดูภาพ"
                  onPointerDown={(e) => shift(e, i)}
                >
                  <div>
                    <GripVertical />
                    <strong className="truncate">
                      {scene.sceneName || "ฉาก " + (i + 1)}
                    </strong>
                    <span>
                      {(resizing ? trim.value : scene.duration).toFixed(1)}s
                    </span>
                  </div>
                  <Strip scene={scene} assets={assets} />
                </div>
                <button
                  className="storySettings"
                  aria-label={"ตั้งค่าฉาก " + (i + 1)}
                  onClick={() => settings(i)}
                >
                  <Ellipsis />
                </button>
                <div
                  className="storyTrim"
                  title="ลากเพื่อปรับความยาวฉาก"
                  aria-label={"ปรับความยาวฉาก " + (i + 1)}
                  onPointerDown={(e) => resize(e, i)}
                />
              </div>
            );
          })}
        </div>
        <div className="joins" onPointerDown={scrub}>
          {slots.map(
            ({ scene, start, fade }, i) =>
              i > 0 && (
                <div
                  className="joinZone"
                  key={i}
                  style={{ left: pct(start), width: pct(fade) }}
                >
                  <button
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => pick(i)}
                    aria-label={"Transition " + i + " → " + (i + 1)}
                  >
                    {fade ? <Blend /> : <Scissors />}
                    {(scene.transition ?? dissolve).kind}{" "}
                    {fade > 0 && <span>{round(fade)}s</span>}
                  </button>
                </div>
              ),
          )}
        </div>
        {trim && (
          <div
            className="trimGuide"
            style={{
              left: pct(
                slots[trim.index].start +
                  trim.value -
                  (slots[trim.index + 1]?.fade ?? 0) / 2,
              ),
            }}
          />
        )}
        <MusicLane m={m} assets={assets} scrub={scrub} />
        <div className="needle" style={{ left: pct(time) }}>
          <div
            role="slider"
            aria-label="Master playhead"
            tabIndex={0}
            aria-valuenow={time}
            aria-valuemin={0}
            aria-valuemax={d}
            onPointerDown={scrub}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                e.preventDefault();
                seek(time + (e.key === "ArrowLeft" ? -1 : 1) / 30);
              }
            }}
          />
        </div>
      </div>
    </div>
  );
}
