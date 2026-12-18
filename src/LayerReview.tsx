// AI Layer Review: check, correct and approve a decomposition before anything
// touches the project. Cancel or "ใช้ภาพเดิม" leaves the project unchanged.
import { useEffect, useMemo, useRef, useState } from "react";
import { Brush, Eraser, Lock, Unlock, Merge, Plus, Eye, EyeOff, Move } from "lucide-react";
import {
  bounds,
  brush,
  mergeParts,
  rebuild,
  recompose,
  accuracy,
  sortParts,
  type Decomposition,
  type Part,
} from "./decomposition.ts";
import type { Role } from "./auto.ts";
import { approve, readRaster, splitter, type Approved } from "./split.ts";

const roles: Role[] = ["Product", "Logo", "Headline", "CTA", "Artwork"];
const roleName: Record<Role, string> = {
  Product: "สินค้า",
  Logo: "โลโก้",
  Headline: "ข้อความ",
  CTA: "CTA",
  Artwork: "กราฟิก",
  Background: "พื้นหลัง",
};
const views = ["Original", "Separated", "Clean Plate", "ตรวจประกอบกลับ"] as const;
type View = (typeof views)[number];

export function LayerReview({
  file,
  back,
  done,
}: {
  file: File;
  back: () => void;
  done: (approved: Approved) => void;
}) {
  const run = useMemo(() => splitter(), [file]);
  const [dec, setDec] = useState<Decomposition>();
  const [initial, keep] = useState<Decomposition>();
  const [original, setOriginal] = useState<HTMLCanvasElement>();
  const [status, setStatus] = useState<{ step: string; fraction: number } | undefined>({
    step: "เปิดภาพ",
    fraction: 0,
  });
  const [error, fail] = useState("");
  const [view, setView] = useState<View>("Separated");
  const [selected, select] = useState("");
  const [picked, pick] = useState<string[]>([]);
  const [tool, setTool] = useState<"add" | "erase" | "move">("add");
  const [size, setSize] = useState(14);
  const [showFill, setShowFill] = useState(true);
  const [version, bump] = useState(0);
  const offsets = useRef(new Map<string, [number, number]>());
  const ref = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const { raster, canvas } = await readRaster(file);
        if (!alive) return;
        setOriginal(canvas);
        const d = await run.analyze(raster, (step, fraction) => alive && setStatus({ step, fraction }));
        if (!alive) return;
        keep(structuredClone(d));
        setDec(d);
        select(d.parts[0]?.id ?? "");
        setStatus(undefined);
      } catch (e) {
        if (alive) fail((e as Error).message);
      }
    })();
    return () => {
      alive = false;
      run.stop();
    };
  }, [run]);

  // Rebuild the plate after edits (work resolution, main thread).
  const dirty = useRef(false);
  useEffect(() => {
    if (!dec || !dirty.current) return;
    const t = setTimeout(() => {
      dirty.current = false;
      rebuild(dec);
      bump((v) => v + 1);
    }, 250);
    return () => clearTimeout(t);
  }, [dec, version]);

  const score = useMemo(() => (dec && !dirty.current ? accuracy(dec) : undefined), [dec, version]);

  useEffect(() => {
    const c = ref.current;
    if (!c || !dec) return;
    const { width: w, height: h } = dec.work;
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d")!;
    const img = ctx.createImageData(w, h),
      out = img.data;
    const checker = (i: number) => {
      const x = i % w,
        y = (i - x) / w;
      return ((x >> 4) + (y >> 4)) % 2 ? 58 : 38;
    };
    const sel = dec.parts.find((p) => p.id === selected);
    if (view === "Original") out.set(dec.work.data);
    else if (view === "Clean Plate") {
      out.set(dec.plate.data);
      if (showFill)
        for (let i = 0; i < w * h; i++)
          if (dec.filled[i]) {
            out[i * 4] = out[i * 4] * 0.6 + 255 * 0.4;
            out[i * 4 + 2] = out[i * 4 + 2] * 0.6 + 200 * 0.4;
          }
    } else if (view === "ตรวจประกอบกลับ") out.set(recompose(dec, offsets.current).data);
    else {
      for (let i = 0; i < w * h; i++) {
        const g = checker(i);
        out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = g;
        out[i * 4 + 3] = 255;
      }
      for (let k = dec.parts.length - 1; k >= 0; k--) {
        const p = dec.parts[k];
        if (!p.separate) continue;
        for (let i = 0; i < w * h; i++) {
          if (!p.mask[i]) continue;
          const a = dec.work.data[i * 4 + 3] / 255;
          for (let c = 0; c < 3; c++)
            out[i * 4 + c] = out[i * 4 + c] * (1 - a) + dec.work.data[i * 4 + c] * a;
        }
      }
    }
    if (sel && (view === "Original" || view === "Separated"))
      for (let i = 0; i < w * h; i++)
        if (sel.mask[i]) {
          out[i * 4] = out[i * 4] * 0.55 + 102 * 0.45;
          out[i * 4 + 1] = out[i * 4 + 1] * 0.55 + 255 * 0.45;
          out[i * 4 + 2] = out[i * 4 + 2] * 0.55 + 214 * 0.45;
        }
    ctx.putImageData(img, 0, 0);
  }, [dec, view, selected, version, showFill]);

  if (error)
    return (
      <section className="layerReview">
        <p role="alert">แยกเลเยอร์ไม่สำเร็จ · {error}</p>
        <button className="primary" onClick={back}>
          กลับไปใช้ภาพเดิม
        </button>
      </section>
    );
  if (!dec || status)
    return (
      <section className="layerReview">
        <p>{status?.step ?? "กำลังเตรียม"}…</p>
        <progress value={status?.fraction ?? 0} max={1} />
        <small>ประมวลผลในเครื่องนี้ ไม่ส่งไฟล์ออกจากเบราว์เซอร์</small>
        <button
          className="outline"
          onClick={() => {
            run.stop();
            back();
          }}
        >
          ยกเลิก
        </button>
      </section>
    );

  const sel = dec.parts.find((p) => p.id === selected);
  function edit(next: Decomposition, plate = true) {
    if (plate) dirty.current = true;
    setDec({ ...next, parts: next.parts.slice() });
    bump((v) => v + 1);
  }
  function patch(id: string, change: Partial<Part>, plate = false) {
    edit({ ...dec!, parts: dec!.parts.map((p) => (p.id === id ? { ...p, ...change } : p)) }, plate);
  }
  function point(e: React.PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * dec!.work.width,
      y: ((e.clientY - r.top) / r.height) * dec!.work.height,
    };
  }
  function stroke(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!sel || sel.locked) return;
    const { x, y } = point(e);
    if (tool === "move") {
      const last = drag.current ?? { x, y };
      const [dx, dy] = offsets.current.get(sel.id) ?? [0, 0];
      offsets.current.set(sel.id, [Math.round(dx + x - last.x), Math.round(dy + y - last.y)]);
      drag.current = { x, y };
      bump((v) => v + 1);
      return;
    }
    brush(sel.mask, dec!.work.width, dec!.work.height, x, y, size, tool === "add" ? 1 : 0);
    if (tool === "add")
      for (const p of dec!.parts)
        if (p !== sel && !p.locked)
          brush(p.mask, dec!.work.width, dec!.work.height, x, y, size, 0);
    dirty.current = true;
    bump((v) => v + 1);
  }
  const busy = !!status;
  const empty = (p: Part) => !bounds(p.mask, dec.work.width, dec.work.height);
  return (
    <section className="layerReview" aria-busy={busy}>
      <div className="row reviewHead">
        <div className="segments">
          {views.map((v) => (
            <button
              key={v}
              className={v === view ? "active" : ""}
              onClick={() => {
                setView(v);
                if (v === "ตรวจประกอบกลับ") setTool("move");
                else if (tool === "move") setTool("add");
              }}
            >
              {v}
            </button>
          ))}
        </div>
        <small>
          ความมั่นใจรวม {Math.round(dec.confidence * 100)}%
          {score !== undefined && <> · ประกอบกลับตรงต้นฉบับ {(score * 100).toFixed(1)}%</>}
        </small>
      </div>
      {dec.warnings.map((w) => (
        <p className="warn" key={w}>
          {w}
        </p>
      ))}
      <div className="reviewBody">
        <div className="reviewStage">
          <canvas
            ref={ref}
            className={sel?.locked ? "locked" : tool}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = null;
              stroke(e);
            }}
            onPointerMove={(e) => {
              if (e.buttons) stroke(e);
            }}
            onPointerUp={() => {
              drag.current = null;
              if (dirty.current) edit(dec);
            }}
          />
          <div className="row tools">
            <button aria-pressed={tool === "add"} onClick={() => setTool("add")} title="ระบายเพิ่มเข้าชิ้นที่เลือก">
              <Brush size={15} /> ระบายเพิ่ม
            </button>
            <button aria-pressed={tool === "erase"} onClick={() => setTool("erase")} title="ลบออกจากชิ้นที่เลือก">
              <Eraser size={15} /> ลบ
            </button>
            <button
              aria-pressed={tool === "move"}
              onClick={() => {
                setTool("move");
                setView("ตรวจประกอบกลับ");
              }}
              title="ลากชิ้นงานเพื่อดูรอยบนพื้นหลัง (ไม่บันทึกตำแหน่ง)"
            >
              <Move size={15} /> ลองขยับ
            </button>
            <label>
              ขนาดแปรง
              <input type="range" min={2} max={60} value={size} onChange={(e) => setSize(+e.target.value)} />
            </label>
            {view === "Clean Plate" && (
              <label>
                <input type="checkbox" checked={showFill} onChange={() => setShowFill(!showFill)} /> แสดงพื้นที่ที่ระบบเติม
              </label>
            )}
            {offsets.current.size > 0 && (
              <button
                onClick={() => {
                  offsets.current.clear();
                  bump((v) => v + 1);
                }}
              >
                คืนตำแหน่ง
              </button>
            )}
          </div>
          <small>
            พื้นที่สีชมพูใน Clean Plate คือส่วนที่ระบบประมาณขึ้นใหม่ ไม่ใช่ข้อมูลต้นฉบับ ตรวจก่อนใช้งานจริง
          </small>
        </div>
        <div className="parts">
          {dec.parts.map((p) => (
            <div
              key={p.id}
              className={"part" + (p.id === selected ? " active" : "") + (p.separate ? "" : " off")}
              onClick={() => select(p.id)}
            >
              <div className="row">
                <input
                  type="checkbox"
                  aria-label={"เลือก " + p.name + " เพื่อรวม"}
                  checked={picked.includes(p.id)}
                  onClick={(e) => e.stopPropagation()}
                  onChange={() =>
                    pick(picked.includes(p.id) ? picked.filter((x) => x !== p.id) : [...picked, p.id])
                  }
                />
                <input
                  className="partName"
                  value={p.name}
                  disabled={p.locked}
                  onChange={(e) => patch(p.id, { name: e.target.value })}
                />
                <button
                  title={p.separate ? "แยกเป็นเลเยอร์ · กดเพื่อคืนให้พื้นหลัง" : "อยู่ในพื้นหลัง · กดเพื่อแยก"}
                  aria-label={p.separate ? "คืนให้พื้นหลัง" : "แยกเป็นเลเยอร์"}
                  onClick={(e) => {
                    e.stopPropagation();
                    patch(p.id, { separate: !p.separate }, true);
                  }}
                >
                  {p.separate ? <Eye size={15} /> : <EyeOff size={15} />}
                </button>
                <button
                  title={p.locked ? "ล็อกอยู่ · ตำแหน่งและขนาดตรงต้นฉบับ มีแค่ Fade" : "ล็อกส่วนสำคัญ"}
                  aria-label={p.locked ? "ปลดล็อก" : "ล็อก"}
                  aria-pressed={p.locked}
                  onClick={(e) => {
                    e.stopPropagation();
                    patch(p.id, { locked: !p.locked });
                  }}
                >
                  {p.locked ? <Lock size={15} /> : <Unlock size={15} />}
                </button>
              </div>
              <div className="row">
                <select
                  value={p.role}
                  disabled={p.locked}
                  onChange={(e) => patch(p.id, { role: e.target.value as Role })}
                >
                  {roles.map((r) => (
                    <option key={r} value={r}>
                      {r} · {roleName[r]}
                    </option>
                  ))}
                </select>
                <small>{empty(p) ? "ว่าง" : "มั่นใจ " + Math.round(p.confidence * 100) + "%"}</small>
              </div>
            </div>
          ))}
          <div className="row">
            <button
              className="outline"
              disabled={picked.length < 2}
              onClick={() => {
                edit(mergeParts(dec, picked));
                select(picked[0]);
                pick([]);
              }}
            >
              <Merge size={15} /> รวมชิ้นที่เลือก
            </button>
            <button
              className="outline"
              onClick={() => {
                const p: Part = {
                  id: crypto.randomUUID(),
                  name: "ชิ้นใหม่",
                  role: "Artwork",
                  kind: "manual",
                  mask: new Uint8Array(dec.work.width * dec.work.height),
                  confidence: 1,
                  locked: false,
                  separate: true,
                };
                edit({ ...dec, parts: sortParts([p, ...dec.parts], dec.work.width) }, false);
                select(p.id);
                setTool("add");
                if (view === "ตรวจประกอบกลับ") setView("Separated");
              }}
            >
              <Plus size={15} /> เพิ่มชิ้นใหม่
            </button>
          </div>
          <button
            className="outline"
            onClick={() => {
              const d = structuredClone(initial!);
              offsets.current.clear();
              setDec(d);
              select(d.parts[0]?.id ?? "");
              bump((v) => v + 1);
            }}
          >
            เริ่มจากผลวิเคราะห์ใหม่
          </button>
        </div>
      </div>
      <small>
        ตัววิเคราะห์ในเครื่อง (Computer Vision แบบกฎ ยังไม่ใช่โมเดล SAM/OCR) ข้อความในภาพยังเป็นพิกเซลเดิม
        ระบบไม่สร้างข้อความโฆษณาใหม่ ชิ้นที่ล็อกจะอยู่ตำแหน่งเดิมพอดีและใช้เพียง Fade
      </small>
      <div className="row">
        <button
          className="outline"
          onClick={() => {
            run.stop();
            back();
          }}
        >
          ใช้ภาพเดิม (ไม่แยก)
        </button>
        <button
          className="primary"
          disabled={!dec.parts.some((p) => p.separate && !empty(p))}
          onClick={async () => {
            try {
              const clean = { ...dec, parts: dec.parts.filter((p) => !empty(p)) };
              rebuild(clean);
              setStatus({ step: "ตัดชิ้นงานความละเอียดเต็ม", fraction: 0 });
              done(
                await approve(file.name, original!, clean, run, (step, fraction) => setStatus({ step, fraction })),
              );
            } catch (e) {
              fail((e as Error).message);
            }
          }}
        >
          ยืนยันเลเยอร์
        </button>
      </div>
    </section>
  );
}
