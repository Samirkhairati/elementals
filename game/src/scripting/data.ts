import { isRecord } from "@shared/engine/util.ts";
import type { ResourceRecord } from "@shared/script/index.ts";

/** A script that lives for the whole game with no node (`project/autoloads.json`, written to `data/autoloads.json`). */
export interface AutoloadEntry {
  /** What `game.autoload(name)` is called by. */
  name: string;
  /** The script's id. */
  script: string;
}

/** `data/autoloads.json` read defensively: entries without a name or script are dropped, the first of a name wins. */
export function readAutoloads(raw: unknown): AutoloadEntry[] {
  const list = isRecord(raw) && Array.isArray(raw.autoloads) ? raw.autoloads : [];
  const seen = new Set<string>();
  const out: AutoloadEntry[] = [];
  for (const e of list) {
    if (!isRecord(e) || typeof e.name !== "string" || typeof e.script !== "string") continue;
    const name = e.name.trim();
    const script = e.script.trim();
    if (!name || !script || seen.has(name)) continue;
    seen.add(name);
    out.push({ name, script });
  }
  return out;
}

/** `data/resources.json`: the ids of the resource tables whose records are in `data/resources/<id>.json`. */
export function readResourceIndex(raw: unknown): string[] {
  const list = isRecord(raw) && Array.isArray(raw.resources) ? raw.resources : [];
  return [...new Set(list.filter((id): id is string => typeof id === "string" && id !== ""))];
}

/** The records of one resource file (`{ records }` or a bare array); records without an id are dropped. */
export function readResourceRecords(raw: unknown): ResourceRecord[] {
  const list = Array.isArray(raw) ? raw : isRecord(raw) && Array.isArray(raw.records) ? raw.records : [];
  return list.filter((r): r is ResourceRecord => isRecord(r) && typeof r.id === "string" && r.id !== "");
}
