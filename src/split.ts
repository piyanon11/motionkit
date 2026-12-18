// Browser glue for artwork decomposition: decode, worker calls, and turning an
// approved decomposition into assets and layers for both creation paths.
import {
  accuracy,
  bounds,
  brightness,
  place,
  type Box,
  type Decomposition,
  type Raster,
} from "./decomposition.ts";
import { asset, bitmap, type Assets } from "./assets.ts";
import { dimensions, layer, type Aspect, type Layer, type Project } from "./model.ts";
import type { Role, Smart, Item } from "./auto.ts";
import type { Stagebook } from "./choreo.ts";

export type Piece = {
  image: HTMLCanvasElement;
  box: Box;
  role: Role;
  name: string;
  locked: boolean;
  text: boolean;
  brightness: number;
};
export type Approved = {
  name: string;
  width: number;
  height: number;
  pieces: Piece[]; // front first
  plate: HTMLCanvasElement;
  original: HTMLCanvasElement;
  accuracy: number;
};

export const splittable = (f: File) => /\.(png|jpe?g|webp|avif)$/i.test(f.name);

export async function readRaster(file: File) {
  const im = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    if (im.width * im.height > 45e6) throw Error("ภาพใหญ่เกิน 45 ล้านพิกเซล");
    const ctx = bitmap(im.width, im.height, true);
    ctx.drawImage(im, 0, 0);
    const data = ctx.getImageData(0, 0, im.width, im.height).data;
    return { canvas: ctx.canvas, raster: { width: im.width, height: im.height, data } as Raster };
  } finally {
    im.close();
  }
}

export function toCanvas(r: Raster) {
  const ctx = bitmap(r.width, r.height);
  ctx.putImageData(new ImageData(new Uint8ClampedArray(r.data), r.width, r.height), 0, 0);
  return ctx.canvas;
}

type Reply =
  | { type: "progress"; step: string; fraction: number }
  | { type: "error"; message: string }
  | { type: "done"; dec?: Decomposition; pieces?: { id: string; box: Box; raster: Raster }[]; plate?: Raster };

/** One worker per review session. stop() cancels whatever is running. */
export function splitter() {
  const worker = new Worker(new URL("./decompose.worker.ts", import.meta.url), {
    type: "module",
  });
  let reject: ((e: Error) => void) | undefined;
  function call(message: unknown, progress: (step: string, fraction: number) => void, transfer: Transferable[] = []) {
    return new Promise<Extract<Reply, { type: "done" }>>((ok, fail) => {
      reject = fail;
      worker.onmessage = (e: MessageEvent<Reply>) => {
        const r = e.data;
        if (r.type === "progress") progress(r.step, r.fraction);
        else if (r.type === "error") fail(Error(r.message));
        else ok(r);
      };
      worker.onerror = (e) => fail(Error(e.message || "ตัววิเคราะห์ทำงานไม่สำเร็จ"));
      worker.postMessage(message, transfer);
    });
  }
  return {
    async analyze(source: Raster, progress: (step: string, fraction: number) => void) {
      const copy = new Uint8ClampedArray(source.data);
      const r = await call(
        { type: "analyze", source: { ...source, data: copy } },
        progress,
        [copy.buffer],
      );
      return r.dec!;
    },
    async refine(dec: Decomposition, progress: (step: string, fraction: number) => void) {
      return call({ type: "refine", dec }, progress);
    },
    stop() {
      worker.terminate();
      reject?.(Error("ยกเลิกแล้ว"));
    },
  };
}

export async function approve(
  name: string,
  original: HTMLCanvasElement,
  dec: Decomposition,
  run: ReturnType<typeof splitter>,
  progress: (step: string, fraction: number) => void,
): Promise<Approved> {
  const r = await run.refine(dec, progress);
  const pieces: Piece[] = [];
  for (const part of dec.parts) {
    const cut = r.pieces!.find((p) => p.id === part.id);
    if (!cut || !bounds(part.mask, dec.work.width, dec.work.height)) continue;
    pieces.push({
      image: toCanvas(cut.raster),
      box: cut.box,
      role: part.role,
      name: part.name,
      locked: part.locked,
      text: part.kind === "text",
      brightness: brightness(cut.raster),
    });
  }
  return {
    name,
    width: dec.width,
    height: dec.height,
    pieces,
    plate: toCanvas(r.plate!),
    original,
    accuracy: accuracy(dec),
  };
}

/** Canvas holding several pieces at their relative artwork positions. */
function merge(list: Piece[]) {
  const x0 = Math.min(...list.map((p) => p.box.x)),
    y0 = Math.min(...list.map((p) => p.box.y)),
    x1 = Math.max(...list.map((p) => p.box.x + p.box.width)),
    y1 = Math.max(...list.map((p) => p.box.y + p.box.height));
  if (list.length === 1) return list[0];
  const ctx = bitmap(x1 - x0, y1 - y0);
  for (const p of list) ctx.drawImage(p.image, p.box.x - x0, p.box.y - y0);
  return {
    ...list[0],
    image: ctx.canvas,
    box: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 },
    name: list.map((p) => p.name).join(" + "),
    locked: list.some((p) => p.locked),
    brightness: list.reduce((s, p) => s + p.brightness * p.box.width * p.box.height, 0) /
      list.reduce((s, p) => s + p.box.width * p.box.height, 0),
  };
}

function cover(image: HTMLCanvasElement, ratio: Aspect) {
  const [W, H] = dimensions(ratio),
    ctx = bitmap(W, H),
    k = Math.max(W / image.width, H / image.height) * 1.08;
  ctx.filter = `blur(${Math.round(Math.min(W, H) * 0.03)}px) brightness(0.94)`;
  ctx.drawImage(image, (W - image.width * k) / 2, (H - image.height * k) / 2, image.width * k, image.height * k);
  return ctx.canvas;
}

/** Source for compose(): a stagebook to keep the layout, or role items to re-layout. */
export function prepareSplit(approved: Approved, options: Smart) {
  const assets: Assets = {},
    name = approved.name;
  const add = (image: HTMLCanvasElement) => {
    const id = crypto.randomUUID();
    assets[id] = asset(image);
    return id;
  };
  if (options.layout !== "smart") {
    const book: Stagebook = {
      name: "OOH · " + name.replace(/\.[^.]+$/, ""),
      width: approved.width,
      height: approved.height,
      plate: add(approved.plate),
      original: add(approved.original),
      extend: add(cover(approved.plate, options.ratio)),
      pieces: approved.pieces.map((p) => ({
        asset: add(p.image),
        name: p.name,
        role: p.role,
        box: p.box,
        locked: p.locked,
        text: p.text,
      })),
    };
    return { items: [] as Item[], groups: [] as Item[][], assets, name, book };
  }
  // Re-layout: one item per role. Decorations go back into the plate so they
  // never become a hero shot of their own.
  const plate = bitmap(approved.plate.width, approved.plate.height);
  plate.drawImage(approved.plate, 0, 0);
  for (const p of approved.pieces)
    if (p.role === "Artwork") plate.drawImage(p.image, p.box.x, p.box.y);
  const items: Item[] = [];
  const make = (p: Piece, flat: boolean): Item => ({
    layer: { ...layer(add(p.image), p.name, 0, 0, 100, 5, items.length % 6), sourceRatio: options.ratio },
    role: p.role,
    flat,
    brightness: p.brightness,
  });
  // Fine print keeps its own layer so it never shrinks the headline or gets cropped.
  const legal = approved.pieces.filter(
    (p) => p.role === "Headline" && p.locked && p.box.height < approved.height * 0.05,
  );
  for (const role of ["Product", "Logo", "Headline", "CTA"] as Role[]) {
    const list = approved.pieces.filter((p) => p.role === role && !legal.includes(p));
    if (list.length) items.push(make(merge(list), false));
  }
  items.push(
    make(
      {
        image: plate.canvas,
        box: { x: 0, y: 0, width: approved.width, height: approved.height },
        role: "Background",
        name: "Clean Plate",
        locked: false,
        text: false,
        brightness: 128,
      },
      true,
    ),
  );
  const fine = legal.length ? merge(legal) : undefined;
  return {
    items,
    groups: [] as Item[][],
    assets,
    name,
    legal: fine && { asset: add(fine.image), name: fine.name, width: fine.image.width, height: fine.image.height },
  };
}

/** Add the approved pieces to an existing scene, exactly where they were. */
export function layersFromSplit(approved: Approved, p: Project) {
  const [W, H] = dimensions(p.ratio),
    assets: Assets = {},
    layers: Layer[] = [];
  const full = { x: 0, y: 0, width: approved.width, height: approved.height };
  const push = (image: HTMLCanvasElement, name: string, box: Box, hidden = false) => {
    const id = crypto.randomUUID();
    assets[id] = asset(image);
    const at = place(box, approved.width, approved.height, W, H);
    layers.push({
      ...layer(id, name, at.x, at.y, at.scale, p.duration, (layers.length + p.layers.length) % 6),
      sourceRatio: p.ratio,
      hidden,
    });
  };
  for (const piece of approved.pieces) push(piece.image, piece.role + " · " + piece.name, piece.box);
  push(approved.plate, "Background · Clean Plate", full);
  push(approved.original, "ต้นฉบับ (อ้างอิง · ซ่อนอยู่)", full, true);
  return { assets, layers };
}
