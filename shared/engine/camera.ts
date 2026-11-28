// The Camera component (docs/engine-design.md "Camera"): the game's camera follows the node whose Camera is current (the
// first one on the map; without one, the player), looking at its anchor moved by the offset, zoomed, kept inside its limits.
// Commands (Camera Follow / Pan / Zoom / Reset) and scripts (`game.camera`) take it elsewhere for a while. Pure: the game's
// CameraController and the editor's view rectangle both read it.

import type { CameraProps } from './types.ts';

export const CAMERA_ZOOM_MIN = 0.25;
export const CAMERA_ZOOM_MAX = 4;
export const CAMERA_OFFSET_MAX = 1024;
export const CAMERA_LAG_MAX = 2;

/** The player's camera: its body (24 px above the feet) in the middle, at the game's zoom, inside the map. */
export const DEFAULT_CAMERA: CameraProps = {
  current: true,
  offsetX: 0,
  offsetY: -24,
  zoom: 1,
  ownLag: false,
  lag: 0.08,
  limit: 'map',
  limitX: 0,
  limitY: 0,
  limitW: 0,
  limitH: 0,
};

export interface CameraPoint {
  x: number;
  y: number;
}

export interface CameraRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const clampZoom = (zoom: number): number => (Number.isFinite(zoom) ? Math.min(CAMERA_ZOOM_MAX, Math.max(CAMERA_ZOOM_MIN, zoom)) : 1);

/** Where a camera on a node with its anchor at `anchor` looks: the anchor moved by the offset. */
export function cameraLook(anchor: CameraPoint, props: Pick<CameraProps, 'offsetX' | 'offsetY'>): CameraPoint {
  return { x: anchor.x + props.offsetX, y: anchor.y + props.offsetY };
}

/** What the camera may show, in map pixels: the whole map, or the box (tiles) when `limit` is `box` and it has a size. */
export function cameraLimits(props: Pick<CameraProps, 'limit' | 'limitX' | 'limitY' | 'limitW' | 'limitH'> | null, map: { width: number; height: number }, tileSize = 32): CameraRect {
  if (props && props.limit === 'box' && props.limitW > 0 && props.limitH > 0) {
    return { x: props.limitX * tileSize, y: props.limitY * tileSize, width: props.limitW * tileSize, height: props.limitH * tileSize };
  }
  return { x: 0, y: 0, width: map.width, height: map.height };
}

/**
 * The scroll bounds of a camera that shows `visible` (world pixels) so the view stays inside `limits`; on an axis where the
 * limits are smaller than the view, the view is centred on them (a small map sits in the middle of the screen).
 */
export function cameraBounds(limits: CameraRect, visible: { width: number; height: number }): CameraRect {
  const width = Math.max(limits.width, visible.width);
  const height = Math.max(limits.height, visible.height);
  return { x: limits.x - (width - limits.width) / 2, y: limits.y - (height - limits.height) / 2, width, height };
}

/** The world rectangle a camera looking at `look` shows: the game's view (world pixels at zoom 1) divided by the zoom. */
export function cameraView(look: CameraPoint, view: { width: number; height: number }, zoom: number): CameraRect {
  const z = clampZoom(zoom);
  const width = view.width / z;
  const height = view.height / z;
  return { x: look.x - width / 2, y: look.y - height / 2, width, height };
}

/** `rect` moved (not resized) so it lies inside `bounds` (centred on an axis where it is larger). */
export function clampRect(rect: CameraRect, bounds: CameraRect): CameraRect {
  const axis = (pos: number, size: number, min: number, room: number) => (size >= room ? min + (room - size) / 2 : Math.min(Math.max(pos, min), min + room - size));
  return { ...rect, x: axis(rect.x, rect.width, bounds.x, bounds.width), y: axis(rect.y, rect.height, bounds.y, bounds.height) };
}

/** Moves `from` toward `to` by `t` (0..1) with an ease-in-out curve (camera pans and zooms). */
export function easeInOut(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c < 0.5 ? 2 * c * c : 1 - (-2 * c + 2) ** 2 / 2;
}
