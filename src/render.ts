import { projector, outputSize, type Presentation } from "./boards.ts";
import { Composer, chunk } from "./media.ts";
import { bitmap, type Assets } from "./assets.ts";
import { resolution } from "./model.ts";
import { type Film, total } from "./story.ts";
import { aeKit } from "./aekit.ts";
export type Format = "MP4" | "GIF" | "AE kit";
export const canvasBlob = (c: HTMLCanvasElement) =>
  new Promise<Blob>((ok, fail) =>
    c.toBlob((b) => (b ? ok(b) : fail(Error("Cannot encode PNG")))),
  );
const tick = () => new Promise<void>((ok) => setTimeout(ok, 0));
export async function render(
  film: Film,
  assets: Assets,
  format: Format,
  width: number,
  signal: AbortSignal,
  progress: (n: number) => void,
  presentation?: Presentation,
) {
  const p = film.scenes[0];
  if (format === "AE kit") return aeKit(film, assets, signal, progress);
  const ad = bitmap(
    ...resolution(p.ratio, width),
    !!presentation || format === "GIF",
  );
  const out = presentation
    ? bitmap(...outputSize(presentation.image, width))
    : ad;
  const project = presentation ? projector(presentation, out) : undefined;
  const fps = format === "GIF" ? 10 : p.fps,
    n = Math.round(total(film) * fps);
  const composer = new Composer();
  const frame = async (f: number) => {
    signal.throwIfAborted();
    await composer.render(ad, film.scenes, assets, f / fps, film.loopBack);
    project?.(ad);
    progress((f + 1) / n);
  };
  if (format === "GIF") {
    const { GIFEncoder, quantize, applyPalette } = await import("gifenc");
    const enc = GIFEncoder();
    const { width: iw, height: ih } = out.canvas;
    for (let f = 0; f < n; f++) {
      await frame(f);
      const data = out.getImageData(0, 0, iw, ih).data,
        palette = quantize(data, 256);
      enc.writeFrame(applyPalette(data, palette), iw, ih, {
        palette,
        delay: 1000 / fps,
        repeat: 0,
      });
      await tick();
    }
    composer.dispose();
    enc.finish();
    return new Blob([enc.bytes()], { type: "image/gif" });
  }
  const {
    AudioBufferSource,
    canEncodeAudio,
    CanvasSource,
    Mp4OutputFormat,
    Output,
    BufferTarget,
    canEncodeVideo,
  } = await import("mediabunny");
  const bitrate = width >= 1920 ? 12000000 : 6000000;
  if (
    !(await canEncodeVideo("avc", {
      width: out.canvas.width,
      height: out.canvas.height,
      bitrate,
    }))
  )
    throw Error(
      "H.264 encoding is unavailable. Try Chrome on desktop or choose GIF.",
    );
  const target = new BufferTarget(),
    output = new Output({ format: new Mp4OutputFormat(), target });
  const source = new CanvasSource(out.canvas, { codec: "avc", bitrate });
  output.addVideoTrack(source, { frameRate: fps });
  const track = film.music,
    buffer =
      track && !track.muted && track.gain > 0
        ? assets[track.id]?.audio
        : undefined;
  let sound: InstanceType<typeof AudioBufferSource> | undefined;
  if (buffer) {
    if (
      !(await canEncodeAudio("aac", {
        numberOfChannels: 2,
        sampleRate: buffer.sampleRate,
      }))
    ) {
      const { registerAacEncoder } = await import("@mediabunny/aac-encoder");
      registerAacEncoder();
    }
    sound = new AudioBufferSource({ codec: "aac", bitrate: 192000 });
    output.addAudioTrack(sound);
  }
  await output.start();
  try {
    for (let f = 0; f < n; f++) {
      await frame(f);
      await source.add(f / fps, 1 / fps);
      if (sound && buffer && track && f % 15 === 0) {
        const step = buffer.sampleRate / fps;
        await sound.add(
          chunk(
            track,
            buffer,
            Math.round(f * step),
            Math.round(Math.min(15, n - f) * step),
          ),
        );
      }
      if (f % 5 === 0) await tick();
    }
    await output.finalize();
  } catch (e) {
    await output.cancel().catch(() => {});
    throw e;
  } finally {
    composer.dispose();
  }
  return new Blob([target.buffer!], { type: "video/mp4" });
}
