// Artwork decomposition core. Pure functions over RGBA rasters, no DOM, so the
// same code runs in the worker, the review UI and Node tests.
//
// The built-in analyzer is a local computer-vision pass (background region
// growing, grouping, rule-based roles, push-pull fill). It is not a trained
// segmentation model: any future model (SAM, OCR, inpainting) only has to
// return the same Decomposition shape.
import type { Role } from "./auto.ts";

export type Raster = { width: number; height: number; data: Uint8ClampedArray };
export type Box = { x: number; y: number; width: number; height: number };
export type PartKind = "text" | "object" | "button" | "manual";
export type Part = {
  id: string;
  name: string;
  role: Role;
  kind: PartKind;
  /** Work-resolution frame mask, 1 = belongs to this part. */
  mask: Uint8Array;
  confidence: number;
  locked: boolean;
  /** false = keep these pixels in the background plate. */
  separate: boolean;
};
export type Decomposition = {
  /** Source size after orientation. */
  width: number;
  height: number;
  work: Raster;
  parts: Part[]; // foreground first, the plate is separate
  plate: Raster;
  /** 1 where the plate is an estimate, not original pixels. */
  filled: Uint8Array;
  transparent: boolean;
  confidence: number;
  warnings: string[];
};
export type Progress = (step: string, fraction: number) => void;
export type Analyzer = (
  source: Raster,
  signal: AbortSignal,
  progress?: Progress,
) => Promise<Decomposition>;

export const WORK = 1024;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function downscale(src: Raster, max = WORK): Raster {
  const s = Math.min(1, max / Math.max(src.width, src.height));
  const w = Math.max(1, Math.round(src.width * s)),
    h = Math.max(1, Math.round(src.height * s));
  if (w === src.width && h === src.height)
    return { width: w, height: h, data: new Uint8ClampedArray(src.data) };
  const out = new Uint8ClampedArray(w * h * 4),
    fx = src.width / w,
    fy = src.height / h,
    d = src.data;
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * fy),
      y1 = Math.max(y0 + 1, Math.floor((y + 1) * fy));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * fx),
        x1 = Math.max(x0 + 1, Math.floor((x + 1) * fx));
      let r = 0,
        g = 0,
        b = 0,
        a = 0,
        n = 0;
      for (let yy = y0; yy < y1; yy++) {
        let i = (yy * src.width + x0) * 4;
        for (let xx = x0; xx < x1; xx++, i += 4) {
          const al = d[i + 3];
          r += d[i] * al;
          g += d[i + 1] * al;
          b += d[i + 2] * al;
          a += al;
          n++;
        }
      }
      const o = (y * w + x) * 4;
      if (a) {
        out[o] = r / a;
        out[o + 1] = g / a;
        out[o + 2] = b / a;
      }
      out[o + 3] = a / n;
    }
  }
  return { width: w, height: h, data: out };
}

function blur3(src: Raster): Uint8ClampedArray {
  const { width: w, height: h, data } = src,
    out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      for (let c = 0; c < 4; c++) {
        let s = 0,
          n = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= w) continue;
            s += data[(yy * w + xx) * 4 + c];
            n++;
          }
        }
        out[o + c] = s / n;
      }
    }
  return out;
}

const l1 = (a: ArrayLike<number>, i: number, b: ArrayLike<number>, j: number) =>
  Math.abs(a[i] - b[j]) +
  Math.abs(a[i + 1] - b[j + 1]) +
  Math.abs(a[i + 2] - b[j + 2]) +
  Math.abs(a[i + 3] - b[j + 3]);

export function components(mask: Uint8Array, w: number, h: number) {
  const label = new Int32Array(w * h).fill(-1),
    stack = new Int32Array(w * h),
    areas: number[] = [];
  let count = 0;
  for (let s = 0; s < w * h; s++) {
    if (!mask[s] || label[s] >= 0) continue;
    let top = 0,
      area = 0;
    stack[top++] = s;
    label[s] = count;
    while (top) {
      const i = stack[--top];
      area++;
      const x = i % w,
        y = (i - x) / w;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          const j = yy * w + xx;
          if (mask[j] && label[j] < 0) {
            label[j] = count;
            stack[top++] = j;
          }
        }
      }
    }
    areas.push(area);
    count++;
  }
  return { label, areas, count };
}

/** Square (Chebyshev) dilation of a 0/1 mask in O(N). */
export function dilate(mask: Uint8Array, w: number, h: number, r: number) {
  if (r <= 0) return mask.slice();
  const tmp = new Uint8Array(w * h),
    out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let run = 0;
    for (let x = 0; x <= r && x < w; x++) run += mask[row + x];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = run > 0 ? 1 : 0;
      if (x + r + 1 < w) run += mask[row + x + r + 1];
      if (x - r >= 0) run -= mask[row + x - r];
    }
  }
  for (let x = 0; x < w; x++) {
    let run = 0;
    for (let y = 0; y <= r && y < h; y++) run += tmp[y * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = run > 0 ? 1 : 0;
      if (y + r + 1 < h) run += tmp[(y + r + 1) * w + x];
      if (y - r >= 0) run -= tmp[(y - r) * w + x];
    }
  }
  return out;
}

export function bounds(mask: Uint8Array, w: number, h: number): Box | undefined {
  let x0 = w,
    y0 = h,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (mask[y * w + x]) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  return x1 < 0
    ? undefined
    : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

function kmeans(colors: number[], k: number) {
  const n = colors.length / 3;
  const centers: number[][] = [];
  let m = [0, 0, 0];
  for (let i = 0; i < n; i++)
    for (let c = 0; c < 3; c++) m[c] += colors[i * 3 + c] / n;
  centers.push(m);
  while (centers.length < k) {
    let best = -1,
      far = -1;
    for (let i = 0; i < n; i++) {
      let near = Infinity;
      for (const c of centers)
        near = Math.min(
          near,
          Math.abs(colors[i * 3] - c[0]) +
            Math.abs(colors[i * 3 + 1] - c[1]) +
            Math.abs(colors[i * 3 + 2] - c[2]),
        );
      if (near > far) {
        far = near;
        best = i;
      }
    }
    if (far < 24) break;
    centers.push(colors.slice(best * 3, best * 3 + 3));
  }
  const owner = new Int32Array(n);
  for (let it = 0; it < 10; it++) {
    const sums = centers.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) {
      let near = Infinity;
      centers.forEach((c, j) => {
        const d =
          Math.abs(colors[i * 3] - c[0]) +
          Math.abs(colors[i * 3 + 1] - c[1]) +
          Math.abs(colors[i * 3 + 2] - c[2]);
        if (d < near) {
          near = d;
          owner[i] = j;
        }
      });
      const s = sums[owner[i]];
      s[0] += colors[i * 3];
      s[1] += colors[i * 3 + 1];
      s[2] += colors[i * 3 + 2];
      s[3]++;
    }
    sums.forEach((s, j) => {
      if (s[3]) centers[j] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]];
    });
  }
  const share = centers.map(() => 0);
  for (let i = 0; i < n; i++) share[owner[i]] += 1 / n;
  return centers.map((color, i) => ({ color, share: share[i] }));
}

/** Background estimate: transparency, or region growing from the border. */
export function background(work: Raster) {
  const { width: w, height: h, data } = work,
    N = w * h,
    bg = new Uint8Array(N);
  let clear = 0;
  for (let i = 0; i < N; i++) if (data[i * 4 + 3] < 250) clear++;
  if (clear > N * 0.02) {
    for (let i = 0; i < N; i++) bg[i] = data[i * 4 + 3] < 128 ? 1 : 0;
    return { bg, transparent: true };
  }
  const soft = blur3(work);
  const band = Math.max(1, Math.round(Math.min(w, h) * 0.012));
  const border: number[] = [],
    colors: number[] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (x < band || y < band || x >= w - band || y >= h - band) {
        const i = y * w + x;
        border.push(i);
        colors.push(soft[i * 4], soft[i * 4 + 1], soft[i * 4 + 2]);
      }
  const palette = kmeans(colors, 3);
  const steps: number[] = [];
  const ring = (i: number, j: number) => steps.push(l1(soft, i * 4, soft, j * 4));
  for (let x = 1; x < w; x++) {
    ring(x - 1, x);
    ring((h - 1) * w + x - 1, (h - 1) * w + x);
  }
  for (let y = 1; y < h; y++) {
    ring((y - 1) * w, y * w);
    ring((y - 1) * w + w - 1, y * w + w - 1);
  }
  steps.sort((a, b) => a - b);
  const limit = clamp(2.5 * (steps[steps.length >> 1] ?? 0) + 7, 9, 30);
  const near = (i: number) => {
    let best = Infinity,
      share = 0;
    for (const p of palette) {
      const d =
        Math.abs(soft[i * 4] - p.color[0]) +
        Math.abs(soft[i * 4 + 1] - p.color[1]) +
        Math.abs(soft[i * 4 + 2] - p.color[2]);
      if (d < best) {
        best = d;
        share = p.share;
      }
    }
    return { best, share };
  };
  const queue = new Int32Array(N);
  let head = 0,
    tail = 0;
  const seed = (i: number) => {
    if (bg[i]) return;
    bg[i] = 1;
    queue[tail++] = i;
  };
  for (const i of border) {
    const { best, share } = near(i);
    if (share >= 0.2 && best < 40) seed(i);
  }
  const grow = () => {
    while (head < tail) {
      const i = queue[head++],
        x = i % w,
        y = (i - x) / w;
      const visit = (j: number) => {
        if (!bg[j] && l1(soft, i * 4, soft, j * 4) < limit) {
          bg[j] = 1;
          queue[tail++] = j;
        }
      };
      if (x > 0) visit(i - 1);
      if (x < w - 1) visit(i + 1);
      if (y > 0) visit(i - w);
      if (y < h - 1) visit(i + w);
    }
  };
  grow();
  // Large enclosed areas in the background colors (inside frames or bands).
  const candidate = new Uint8Array(N);
  for (let i = 0; i < N; i++)
    if (!bg[i]) {
      const { best, share } = near(i);
      if (share >= 0.2 && best < 18) candidate[i] = 1;
    }
  const enclosed = components(candidate, w, h);
  for (let i = 0; i < N; i++)
    if (candidate[i] && enclosed.areas[enclosed.label[i]] > N * 0.02) seed(i);
  grow();
  return { bg, transparent: false };
}

const hash = (i: number) =>
  (Math.imul(i ^ 0x9e3779b9, 0x85ebca6b) >>> 0) / 4294967296 +
  (Math.imul(i * 7 + 13, 0xc2b2ae35) >>> 0) / 4294967296 -
  1;

/** Noise level of a raster, ignoring masked pixels (median neighbour diff). */
export function grain(src: Raster, skip?: (i: number) => boolean) {
  const { width: w, height: h, data } = src,
    samples: number[] = [];
  const stride = Math.max(1, Math.floor((w * h) / 6000));
  for (let i = w + 1; i < w * h - w - 1; i += stride) {
    if (skip?.(i)) continue;
    let d = 0;
    for (let c = 0; c < 3; c++)
      d += Math.abs(
        data[i * 4 + c] -
          (data[(i - 1) * 4 + c] +
            data[(i + 1) * 4 + c] +
            data[(i - w) * 4 + c] +
            data[(i + w) * 4 + c]) /
            4,
      );
    samples.push(d / 3);
  }
  samples.sort((a, b) => a - b);
  return Math.min(10, (samples[samples.length >> 1] ?? 0) * 1.2);
}

/** Push-pull fill of the holes; known pixels stay exact. */
export function pushPull(src: Raster, hole: Uint8Array, noise = 0): Raster {
  type Level = { w: number; h: number; p: Float32Array; wt: Float32Array };
  let w = src.width,
    h = src.height;
  const base: Level = {
    w,
    h,
    p: new Float32Array(w * h * 4),
    wt: new Float32Array(w * h),
  };
  for (let i = 0; i < w * h; i++) {
    if (hole[i]) continue;
    const a = src.data[i * 4 + 3] / 255;
    base.wt[i] = 1;
    base.p[i * 4] = src.data[i * 4] * a;
    base.p[i * 4 + 1] = src.data[i * 4 + 1] * a;
    base.p[i * 4 + 2] = src.data[i * 4 + 2] * a;
    base.p[i * 4 + 3] = a;
  }
  const levels = [base];
  while (w > 1 || h > 1) {
    const f = levels.at(-1)!,
      nw = Math.ceil(w / 2),
      nh = Math.ceil(h / 2);
    const c: Level = {
      w: nw,
      h: nh,
      p: new Float32Array(nw * nh * 4),
      wt: new Float32Array(nw * nh),
    };
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x,
          j = (y >> 1) * nw + (x >> 1);
        c.wt[j] += f.wt[i];
        for (let k = 0; k < 4; k++) c.p[j * 4 + k] += f.p[i * 4 + k];
      }
    for (let j = 0; j < nw * nh; j++)
      if (c.wt[j] > 1) {
        const k = 1 / c.wt[j];
        for (let q = 0; q < 4; q++) c.p[j * 4 + q] *= k;
        c.wt[j] = 1;
      }
    levels.push(c);
    w = nw;
    h = nh;
  }
  const top = levels.at(-1)!;
  if (top.wt[0] > 0) {
    for (let q = 0; q < 4; q++) top.p[q] /= top.wt[0];
    top.wt[0] = 1;
  }
  for (let l = levels.length - 2; l >= 0; l--) {
    const f = levels[l],
      c = levels[l + 1];
    for (let y = 0; y < f.h; y++) {
      const cy = clamp((y + 0.5) / 2 - 0.5, 0, c.h - 1),
        y0 = Math.floor(cy),
        y1 = Math.min(y0 + 1, c.h - 1),
        fy = cy - y0;
      for (let x = 0; x < f.w; x++) {
        const i = y * f.w + x,
          rest = 1 - f.wt[i];
        if (rest <= 0) continue;
        const cx = clamp((x + 0.5) / 2 - 0.5, 0, c.w - 1),
          x0 = Math.floor(cx),
          x1 = Math.min(x0 + 1, c.w - 1),
          fx = cx - x0;
        for (let q = 0; q < 4; q++) {
          const v =
            (c.p[(y0 * c.w + x0) * 4 + q] * (1 - fx) +
              c.p[(y0 * c.w + x1) * 4 + q] * fx) *
              (1 - fy) +
            (c.p[(y1 * c.w + x0) * 4 + q] * (1 - fx) +
              c.p[(y1 * c.w + x1) * 4 + q] * fx) *
              fy;
          f.p[i * 4 + q] += rest * v;
        }
        f.wt[i] = 1;
      }
    }
  }
  const out = new Uint8ClampedArray(src.data.length);
  for (let i = 0; i < src.width * src.height; i++) {
    if (!hole[i]) {
      for (let q = 0; q < 4; q++) out[i * 4 + q] = src.data[i * 4 + q];
      continue;
    }
    const a = base.p[i * 4 + 3];
    if (a <= 0) continue;
    const n = noise * hash(i);
    for (let q = 0; q < 3; q++) out[i * 4 + q] = base.p[i * 4 + q] / a + n;
    out[i * 4 + 3] = a * 255;
  }
  return { width: src.width, height: src.height, data: out };
}

const roleOrder: Role[] = [
  "CTA",
  "Headline",
  "Logo",
  "Product",
  "Artwork",
  "Background",
];
const uid = () =>
  globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2);

type Group = {
  area: number;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  sum: number[];
  sq: number[];
  inner: number;
  edge: number;
  subs: number;
  heights: number[];
  text: boolean;
};

/** Split the foreground into grouped parts with rule-based roles. */
export function groupParts(work: Raster, fgIn: Uint8Array): Part[] {
  const { width: w, height: h, data } = work,
    N = w * h;
  const fg = fgIn.slice();
  const raw = components(fg, w, h);
  const speck = Math.max(3, N * 0.00001);
  for (let i = 0; i < N; i++)
    if (fg[i] && raw.areas[raw.label[i]] < speck) fg[i] = 0;
  const r = Math.max(2, Math.round(0.012 * Math.min(w, h)));
  const grown = components(dilate(fg, w, h, r), w, h);
  const groups: Group[] = Array.from({ length: grown.count }, () => ({
    area: 0,
    x0: w,
    x1: -1,
    y0: h,
    y1: -1,
    sum: [0, 0, 0],
    sq: [0, 0, 0],
    inner: 0,
    edge: 0,
    subs: 0,
    heights: [],
    text: false,
  }));
  const rawBox = new Map<number, { y0: number; y1: number; g: number }>();
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!fg[i]) continue;
      const g = groups[grown.label[i]];
      g.area++;
      if (x < g.x0) g.x0 = x;
      if (x > g.x1) g.x1 = x;
      if (y < g.y0) g.y0 = y;
      if (y > g.y1) g.y1 = y;
      const rim =
        !x ||
        !y ||
        x === w - 1 ||
        y === h - 1 ||
        !fg[i - 1] ||
        !fg[i + 1] ||
        !fg[i - w] ||
        !fg[i + w];
      if (rim) g.edge++;
      // Colour spread from interior pixels only: anti-aliased rims of small
      // type blend with the background and would look like a photo.
      if (!rim || g.inner === 0) {
        if (!rim) g.inner++;
        for (let c = 0; c < 3; c++) {
          g.sum[c] += data[i * 4 + c];
          g.sq[c] += data[i * 4 + c] ** 2;
        }
      }
      const k = raw.label[i],
        b = rawBox.get(k);
      if (!b) rawBox.set(k, { y0: y, y1: y, g: grown.label[i] });
      else b.y1 = y;
    }
  for (const b of rawBox.values()) {
    groups[b.g].subs++;
    groups[b.g].heights.push(b.y1 - b.y0 + 1);
  }
  const std = (g: Group) => {
    const n = Math.max(1, g.inner);
    return Math.sqrt(
      Math.max(0, g.sq.reduce((s, q, c) => s + q / n - (g.sum[c] / n) ** 2, 0) / 3),
    );
  };
  for (const g of groups) {
    if (!g.area) continue;
    const per = g.edge / g.area,
      s = std(g),
      bh = g.y1 - g.y0 + 1;
    g.text =
      bh < 0.35 * h &&
      ((g.subs >= 2 && per > 0.16 && s < 60) ||
        (g.subs >= 4 && per > 0.1 && s < 70));
  }
  // Union text groups into lines and blocks of similar type size.
  const parent = groups.map((_, i) => i);
  const find = (i: number): number =>
    parent[i] === i ? i : (parent[i] = find(parent[i]));
  const box = (i: number) => {
    const g = groups[i];
    return { x0: g.x0, x1: g.x1, y0: g.y0, y1: g.y1 };
  };
  const ids = groups.map((g, i) => i).filter((i) => groups[i].text);
  const merged = new Map<number, ReturnType<typeof box>>();
  for (const i of ids) merged.set(i, box(i));
  let changed = true;
  while (changed) {
    changed = false;
    const roots = [...new Set(ids.map(find))];
    for (let a = 0; a < roots.length && !changed; a++)
      for (let b = a + 1; b < roots.length && !changed; b++) {
        const A = merged.get(roots[a])!,
          B = merged.get(roots[b])!;
        const ha = A.y1 - A.y0 + 1,
          hb = B.y1 - B.y0 + 1;
        const vo = Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0) + 1,
          ho = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0) + 1;
        const hgap = Math.max(A.x0, B.x0) - Math.min(A.x1, B.x1),
          vgap = Math.max(A.y0, B.y0) - Math.min(A.y1, B.y1);
        const ratio = Math.max(ha, hb) / Math.min(ha, hb);
        const sameLine =
          vo > 0.5 * Math.min(ha, hb) && hgap < 1.2 * Math.max(ha, hb) && ratio < 2.2;
        const stacked =
          ho > 0.3 * Math.min(A.x1 - A.x0, B.x1 - B.x0) &&
          vgap < 0.8 * Math.min(ha, hb) &&
          ratio < 2.2;
        if (sameLine || stacked) {
          parent[roots[b]] = roots[a];
          merged.set(roots[a], {
            x0: Math.min(A.x0, B.x0),
            x1: Math.max(A.x1, B.x1),
            y0: Math.min(A.y0, B.y0),
            y1: Math.max(A.y1, B.y1),
          });
          changed = true;
        }
      }
  }
  // Aggregate final clusters.
  type Cluster = {
    members: number[];
    area: number;
    text: boolean;
    x0: number;
    x1: number;
    y0: number;
    y1: number;
    std: number;
    fill: number;
    per: number;
  };
  const clusters = new Map<number, Cluster>();
  groups.forEach((g, i) => {
    if (!g.area) return;
    const k = find(i);
    const c = clusters.get(k) ?? {
      members: [],
      area: 0,
      text: g.text,
      x0: w,
      x1: -1,
      y0: h,
      y1: -1,
      std: 0,
      fill: 0,
      per: 0,
    };
    c.members.push(i);
    c.area += g.area;
    c.x0 = Math.min(c.x0, g.x0);
    c.x1 = Math.max(c.x1, g.x1);
    c.y0 = Math.min(c.y0, g.y0);
    c.y1 = Math.max(c.y1, g.y1);
    c.std += std(g) * g.area;
    c.per += g.edge;
    clusters.set(k, c);
  });
  const list = [...clusters.values()]
    .map((c) => {
      c.std /= c.area;
      c.per /= c.area;
      c.fill = c.area / ((c.x1 - c.x0 + 1) * (c.y1 - c.y0 + 1));
      return c;
    })
    .filter((c) => c.area >= N * (c.text ? 0.0002 : 0.0006))
    .sort((a, b) => b.area - a.area)
    .slice(0, 24);
  const owner = new Int32Array(grown.count).fill(-1);
  list.forEach((c, j) => c.members.forEach((m) => (owner[m] = j)));
  const masks = list.map(() => new Uint8Array(N));
  for (let i = 0; i < N; i++)
    if (fg[i]) {
      const j = owner[grown.label[i]];
      if (j >= 0) masks[j][i] = 1;
    }
  let products = 0;
  const parts = list.map((c, j): Part => {
    const bw = c.x1 - c.x0 + 1,
      bh = c.y1 - c.y0 + 1,
      cx = (c.x0 + c.x1) / 2 / w,
      cy = (c.y0 + c.y1) / 2 / h,
      a = c.area / N,
      aspect = bw / bh;
    const corner = (cx < 0.3 || cx > 0.7) && (cy < 0.3 || cy > 0.7);
    const top = cy < 0.3;
    let role: Role, kind: PartKind, name: string, confidence: number;
    let locked = false;
    if (
      !c.text &&
      c.fill > 0.7 &&
      aspect >= 1.6 &&
      aspect <= 9 &&
      a < 0.07 &&
      c.std > 18 &&
      c.per < 0.2 &&
      cy > 0.5
    ) {
      role = "CTA";
      kind = "button";
      name = "ปุ่ม CTA";
      confidence = 0.6;
    } else if (c.text) {
      kind = "text";
      if (corner && top && a < 0.02) {
        role = "Logo";
        name = "โลโก้";
        confidence = 0.4;
      } else if (cy > 0.82 && bh < 0.035 * h) {
        role = "Headline";
        name = "ข้อความเล็ก / เงื่อนไข";
        confidence = 0.5;
        locked = true;
      } else {
        role = "Headline";
        name = "ข้อความ";
        confidence = 0.65;
      }
    } else if (a < 0.03 && corner) {
      role = "Logo";
      kind = "object";
      name = "โลโก้";
      confidence = 0.45;
    } else if (a >= 0.012) {
      role = "Product";
      kind = "object";
      name = products ? "สินค้า " + (products + 1) : "สินค้า";
      confidence = products++ ? 0.55 : 0.7;
    } else {
      role = "Artwork";
      kind = "object";
      name = "กราฟิก";
      confidence = 0.4;
    }
    return {
      id: uid(),
      name,
      role,
      kind,
      mask: masks[j],
      confidence,
      locked,
      separate: true,
    };
  });
  const seen = new Map<string, number>();
  for (const p of parts) {
    if (p.role !== "Headline" && p.role !== "Artwork" && p.role !== "Logo")
      continue;
    const n = (seen.get(p.name) ?? 0) + 1;
    seen.set(p.name, n);
    if (n > 1) p.name += " " + n;
  }
  return sortParts(parts, w);
}

/** Foreground first; text by reading order. */
export function sortParts(parts: Part[], w: number) {
  const top = (p: Part) => {
    const i = p.mask.indexOf(1);
    return i < 0 ? 0 : Math.floor(i / w);
  };
  return parts
    .slice()
    .sort(
      (a, b) =>
        roleOrder.indexOf(a.role) - roleOrder.indexOf(b.role) ||
        top(a) - top(b),
    );
}

/** Union of separated parts, grown to cover anti-aliased halos. */
export function holes(dec: Pick<Decomposition, "work" | "parts">, grow = 2) {
  const { width: w, height: h } = dec.work,
    union = new Uint8Array(w * h);
  for (const p of dec.parts)
    if (p.separate)
      for (let i = 0; i < w * h; i++) if (p.mask[i]) union[i] = 1;
  return dilate(union, w, h, grow);
}

export function rebuild(dec: Decomposition) {
  dec.filled = holes(dec);
  const sigma = grain(dec.work, (i) => dec.filled[i] === 1);
  dec.plate = pushPull(dec.work, dec.filled, dec.transparent ? 0 : sigma);
  return dec;
}

/** Remove counters and gaps inside type so they show the plate behind. */
export function punchText(dec: Decomposition) {
  const { data } = dec.work,
    plate = dec.plate.data;
  for (const p of dec.parts) {
    if (p.kind !== "text") continue;
    for (let i = 0; i < p.mask.length; i++)
      if (p.mask[i] && l1(data, i * 4, plate, i * 4) < 36) p.mask[i] = 0;
  }
}

export function analyzeLocal(
  source: Raster,
  progress: Progress = () => {},
): Decomposition {
  progress("ย่อภาพสำหรับวิเคราะห์", 0.05);
  const work = downscale(source, WORK),
    { width: w, height: h } = work,
    N = w * h;
  progress("หาพื้นหลัง", 0.15);
  const { bg, transparent } = background(work);
  const fg = new Uint8Array(N);
  let bgCount = 0;
  for (let i = 0; i < N; i++) {
    fg[i] = bg[i] ? 0 : 1;
    bgCount += bg[i];
  }
  progress("จัดกลุ่มสินค้า ข้อความ และโลโก้", 0.4);
  const parts = groupParts(work, fg);
  const dec: Decomposition = {
    width: source.width,
    height: source.height,
    work,
    parts,
    plate: work,
    filled: new Uint8Array(N),
    transparent,
    confidence: 0,
    warnings: [],
  };
  progress("สร้าง Clean Plate", 0.65);
  rebuild(dec);
  punchText(dec);
  rebuild(dec);
  const share = bgCount / N;
  if (!transparent && share < 0.25)
    dec.warnings.push(
      "พื้นหลังมีรายละเอียดมากหรือภาพเต็มกรอบ ระบบแยกได้บางส่วน ควรตรวจและแก้ Mask หรือใช้ไฟล์ PSD",
    );
  if (!parts.length)
    dec.warnings.push(
      "ไม่พบองค์ประกอบที่แยกได้ชัดเจน ใช้ภาพเดิม หรือกดเพิ่มชิ้นใหม่แล้วระบายเอง",
    );
  dec.confidence =
    (transparent ? 0.9 : clamp((share - 0.15) / 0.5, 0.1, 0.9)) *
    (parts.length ? 1 : 0.3);
  progress("เสร็จ", 1);
  return dec;
}

/** Parts composited over the plate at work resolution (binary masks). */
export function recompose(dec: Decomposition, offsets?: Map<string, [number, number]>) {
  const { width: w, height: h, data } = dec.work,
    out = new Uint8ClampedArray(dec.plate.data);
  for (let k = dec.parts.length - 1; k >= 0; k--) {
    const p = dec.parts[k];
    if (!p.separate) continue;
    const [dx, dy] = offsets?.get(p.id) ?? [0, 0];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (!p.mask[i]) continue;
        const tx = x + dx,
          ty = y + dy;
        if (tx < 0 || ty < 0 || tx >= w || ty >= h) continue;
        const o = (ty * w + tx) * 4;
        for (let c = 0; c < 4; c++) out[o + c] = data[i * 4 + c];
      }
  }
  return { width: w, height: h, data: out };
}

/** 1 = identical to the work image. */
export function accuracy(dec: Decomposition) {
  const r = recompose(dec).data,
    d = dec.work.data;
  let sum = 0;
  for (let i = 0; i < d.length; i++) sum += Math.abs(r[i] - d[i]);
  return 1 - sum / d.length / 255;
}

export function brush(
  mask: Uint8Array,
  w: number,
  h: number,
  cx: number,
  cy: number,
  radius: number,
  value: 0 | 1,
) {
  const r2 = radius * radius;
  for (let y = Math.max(0, Math.floor(cy - radius)); y <= Math.min(h - 1, cy + radius); y++)
    for (let x = Math.max(0, Math.floor(cx - radius)); x <= Math.min(w - 1, cx + radius); x++)
      if ((x - cx) ** 2 + (y - cy) ** 2 <= r2) mask[y * w + x] = value;
}

export function mergeParts(dec: Decomposition, ids: string[]) {
  const chosen = dec.parts.filter((p) => ids.includes(p.id));
  if (chosen.length < 2) return dec;
  const [first, ...rest] = chosen;
  const mask = first.mask.slice();
  for (const p of rest) for (let i = 0; i < mask.length; i++) if (p.mask[i]) mask[i] = 1;
  return {
    ...dec,
    parts: dec.parts
      .filter((p) => !rest.includes(p))
      .map((p) =>
        p === first
          ? { ...p, mask, kind: p.kind === "text" && rest.every((r) => r.kind === "text") ? "text" : p.kind === "button" ? "button" : "object" as PartKind }
          : p,
      ),
  };
}

/** Center and scale of a source-pixel box inside a W×H screen (letterboxed). */
export function place(
  box: Box,
  sourceWidth: number,
  sourceHeight: number,
  W: number,
  H: number,
) {
  const k = Math.min(W / sourceWidth, H / sourceHeight);
  return {
    x: (W - sourceWidth * k) / 2 + (box.x + box.width / 2) * k,
    y: (H - sourceHeight * k) / 2 + (box.y + box.height / 2) * k,
    scale: 100 * k,
  };
}

function sampler(r: Raster) {
  const { width: w, height: h, data } = r;
  return (x: number, y: number, out: number[]) => {
    x = clamp(x, 0, w - 1);
    y = clamp(y, 0, h - 1);
    const x0 = Math.floor(x),
      y0 = Math.floor(y),
      x1 = Math.min(x0 + 1, w - 1),
      y1 = Math.min(y0 + 1, h - 1),
      fx = x - x0,
      fy = y - y0;
    for (let c = 0; c < 4; c++)
      out[c] =
        (data[(y0 * w + x0) * 4 + c] * (1 - fx) + data[(y0 * w + x1) * 4 + c] * fx) * (1 - fy) +
        (data[(y1 * w + x0) * 4 + c] * (1 - fx) + data[(y1 * w + x1) * 4 + c] * fx) * fy;
    return out;
  };
}
function maskSampler(mask: Uint8Array, w: number, h: number) {
  return (x: number, y: number) => {
    x = clamp(x, 0, w - 1);
    y = clamp(y, 0, h - 1);
    const x0 = Math.floor(x),
      y0 = Math.floor(y),
      x1 = Math.min(x0 + 1, w - 1),
      y1 = Math.min(y0 + 1, h - 1),
      fx = x - x0,
      fy = y - y0;
    return (
      (mask[y0 * w + x0] * (1 - fx) + mask[y0 * w + x1] * fx) * (1 - fy) +
      (mask[y1 * w + x0] * (1 - fx) + mask[y1 * w + x1] * fx) * fy
    );
  };
}

/** Full-resolution cutout: original RGB, refined and decontaminated edges. */
export function extract(source: Raster, dec: Decomposition, part: Part) {
  const { width: w, height: h } = dec.work,
    s = w / source.width;
  const b = bounds(part.mask, w, h);
  if (!b) return;
  const X0 = clamp(Math.floor((b.x - 2) / s), 0, source.width - 1),
    Y0 = clamp(Math.floor((b.y - 2) / s), 0, source.height - 1),
    X1 = clamp(Math.ceil((b.x + b.width + 2) / s), X0 + 1, source.width),
    Y1 = clamp(Math.ceil((b.y + b.height + 2) / s), Y0 + 1, source.height);
  const bw = X1 - X0,
    bh = Y1 - Y0,
    out = new Uint8ClampedArray(bw * bh * 4),
    m = maskSampler(part.mask, w, h),
    plate = sampler(dec.plate),
    B = [0, 0, 0, 0],
    src = source.data;
  for (let y = 0; y < bh; y++)
    for (let x = 0; x < bw; x++) {
      const sx = X0 + x,
        sy = Y0 + y,
        i = (sy * source.width + sx) * 4,
        o = (y * bw + x) * 4;
      const wx = (sx + 0.5) * s - 0.5,
        wy = (sy + 0.5) * s - 0.5;
      const a0 = m(wx, wy);
      if (a0 <= 0.001) continue;
      let a = 1;
      plate(wx, wy, B);
      if (a0 < 0.999) {
        const d =
          (Math.abs(src[i] - B[0]) + Math.abs(src[i + 1] - B[1]) + Math.abs(src[i + 2] - B[2])) / 3 +
          Math.abs(src[i + 3] - B[3]) / 2;
        a = smoothstep(4, 30, d);
      }
      if (!a) continue;
      const alpha = a * src[i + 3];
      if (a < 0.98 && B[3] > 128)
        for (let c = 0; c < 3; c++) out[o + c] = (src[i + c] - (1 - a) * B[c]) / a;
      else for (let c = 0; c < 3; c++) out[o + c] = src[i + c];
      out[o + 3] = alpha;
    }
  return {
    box: { x: X0, y: Y0, width: bw, height: bh },
    raster: { width: bw, height: bh, data: out } as Raster,
  };
}

/** Full-resolution clean plate: original pixels, estimates only where filled. */
export function fullPlate(source: Raster, dec: Decomposition): Raster {
  const { width: w, height: h } = dec.work,
    s = w / source.width,
    f = maskSampler(dec.filled, w, h),
    plate = sampler(dec.plate),
    P = [0, 0, 0, 0],
    src = source.data,
    out = new Uint8ClampedArray(src.length);
  const sigma = dec.transparent
    ? 0
    : grain(source, (i) => {
        const x = i % source.width,
          y = (i - x) / source.width;
        return f((x + 0.5) * s - 0.5, (y + 0.5) * s - 0.5) > 0;
      });
  for (let y = 0; y < source.height; y++)
    for (let x = 0; x < source.width; x++) {
      const i = (y * source.width + x) * 4;
      const wx = (x + 0.5) * s - 0.5,
        wy = (y + 0.5) * s - 0.5,
        k = f(wx, wy);
      if (k <= 0) {
        out[i] = src[i];
        out[i + 1] = src[i + 1];
        out[i + 2] = src[i + 2];
        out[i + 3] = src[i + 3];
        continue;
      }
      plate(wx, wy, P);
      const n = sigma * hash(i >> 2) * k;
      for (let c = 0; c < 3; c++) out[i + c] = src[i + c] * (1 - k) + P[c] * k + n;
      out[i + 3] = src[i + 3] * (1 - k) + P[3] * k;
    }
  return { width: source.width, height: source.height, data: out };
}

/** Average luma of opaque pixels, as analyze() in auto.ts reports it. */
export function brightness(r: Raster) {
  let sum = 0,
    n = 0;
  const step = Math.max(1, Math.floor((r.width * r.height) / 20000));
  for (let i = 0; i < r.width * r.height; i += step) {
    const o = i * 4;
    if (r.data[o + 3] > 160) {
      sum += r.data[o] * 0.213 + r.data[o + 1] * 0.715 + r.data[o + 2] * 0.072;
      n++;
    }
  }
  return n ? sum / n : 128;
}
