// Restyle a bottle's parts: swap each part's material for one with the
// chosen colour and finish, and put the originals back when the look no
// longer changes it. Only models with known parts (the samples) can be
// restyled; anything else keeps its own materials.

import type { Material } from "three";
import { finishById, type FinishId } from "../look/finishes";
import { partLook, type Look } from "../look/look";
import { makeFinish } from "./finishes";
import { disposeMaterial, makeMaterial } from "./materials";
import type { BottleModel, ModelPart } from "./model";

export interface Restyled {
  /** The bottle hides the water (so see-through mode applies). */
  opaque: boolean;
  /** Materials see-through mode makes translucent. */
  shell: Material[];
}

/** Materials made for the current look, per model, so they can be disposed. */
const made = new WeakMap<BottleModel, Material[]>();

/** Apply `look` to the model's parts (an empty look restores the originals). */
export function applyLook(model: BottleModel, look: Look): Restyled {
  clearLook(model);
  const parts = model.parts ?? [];
  if (!parts.length) return { opaque: model.opaque, shell: model.shell };

  const mine: Material[] = [];
  const cache = new Map<string, Material>();
  const shell = new Set<Material>();
  let opaque = false;
  for (const part of parts) {
    const pl = partLook(look, part.id);
    const finish = finishById(pl?.finish)?.id;
    let m = part.base;
    if (pl && (finish || pl.color)) {
      const color = pl.color ?? part.color;
      const key = `${finish ?? part.material}|${color}`;
      m = cache.get(key) ?? makePartMaterial(part, finish, color);
      if (!cache.has(key)) {
        cache.set(key, m);
        mine.push(m);
      }
    }
    for (const mesh of part.meshes) mesh.material = m;
    const clear = finish ? !!finishById(finish)?.seeThrough : part.clear;
    if (part.wall && !clear) {
      opaque = true;
      shell.add(m);
    }
  }
  made.set(model, mine);
  return { opaque, shell: [...shell] };
}

/** Put the original materials back and dispose the look's own. */
export function clearLook(model: BottleModel) {
  for (const part of model.parts ?? []) for (const mesh of part.meshes) mesh.material = part.base;
  made.get(model)?.forEach(disposeMaterial);
  made.delete(model);
}

function makePartMaterial(part: ModelPart, finish: FinishId | undefined, color: string): Material {
  return finish ? makeFinish(finish, color) : makeMaterial(part.material, color);
}
