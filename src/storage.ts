import { asset, bitmap, type Assets } from "./assets.ts";
import { canvasBlob } from "./render.ts";
import type { Project } from "./model.ts";
import { migrate, type Film } from "./story.ts";
import { musicAsset, movieAsset } from "./media.ts";
const db = () =>
  new Promise<IDBDatabase>((ok, fail) => {
    const r = indexedDB.open("motionkit-v1", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("studio");
    r.onerror = () => fail(r.error);
    r.onsuccess = () => ok(r.result);
  });
const blobs = new WeakMap<HTMLCanvasElement, Promise<Blob>>();
export async function save(project: Film, assets: Assets) {
  const images: Record<string, Blob> = {};
  const movies: Record<string, Blob> = {};
  const music = project.music ? assets[project.music.id].file : undefined;
  for (const l of project.scenes.flatMap((s) => s.layers)) {
    if (l.text) continue;
    const item = assets[l.asset];
    if (item.movie) {
      movies[l.asset] = item.file!;
      continue;
    }
    const im = item.image;
    if (!blobs.has(im)) blobs.set(im, canvasBlob(im));
    images[l.asset] = await blobs.get(im)!;
  }
  const store = await db();
  await new Promise<void>((ok, fail) => {
    const tx = store.transaction("studio", "readwrite");
    tx.objectStore("studio").put({ project, images, movies, music }, "current");
    tx.oncomplete = () => ok();
    tx.onabort = () => fail(tx.error);
  });
  store.close();
}
export async function load() {
  const store = await db();
  const value = await new Promise<
    | {
        music?: Blob;
        movies?: Record<string, Blob>;
        project: Project | Film;
        images: Record<string, Blob>;
      }
    | undefined
  >((ok, fail) => {
    const r = store.transaction("studio").objectStore("studio").get("current");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
  store.close();
  if (!value) return;
  const assets: Assets = {};
  for (const [id, b] of Object.entries(value.images)) {
    const im = await createImageBitmap(b),
      ctx = bitmap(im.width, im.height);
    ctx.drawImage(im, 0, 0);
    im.close();
    assets[id] = asset(
      ctx.canvas,
      ["phones", "flow", "sky", "clouds"].includes(id),
    );
    blobs.set(ctx.canvas, Promise.resolve(b));
  }
  const project = migrate(value.project);
  if (project.music && value.music)
    assets[project.music.id] = await musicAsset(value.music);
  for (const [id, file] of Object.entries(value.movies ?? {}))
    assets[id] = await movieAsset(file);
  return { project, assets };
}

import type { Board } from "./boards.ts";
export async function libraryWrite(board: Board, remove = false) {
  const store = await db();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = store.transaction("studio", "readwrite"),
        s = tx.objectStore("studio"),
        key = "board/" + board.id;
      if (remove) s.delete(key);
      else s.put(board, key);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    store.close();
  }
}
export async function libraryRead() {
  const store = await db();
  try {
    return await new Promise<Board[]>((resolve, reject) => {
      const r = store
        .transaction("studio")
        .objectStore("studio")
        .getAll(IDBKeyRange.bound("board/", "board/\uffff"));
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  } finally {
    store.close();
  }
}
