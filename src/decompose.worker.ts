// Runs analysis and full-resolution extraction off the main thread. The source
// raster stays here between the two steps; nothing is written to storage.
import {
  analyzeLocal,
  extract,
  fullPlate,
  type Decomposition,
  type Raster,
} from "./decomposition.ts";

let source: Raster | undefined;
self.onmessage = (e: MessageEvent) => {
  const msg = e.data;
  try {
    if (msg.type === "analyze") {
      source = msg.source as Raster;
      const dec = analyzeLocal(source, (step, fraction) =>
        postMessage({ type: "progress", step, fraction }),
      );
      postMessage({ type: "done", dec });
    } else if (msg.type === "refine") {
      if (!source) throw Error("ไม่พบภาพต้นฉบับ ลองวิเคราะห์ใหม่");
      const dec = msg.dec as Decomposition;
      const pieces = [];
      const list = dec.parts.filter((p) => p.separate);
      for (const [i, p] of list.entries()) {
        postMessage({
          type: "progress",
          step: "ตัดชิ้นงานความละเอียดเต็ม · " + p.name,
          fraction: (i + 1) / (list.length + 2),
        });
        const cut = extract(source, dec, p);
        if (cut) pieces.push({ id: p.id, ...cut });
      }
      postMessage({ type: "progress", step: "สร้าง Clean Plate ความละเอียดเต็ม", fraction: 0.95 });
      const plate = fullPlate(source, dec);
      postMessage({ type: "done", pieces, plate });
    }
  } catch (err) {
    postMessage({ type: "error", message: (err as Error).message });
  }
};
