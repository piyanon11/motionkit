// Synthetic key visuals with known answers. These are test fixtures only and
// must never be shown as analysis results.
import type { Raster } from "../src/decomposition.ts";

export type Truth = {
  raster: Raster;
  background: (x: number, y: number) => [number, number, number];
  product: { cx: number; cy: number; r: number };
  logo: { x: number; y: number; w: number; h: number };
  text: { x: number; y: number; w: number; h: number };
  button: { x: number; y: number; w: number; h: number };
};

export function keyVisual(w = 640, h = 400, transparent = false): Truth {
  const data = new Uint8ClampedArray(w * h * 4);
  const background = (x: number, y: number): [number, number, number] => [
    30 + (60 * y) / h,
    70 + (80 * x) / w,
    170 + (50 * y) / h,
  ];
  const product = { cx: w * 0.34, cy: h * 0.52, r: h * 0.26 };
  const logo = { x: w * 0.04, y: h * 0.05, w: w * 0.08, h: h * 0.08 };
  const text = { x: w * 0.6, y: h * 0.3, w: w * 0.32, h: h * 0.09 };
  const button = { x: w * 0.62, y: h * 0.7, w: w * 0.26, h: h * 0.1 };
  const set = (x: number, y: number, c: number[], a = 1) => {
    const i = (y * w + x) * 4;
    for (let k = 0; k < 3; k++) data[i + k] = data[i + k] * (1 - a) + c[k] * a;
    data[i + 3] = Math.max(data[i + 3], a * 255);
  };
  const inside = (b: { x: number; y: number; w: number; h: number }, x: number, y: number) =>
    x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!transparent) set(x, y, background(x, y));
      // Product: shaded disc with soft anti-aliased edge.
      const d = Math.hypot(x + 0.5 - product.cx, y + 0.5 - product.cy);
      const cover = Math.max(0, Math.min(1, product.r - d + 0.5));
      if (cover > 0) {
        const shade = 0.6 + 0.4 * ((product.cy - y) / product.r);
        set(x, y, [235 * shade, 120 * shade, 40 + ((x * 7 + y * 3) % 30)], cover);
      }
      if (inside(logo, x, y)) set(x, y, [255, 255, 255]);
      // Text: five "letters", each a ring with an open counter.
      if (inside(text, x, y)) {
        const lw = text.w / 5,
          lx = (x - text.x) % lw,
          ly = y - text.y,
          stroke = text.h * 0.22;
        const letter = lx < lw * 0.75;
        const ring =
          lx < stroke || lx > lw * 0.75 - stroke || ly < stroke || ly > text.h - stroke;
        if (letter && ring) set(x, y, [250, 250, 245]);
      }
      if (inside(button, x, y)) {
        const label =
          y > button.y + button.h * 0.4 &&
          y < button.y + button.h * 0.6 &&
          x > button.x + button.w * 0.2 &&
          x < button.x + button.w * 0.8;
        set(x, y, label ? [20, 20, 20] : [255, 210, 0]);
      }
    }
  return { raster: { width: w, height: h, data }, background, product, logo, text, button };
}
