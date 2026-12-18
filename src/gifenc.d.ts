declare module "gifenc" {
  type Palette = number[][];
  export function GIFEncoder(): {
    writeFrame(
      data: Uint8Array,
      w: number,
      h: number,
      opt: { palette: Palette; delay: number; repeat: number },
    ): void;
    finish(): void;
    bytes(): Uint8Array<ArrayBuffer>;
  };
  export function quantize(p: Uint8ClampedArray, n: number): Palette;
  export function applyPalette(
    p: Uint8ClampedArray,
    palette: Palette,
  ): Uint8Array;
}
