// After Effects kit: assets + a script that rebuilds the film as an editable
// AE project with real keyframes, masks, footage and music, then saves an .aep.
// Everything the web editor shows maps onto stock AE features, so the script
// needs no plug-ins. Never evaluate user text inside the script: data is JSON.
import { animated, dimensions, posed } from "./model.ts";
import type { Assets } from "./assets.ts";
import { pixels } from "./paint.ts";
import { aeSweeps, aeTrack, aeWipes, maskShape, script } from "./aescript.ts";
import { schedule, total, type Film } from "./story.ts";

const aeBlend: Record<string, string> = {
  multiply: "MULTIPLY",
  screen: "SCREEN",
  overlay: "OVERLAY",
  darken: "DARKEN",
  lighten: "LIGHTEN",
  "color-dodge": "COLOR_DODGE",
  "color-burn": "COLOR_BURN",
  "hard-light": "HARD_LIGHT",
  "soft-light": "SOFT_LIGHT",
  difference: "DIFFERENCE",
  exclusion: "EXCLUSION",
  hue: "HUE",
  saturation: "SATURATION",
  color: "COLOR",
  luminosity: "LUMINOSITY",
  lighter: "ADD",
};
// PostScript names of the bundled web fonts; AE substitutes when missing.
const postscript: Record<string, [string, string]> = {
  "Noto Sans Thai": ["NotoSansThai-Regular", "NotoSansThai-Bold"],
  Kanit: ["Kanit-Regular", "Kanit-Bold"],
  Sarabun: ["Sarabun-Regular", "Sarabun-Bold"],
  Mali: ["Mali-Regular", "Mali-Bold"],
  Inter: ["Inter-Regular", "Inter-Black"],
};
const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const movieExt = (b?: Blob) =>
  b?.type.includes("quicktime") ? ".mov" : b?.type.includes("webm") ? ".webm" : ".mp4";
const audioExt = (b?: Blob) => (b?.type.includes("wav") ? ".wav" : ".mp3");

export async function aeKit(
  film: Film,
  assets: Assets,
  signal: AbortSignal,
  progress: (n: number) => void,
) {
  const { zipSync, strToU8 } = await import("fflate");
  const toPng = (c: HTMLCanvasElement) =>
    new Promise<Blob>((ok, fail) =>
      c.toBlob((b) => (b ? ok(b) : fail(Error("Cannot encode PNG")))),
    );
  const [width, height] = dimensions(film.scenes[0].ratio);
  const fps = film.scenes[0].fps;
  const files: Record<string, Uint8Array> = {};
  const save = async (path: string, blob: Blob) => {
    if (!files[path]) files[path] = new Uint8Array(await blob.arrayBuffer());
  };
  const notes = new Set<string>();
  const list = [];
  const count = film.scenes.reduce((a, s) => a + s.layers.length, 0);
  let done = 0;
  for (const { scene: p, start, fade } of schedule(film.scenes)) {
    const layers = [];
    for (const l of p.layers.slice().reverse()) {
      signal.throwIfAborted();
      const a = assets[l.asset];
      let path: string,
        video: { loop: boolean; duration: number; offset: number } | undefined;
      if (a?.movie && a.file) {
        path = "Assets/" + l.asset + movieExt(a.file);
        await save(path, a.file);
        video = { loop: !!l.repeatVideo, duration: a.movie.duration, offset: l.offset ?? 0 };
      } else {
        const image = pixels(l, assets, l.start + (l.text?.speed ?? 0));
        path =
          "Assets/" + (l.text || l.styles || l.mask ? l.id : l.asset) + ".png";
        // Masks are applied in AE so they stay editable: export the unmasked pixels.
        const raw = l.mask
          ? pixels({ ...l, mask: undefined }, assets, l.start + (l.text?.speed ?? 0))
          : image;
        await save(path, await toPng(raw));
        if (l.text && l.text.animation !== "None")
          notes.add("Text animation (" + l.text.animation + ") is exported as its final frame.");
      }
      const size = (() => {
        const im = pixels({ ...l, mask: undefined }, assets, l.start);
        return [im.width, im.height];
      })();
      const t = l.text,
        o = l.origin;
      layers.push({
        blend: l.blend && aeBlend[l.blend],
        name: l.name,
        path,
        video,
        start: l.start,
        end: l.end,
        enabled: !l.hidden,
        // The scene camera is folded into each layer's own keys.
        ...aeTrack(l, fps, p.camera?.length ? (t) => posed(p, p.layers.indexOf(l), t) : undefined),
        sweep: aeSweeps(l, size[0], size[1]),
        wipes: aeWipes(l, size[0], size[1]),
        anchor: l.anchor && [l.anchor.x, l.anchor.y],
        // AE's Transform effect has one skew with an axis: X shears along 0°, Y along 90°.
        skew: [
          ...(l.skewX ? [[-l.skewX, 0]] : []),
          ...(l.skewY ? [[l.skewY, 90]] : []),
        ],
        blur: p.motionBlur !== false && animated(l),
        mask: l.mask && {
          ...maskShape(l.mask, size[0], size[1]),
          feather: l.mask.feather,
          inverted: l.mask.invert,
        },
        text: t && {
          value: t.value,
          font: postscript[t.font][t.bold ? 1 : 0],
          size: t.size,
          tracking: t.tracking * 1000 / t.size,
          leading: t.size * t.leading,
          color: rgb(t.color),
          align: t.align,
        } || (o && {
          value: o.text,
          font: o.font.replace(/\s/g, ""),
          size: o.size,
          tracking: 0,
          leading: o.size * 1.2,
          color: rgb(o.color),
          align: o.align,
        }),
      });
      progress(++done / count);
    }
    const kind = p.transition?.kind ?? "Dissolve";
    list.push({
      layers,
      start,
      fade,
      kind,
      duration: p.duration,
      name: p.sceneName || "Scene " + (list.length + 1),
      bg: rgb(p.background ?? "#ffffff"),
    });
  }
  let music;
  const track = film.music;
  if (track && !track.muted && assets[track.id]?.file) {
    const path = "Assets/music" + audioExt(assets[track.id].file);
    await save(path, assets[track.id].file!);
    music = {
      path,
      name: track.name,
      offset: track.offset,
      db: track.gain > 0 ? 20 * Math.log10(track.gain) : -96,
    };
  }
  if (film.loopBack) notes.add("The loop-back fade to the first frame is not rebuilt.");
  files["Project.json"] = strToU8(JSON.stringify(film, null, 2));
  const data = JSON.stringify({
    width,
    height,
    duration: total(film),
    fps,
    name: film.scenes[0].name,
    list,
    music,
  }).replace(
    /[\u007f-￿]/g,
    (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
  );
  files["Create Project.jsx"] = strToU8(script(data));
  files["README.txt"] = strToU8(readme([...notes]));
  return new Blob([new Uint8Array(zipSync(files, { level: 0 }))], {
    type: "application/zip",
  });
}

function readme(notes: string[]) {
  return `MotionKit → After Effects
=========================
1. Unzip this folder (keep Assets next to the script).
2. In After Effects: File > Scripts > Run Script File... and pick "Create Project.jsx".
   (Or use the MotionKit panel: Window > Extensions > MotionKit.)
3. The script builds one comp per scene plus a main comp, with real keyframes,
   easing, masks, video footage and music, then saves an .aep next to this file.

Each text layer comes as a pixel layer (exact look) and a hidden editable AE text
layer with the same keyframes. Turn the editable one on to retype; AE substitutes
fonts that are not installed (Kanit, Sarabun, Mali, Noto Sans Thai, Inter are free
on Google Fonts).
${notes.length ? "\nNot rebuilt in this kit:\n" + notes.map((n) => "- " + n).join("\n") + "\n" : ""}`;
}

