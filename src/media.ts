import { useEffect, useRef } from "react";
import { clamp, type Project } from "./model.ts";
import { moment, type Film } from "./story.ts";
import { asset, bitmap, type Assets, type Asset, drawFilm } from "./assets.ts";
import type { CanvasSink, WrappedCanvas } from "mediabunny";
export type Music = {
  id: string;
  name: string;
  offset: number;
  gain: number;
  muted: boolean;
};
export type Movie = { sink: CanvasSink; start: number; duration: number };
export const audioFile = (f: File) => /\.(wav|mp3)$/i.test(f.name);
export async function musicAsset(file: Blob): Promise<Asset> {
  const ctx = new OfflineAudioContext(2, 1, 48000);
  const audio = await ctx.decodeAudioData(await file.arrayBuffer());
  return { ...asset(bitmap(1, 1).canvas), audio, file };
}
export async function movieAsset(file: Blob): Promise<Asset> {
  const { Input, BlobSource, ALL_FORMATS, CanvasSink } =
    await import("mediabunny");
  const input = new Input({
    source: new BlobSource(file),
    formats: ALL_FORMATS,
  });
  const track = await input.getPrimaryVideoTrack();
  if (!track || !(await track.canDecode()))
    throw Error("ไม่รองรับ codec นี้ ลองแปลงวิดีโอเป็น H.264 MP4");
  const start = await track.getFirstTimestamp(),
    duration = (await track.computeDuration()) - start;
  const sink = new CanvasSink(track, {
    width: Math.min(1920, track.displayWidth),
  });
  const frame = await sink.getCanvas(start);
  if (!frame || !(duration > 0)) throw Error("อ่านเฟรมวิดีโอไม่ได้");
  const ctx = bitmap(frame.canvas.width, frame.canvas.height);
  ctx.drawImage(frame.canvas, 0, 0);
  return { ...asset(ctx.canvas), movie: { sink, start, duration }, file };
}
export type Sheet = {
  canvas: HTMLCanvasElement;
  name: string;
  left: number;
  top: number;
  hidden: boolean;
};
/** Crop a transparent render to its visible pixels. */
function crop(c: HTMLCanvasElement) {
  const { width: w, height: h } = c,
    d = c.getContext("2d")!.getImageData(0, 0, w, h).data;
  let x0 = w,
    y0 = h,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (d[(y * w + x) * 4 + 3] > 2) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return undefined;
  const out = bitmap(x1 - x0 + 1, y1 - y0 + 1);
  out.drawImage(c, -x0, -y0);
  return { canvas: out.canvas, left: x0, top: y0 };
}
/**
 * Render an Illustrator (PDF-compatible) page. Files saved with "Create Acrobat
 * Layers" carry optional content groups: each becomes its own sheet, cropped
 * and positioned on the page, top layer first.
 */
export async function illustrator(file: File) {
  const pdf = await import("pdfjs-dist");
  pdf.GlobalWorkerOptions.workerSrc = (
    await import("pdfjs-dist/build/pdf.worker.min.mjs?url")
  ).default;
  const data = new Uint8Array(await file.arrayBuffer());
  if (!new TextDecoder().decode(data.slice(0, 1024)).includes("%PDF-"))
    throw Error("บันทึกไฟล์ AI โดยเปิด Create PDF Compatible File ก่อน");
  const task = pdf.getDocument({ data });
  try {
    const doc = await task.promise,
      page = await doc.getPage(1);
    const size = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({
      scale: Math.min(3, 3000 / Math.max(size.width, size.height)),
    });
    const draw = async (config?: unknown) => {
      const ctx = bitmap(viewport.width, viewport.height, true);
      await page.render({
        canvas: ctx.canvas,
        viewport,
        background: "rgba(0,0,0,0)",
        ...(config ? { optionalContentConfigPromise: Promise.resolve(config as never) } : {}),
      }).promise;
      return ctx.canvas;
    };
    const page0 = await draw();
    const sheets: Sheet[] = [];
    const config = await doc.getOptionalContentConfig();
    const ids: string[] = [];
    const flatten = (o: unknown) => {
      if (typeof o === "string") ids.push(o);
      else if (Array.isArray(o)) o.forEach(flatten);
      else if (o && typeof o === "object" && "order" in o) flatten((o as { order: unknown }).order);
    };
    flatten(config.getOrder());
    if (ids.length > 1 && ids.length <= 60) {
      const initial = new Map(ids.map((id) => [id, !!config.getGroup(id)?.visible]));
      const only = async (keep?: string) => {
        for (const id of ids) config.setVisibility(id, id === keep);
        return crop(await draw(config));
      };
      for (const id of ids) {
        const c = await only(id);
        if (c)
          sheets.push({
            ...c,
            name: config.getGroup(id)?.name || "Layer",
            hidden: !initial.get(id),
          });
      }
      const rest = await only();
      if (rest) sheets.push({ ...rest, name: file.name + " (base)", hidden: false });
    }
    return { page: page0, sheets: sheets.length > 1 ? sheets : [] };
  } finally {
    await task.destroy();
  }
}
/** Scene-edit detection: cut times (seconds from the clip's start). */
export async function detectShots(movie: Movie, progress?: (n: number) => void) {
  const { cuts } = await import("./shots.ts");
  const step = 1 / 6,
    times: number[] = [];
  for (let t = 0; t < movie.duration; t += step) times.push(movie.start + t);
  const small = bitmap(16, 9, true),
    frames: { t: number; sig: Uint8ClampedArray }[] = [];
  let i = 0;
  for await (const f of movie.sink.canvasesAtTimestamps(times)) {
    if (f) {
      small.drawImage(f.canvas as HTMLCanvasElement, 0, 0, 16, 9);
      frames.push({ t: times[i] - movie.start, sig: small.getImageData(0, 0, 16, 9).data.slice() });
    }
    i++;
    progress?.(i / times.length);
  }
  return cuts(frames);
}
// One forward decoder per visible layer. Start a fresh sequence when seeking backwards.
class Reader {
  stream?: AsyncGenerator<WrappedCanvas, void, unknown>;
  frame?: WrappedCanvas;
  async read(movie: Movie, t: number) {
    const target =
      movie.start + clamp(t, 0, Math.max(0, movie.duration - 0.001));
    if (
      !this.stream ||
      !this.frame ||
      target < this.frame.timestamp - 1e-5 ||
      target > this.frame.timestamp + 0.6
    ) {
      this.stream?.return();
      this.stream = movie.sink.canvases(target);
      this.frame = undefined;
    }
    while (
      !this.frame ||
      target >= this.frame.timestamp + this.frame.duration - 0.00001
    ) {
      const next = await this.stream.next();
      if (next.done) break;
      this.frame = next.value;
    }
    return this.frame?.canvas;
  }
}
export class Composer {
  readers = new Map<string, Reader>();
  async render(
    ctx: CanvasRenderingContext2D,
    scenes: Project[],
    assets: Assets,
    t: number,
    loopBack = false,
  ) {
    const { current, previous, progress } = moment(scenes, t);
    const views = { ...assets },
      active = new Set<string>();
    const slots = progress < 1 && previous ? [previous, current] : [current];
    await Promise.all(
      slots.flatMap((slot) =>
        slot.scene.layers.map(async (l) => {
          const a = assets[l.asset],
            time = t - slot.start;
          if (!a?.movie || l.hidden || time < l.start || time > l.end) return;
          active.add(l.id);
          let reader = this.readers.get(l.id);
          if (!reader) {
            reader = new Reader();
            this.readers.set(l.id, reader);
          }
          const elapsed = time - l.start;
          const frame = await reader.read(
            a.movie,
            l.repeatVideo
              ? (elapsed + (l.offset ?? 0)) % a.movie.duration
              : elapsed + (l.offset ?? 0),
          );
          if (frame) views[l.id] = { ...a, image: frame as HTMLCanvasElement };
        }),
      ),
    );
    for (const [id, r] of this.readers)
      if (!active.has(id)) {
        r.stream?.return();
        this.readers.delete(id);
      }
    drawFilm(ctx, scenes, views, t, loopBack, assets);
  }
  dispose() {
    for (const reader of this.readers.values()) reader.stream?.return();
    this.readers.clear();
  }
}
export function useComposition(
  ref: React.RefObject<HTMLCanvasElement | null>,
  scenes: Project[],
  assets: Assets,
  time: number,
  loopBack = false,
  present?: (ctx: CanvasRenderingContext2D) => void,
) {
  const state = useRef<{
    paint?: () => Promise<void>;
    busy: boolean;
    composer: Composer;
  }>({ busy: false, composer: new Composer() });
  useEffect(
    () => () => {
      state.current.paint = undefined;
      state.current.composer.dispose();
    },
    [],
  );
  useEffect(() => {
    const job = state.current;
    const ctx = ref.current!.getContext("2d", {
      willReadFrequently: !!present,
    })!;
    if (
      !scenes.some((s) => s.layers.some((l) => assets[l.asset]?.movie)) &&
      !job.busy
    ) {
      drawFilm(ctx, scenes, assets, time, loopBack);
      present?.(ctx);
      return;
    }
    job.paint = async () => {
      await job.composer.render(ctx, scenes, assets, time, loopBack);
      present?.(ctx);
    };
    async function run() {
      if (job.busy) return;
      job.busy = true;
      try {
        while (job.paint) {
          const next = job.paint;
          job.paint = undefined;
          await next();
        }
      } catch {
        drawFilm(ctx, scenes, assets, time, loopBack);
        present?.(ctx);
      } finally {
        job.busy = false;
      }
    }
    void run();
  }, [scenes, assets, time, loopBack, present]);
}
let context: AudioContext | undefined;
export function unlock() {
  context ??= new AudioContext();
  if (context.state === "suspended") void context.resume();
}
export function useSound(
  track: Film["music"],
  assets: Assets,
  playing: boolean,
  time: number,
) {
  const voice = useRef<
    { source: AudioBufferSourceNode; origin: number } | undefined
  >(undefined);
  function stop() {
    voice.current?.source.stop();
    voice.current = undefined;
  }
  useEffect(() => () => stop(), []);
  useEffect(() => {
    stop();
  }, [track, playing]);
  useEffect(() => {
    if (!playing || !track || track.muted) return;
    const buffer = assets[track.id]?.audio;
    if (!buffer) return;
    unlock();
    const ctx = context!;
    const local = time - track.offset;
    if (local >= buffer.duration) {
      stop();
      return;
    }
    if (
      voice.current &&
      Math.abs(ctx.currentTime - voice.current.origin - local) < 0.1
    )
      return;
    stop();
    const source = ctx.createBufferSource(),
      gain = ctx.createGain();
    gain.gain.value = track.gain;
    source.buffer = buffer;
    source.connect(gain).connect(ctx.destination);
    const origin = ctx.currentTime - local;
    source.start(Math.max(ctx.currentTime, origin), Math.max(local, 0));
    voice.current = { source, origin };
  }, [time, playing, track, assets]);
}
export function chunk(
  track: Music,
  buffer: AudioBuffer,
  from: number,
  length: number,
) {
  const sr = buffer.sampleRate;
  const audio = new AudioBuffer({
    length,
    sampleRate: sr,
    numberOfChannels: 2,
  });
  const start = from - Math.round(track.offset * sr);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(
        Math.min(ch, buffer.numberOfChannels - 1),
      ),
      out = audio.getChannelData(ch);
    for (
      let i = Math.max(0, -start);
      i < Math.min(length, data.length - start);
      i++
    )
      out[i] = data[start + i] * track.gain;
  }
  return audio;
}
