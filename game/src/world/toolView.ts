// What the debug mode draws over the map (the tile grid, the colliders, the event boxes), through a camera of its own on top of the
// scene's: it shows exactly what the scene's camera shows, but the map's looks, shaders and light, which are laid over that camera's
// picture, never touch it.
import type * as Phaser from "phaser";

const DARK = { colour: 0x000000, alpha: 0.28 };
const LIGHT = { colour: 0xffffff, alpha: 0.16 };

/** What Phaser's typings leave out of a camera. */
type Camera = Phaser.Cameras.Scene2D.Camera & { matrix: Phaser.GameObjects.Components.TransformMatrix; fadeEffect: { alpha: number } };

export interface ViewMatrix {
  zoom: number;
  /** Where the map's (0, 0) is on the screen, in pixels. */
  x: number;
  y: number;
}

/** The grid of a map as rectangles in map pixels, each line exactly one pixel of the screen at any zoom. `before`: left of / above the line. */
export function gridRects(size: { width: number; height: number }, step: number, view: ViewMatrix, before: boolean): { x: number; y: number; w: number; h: number }[] {
  const px = 1 / view.zoom;
  const back = before ? 1 : 0;
  const snap = (v: number, shift: number) => (Math.round(v * view.zoom + shift) - back - shift) * px;
  const out: { x: number; y: number; w: number; h: number }[] = [];
  for (let x = 0; x <= size.width; x += step) out.push({ x: snap(x, view.x), y: 0, w: px, h: size.height });
  for (let y = 0; y <= size.height; y += step) out.push({ x: 0, y: snap(y, view.y), w: size.width, h: px });
  return out;
}

export class ToolView {
  private readonly scene: Phaser.Scene;
  private readonly camera: Camera;
  private readonly drawings: Phaser.GameObjects.Graphics[] = [];
  private readonly grid: Phaser.GameObjects.Graphics;
  private gridSize: { width: number; height: number } | null = null;
  private readonly tileSize: number;

  constructor(scene: Phaser.Scene, tileSize: number) {
    this.scene = scene;
    this.tileSize = tileSize;
    const { cameras } = scene;
    const main = cameras.main;
    const camera = cameras.add(0, 0, main.width, main.height, false, "tools").setVisible(false) as Camera;
    this.camera = camera;
    this.grid = this.drawing(0);
    // This camera draws the drawings made here and nothing else; every other camera leaves them out (`ignore`).
    const manager = cameras as unknown as { getVisibleChildren: (children: Phaser.GameObjects.GameObject[], camera: Phaser.Cameras.Scene2D.Camera) => Phaser.GameObjects.GameObject[] };
    const visibleChildren = manager.getVisibleChildren.bind(manager);
    manager.getVisibleChildren = (children, cam) => (cam === camera ? this.drawings.filter((d) => d.visible) : visibleChildren(children, cam));
    // The scene's camera has its place for this frame by now (it is drawn first).
    const preRender = camera.preRender.bind(camera);
    camera.preRender = () => {
      const from = cameras.main as Camera;
      camera.setSize(from.width, from.height);
      camera.setZoom(from.zoomX, from.zoomY);
      camera.setScroll(from.scrollX, from.scrollY);
      preRender();
      camera.matrix.copyFrom(from.matrix);
      camera.setAlpha(1 - from.fadeEffect.alpha);
      this.drawGrid();
    };
  }

  /** An empty drawing of this view, in map pixels; `depth` orders the drawings among themselves. */
  drawing(depth: number): Phaser.GameObjects.Graphics {
    const g = this.scene.add.graphics().setDepth(depth);
    this.scene.cameras.main.ignore(g);
    this.drawings.push(g);
    this.drawings.sort((a, b) => a.depth - b.depth);
    return g;
  }

  /** Every frame, after the drawings were made: the map's size to draw its tile grid, null without one. */
  update(grid: { width: number; height: number } | null): void {
    this.gridSize = grid;
    this.grid.setVisible(grid !== null);
    this.camera.setVisible(this.drawings.some((d) => d.visible && (d === this.grid || d.commandBuffer.length > 0)));
  }

  private drawGrid(): void {
    this.grid.clear();
    if (!this.gridSize) return;
    const { matrix, zoomX: zoom, scrollX, scrollY } = this.camera;
    const view = { zoom, x: matrix.tx - scrollX * zoom, y: matrix.ty - scrollY * zoom };
    for (const [style, before] of [[DARK, true], [LIGHT, false]] as const) {
      this.grid.fillStyle(style.colour, style.alpha);
      for (const r of gridRects(this.gridSize, this.tileSize, view, before)) this.grid.fillRect(r.x, r.y, r.w, r.h);
    }
  }
}
