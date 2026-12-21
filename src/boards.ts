export type Point = [number, number];
export type Quad = [Point, Point, Point, Point];
export type Board = {
  id: string;
  name: string;
  width: number;
  height: number;
  faces: Quad[];
  photo?: Blob;
  customSize?: boolean;
  fill?: boolean;
  /** Built-in picture under public/ when it is not boards/<id>.jpg. */
  src?: string;
};
export const defaults: Board[] = [
  {
    id: "screen-169",
    name: "จอแนวนอน 16:9",
    width: 1920,
    height: 1080,
    src: "boards/screen-169.svg",
    faces: [
      [
        [200, 62],
        [540, 84],
        [540, 262],
        [200, 272],
      ],
    ],
  },
  {
    id: "screen-916",
    name: "จอแนวตั้ง 9:16",
    width: 1080,
    height: 1920,
    src: "boards/screen-916.svg",
    faces: [
      [
        [318, 75],
        [432, 81],
        [432, 280],
        [318, 286],
      ],
    ],
  },
  {
    id: "81",
    name: "Bravo BKK",
    width: 1920,
    height: 768,
    faces: [
      [
        [136, 173],
        [441, 163],
        [441, 296],
        [136, 278],
      ],
    ],
  },
  {
    id: "30",
    name: "Parc Paragon",
    width: 1920,
    height: 864,
    faces: [
      [
        [512, 151],
        [707, 100],
        [735, 200],
        [522, 229],
      ],
    ],
  },
  {
    id: "49",
    name: "The District Em",
    width: 1080,
    height: 2160,
    faces: [
      [
        [485, 14],
        [624, 14],
        [624, 306],
        [485, 306],
      ],
      [
        [328, 164],
        [414, 164],
        [414, 345],
        [328, 345],
      ],
    ],
  },
  {
    id: "53",
    name: "Exchange Tower",
    width: 1080,
    height: 1080,
    faces: [
      [
        [148, 51],
        [320, 9],
        [320, 157],
        [150, 185],
      ],
      [
        [320, 9],
        [473, 20],
        [474, 164],
        [320, 157],
      ],
    ],
  },
  {
    id: "64",
    name: "Twin Tube+",
    width: 360,
    height: 1920,
    faces: [
      [
        [316, 34],
        [364, 34],
        [362, 280],
        [315, 280],
      ],
      [
        [386, 34],
        [434, 34],
        [433, 280],
        [385, 280],
      ],
    ],
  },
  {
    id: "92",
    name: "SO Bangkok",
    width: 540,
    height: 1920,
    faces: [
      [
        [375, 15],
        [443, 16],
        [444, 256],
        [375, 256],
      ],
    ],
  },
];
export function validSize(w: number, h: number) {
  return (
    [w, h].every((n) => n >= 64 && n <= 4096 && n % 2 === 0) && w * h <= 8294400
  );
}
export function convex(q: Quad) {
  return q.every(([x, y], i) => {
    const [a, b] = q[(i + 1) % 4],
      [c, d] = q[(i + 2) % 4];
    return (a - x) * (d - y) - (b - y) * (c - x) > 5;
  });
}
// Invert the unit-square to billboard homography, up to a common scale.
export function inverse([[a, b], [c, d], [e, f], [g, h]]: Quad) {
  const x = a - c + e - g,
    y = b - d + f - h,
    det = (c - e) * (h - f) - (g - e) * (d - f);
  const u = (x * (h - f) - y * (g - e)) / det,
    v = ((c - e) * y - (d - f) * x) / det;
  const A = c - a + c * u,
    B = g - a + g * v,
    D = d - b + d * u,
    E = h - b + h * v;
  return [
    E - b * v,
    a * v - B,
    B * b - a * E,
    b * u - D,
    A - a * u,
    a * D - A * b,
    D * v - E * u,
    B * u - A * v,
    A * E - B * D,
  ];
}
export type Presentation = { board: Board; image: HTMLImageElement };
export function outputSize(
  image: HTMLImageElement,
  long: number,
): [number, number] {
  const scale = long / Math.max(image.naturalWidth, image.naturalHeight);
  const even = (v: number) => Math.max(2, 2 * Math.round((v * scale) / 2));
  return [even(image.naturalWidth), even(image.naturalHeight)];
}
// Build a pixel map once. Preview and H.264 export use identical screen geometry.
export function projector(
  { board, image }: Presentation,
  out: CanvasRenderingContext2D,
) {
  const { width: w, height: h } = out.canvas;
  out.drawImage(image, 0, 0, w, h);
  const faces = board.faces.map(
    (face) => face.map(([x, y]) => [(x * w) / 750, (y * h) / 422]) as Quad,
  );
  // A shared patch prevents one angled face's bounding box from erasing its neighbour.
  const q = faces.flat();
  const xs = q.map((p) => p[0]),
    ys = q.map((p) => p[1]);
  const left = Math.floor(Math.min(...xs)),
    top = Math.floor(Math.min(...ys)),
    width = Math.ceil(Math.max(...xs)) - left,
    height = Math.ceil(Math.max(...ys)) - top;
  const pixels = out.getImageData(left, top, width, height);

  const coords = new Float32Array(2 * width * height).fill(-1);
  for (const face of faces) {
    const [a, b, c, d, e, f, g, j, k] = inverse(face);
    for (let i = 0; i < width * height; i++) {
      const x = left + (i % width) + 0.5,
        y = top + Math.floor(i / width) + 0.5,
        z = g * x + j * y + k;
      const u = (a * x + b * y + c) / z,
        v = (d * x + e * y + f) / z;
      if (u < 0 || u > 1 || v < 0 || v > 1) continue;
      coords[i * 2] = u;
      coords[i * 2 + 1] = v;
    }
  }
  return (src: CanvasRenderingContext2D) => {
    const { width: sw, height: sh } = src.canvas;
    const data = src.getImageData(0, 0, sw, sh).data;
    const ratio = sw / sh / (board.width / board.height);
    const sx = board.fill ? 1 : Math.max(1, 1 / ratio),
      sy = board.fill ? 1 : Math.max(1, ratio);

    const dst = pixels.data;
    for (let i = 0; i < coords.length; i += 2) {
      if (coords[i] < 0) continue;
      const u = (coords[i] - 0.5) * sx + 0.5,
        v = (coords[i + 1] - 0.5) * sy + 0.5;
      const p = i * 2;
      if (u < 0 || v < 0 || u > 1 || v > 1) {
        dst[p] = 16;
        dst[p + 1] = 19;
        dst[p + 2] = 23;
        continue;
      }
      const X = u * (sw - 1),
        Y = v * (sh - 1),
        ix = Math.floor(X),
        iy = Math.floor(Y);
      const l = (iy * sw + ix) * 4,
        r = ix + 1 < sw ? l + 4 : l,
        next = iy + 1 < sh ? sw * 4 : 0;
      const tx = X - ix,
        ty = Y - iy;
      for (let ch = 0; ch < 3; ch++)
        dst[p + ch] =
          (data[l + ch] * (1 - tx) + data[r + ch] * tx) * (1 - ty) +
          (data[l + next + ch] * (1 - tx) + data[r + next + ch] * tx) * ty;
    }
    out.putImageData(pixels, left, top);
  };
}
