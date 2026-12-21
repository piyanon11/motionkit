import { dimensions, resolution } from "./model.ts";
import { useRef, useState, type ReactNode } from "react";
import { Download, X, Check } from "lucide-react";
import { Icon, Select } from "./controls.tsx";
import { render, type Format } from "./render.ts";
import type { Studio } from "./workspace.tsx";
export function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className="shade"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div role="dialog" aria-label={title} aria-modal className="dialog">
        <div className="row">
          <h2>{title}</h2>
          <Icon name="Close" onClick={close}>
            <X />
          </Icon>
        </div>
        {children}
      </div>
    </div>
  );
}
import { type Film, total } from "./story.ts";
export function Exporter({
  s,
  close,
  film,
}: {
  film: Film;
  s: Studio;
  close: () => void;
}) {
  const native = Math.max(...dimensions(s.p.ratio));
  const [format, setFormat] = useState<Format>("MP4"),
    [width, size] = useState(native),
    [progress, setProgress] = useState<number>(),
    [error, setError] = useState(""),
    [done, setDone] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const mp4 = format === "MP4",
    ae = format === "AE kit";
  const options = mp4
      ? native > 1280
        ? [native, 1280]
        : [native]
      : [640, 960, 480],
    display = (w: number) => resolution(s.p.ratio, w).join(" × ");
  async function start() {
    const req = new AbortController();
    controller.current = req;
    setError("");
    setDone(false);
    setProgress(0);
    try {
      const blob = await render(
        film,
        s.assets,
        format,
        width,
        req.signal,
        setProgress,
      );
      if (req.signal.aborted) return;
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download =
        (s.p.name || "ใครๆก็ทำ Motion ได้") +
        "." +
        (ae ? "zip" : format.toLowerCase());
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      setDone(true);
    } catch (e) {
      if (!req.signal.aborted) setError((e as Error).message);
    } finally {
      setProgress(undefined);
      controller.current = null;
    }
  }
  function cancel() {
    controller.current?.abort();
    close();
  }
  return (
    <Dialog title="Export" close={cancel}>
      <fieldset disabled={progress !== undefined}>
        <div className="segments">
          {(["MP4", "GIF", "AE kit"] as Format[]).map((f) => (
            <button
              key={f}
              className={f === format ? "active" : ""}
              onClick={() => {
                setFormat(f);
                size(f === "GIF" ? 640 : native);
                setError("");
                setDone(false);
              }}
            >
              {f}
            </button>
          ))}
        </div>
        {ae ? (
          <p>
            ชุดสำหรับ After Effects: Keyframe จริงพร้อม Easing, Mask, วิดีโอต้นฉบับ
            และเพลง แยก Comp ตามฉากพร้อม Transition แตก ZIP แล้วรัน Create
            Project.jsx (File › Scripts › Run Script File) หรือใช้ปลั๊กอิน MotionKit
            ระบบจะบันทึกเป็นไฟล์ .aep ให้ ข้อความมาเป็นภาพพร้อมเลเยอร์ข้อความที่แก้ได้
            (ซ่อนไว้) ส่วนแอนิเมชันตัวอักษรจะเป็นเฟรมสุดท้าย
          </p>
        ) : (
          <>
            <div className="row">
              Resolution
              <Select
                name="Resolution"
                value={display(width)}
                values={options.map(display)}
                change={(v) => {
                  size(options[options.map(display).indexOf(v)]);
                  setDone(false);
                }}
              />
            </div>
            <p>
              {film.scenes.length} ฉาก · {total(film)} seconds ·{" "}
              {mp4 ? "30 fps · H.264" : "10 fps · Loop forever"} · Rendered on
              this device{" "}
              {film.music && (
                <>
                  <br />
                  {mp4 && !film.music.muted && film.music.gain > 0
                    ? "♫ " + film.music.name + " · AAC"
                    : "ไม่รวมเสียง"}
                </>
              )}
            </p>
          </>
        )}
      </fieldset>
      {error && <p role="alert">{error}</p>}
      {progress != null ? (
        <>
          <progress max="1" value={progress} />
          <button className="full" onClick={cancel}>
            Cancel · {Math.round(progress * 100)}%
          </button>
        </>
      ) : (
        <button className="full primary" onClick={start}>
          {done ? <Check /> : <Download />}
          {done ? "Download again" : "Export " + (ae ? "ZIP" : format)}
        </button>
      )}
    </Dialog>
  );
}
