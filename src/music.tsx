import { beats } from "./rhythm.ts";
import { useLayoutEffect, useRef, type PointerEvent } from "react";
import {
  AudioLines,
  Music2,
  Volume2,
  VolumeX,
  Trash2,
  GripVertical,
} from "lucide-react";
import { Icon, drag, Slider } from "./controls.tsx";
import type { MasterProps } from "./master.tsx";
import type { Assets } from "./assets.ts";
import { clamp, round } from "./model.ts";
import { total } from "./story.ts";
import "./music.css";
const peaks = new WeakMap<AudioBuffer, Float32Array>();
function waveform(audio: AudioBuffer) {
  if (peaks.has(audio)) return peaks.get(audio)!;
  const points = new Float32Array(Math.ceil(audio.length / 240));
  for (let ch = 0; ch < audio.numberOfChannels; ch++) {
    const data = audio.getChannelData(ch);
    for (let i = 0; i < data.length; i++) {
      const k = Math.floor(i / 240);
      points[k] = Math.max(points[k], Math.abs(data[i]));
    }
  }
  peaks.set(audio, points);
  return points;
}
export function MusicLane({
  m,
  assets,
  scrub,
}: {
  m: MasterProps;
  assets: Assets;
  scrub: (e: PointerEvent) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const track = m.film.music,
    d = total(m.film),
    audio = track ? assets[track.id]?.audio : undefined;
  useLayoutEffect(() => {
    const canvas = ref.current;
    if (!canvas || !audio || !track) return;
    const points = waveform(audio);
    const marks = d <= 60 ? beats(audio, track.offset, d) : [];
    function render() {
      const c = canvas!,
        w = (c.width = Math.min(c.clientWidth * 2, 16000)),
        h = (c.height = 96);
      const ctx = c.getContext("2d")!;
      const step = (d * audio!.sampleRate) / (240 * w);
      ctx.fillStyle = track!.muted ? "#929da9" : "#91d6ff";
      for (let x = 0; x < w; x += 4) {
        const from = (x - (track!.offset * w) / d) * step;
        if (from < 0 || from >= points.length) continue;
        let v = 0;
        for (
          let i = Math.floor(from);
          i < Math.min(points.length, Math.ceil(from + 4 * step));
          i++
        )
          v = Math.max(v, points[i]);
        const size = Math.max(2, Math.min(94, Math.sqrt(v) * 92));
        ctx.fillRect(x, (h - size) / 2, 3, size);
      }
      ctx.fillStyle = "#ffcf86";
      for (const t of marks) ctx.fillRect((t / d) * w, 0, 3, 12);
    }
    const ro = new ResizeObserver(render);
    ro.observe(canvas);
    render();
    return () => ro.disconnect();
  }, [audio, d, track]);
  if (!track || !audio)
    return (
      <button className="musicEmpty" onClick={m.addSong}>
        <Music2 />
        เพิ่มเพลง หรือลาก MP3 / WAV มาวาง
      </button>
    );
  function slide(e: PointerEvent) {
    const w = ref.current!.clientWidth;
    m.seek(m.time);
    drag(e, (x) =>
      m.setSong({
        ...track!,
        offset: round(
          clamp(track!.offset + (x * d) / w, -audio!.duration + 0.1, d - 0.1),
        ),
      }),
    );
  }
  return (
    <div className="musicLane">
      <div className="musicTools">
        <button onClick={m.addSong} title="เปลี่ยนเพลง">
          <Music2 />
          <span className="truncate">{track.name}</span>
        </button>
        <Icon
          name={track.muted ? "เปิดเสียง" : "ปิดเสียง"}
          onClick={() => m.setSong({ ...track, muted: !track.muted })}
        >
          {track.muted ? <VolumeX /> : <Volume2 />}
        </Icon>
        <Slider
          name="ระดับเสียง"
          value={track.gain}
          min={0}
          max={1}
          step={0.01}
          change={(gain) => m.setSong({ ...track, gain, muted: false })}
        />
        <Icon name="ลบเพลง" onClick={() => m.setSong(undefined)}>
          <Trash2 />
        </Icon>
        <button
          className="offset"
          title="ลากเพื่อเลื่อนท่อนเพลง ดับเบิลคลิกเพื่อเริ่มจากต้นเพลง"
          onPointerDown={slide}
          onDoubleClick={() => m.setSong({ ...track, offset: 0 })}
        >
          <GripVertical />
          เลื่อนเพลง {track.offset.toFixed(2)}s
        </button>
        {m.film.scenes.length > 1 && (
          <button
            className="syncJoin"
            aria-label="รอยต่อตรงหัวอ่าน"
            title="ย้ายกึ่งกลางรอยต่อที่ใกล้ที่สุดมาตรงหัวอ่าน"
            onClick={m.align}
          >
            <AudioLines />
            <span>รอยต่อตรงหัวอ่าน</span>
          </button>
        )}
      </div>
      <canvas
        aria-label="Waveform"
        title="ขีดสีเหลืองคือจังหวะที่ตรวจพบ · คลิกเพื่อเลื่อนหัวอ่าน"
        onPointerDown={scrub}
        ref={ref}
      />
    </div>
  );
}
