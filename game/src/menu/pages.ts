// The menu's own pages: Maps, Save, Settings and Debug. Each is made from the little it needs, so it is tested without the game;
// the Game scene registers them (menu/registry.ts). A new page of the core goes here; a system's own page belongs to its plugin.

import type { DebugSettings, SettingsStore } from "@/core/SettingsStore";
import { COLLIDERS_KEY, type DebugView } from "@/core/debugView";
import type { SaveSnapshot } from "@/core/saveGame";
import type { LookProfile } from "@shared/look/types.ts";
import { CLOCK_PROFILE, timedProfiles } from "@shared/timeProfiles.ts";
import type { VolumeKey } from "@/audio/volumes";
import { MENU_ICONS } from "./icons";
import type { MenuItem, MenuOption, MenuPage, MenuToggle } from "./types";

export interface MapInfo {
  key: string;
  name: string;
  /** In tiles; null when the map did not load. */
  size: { width: number; height: number } | null;
}

export function mapsPage(deps: { maps: readonly MapInfo[]; current(): string; go(key: string): void }): MenuPage {
  const maps = [...deps.maps].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
  return {
    id: "maps",
    label: "Maps",
    icon: MENU_ICONS.map,
    order: 10,
    description: `Go to any of the ${maps.length} maps`,
    search: "Find a map",
    empty: "No map with that name",
    start: () => deps.current(),
    items: () =>
      maps.map((map) => ({
        kind: "action",
        id: map.key,
        label: map.name,
        detail: [map.key === map.name ? "" : map.key, map.size ? `${map.size.width} by ${map.size.height} tiles` : ""].filter(Boolean).join(", "),
        ...(map.key === deps.current() ? { badge: "Here" } : {}),
        closes: true,
        run: () => deps.go(map.key),
      })),
  };
}

/** The slot the menu saves to: the one Save Game uses when it names none. */
const SLOT = "main";

export interface SavePageDeps {
  saves: { save(slot: string): Promise<boolean>; load(slot: string): Promise<boolean>; peek(slot: string): SaveSnapshot | null };
  mapName(id: string): string;
  formatTime?(iso: string): string;
}

const localTime = (iso: string): string => {
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? "" : at.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
};

export function savePage({ saves, mapName, formatTime = localTime }: SavePageDeps): MenuPage {
  return {
    id: "save",
    label: "Save",
    icon: MENU_ICONS.save,
    order: 20,
    description: "Kept in this browser",
    items: () => {
      const last = saves.peek(SLOT);
      const lastSave = last ? [mapName(last.map), formatTime(last.savedAt)].filter(Boolean).join(", ") : "";
      return [
        {
          kind: "action",
          id: "save",
          label: "Save game",
          detail: last ? "Replaces the last save" : "Where you are, your variables and your bag",
          run: async () => ((await saves.save(SLOT)) ? "Game saved" : "The game could not be saved"),
        },
        {
          kind: "action",
          id: "load",
          label: "Load game",
          detail: last ? lastSave : "Nothing saved yet",
          disabled: !last,
          closes: true,
          run: async () => void (await saves.load(SLOT)),
        },
      ];
    },
  };
}

/** `current` is listed too when it is none of the usual limits. */
export function frameRateOptions(current: number): MenuOption[] {
  const limits = [30, 60, 120, 144];
  if (current > 0 && !limits.includes(current)) limits.push(current);
  return [...limits.sort((a, b) => a - b).map((n) => ({ value: String(n), label: `${n} fps` })), { value: "0", label: "No limit" }];
}

export interface SettingsPageDeps {
  store: SettingsStore;
  /** Fits the view into the window again. */
  refreshView(): void;
  frameRate: { get(): number; set(maxFps: number): void };
  /** null where the browser has no sound. */
  volume: { get(what: VolumeKey): number; set(what: VolumeKey, volume: number): void } | null;
  /** The languages the player can pick; none are offered when there is only one. */
  language: { list: readonly { id: string; name: string }[]; get(): string; set(id: string): void };
  /** The themes of the windows the player can pick; none are offered when the game does not let them. */
  theme: { list(): readonly { id: string; name: string }[]; get(): string; set(id: string): void };
  /** null where the browser has no full screen. */
  fullscreen: { get(): boolean; set(on: boolean): void } | null;
}

const VOLUMES: readonly (readonly [VolumeKey, string])[] = [
  ["master", "Everything"],
  ["music", "Music"],
  ["sounds", "Sounds"],
  ["ambience", "Ambience"],
  ["voices", "Voices"],
];

export function settingsPage({ store, refreshView, frameRate, volume, language, theme, fullscreen }: SettingsPageDeps): MenuPage {
  return {
    id: "settings",
    label: "Settings",
    icon: MENU_ICONS.settings,
    order: 80,
    description: "How the game looks and plays",
    items: () => [
      ...(language.list.length > 1
        ? [
            {
              kind: "choice",
              id: "language",
              label: "Language",
              options: language.list.map((l) => ({ value: l.id, label: l.name })),
              get: language.get,
              set: language.set,
            } satisfies MenuItem,
          ]
        : []),
      ...(theme.list().length > 0
        ? [
            {
              kind: "choice",
              id: "theme",
              label: "Windows",
              options: theme.list().map((t) => ({ value: t.id, label: t.name })),
              get: theme.get,
              set: theme.set,
            } satisfies MenuItem,
          ]
        : []),
      ...(fullscreen ? [{ kind: "toggle", id: "fullscreen", label: "Full screen", get: fullscreen.get, set: fullscreen.set } satisfies MenuItem] : []),
      {
        kind: "choice",
        id: "movement",
        label: "Movement",
        detail: "Tile by tile, or freely",
        options: [
          { value: "tile", label: "Tiles" },
          { value: "free", label: "Free" },
        ],
        get: () => (store.tileBasedMovement ? "tile" : "free"),
        set: (value) => {
          store.tileBasedMovement = value === "tile";
        },
      },
      {
        kind: "toggle",
        id: "integerScaling",
        label: "Even pixels",
        detail: "Zoom by whole numbers only, with a border",
        get: () => store.display.integerScaling,
        set: (on) => {
          store.setDisplay({ integerScaling: on });
          refreshView();
        },
      },
      {
        kind: "choice",
        id: "frameRate",
        label: "Frame rate limit",
        options: frameRateOptions(frameRate.get()),
        get: () => String(frameRate.get()),
        set: (value) => frameRate.set(Number(value)),
      },
      ...(volume
        ? [
            { kind: "heading", id: "h-volume", label: "Volume" } satisfies MenuItem,
            ...VOLUMES.map(
              ([what, label]) =>
                ({ kind: "slider", id: `volume-${what}`, label, min: 0, max: 1, step: 0.05, get: () => volume.get(what), set: (v) => volume.set(what, v), text: (v) => `${Math.round(v * 100)}%` }) satisfies MenuItem,
            ),
          ]
        : []),
    ],
  };
}

export interface DebugPageDeps {
  available: boolean;
  store: SettingsStore;
  view: DebugView;
  /** The time profiles (times of day, weathers) and the one shown; `CLOCK_PROFILE` = the clock chooses. */
  profiles: { list: readonly LookProfile[]; get(): string | null; set(id: string): void };
  reloadMap(): void;
}

export function debugPage({ available, store, view, profiles, reloadMap }: DebugPageDeps): MenuPage {
  const part = (key: Exclude<keyof DebugSettings, "enabled">, label: string): MenuToggle => ({
    kind: "toggle",
    id: key,
    label,
    disabled: !store.debug.enabled,
    get: () => store.debug[key],
    set: (on) => store.setDebug({ [key]: on }),
  });
  return {
    id: "debug",
    label: "Debug",
    icon: MENU_ICONS.debug,
    order: 90,
    description: "See what the game is doing",
    visible: () => available,
    items: () => [
      { kind: "toggle", id: "enabled", label: "Debug mode", detail: "Shows everything that is on below", get: () => store.debug.enabled, set: (on) => store.setDebug({ enabled: on }) },
      { kind: "heading", id: "h-map", label: "On the map" },
      { ...part("showGrid", "Tile grid") },
      { ...part("showEvents", "Events and areas") },
      {
        kind: "toggle",
        id: "colliders",
        label: "Colliders",
        shortcut: COLLIDERS_KEY,
        disabled: !store.debug.enabled,
        get: () => view.colliders,
        set: (on) => {
          view.colliders = on;
        },
      },
      { kind: "heading", id: "h-panel", label: "In the panel" },
      part("showFPS", "Frame rate"),
      part("showCoords", "Player position"),
      part("showKeys", "Keys held"),
      part("showScriptTimes", "Script times"),
      { kind: "heading", id: "h-world", label: "World" },
      ...(profiles.list.length > 0
        ? [
            {
              kind: "choice",
              id: "profile",
              label: "Time profile",
              detail: "Time of day or weather",
              options: [...(timedProfiles(profiles.list).length > 0 ? [{ value: CLOCK_PROFILE, label: "By the clock" }] : []), ...profiles.list.map((p) => ({ value: p.id, label: p.name }))],
              get: () => profiles.get() ?? "",
              set: profiles.set,
            } satisfies MenuItem,
          ]
        : []),
      { kind: "action", id: "reload", label: "Restart this map", detail: "Everything on it starts over", closes: true, run: reloadMap },
    ],
  };
}
