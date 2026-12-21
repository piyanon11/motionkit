import { looks, type Look } from "./direction.ts";
import { musicAsset, unlock } from "./media.ts";
import { compose, prepare, type Role } from "./auto.ts";
import { useState, useRef, useEffect, useMemo, type ReactNode } from "react";
import {
  Sparkles,
  Monitor,
  RotateCcw,
  Download,
  Plus,
  Settings2,
} from "lucide-react";
import { Dialog } from "./dialogs.tsx";
import { Player } from "./scenes.tsx";
import { Select } from "./controls.tsx";
import type { Smart } from "./auto.ts";
import { dimensions, type Aspect, clamp } from "./model.ts";
import { total, type Film } from "./story.ts";
import type { Assets } from "./assets.ts";
import "./ooh.css";
import type { Approved } from "./split.ts";

export function Setup({
  files,
  song,
  currentMusic,
  currentAssets,
  ratio,
  music,
  start,
  split,
}: {
  split?: Approved;
  files: File[];
  song?: File;
  currentMusic?: Film["music"];
  currentAssets: Assets;
  ratio: Aspect;
  music: boolean;
  start: (options: Smart, approved?: { project: Film; assets: Assets }) => void;
}) {
  const [look, direct] = useState<Look>("Impact"),
    [detailText, detail] = useState(""),
    [headline, write] = useState(""),
    [roles, assign] = useState<Record<number, Role>>({});
  const [screen, setScreen] = useState<string>(ratio),
    [w, width] = useState(dimensions(ratio)[0]),
    [h, height] = useState(dimensions(ratio)[1]),
    [seconds, set] = useState(15),
    [loop, cycle] = useState(true),
    [sync, beat] = useState(true),
    [layout, arrange] = useState<"keep" | "smart">("keep");
  const { boards } = useLibrary();
  const [id, pick] = useState("");
  const site = boards.find((b) => b.id === id);
  const custom = screen === "กำหนดเอง";
  const valid =
    !custom ||
    ([w, h].every((n) => n >= 64 && n <= 4096 && n % 2 === 0) &&
      w * h <= 8294400);
  const options = [
    ...new Set(["16:9", "9:16", "1080x1080", "1920x640", ratio, "กำหนดเอง"]),
  ];
  const label = (r: string) =>
    r === "กำหนดเอง"
      ? r
      : dimensions(r as Aspect).join(" × ") +
        (r.includes(":") ? " · " + r : "");
  const styles = (
    <div className="lookOptions">
      {looks.map((style, i) => (
        <button
          key={style}
          aria-pressed={style === look}
          onClick={() => direct(style)}
        >
          <i className={style} />
          {style}
          <small>
            {["คมชัด · ตัดเร็ว", "นุ่มนวล · แสงธรรมชาติ", "แสงเรือง · มิติลึก"][i]}
          </small>
        </button>
      ))}
    </div>
  );

  const [preview, review] = useState<{
    source: Awaited<ReturnType<typeof prepare>>;
    songAsset?: Assets[string];
    track?: Film["music"];
  }>();
  const [issue, report] = useState(""),
    [busy, wait] = useState(false);
  const settings: Smart = {
    look,
    headline,
    detailText,
    roles,
    ratio: custom ? `${w}x${h}` : (screen as Aspect),
    boardId: id || undefined,
    seconds,
    sync,
    loop,
    split,
    layout,
  };
  async function watch() {
    wait(true);
    report("");
    unlock();
    try {
      const source = await prepare(files, settings);
      const track = song
        ? {
            id: crypto.randomUUID(),
            name: song.name,
            gain: 1,
            offset: 0,
            muted: false,
          }
        : currentMusic;
      const songAsset = song
        ? await musicAsset(song)
        : track
          ? currentAssets[track.id]
          : undefined;
      review({ source, track, songAsset });
    } catch (e) {
      report((e as Error).message);
    } finally {
      wait(false);
    }
  }
  if (preview) {
    const { source, track, songAsset } = preview;
    let result;
    try {
      result = compose(
        source,
        settings,
        !track?.muted ? songAsset?.audio : undefined,
        track?.offset,
      );
    } catch (e) {
      return (
        <section className="review">
          <p>{(e as Error).message}</p>
          <button className="outline" onClick={() => review(undefined)}>
            กลับไปแก้ไข
          </button>
        </section>
      );
    }
    if (track && songAsset) result.assets[track.id] = songAsset;
    return (
      <section className="review">
        <Player
          key={look}
          scenes={result.project.scenes}
          assets={result.assets}
          to={seconds}
          music={track}
          loopBack={loop}
        />
        {styles}
        <div className="row">
          <button className="outline" onClick={() => review(undefined)}>
            กลับไปแก้ไข
          </button>
          <button
            className="primary"
            onClick={() =>
              start(settings, {
                project: { ...result.project, music: track },
                assets: result.assets,
              })
            }
          >
            ใช้แบบนี้
          </button>
        </div>
      </section>
    );
  }
  return (
    <fieldset disabled={busy} className="smart">
      <label className="libraryChoice">
        <strong>Plan B Media Library</strong>
        <select
          aria-label="Plan B Media Library"
          value={id}
          onChange={(e) => {
            const key = e.target.value;
            pick(key);
            const b = boards.find((x) => x.id === key);
            if (b) {
              setScreen("กำหนดเอง");
              width(b.width);
              height(b.height);
            }
          }}
        >
          <option value="">เลือกสื่อ หรือกำหนดขนาดจอเอง</option>
          {boards.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} · {b.width} × {b.height}
            </option>
          ))}
        </select>
      </label>
      {site && (
        <div className="pickedBoard">
          <Thumb board={site} />
          <small>
            {site.customSize ? "ขนาดที่บันทึกเอง" : "ขนาดร่าง · กรุณาตรวจสเปกจริง"}
            <br />
            เปิดดูได้ใน Auto Mock up
          </small>
        </div>
      )}
      <div className="row">
        <strong>
          <Monitor size={16} /> ขนาดจอ
        </strong>
        <Select
          name="ขนาดจอ"
          value={label(screen)}
          values={options.map(label)}
          change={(v) => setScreen(options[options.map(label).indexOf(v)])}
        />
      </div>
      {custom && (
        <div className="row customSize">
          <input
            type="number"
            aria-label="ความกว้าง"
            value={w || ""}
            onChange={(e) => width(+e.target.value)}
          />{" "}
          ×{" "}
          <input
            aria-label="ความสูง"
            type="number"
            value={h || ""}
            onChange={(e) => height(+e.target.value)}
          />{" "}
          px
        </div>
      )}
      {!valid && <p>ใช้เลขคู่ 64–4096 px รวมไม่เกิน 8,294,400 พิกเซล</p>}
      <strong>ความยาวงาน</strong>
      <div className="segments">
        {[6, 10, 15, 30].map((t) => (
          <button
            key={t}
            className={t === seconds ? "active" : ""}
            onClick={() => set(t)}
          >
            {t}s
          </button>
        ))}
      </div>
      {split && (
        <>
          <strong>การจัดองค์ประกอบ</strong>
          <div className="segments">
            <button
              className={layout === "keep" ? "active" : ""}
              onClick={() => arrange("keep")}
            >
              คง Layout เดิม
            </button>
            <button
              className={layout === "smart" ? "active" : ""}
              onClick={() => arrange("smart")}
            >
              ให้ระบบจัดใหม่
            </button>
          </div>
          <small>
            {layout === "keep"
              ? "ฉากปิดท้ายวางทุกชิ้นตรงตำแหน่งเดิม · จอสัดส่วนต่างกันจะเติมขอบด้วยพื้นหลังเบลอ · " +
                split.pieces.length +
                " เลเยอร์ · ประกอบกลับตรง " +
                (split.accuracy * 100).toFixed(1) +
                "%"
              : "แยกสินค้า โลโก้ ข้อความ CTA ไปจัดช็อตใหม่ตามขนาดจอ กราฟิกตกแต่งรวมกลับเข้าพื้นหลัง"}
          </small>
          {layout === "keep" &&
            (() => {
              const [sw, sh] = dimensions(settings.ratio);
              const gap = (sw / sh) / (split.width / split.height);
              return gap > 1.3 || gap < 0.77 ? (
                <small role="note" className="warnNote">
                  สัดส่วนจอต่างจาก Artwork มาก ภาพจะเหลือแถบกลางจอ แนะนำลอง “ให้ระบบจัดใหม่”
                </small>
              ) : null;
            })()}
        </>
      )}
      {styles}
      {(!split || layout === "smart") && <textarea
        className="campaignTitle"
        aria-label="Headline"
        rows={2}
        placeholder="ข้อความโฆษณา (ไม่บังคับ)"
        maxLength={96}
        value={headline}
        onChange={(e) => write(e.target.value)}
      />}
      {(!split || layout === "smart") && <details className="roleEdit">
        <summary>ข้อความช็อตรายละเอียด (ไม่บังคับ)</summary>
        <textarea
          className="campaignTitle"
          aria-label="Detail"
          rows={2}
          maxLength={96}
          placeholder="เว้นว่างเพื่อใช้ข้อความหลัก"
          value={detailText}
          onChange={(e) => detail(e.target.value)}
        />
      </details>}
      {!split && files.some((f) => !f.name.match(/\.psd$/i)) && (
        <details className="roleEdit">
          <summary>กำหนดหน้าที่ของไฟล์เอง</summary>
          {files.map((f, i) =>
            f.name.match(/\.psd$/i) ? null : (
              <label className="row" key={i}>
                <span className="truncate">{f.name}</span>
                <select
                  value={roles[i] ?? ""}
                  onChange={(e) =>
                    assign({ ...roles, [i]: e.target.value as Role })
                  }
                >
                  <option value="">วิเคราะห์อัตโนมัติ</option>
                  {[
                    "Product",
                    "Logo",
                    "Headline",
                    "CTA",
                    "Background",
                    "Artwork",
                  ].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            ),
          )}
        </details>
      )}
      <div className="row">
        <label>
          <input type="checkbox" checked={loop} onChange={() => cycle(!loop)} />{" "}
          วนภาพต่อเนื่อง
        </label>
        {music && (
          <label>
            <input
              type="checkbox"
              checked={sync}
              onChange={() => beat(!sync)}
            />{" "}
            Beat Sync
          </label>
        )}
      </div>
      {issue && <small role="alert">{issue}</small>}
      <div className="row smartActions">
        <button className="outline" disabled={!valid} onClick={watch}>
          {busy ? "กำลังสร้าง…" : "ดูตัวอย่าง"}
        </button>
        <button
          className="full primary"
          disabled={!valid}
          onClick={() => start(settings)}
        >
          <Sparkles />
          สร้าง Smart Auto Motion
        </button>
      </div>
      <small>สร้างงานใหม่แทนงานเดิม · แก้ไขต่อได้ทุกฉาก หรือกด Undo เพื่อย้อนกลับ</small>
    </fieldset>
  );
}

import {
  defaults,
  validSize,
  convex,
  projector,
  outputSize,
  type Board,
  type Quad,
} from "./boards.ts";
import { libraryWrite, libraryRead } from "./storage.ts";
import { render } from "./render.ts";
function useLibrary() {
  const [saved, set] = useState<Board[]>([]),
    [error, fail] = useState("");
  useEffect(() => {
    let alive = true;
    libraryRead()
      .then((list) => {
        if (alive) set(list);
      })
      .catch(() => fail("เปิดคลังที่บันทึกในเครื่องไม่ได้"));
    return () => {
      alive = false;
    };
  }, []);
  const boards = [
    ...defaults.map((b) => saved.find((x) => x.id === b.id) ?? b),
    ...saved.filter((x) => x.photo),
  ];
  async function write(board: Board, remove = false) {
    await libraryWrite(board, remove);
    set((old) => [
      ...old.filter((b) => b.id !== board.id),
      ...(remove ? [] : [board]),
    ]);
  }
  return { boards, write, error, saved };
}
function usePhoto(b: Board) {
  const [photo, set] = useState<{ file: Blob; url: string }>();
  useEffect(() => {
    if (!b.photo) return;
    const url = URL.createObjectURL(b.photo);
    set({ file: b.photo, url });
    return () => URL.revokeObjectURL(url);
  }, [b.photo]);
  return b.photo
    ? photo?.file === b.photo
      ? photo.url
      : undefined
    : import.meta.env.BASE_URL + (b.src ?? "boards/" + b.id + ".jpg");
}
function Thumb({ board }: { board: Board }) {
  return <img alt="" src={usePhoto(board)} />;
}
const freshFace = (): Quad => [
  [160, 90],
  [590, 90],
  [590, 332],
  [160, 332],
];
export function Mock({
  film,
  assets,
  close,
  remember,
}: {
  film: Film;
  assets: Assets;
  close: () => void;
  remember: (id: string) => void;
}) {
  const [w, h] = dimensions(film.scenes[0].ratio);
  const { boards, saved, write, error } = useLibrary();
  const [id, choose] = useState(
    film.boardId ?? (w < h ? "screen-916" : w / h > 2.3 ? "81" : "screen-169"),
  );
  const [draft, set] = useState<Board>(),
    [face, side] = useState(0),
    [query, filter] = useState(""),
    [message, tell] = useState(""),
    [progress, update] = useState<number>(),
    [long, size] = useState(1920),
    [saving, saveBusy] = useState(false);
  const [fill, stretch] = useState<boolean>();
  const source = boards.find((b) => b.id === id) ?? defaults[0];
  const board = useMemo(
      () => draft ?? (fill === undefined ? source : { ...source, fill }),
      [draft, source, fill],
    ),
    url = usePhoto(board);
  const [loaded, load] = useState<HTMLImageElement>();
  const image =
    loaded && loaded.getAttribute("src") === url ? loaded : undefined;
  const ref = useRef<HTMLCanvasElement>(null),
    controller = useRef<AbortController | null>(null);
  const busy = progress !== undefined;
  const editing = !!draft,
    valid = validSize(board.width, board.height) && !!board.name.trim();
  const filtered = boards.filter((b) =>
    b.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  useEffect(() => {
    if (!url) return;
    const im = new Image();
    im.onload = () => load(im);
    im.onerror = () => tell("อ่านภาพสถานที่ไม่ได้ ลองเลือกภาพอื่น");
    im.src = url;
    return () => {
      im.onload = im.onerror = null;
    };
  }, [url]);
  useEffect(() => () => controller.current?.abort(), []);
  const preview = useMemo(
    () => (image ? outputSize(image, 960) : [960, 540]),
    [image],
  );
  const present = useMemo(() => {
    let paint: ReturnType<typeof projector> | undefined;
    return (ctx: CanvasRenderingContext2D) => {
      if (!image || !ref.current || !valid) return;
      paint ??= projector(
        { board, image },
        ref.current.getContext("2d", { willReadFrequently: true })!,
      );
      paint(ctx);
    };
  }, [image, board, valid, busy]);
  function leave() {
    controller.current?.abort();
    if (boards.some((b) => b.id === id)) remember(id);
    close();
  }
  function select(next: string) {
    choose(next);
    stretch(undefined);
    set(undefined);
    side(0);
    tell("");
  }
  function edit(patch: Partial<Board>) {
    set({ ...board, ...patch });
  }
  async function save(remove = false) {
    saveBusy(true);
    try {
      await write(board, remove);
      select(remove && board.photo ? defaults[0].id : board.id);
      tell(remove ? "คืนค่าคลังแล้ว" : "บันทึกในคลังบนเครื่องนี้แล้ว");
    } catch {
      tell("บันทึกไม่ได้ ตรวจสอบพื้นที่จัดเก็บของเบราว์เซอร์");
    } finally {
      saveBusy(false);
    }
  }
  async function download() {
    if (!image || busy || controller.current) return;
    const job = new AbortController();
    controller.current = job;
    update(0);
    tell("");
    try {
      const blob = await render(film, assets, "MP4", long, job.signal, update, {
        board,
        image,
      });
      job.signal.throwIfAborted();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = (
        film.scenes[0].name +
        " - " +
        board.name +
        " - Mockup.mp4"
      ).replace(/[\\/:*?"<>|]/g, "-");
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      tell("ส่งออก MP4 แล้ว · " + board.name);
    } catch (e) {
      tell(job.signal.aborted ? "ยกเลิกการส่งออกแล้ว" : (e as Error).message);
    } finally {
      controller.current = null;
      update(undefined);
    }
  }
  function stage(canvas: ReactNode) {
    return (
      <div
        className="board"
        style={{
          aspectRatio: preview.join("/"),
          maxWidth: (55 * preview[0]) / preview[1] + "vh",
        }}
      >
        <div hidden>{canvas}</div>
        <canvas
          ref={ref}
          aria-label="ภาพจำลองป้าย"
          width={preview[0]}
          height={preview[1]}
        />
        {editing &&
          board.faces[face].map(([x, y], i) => (
            <button
              key={i}
              aria-label={"มุม " + (i + 1)}
              className="pin"
              style={{ left: x / 7.5 + "%", top: y / 4.22 + "%" }}
              onPointerDown={(e) =>
                e.currentTarget.setPointerCapture(e.pointerId)
              }
              onPointerMove={(e) => {
                if (
                  !e.currentTarget.hasPointerCapture(e.pointerId) ||
                  !ref.current
                )
                  return;
                const rect = ref.current.getBoundingClientRect();
                const faces = structuredClone(board.faces);
                faces[face][i] = [
                  clamp(((e.clientX - rect.x) * 750) / rect.width, 0, 750),
                  clamp(((e.clientY - rect.y) * 422) / rect.height, 0, 422),
                ];
                if (convex(faces[face])) edit({ faces });
              }}
            />
          ))}
      </div>
    );
  }
  return (
    <Dialog title="Auto Mock up" close={leave}>
      <div className="mediaLayout">
        <fieldset className="mediaRail" disabled={busy || editing}>
          <strong>Plan B Media Library</strong>
          <input
            type="search"
            aria-label="ค้นหาสื่อ"
            placeholder="ค้นหาสื่อ…"
            value={query}
            onChange={(e) => filter(e.target.value)}
          />
          <div className="mediaCards">
            {filtered.map((b) => (
              <button
                key={b.id}
                aria-pressed={board.id === b.id}
                onClick={() => select(b.id)}
              >
                <Thumb board={b} />
                <span>
                  {b.name}
                  <small>
                    {b.width} × {b.height} · {b.customSize ? "บันทึกเอง" : "ร่าง"}
                  </small>
                </span>
              </button>
            ))}
            {!filtered.length && <small>ไม่พบสื่อ</small>}
          </div>
          <label className="outline uploadSite">
            <Plus size={16} /> เพิ่มภาพสถานที่
            <input
              hidden
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f || busy || editing || saving) return;
                e.target.value = "";
                side(0);
                tell("");
                filter("");
                set({
                  id: crypto.randomUUID(),
                  name: f.name.replace(/\.[^.]+$/, ""),
                  width: w,
                  height: h,
                  faces: [freshFace()],
                  photo: f,
                  customSize: true,
                });
              }}
            />
          </label>
        </fieldset>
        <div className="mediaView">
          <div className="row">
            <strong>{board.name}</strong>
            <small>
              {board.faces.length} จอ · {total(film)}s
            </small>
          </div>
          {busy ? (
            <div className="renderProgress">
              <strong>กำลังส่งออก Mock up · {Math.round(progress * 100)}%</strong>
              <progress value={progress} max={1} />
              <button
                className="outline"
                onClick={() => controller.current?.abort()}
              >
                ยกเลิกการส่งออก
              </button>
            </div>
          ) : (
            <Player
              loopBack={film.loopBack}
              music={film.music}
              scenes={film.scenes}
              assets={assets}
              to={total(film)}
              stage={stage}
              present={present}
            />
          )}
          {!busy && (
            <div className="row siteRow">
              <label>
                <input
                  type="checkbox"
                  checked={!!board.fill}
                  onChange={() =>
                    editing ? edit({ fill: !board.fill }) : stretch(!board.fill)
                  }
                />{" "}
                ยืดเต็มป้าย
              </label>
              {!editing ? (
                <button
                  onClick={() => {
                    tell("");
                    set(board);
                  }}
                >
                  <Settings2 size={16} /> ตั้งค่าจอและมุม
                </button>
              ) : (
                <>
                  {board.faces.length > 1 && (
                    <Select
                      name="เลือกจอ"
                      value={"จอ " + (face + 1)}
                      values={board.faces.map((_, i) => "จอ " + (i + 1))}
                      change={(v) => side(Number(v.split(" ")[1]) - 1)}
                    />
                  )}
                  <button
                    title="คืนค่ามุมจอ"
                    onClick={() =>
                      edit({
                        faces: defaults.find((b) => b.id === board.id)
                          ?.faces ?? [freshFace()],
                      })
                    }
                  >
                    <RotateCcw size={16} />
                  </button>
                </>
              )}
            </div>
          )}
          {editing ? (
            <fieldset disabled={saving} className="boardEdit">
              <div className="row">
                {board.photo && (
                  <input
                    aria-label="ชื่อสื่อ"
                    value={board.name}
                    maxLength={55}
                    onChange={(e) => edit({ name: e.target.value })}
                  />
                )}
                <input
                  type="number"
                  aria-label="ความกว้างจอ"
                  value={board.width || ""}
                  onChange={(e) =>
                    edit({ width: +e.target.value, customSize: true })
                  }
                />{" "}
                ×
                <input
                  type="number"
                  aria-label="ความสูงจอ"
                  value={board.height || ""}
                  onChange={(e) =>
                    edit({ height: +e.target.value, customSize: true })
                  }
                />{" "}
                px
              </div>
              <small>
                {valid
                  ? "ลากจุดทั้งสี่ให้ตรงขอบจอ · ขนาดนี้ใช้สร้างงานใหม่ หากเปลี่ยนจะไม่ย่อขยายโปรเจกต์ปัจจุบัน"
                  : "ใส่ชื่อและขนาดเลขคู่ 64–4096 px รวมไม่เกิน 8,294,400 พิกเซล"}
              </small>
              <div className="row">
                {saved.some((b) => b.id === board.id) && (
                  <button
                    onClick={() => {
                      if (
                        confirm(
                          board.photo ? "ลบสื่อนี้ออกจากคลัง?" : "คืนค่าจอเริ่มต้น?",
                        )
                      )
                        void save(true);
                    }}
                  >
                    {board.photo ? "ลบสื่อ" : "คืนค่าเดิม"}
                  </button>
                )}
                <button onClick={() => select(id)}>ยกเลิก</button>
                <button
                  disabled={!valid || !image}
                  className="primary"
                  onClick={() => save()}
                >
                  บันทึกในคลัง
                </button>
              </div>
            </fieldset>
          ) : (
            !busy && (
              <>
                <div className="row exportBoard">
                  <Select
                    name="ขนาดไฟล์ Mock up"
                    value={long + " px"}
                    values={["1920 px", "1280 px"]}
                    change={(v) => size(parseInt(v))}
                  />
                  <button
                    className="primary"
                    disabled={!image}
                    onClick={download}
                  >
                    <Download size={17} /> Export Mock up MP4
                  </button>
                </div>
                <small>
                  {image && outputSize(image, long).join(" × ")} · 30 fps{" "}
                  {film.music && !film.music.muted && film.music.gain > 0
                    ? "· AAC"
                    : ""}{" "}
                  ·{" "}
                  {board.customSize
                    ? "ขนาดที่บันทึกเอง"
                    : "ขนาดร่าง โปรดตรวจสเปกจริง"}{" "}
                  {!board.photo && board.src && "ภาพประกอบจำลอง ไม่ใช่สถานที่จริง"}
                  {!board.photo && !board.src && (
                    <a
                      href="https://www.planbmedia.co.th/ooh/digital/"
                      target="_blank"
                      rel="noreferrer"
                    >
                      ภาพจาก Plan B Media
                    </a>
                  )}
                </small>
              </>
            )
          )}
          {(message || error) && <div role="status">{message || error}</div>}
        </div>
      </div>
    </Dialog>
  );
}
