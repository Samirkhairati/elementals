// What the debug panel lists (pure, tested): the parts that are on in the menu's Debug page, then the scripts' errors and logs.

import type { DebugSettings } from "@/core/SettingsStore";
import { formatLocation, type ScriptLogLine, type ScriptProblem } from "@/scripting/errors";
import type { ScriptTiming } from "@/scripting/timings";

export interface DebugRow {
  label: string;
  value?: string;
  tone?: "title" | "error";
}

export interface DebugInfo {
  show: Readonly<DebugSettings>;
  fps: number;
  position: { worldX: number; worldY: number; gridX: number; gridY: number };
  keys: readonly string[];
  timings: readonly ScriptTiming[];
  errors: readonly ScriptProblem[];
  logs: readonly ScriptLogLine[];
}

const MAX_TEXT = 72;

export function debugRows(info: DebugInfo): DebugRow[] {
  const { show } = info;
  const rows: DebugRow[] = [];
  if (show.showFPS) rows.push({ label: "Frame rate", value: `${Math.round(info.fps)} fps` });
  if (show.showCoords) {
    const p = info.position;
    rows.push({ label: "Tile", value: `${p.gridX}, ${p.gridY}` }, { label: "Pixel", value: `${Math.round(p.worldX)}, ${Math.round(p.worldY)}` });
  }
  if (show.showKeys) rows.push({ label: "Keys", value: info.keys.join(" ") || "none" });
  if (show.showScriptTimes && info.timings.length > 0) {
    const total = info.timings.reduce((sum, t) => sum + t.ms, 0);
    rows.push({ label: "Scripts, ms per frame", value: total.toFixed(2), tone: "title" });
    // The costliest few
    for (const t of info.timings.slice(0, 3)) rows.push({ label: t.instances > 1 ? `${t.script} x${t.instances}` : t.script, value: `${t.ms.toFixed(2)} (peak ${t.peak.toFixed(2)})` });
  }
  // Errors of project scripts (caught per call; the game goes on): the last few
  if (info.errors.length > 0) {
    rows.push({ label: "Script errors", value: String(info.errors.length), tone: "title" });
    for (const p of info.errors.slice(-3)) {
      rows.push({ label: `${p.script}: ${p.where}: ${p.message}`.slice(0, MAX_TEXT), ...(p.count > 1 ? { value: `x${p.count}` } : {}), tone: "error" });
      if (p.at) rows.push({ label: `at ${formatLocation(p.at)}` });
    }
  }
  // What scripts logged (game.log / this.log): the last few
  if (info.logs.length > 0) {
    rows.push({ label: "Script log", tone: "title" });
    for (const l of info.logs.slice(-4)) rows.push({ label: `${l.source}: ${l.text}`.slice(0, MAX_TEXT) });
  }
  return rows;
}
