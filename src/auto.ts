import { artDirection, paletteHue, type Look, type Shot } from "./direction.ts";
import { applyPlan, briefOf, planLocal } from "./director.ts";
import { textLayer } from "./story.ts";
import { fitText } from "./paint.ts";
import {
  dimensions,
  empty,
  layer,
  preset,
  round,
  type Aspect,
  type Layer,
  type Project,
} from "./model.ts";
import { importArt, bitmap, type Assets } from "./assets.ts";
import { filmOf } from "./story.ts";
import { beats, cuts } from "./rhythm.ts";
import { choreograph, type Stagebook } from "./choreo.ts";
import { prepareSplit } from "./split.ts";
export type Smart = {
  look: Look;
  headline: string;
  detailText: string;
  roles: Record<number, Role>;
  boardId?: string;
  ratio: Aspect;
  seconds: number;
  sync: boolean;
  loop: boolean;
  /** An approved decomposition of one flat artwork (AI Layer Review). */
  split?: import("./split.ts").Approved;
  /** keep = original layout with directed motion, smart = re-layout by role. */
  layout?: "keep" | "smart";
};
export type Role =
  "Logo" | "CTA" | "Headline" | "Background" | "Product" | "Artwork";
export type Item = { layer: Layer; role: Role; flat: boolean; brightness: number };
async function analyze(
  layer: Layer,
  assets: Assets,
  forced?: Role,
): Promise<Item> {
  const im = assets[layer.asset].image,
    thumb = bitmap(224, 224);
  thumb.drawImage(im, 0, 0, 224, 224);
  const data = thumb.getImageData(0, 0, 224, 224).data;
  let pixels = 0,
    brightness = 0,
    edges = 0;
  for (let j = 3; j < data.length; j += 4) {
    if (data[j] > 160) {
      pixels++;
      brightness +=
        (data[j - 1] * 0.072 + data[j - 2] * 0.715 + data[j - 3] * 0.213) * 3;
    }
    if (j > 4 && Math.abs(data[j] - data[j - 4]) > 90) edges++;
  }
  const flat = pixels > 224 * 224 * 0.96,
    wide = im.width > 2.2 * im.height;
  const name = layer.name;
  let label = "";
  let role: Role;
  if (forced) role = forced;
  else if (/logo|โลโก้|brandmark/i.test(name)) role = "Logo";
  else if (/cta|qr|shop.now|สั่งซื้อ|ซื้อเลย|โทรเลย|ติดต่อ/i.test(name)) role = "CTA";
  else if (/headline|title|price|offer|text|ราคา|ข้อความ|โปรโมชั่น/i.test(name))
    role = "Headline";
  else if (/background|พื้นหลัง|^bg\b/i.test(name)) role = "Background";
  else if (/product|packshot|สินค้า/i.test(name)) role = "Product";
  else {
    const prediction = await (
      await import("./vision.ts")
    ).recognize(thumb.canvas);
    const confident = prediction.score > 0.22;
    if (confident) label = prediction.name;
    role = flat
      ? confident &&
        /bottle|canister|shoe|bag|watch|phone|car|cup|box|packet|laptop|perfume/i.test(
          label,
        )
        ? "Product"
        : "Artwork"
      : wide && edges > 800
        ? "Headline"
        : wide || (im.width <= 300 && im.height <= 300)
          ? "Logo"
          : "Product";
  }
  return {
    layer,
    role,
    flat,
    brightness: brightness / Math.max(1, pixels * 3),
  };
}
export type Source = {
  items: Item[];
  groups: Item[][];
  assets: Assets;
  name: string;
  book?: Stagebook;
  /** Locked fine print kept readable at the bottom of every re-laid scene. */
  legal?: { asset: string; name: string; width: number; height: number };
};
export async function prepare(files: File[], options: Smart): Promise<Source> {
  if (options.split)
    return prepareSplit(options.split, options);
  const { ratio } = options,
    assets: Assets = {},
    items: Item[] = [],
    groups: Item[][] = [];
  for (const [index, file] of files.entries()) {
    const result = await importArt([file], empty(ratio));
    Object.assign(assets, result.assets);
    const group: Item[] = [];
    for (const layer of result.layers)
      group.push(await analyze(layer, assets, options.roles[index]));
    if (/\.psd$/i.test(file.name)) groups.push(group);
    else items.push(...group);
  }
  return { items, groups, assets, name: files[0].name };
}
export function compose(
  source: Source,
  options: Smart,
  audio?: AudioBuffer,
  offset = 0,
) {
  if (source.book) {
    const cues =
      audio && options.sync ? beats(audio, offset, options.seconds) : [];
    const scenes = staged(choreograph(source.book, options, cues), options, source.assets, cues);
    return {
      project: {
        ...filmOf(scenes[0]),
        scenes,
        boardId: options.boardId,
        loopBack: options.loop,
      },
      assets: { ...source.assets },
      cues: cues.length,
    };
  }
  const { items, groups, name } = source,
    assets = { ...source.assets },
    { ratio, seconds } = options,
    [w, h] = dimensions(ratio);
  const by = (role: Role) => items.filter((i) => i.role === role);
  const logo = by("Logo"),
    cta = by("CTA"),
    head = by("Headline"),
    bg = by("Background"),
    hero = [...by("Product"), ...by("Artwork")];
  const standalone =
    hero.length || groups.length
      ? hero
      : bg.length
        ? bg
        : head.length
          ? head
          : logo.length
            ? logo
            : cta;
  const extras = items.filter((i) => !standalone.includes(i));
  const cards = [...standalone.map((i) => [i]), ...groups];
  const copies = (arr: Item[]) => arr.filter((x) => extras.includes(x)).length;
  const look = options.look;
  const hasTitle = !!(options.headline.trim() || options.detailText.trim());
  const hasCutout = hero.some((x) => x.role === "Product" && !x.flat);
  const count = Math.max(
    cards.length,
    extras.length || hasTitle || hasCutout ? 3 : 1,
    copies(logo),
    copies(bg),
    copies(head) + copies(cta),
  );
  if (count > Math.floor(seconds / 1.5))
    throw Error("ไฟล์หลักมากเกินช่วงเวลา ลองเพิ่มความยาวหรือเลือกภาพน้อยลง");
  const cues = audio && options.sync ? beats(audio, offset, seconds) : [];
  const points = cuts(count, seconds, cues, true);
  const scenes: Project[] = [];
  const small = Math.min(w, h),
    wide = w / h >= 1.22;
  const color = paletteHue(assets[cards[0][0].layer.asset].image);
  const hue = look === "Impact" ? (color + 205) % 360 : color;
  const fade = look === "Silk" ? 0.52 : look === "Neon" ? 0.38 : 0.42;
  const transitions = Array.from({ length: count }, (_, i) =>
    !i || (i === 1 && look === "Impact") ? 0 : fade,
  );
  for (let i = 0; i < count; i++) {
    const first = i === 0,
      end = i === count - 1,
      card = cards[Math.floor((i * cards.length) / count)],
      stack = groups.includes(card);
    const shot: Shot = end ? "lockup" : first ? "reveal" : "detail";
    const p = empty(ratio);
    p.sweepLoop = count > 1;
    p.name = "OOH · " + name.replace(/\.[^.]+$/, "");
    p.duration = round(
      points[i + 1] -
        points[i] +
        (transitions[i] + (transitions[i + 1] ?? 0)) / 2,
    );
    p.sceneName =
      (end ? "ปิดท้าย" : first ? "เปิดตัว" : "รายละเอียด") +
      " · " +
      card[0].layer.name;
    p.transition = {
      kind: !transitions[i]
        ? "Cut"
        : look === "Silk"
          ? "Dissolve"
          : look === "Impact"
            ? end
              ? "Sweep"
              : wide
                ? "Push left"
                : "Push up"
            : end
              ? "Iris"
              : "Zoom",
      duration: fade,
    };
    const pick = (arr: Item[]) =>
      arr.length && extras.includes(arr[0]) ? [arr[i % arr.length]] : [];
    const closing = i >= count - copies(cta);
    const over = [...pick(logo), ...(closing ? pick(cta) : pick(head))];
    const under = pick(bg);
    const title =
      (shot === "detail" && options.detailText.trim()) ||
      options.headline.trim();
    const type =
      !!title &&
      !over.some((a) => a.role === "Headline") &&
      (!end || !over.length || !closing);
    const copy = over.length > 0 || type;
    const detail = shot === "detail";
    const cutout = !stack && card[0].role === "Product" && !card[0].flat;
    const macro = detail && cutout && cards.length === 1;
    const right = detail && wide && i % 2 === 1;
    const cx = wide && copy ? (right ? 0.75 : 0.26) : 0.5;
    const x = !copy ? 0.5 : wide ? (right ? 0.245 : 0.738) : 0.5;
    const y = wide || !copy ? 0.5 : detail ? 0.347 : end ? 0.35 : 0.635;
    const dark = over.length
      ? over[0].brightness > (look === "Silk" ? 174 : 95)
      : look !== "Silk";
    p.background = dark ? "#101328" : "#f7eee7";
    const layout = [...over, ...card, ...under];
    const content = over.length + Number(type);
    function slot(n: number) {
      const center = wide ? 0.5 : first ? 0.19 : 0.795;
      const space = wide
        ? content === 3
          ? 0.24
          : 0.29
        : content === 3
          ? 0.105
          : 0.14;
      return center + (n - (content - 1) / 2) * space;
    }
    p.layers = layout.map((item) => {
      const { role, layer } = item,
        im = assets[layer.asset].image;
      const l = structuredClone(layer);
      l.id = crypto.randomUUID();
      l.name = role + " · " + layer.name;
      l.end = p.duration;
      if (assets[l.asset].movie) l.repeatVideo = true;
      const fit = (
        a: number,
        b: number,
        bw: number,
        bh: number,
        cover = false,
      ) => {
        l.x = a * w;
        l.y = b * h;
        l.scale =
          100 *
          (cover ? Math.max : Math.min)(
            (bw * w) / im.width,
            (bh * h) / im.height,
          );
      };
      if (stack && card.includes(item)) {
        const factor = copy ? (wide ? 0.47 : 0.57) : 1;
        l.x = x * w + (l.x - w / 2) * factor;
        l.y = y * h + (l.y - h / 2) * factor;
        l.scale *= factor;
        if (card.length === 1) {
          l.motion.In = {
            ...preset("In", "Pull"),
            amount: look === "Silk" ? 110 : 125,
            duration: Math.min(1.7, p.duration * 0.48),
          };
        } else if (!l.hidden && role !== "Background") {
          l.motion.In = {
            ...preset("In", "Slide"),
            amount: 0.058 * small,
            angle: role === "Logo" ? 270 : 90,
            duration: 0.68,
          };
          if (role === "Product")
            l.motion.Loop = {
              ...preset("Loop", "Hover"),
              amount: small * 0.012,
              duration: Math.min(4, p.duration),
            };
          if (role === "CTA" || role === "Headline") {
            l.start = 0.15;
            l.motion.In = { ...preset("In", "Fade"), duration: 0.4 };
          }
        }
      } else if (under.includes(item) || role === "Background") {
        fit(0.5, 0.5, 1, 1, true);
        l.motion.Loop = {
          ...preset("Loop", "Pulse"),
          amount: 5,
          duration: p.duration * 1.7,
        };
      } else if (over.includes(item)) {
        const n = over.indexOf(item);
        const isLogo = role === "Logo";
        const big = content === 1 || !isLogo;
        const bw = wide
          ? role === "CTA"
            ? 0.29
            : big
              ? 0.416
              : 0.285
          : role === "CTA"
            ? 0.61
            : big
              ? 0.83
              : 0.56;
        const bh = wide
          ? content === 1
            ? 0.49
            : content === 3
              ? 0.18
              : 0.218
          : content === 1
            ? 0.215
            : content === 3
              ? 0.088
              : 0.12;
        fit(cx, slot(n), bw, bh);
        if (role === "CTA" && dark && item.brightness < 115)
          l.styles = {
            stroke: {
              enabled: true,
              color: "#ffffff",
              opacity: 90,
              size: Math.max(1, Math.min(5, Math.round(im.height * 0.02))),
            },
          };
        l.start = round(role === "CTA" ? 0.32 : isLogo ? 0 : 0.12);
        l.motion.In =
          role === "CTA"
            ? { ...preset("In", "Pop"), duration: 0.38, amount: 5 }
            : {
                ...preset("In", "Slide"),
                angle: 90,
                duration: 0.48,
                amount: small * 0.055,
              };
      } else {
        const full = !copy && !cutout;
        if (full) fit(0.5, 0.5, 1, 1);
        else if (macro)
          fit(
            wide && copy ? 0.158 : 0.5,
            copy && !wide ? 0.23 : 0.5,
            wide && copy ? 0.69 : 1.44,
            wide ? 1.6 : copy ? 0.84 : 1.4,
          );
        else if (!copy) fit(x, y, 0.91, 0.87);
        else if (wide) fit(x, y, 0.47, cutout ? 0.855 : 0.89);
        else fit(x, y, 0.89, 0.555);
        if (!assets[l.asset].movie) {
          if (cutout) {
            l.rotation = look === "Silk" ? 0 : macro ? 9 : first ? -6 : 0;
            l.motion.In = {
              ...preset("In", "Rush"),
              amount: macro ? 76 : end ? 88 : look === "Silk" ? 113 : 136,
              duration: Math.min(1.3, p.duration * 0.6),
            };
            l.motion.Loop = macro
              ? {
                  ...preset("Loop", "Pulse"),
                  duration: p.duration * 1.9,
                  amount: 11,
                }
              : {
                  ...preset("Loop", "Hover"),
                  duration: Math.min(4.8, p.duration * 1.3),
                  amount: Math.max(
                    1,
                    Math.round(small * (end ? 0.013 : 0.026)),
                  ),
                };
          } else {
            l.motion.In = full
              ? {
                  ...preset("In", "Pull"),
                  amount: look === "Silk" ? 110 : 126,
                  duration: Math.min(3, p.duration * 0.55),
                }
              : {
                  ...preset("In", "Slide"),
                  angle: detail ? 0 : 90,
                  amount: small * 0.07,
                  duration: 0.75,
                };
            if (!full)
              l.motion.Loop = {
                ...preset("Loop", "Pulse"),
                amount: 2,
                duration: p.duration * 1.6,
              };
          }
        }
      }
      return l;
    });
    if (type) {
      const l = textLayer(p, title);
      const thai = /[ก-๛]/.test(title);
      l.text = {
        ...l.text!,
        size: 360,
        font: thai ? "Kanit" : "Inter",
        tracking: thai ? 0 : -8,
        leading: thai ? 1.04 : 0.9,
        color: dark ? "#ffffff" : "#10152b",
        animation: look === "Silk" ? "Wipe" : "Rise",
        speed: 0.64,
        depth: 72,
      };
      l.name = "Headline · " + title;
      l.styles = undefined;
      l.scale = fitText(
        l,
        w * (wide ? 0.47 : 0.94),
        h *
          (wide ? (content === 1 ? 0.78 : 0.45) : content === 1 ? 0.33 : 0.18),
      ).scale;
      l.x = cx * w;
      l.y = slot(content - 1) * h;
      p.layers.unshift(l);
    }
    const im = assets[card[0].layer.asset].image;
    const covered =
      !copy &&
      (stack || card[0].flat) &&
      Math.abs(im.width / im.height - w / h) < 0.001;
    if (!covered && !under.length && card[0].role !== "Background") {
      artDirection(p, assets, look, hue, shot, x, y, dark, cutout);
    }
    if (source.legal) {
      const { asset, width, height } = source.legal;
      const l = layer(asset, "Headline · " + source.legal.name, w / 2, 0, 0, p.duration, 2);
      // Inside the 5% safe area, never wider than 90% or taller than 3.5%.
      l.scale = 100 * Math.min((0.9 * w) / width, (0.035 * h) / height, 1.5);
      l.y = h * 0.95 - (height * l.scale) / 200;
      l.start = round(Math.min(0.3, p.duration / 4));
      l.motion.In = { ...preset("In", "Fade"), duration: 0.4 };
      p.layers.unshift(l);
    }
    scenes.push(p);
  }
  const directed = staged(scenes, options, assets, cues);
  return {
    project: {
      ...filmOf(directed[0]),
      scenes: directed,
      boardId: options.boardId,
      loopBack: options.loop,
    },
    assets,
    cues: cues.length,
  };
}
/** Motion Director pass (director.ts): reveal order, moves, beats, reading time. */
function staged(scenes: Project[], options: Smart, assets: Assets, cues: number[]) {
  const [w, h] = dimensions(options.ratio);
  const brief = briefOf(
    { scenes },
    options.look,
    { w, h },
    (id) => {
      const im = assets[id]?.image;
      return im ? [im.width, im.height] : undefined;
    },
    cues,
  );
  return applyPlan({ scenes }, planLocal(brief)).scenes;
}
