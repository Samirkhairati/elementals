// Keeps the map's look off what lies below it in the editor's Scene panel (outsideLook.ts). The look is a pass over the camera's whole
// picture, so while something is left alone two more passes stand around it: the first keeps the picture as it was, the last puts it
// back wherever the look does not reach. Where it reaches is drawn once more, in the order of the scene: what it grades covers, what it
// leaves alone uncovers again.

import Phaser from "phaser";
import { outsideLook } from "./outsideLook";
import { LOOK_KEEP_PIPELINE, LOOK_PASS_PIPELINE, LOOK_REACH_PIPELINE, lookReach } from "./pipelines";

type Camera = Phaser.Cameras.Scene2D.Camera;
type Drawable = Phaser.GameObjects.GameObject & { renderWebGL?: (renderer: unknown, self: unknown, camera: Camera) => void };

/** The order of the camera's passes: the picture as it was, the grade, texture and shaders, the picture put back. */
const passRank = (name: string): number => (name === LOOK_KEEP_PIPELINE ? 0 : name === LOOK_PASS_PIPELINE ? 1 : name === LOOK_REACH_PIPELINE ? 3 : 2);

export class LookReach {
  private readonly scene: Phaser.Scene;
  private readonly renderer: Phaser.Renderer.WebGL.WebGLRenderer;
  /** Drawn like any object, so the camera has its place for this frame; depth does not matter. */
  private readonly object: Phaser.GameObjects.Extern;
  private target: Phaser.Renderer.WebGL.RenderTarget | null = null;

  constructor(scene: Phaser.Scene, renderer: Phaser.Renderer.WebGL.WebGLRenderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.object = scene.add.extern().setVisible(false);
    (this.object as unknown as { render: (renderer: unknown, camera: Camera) => void }).render = (_r, camera) => {
      if (camera === scene.cameras.main) this.draw(camera);
    };
  }

  /** Every frame, before drawing. `graded`: the map has a look on the camera now. */
  update(graded: boolean): void {
    const camera = this.scene.cameras.main;
    const wanted = graded && outsideLook.any;
    if (wanted !== this.object.visible) {
      this.object.setVisible(wanted);
      if (wanted) camera.setPostPipeline([LOOK_KEEP_PIPELINE, LOOK_REACH_PIPELINE]);
      else camera.removePostPipeline(LOOK_KEEP_PIPELINE).removePostPipeline(LOOK_REACH_PIPELINE);
    }
    // A look's passes come and go with the profile: these two stay around them.
    if (wanted) camera.postPipelines.sort((a, b) => passRank(a.name) - passRank(b.name));
  }

  destroy(): void {
    this.update(false);
    this.object.destroy();
    this.target?.destroy();
    lookReach.kept = lookReach.reached = null;
  }

  private draw(camera: Camera): void {
    const { renderer } = this;
    const { width, height } = renderer;
    this.target ??= new Phaser.Renderer.WebGL.RenderTarget(renderer, width, height, 1, 0, true, true);
    const seen = (camera as unknown as { renderList: unknown[] }).renderList;
    const seenBefore = seen.length;
    this.target.bind(false, width, height);
    // The light lies over everything, and this object draws nothing.
    const shown = (this.scene.children.list as Drawable[]).filter((child) => child.type !== "Extern" && child.renderWebGL && child.willRender(camera));
    for (const [i, child] of shown.entries()) {
      const next = shown[i + 1];
      // As Phaser's own loop says it: things of one type may be drawn together, here only with one blend mode (vegetation/).
      (renderer as unknown as { nextTypeMatch: boolean }).nextTypeMatch = next?.type === child.type && outsideLook.has(next) === outsideLook.has(child);
      renderer.setBlendMode(outsideLook.has(child) ? Phaser.BlendModes.ERASE : Phaser.BlendModes.NORMAL);
      child.renderWebGL!(renderer, child, camera);
    }
    renderer.setBlendMode(Phaser.BlendModes.NORMAL);
    this.target.unbind(true);
    // Drawing them again is not showing them again (the camera's list is what the pointer hits).
    seen.length = seenBefore;
    lookReach.reached = this.target.texture;
  }
}
