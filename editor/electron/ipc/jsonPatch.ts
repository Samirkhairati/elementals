/**
 * Takes a change back (or does it again) in a JSON value that may have changed elsewhere since: everything in `current` that the
 * change `from` -> `to` touched becomes what `to` says, the rest stays. Lists of records with an `id` are matched by it, other lists
 * only when they have the length they had. Throws `JsonConflict` when the very thing was changed again. Pure.
 */
export class JsonConflict extends Error {}

type Json = unknown;
const isObject = (v: Json): v is Record<string, Json> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function sameJson(a: Json, b: Json): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => sameJson(v, b[i]));
  if (!isObject(a) || !isObject(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => Object.prototype.hasOwnProperty.call(b, k) && sameJson(a[k], b[k]));
}

const idOf = (v: Json): string | null => (isObject(v) && typeof v.id === 'string' ? v.id : null);
const keyed = (list: Json[]): boolean => list.every((v) => idOf(v) !== null) && new Set(list.map(idOf)).size === list.length;

export function applyChange(current: Json, from: Json, to: Json): Json {
  if (sameJson(current, from)) return to;
  if (sameJson(from, to) || sameJson(current, to)) return current;
  if (isObject(current) && isObject(from) && isObject(to)) return inObject(current, from, to);
  if (Array.isArray(current) && Array.isArray(from) && Array.isArray(to)) return inList(current, from, to);
  throw new JsonConflict('It was changed again since');
}

function inObject(current: Record<string, Json>, from: Record<string, Json>, to: Record<string, Json>): Json {
  const out: Record<string, Json> = { ...current };
  for (const key of new Set([...Object.keys(from), ...Object.keys(to)])) {
    const had = Object.prototype.hasOwnProperty.call(from, key);
    const gets = Object.prototype.hasOwnProperty.call(to, key);
    const has = Object.prototype.hasOwnProperty.call(current, key);
    if (had && gets && sameJson(from[key], to[key])) continue;
    if (had !== has) {
      // (gone already, or there already: the same outcome is fine)
      if (has === gets && (!has || sameJson(current[key], to[key]))) continue;
      throw new JsonConflict(`"${key}" was changed again since`);
    }
    if (!gets) {
      if (!sameJson(current[key], from[key])) throw new JsonConflict(`"${key}" was changed again since`);
      delete out[key];
    } else out[key] = had ? applyChange(current[key], from[key], to[key]) : to[key];
  }
  return out;
}

function inList(current: Json[], from: Json[], to: Json[]): Json {
  if (!keyed(current) || !keyed(from) || !keyed(to)) {
    if (current.length === from.length && from.length === to.length) return current.map((v, i) => applyChange(v, from[i], to[i]));
    throw new JsonConflict('The list was changed again since');
  }
  const before = new Map(from.map((v) => [idOf(v), v]));
  const after = new Map(to.map((v) => [idOf(v), v]));
  const out: Json[] = [];
  for (const v of current) {
    const id = idOf(v);
    if (before.has(id) && !after.has(id)) {
      if (!sameJson(v, before.get(id))) throw new JsonConflict('It was changed again since');
      continue;
    }
    out.push(before.has(id) && after.has(id) ? applyChange(v, before.get(id), after.get(id)) : v);
  }
  // What comes back goes behind the one it stood behind.
  to.forEach((v, i) => {
    const id = idOf(v);
    if (before.has(id) || out.some((o) => idOf(o) === id)) return;
    let at = 0;
    for (let k = i - 1; k >= 0; k--) {
      const found = out.findIndex((o) => idOf(o) === idOf(to[k]));
      if (found >= 0) {
        at = found + 1;
        break;
      }
    }
    out.splice(at, 0, v);
  });
  // Only the order changed: take it when the same things are still there.
  if (from.length === to.length && from.every((v) => after.has(idOf(v))) && out.length === to.length && out.every((v) => after.has(idOf(v)))) {
    return to.map((v) => out.find((o) => idOf(o) === idOf(v)));
  }
  return out;
}
