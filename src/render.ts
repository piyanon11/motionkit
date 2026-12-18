import { projector, outputSize, type Presentation } from "./boards.ts";
import { Composer, chunk } from "./media.ts";
import { bitmap, type Assets } from "./assets.ts";
import { sample, dimensions, resolution } from "./model.ts";
import { pixels } from "./paint.ts";
import { type Film, total, schedule } from "./story.ts";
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
// Proof-of-concept bridge. Bake transforms on frame boundaries to avoid
// substituting AE easing for the web editor's curves. Never evaluate user text.
async function aeKit(
  film: Film,
  assets: Assets,
  signal: AbortSignal,
  progress: (n: number) => void,
) {
  const { zipSync, strToU8 } = await import("fflate");
  const [width, height] = dimensions(film.scenes[0].ratio);
  const files: Record<string, Uint8Array> = {};
  const list = [];
  const slots = schedule(film.scenes);
  const count = film.scenes.reduce((a, s) => a + s.layers.length, 0);
  let done = 0;
  for (const { scene: p, start, fade } of slots) {
    const layers = [];
    for (const l of p.layers.slice().reverse()) {
      signal.throwIfAborted();
      const image = pixels(l, assets, l.start + (l.text?.speed ?? 0));
      const path = "Assets/" + (l.text || l.styles ? l.id : l.asset) + ".png";
      if (!files[path])
        files[path] = new Uint8Array(
          await (await canvasBlob(image)).arrayBuffer(),
        );
      const keys = [];
      for (let f = Math.ceil(l.start * p.fps); f < l.end * p.fps; f++) {
        const t = f / p.fps,
          { x, y, scale, rotation, opacity } = sample(l, t);
        keys.push([t, [x, y], [scale, scale], rotation, opacity]);
      }
      layers.push({
        name: l.name,
        path,
        keys,
        start: l.start,
        end: l.end,
        enabled: !l.hidden,
      });
      progress(++done / count);
    }
    const bg = p.background ?? "#ffffff";
    list.push({
      layers,
      start,
      fade,
      duration: p.duration,
      name: p.sceneName || "Scene " + (list.length + 1),
      bg: [1, 3, 5].map((i) => parseInt(bg.slice(i, i + 2), 16) / 255),
    });
  }
  files["Project.json"] = strToU8(JSON.stringify(film, null, 2));
  const data = JSON.stringify({
    width,
    height,
    duration: total(film),
    fps: film.scenes[0].fps,
    name: film.scenes[0].name,
    list,
  }).replace(
    /[\u007f-\uffff]/g,
    (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
  );
  const jsx = `(function(){
 var data=${data}, base=File($.fileName).parent;
 app.beginUndoGroup("Import Motion");
 try{
 if(!app.project)app.newProject();
 var main=app.project.items.addComp(data.name,data.width,data.height,1,data.duration,data.fps);
 for(var s=0;s<data.list.length;s++){var scene=data.list[s],comp=app.project.items.addComp(scene.name,data.width,data.height,1,scene.duration,data.fps);
 comp.layers.addSolid(scene.bg,"Canvas",data.width,data.height,1,scene.duration);
 for(var i=0;i<scene.layers.length;i++){
 var l=scene.layers[i], item=app.project.importFile(new ImportOptions(File(base.fsName+"/"+l.path)));
 var layer=comp.layers.add(item);layer.name=l.name;layer.enabled=l.enabled;
 layer.inPoint=l.start;layer.outPoint=l.end;
 var group=layer.property("ADBE Transform Group");
 var props=["ADBE Position","ADBE Scale","ADBE Rotate Z","ADBE Opacity"];
 for(var j=0;j<props.length;j++){
 var times=[],values=[],same=true;
 for(var k=0;k<l.keys.length;k++){
 times.push(l.keys[k][0]);values.push(l.keys[k][j+1]);
 if(String(values[k])!==String(values[0]))same=false;
 }
 if(values.length){var prop=group.property(props[j]);if(same)prop.setValue(values[0]);else prop.setValuesAtTimes(times,values);}
 }
 }
 var page=main.layers.add(comp);page.startTime=scene.start;
 if(scene.fade){var fade=page.property("ADBE Transform Group").property("ADBE Opacity");fade.setValueAtTime(scene.start,0);fade.setValueAtTime(scene.start+scene.fade,100);}
 }
 main.openInViewer();
 }finally{app.endUndoGroup();}
})();`;
  files["Create Project.jsx"] = strToU8(jsx);
  return new Blob([new Uint8Array(zipSync(files, { level: 0 }))], {
    type: "application/zip",
  });
}
