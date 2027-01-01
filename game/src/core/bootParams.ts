export type RendererChoice = "auto" | "canvas" | "webgl";

export interface BootParams {
  /** `?renderer=canvas|webgl|auto` - canvas helps in browsers where WebGL fails. */
  renderer: RendererChoice;
  /** `?map=<id>` - map (file base name) to start on instead of the first one. */
  map?: string;
  /** `?scene=<id>` - play a scene of project/scenes: start on its play map (`data/scene-maps/<id>.json`, the editor's Play button). */
  scene?: string;
  /** `?debug=1` - debug HUD, grid and a `window.__game` handle for the console. */
  debug: boolean;
  /** `?look=<profile>` - the time profile to start and stay in (night, sunset, ...); `?look=off` shows no looks. */
  look?: string;
  /** `?lang=<id>` - the language to start in (Game Settings › Languages) instead of the player's last one. */
  language?: string;
  /** `?fps=<n>` - frame rate limit instead of the game settings' one (0 = every screen refresh). */
  maxFps?: number;
}

const TRUTHY = new Set(["", "1", "true", "yes", "on"]);

/** Reads the URL query (`location.search`). Unknown values fall back to the defaults. */
export function parseBootParams(search: string): BootParams {
  const params = new URLSearchParams(search);
  const renderer = (params.get("renderer") ?? "auto").toLowerCase();
  const map = params.get("map")?.trim();
  const scene = params.get("scene")?.trim();
  const debugRaw = params.get("debug");
  const look = params.get("look")?.trim();
  const language = params.get("lang")?.trim().toLowerCase();
  const fpsRaw = params.get("fps");
  const fps = fpsRaw === null || fpsRaw.trim() === "" ? NaN : Number(fpsRaw);
  return {
    renderer: renderer === "canvas" || renderer === "webgl" ? renderer : "auto",
    map: map ? map : undefined,
    ...(scene ? { scene } : {}),
    debug: debugRaw !== null && TRUTHY.has(debugRaw.toLowerCase()),
    ...(look ? { look } : {}),
    ...(language ? { language } : {}),
    ...(Number.isFinite(fps) && fps >= 0 ? { maxFps: fps } : {}),
  };
}

/** The params of the page the game runs in (defaults outside a browser). */
export const bootParams: BootParams =
  typeof window !== "undefined" ? parseBootParams(window.location.search) : { renderer: "auto", debug: false };
