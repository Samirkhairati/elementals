// The volumes the player chose (the menu's Settings page, `game.audio.setVolume`), kept in this browser. Over the project's
// (Game Settings › Sound); one the player never touched follows the project's.

import type { SoundGroup } from "@shared/audio.ts";
import { isRecord } from "@shared/engine/util.ts";
import type { SettingsStore } from "@/core/SettingsStore";

export type VolumeKey = SoundGroup | "master";
export const VOLUME_KEYS: readonly VolumeKey[] = ["master", "music", "sounds", "ambience", "voices"];

const KEY = "elementals.volumes";

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null; // blocked by the browser
  }
}

export function savedVolumes(store: Pick<Storage, "getItem"> | null = storage()): Partial<Record<VolumeKey, number>> {
  try {
    const raw: unknown = JSON.parse(store?.getItem(KEY) ?? "{}");
    if (!isRecord(raw)) return {};
    return Object.fromEntries(VOLUME_KEYS.flatMap((k) => (typeof raw[k] === "number" && raw[k] >= 0 && raw[k] <= 1 ? [[k, raw[k]]] : [])));
  } catch {
    return {};
  }
}

export function setVolume(settings: SettingsStore, what: VolumeKey, volume: number, store: Pick<Storage, "getItem" | "setItem"> | null = storage()): void {
  const v = Number.isFinite(volume) ? Math.round(Math.max(0, Math.min(1, volume)) * 100) / 100 : 1;
  settings.setSound({ [what]: v });
  try {
    store?.setItem(KEY, JSON.stringify({ ...savedVolumes(store), [what]: v }));
  } catch {
    // no room or no storage: for this session only
  }
}
