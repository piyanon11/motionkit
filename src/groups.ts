// Layer groups: a group is a run of neighbouring layers sharing Layer.group
// (Photoshop folders arrive this way). Pure helpers, no DOM.
import type { Layer } from "./model.ts";

export const membersOf = (layers: Layer[], group: string) =>
  layers.filter((l) => l.group === group).map((l) => l.id);

/** A fresh group name not used yet ("Group 1", "Group 2", …). */
export function nextName(layers: Layer[], base = "Group") {
  const used = new Set(layers.map((l) => l.group));
  for (let i = 1; ; i++) if (!used.has(base + " " + i)) return base + " " + i;
}

/**
 * Put the chosen layers into one group, gathered at the front-most one's
 * place in the stack and keeping their order.
 */
export function group(layers: Layer[], ids: string[], name = nextName(layers)): Layer[] {
  const chosen = layers.filter((l) => ids.includes(l.id));
  if (!chosen.length) return layers;
  const at = layers.findIndex((l) => ids.includes(l.id));
  const before = layers.slice(0, at).filter((l) => !ids.includes(l.id)),
    after = layers.slice(at).filter((l) => !ids.includes(l.id));
  return [...before, ...chosen.map((l) => ({ ...l, group: name })), ...after];
}

/** Take the chosen layers' groups apart (every member, not only the chosen). */
export function ungroup(layers: Layer[], ids: string[]): Layer[] {
  const names = new Set(layers.filter((l) => ids.includes(l.id) && l.group).map((l) => l.group));
  return layers.map((l) => (l.group && names.has(l.group) ? { ...l, group: undefined } : l));
}

export function rename(layers: Layer[], from: string, to: string): Layer[] {
  const name = to.trim();
  if (!name || name === from) return layers;
  return layers.map((l) => (l.group === from ? { ...l, group: name } : l));
}

/**
 * Move `moving` next to `target`. Dropped layers join the group they land
 * inside; a whole group dragged as one keeps its own name.
 */
export function moveTo(layers: Layer[], moving: string[], target: string, after: boolean): Layer[] {
  if (moving.includes(target)) return layers;
  const rest = layers.filter((l) => !moving.includes(l.id)),
    block = layers.filter((l) => moving.includes(l.id));
  const t = rest.findIndex((l) => l.id === target);
  if (t < 0) return layers;
  const at = t + (after ? 1 : 0);
  const above = rest[at - 1],
    below = rest[at];
  // Inside a group when the layers on both sides of the gap belong to it.
  const inside = above?.group && above.group === below?.group ? above.group : undefined;
  const own = block[0].group;
  const whole = !!own && block.every((l) => l.group === own) && membersOf(layers, own).length === block.length;
  const next = block.map((l) => ({ ...l, group: whole ? own : inside }));
  rest.splice(at, 0, ...next);
  return rest;
}

/** Rows for the Layers panel: a header before each group's first member. */
export function runs(layers: Layer[]) {
  return layers.map((l, i) => ({
    l,
    head: !!l.group && layers[i - 1]?.group !== l.group,
    inGroup: !!l.group,
  }));
}

/** Drop onto a group header: the layers join that group at its top. */
export function moveInto(layers: Layer[], moving: string[], name: string): Layer[] {
  const first = layers.find((l) => l.group === name && !moving.includes(l.id));
  if (!first) return layers;
  const rest = layers.filter((l) => !moving.includes(l.id)),
    block = layers.filter((l) => moving.includes(l.id)).map((l) => ({ ...l, group: name }));
  rest.splice(rest.indexOf(first), 0, ...block);
  return rest;
}
