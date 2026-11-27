import type { Scene, GameObjects } from "phaser";
import type { Entity } from "@/ecs/Entity";
import type { EmoteView } from "@/ecs/systems/EmoteSystem";

/** Above the map, the characters and their pictures; below the HUD scene, which is its own camera. */
const BUBBLE_DEPTH = 1_000_000;

/**
 * The Emote bubbles in the map: a white rounded bubble with a little tail over the entity's sprite (its top edge, or
 * a tile above its anchor without one), popping in at the start. One container per entity, made when first shown.
 */
export class EmoteBubbles implements EmoteView {
  private readonly scene: Scene;
  private readonly spriteOf: (entity: Entity) => GameObjects.Sprite | undefined;
  private readonly anchorOf: (entity: Entity) => { x: number; y: number } | undefined;
  private readonly bubbles = new Map<Entity, { box: GameObjects.Container; text: GameObjects.Text; graphics: GameObjects.Graphics; shown: string }>();

  constructor(scene: Scene, spriteOf: (entity: Entity) => GameObjects.Sprite | undefined, anchorOf: (entity: Entity) => { x: number; y: number } | undefined) {
    this.scene = scene;
    this.spriteOf = spriteOf;
    this.anchorOf = anchorOf;
  }

  public show(entity: Entity, text: string, age: number): void {
    const sprite = this.spriteOf(entity);
    const anchor = this.anchorOf(entity);
    if (!sprite && !anchor) return;
    const x = sprite ? sprite.x - (sprite.originX - 0.5) * sprite.displayWidth : anchor!.x;
    const top = sprite ? sprite.y - sprite.originY * sprite.displayHeight : anchor!.y - 32;
    let b = this.bubbles.get(entity);
    if (!b) {
      const graphics = this.scene.add.graphics();
      const label = this.scene.add.text(0, 0, "", { fontFamily: "monospace", fontSize: "14px", fontStyle: "bold", color: "#1f2937" }).setOrigin(0.5, 0.5).setResolution(2);
      const box = this.scene.add.container(0, 0, [graphics, label]).setDepth(BUBBLE_DEPTH);
      b = { box, text: label, graphics, shown: "" };
      this.bubbles.set(entity, b);
    }
    if (b.shown !== text) {
      b.shown = text;
      b.text.setText(text);
      const w = Math.max(18, b.text.width + 10);
      const h = 18;
      b.graphics.clear();
      b.graphics.fillStyle(0xffffff, 1).lineStyle(1.5, 0x1f2937, 1);
      b.graphics.fillRoundedRect(-w / 2, -h - 5, w, h, 6).strokeRoundedRect(-w / 2, -h - 5, w, h, 6);
      b.graphics.fillTriangle(-4, -6, 4, -6, 0, 0).lineBetween(-4, -5, 0, 0).lineBetween(4, -5, 0, 0);
      b.text.setPosition(0, -5 - h / 2);
    }
    // A quick pop: grows past full size and settles in the first tenth of its time.
    const pop = age < 0.07 ? 0.6 + (0.55 * age) / 0.07 : age < 0.1 ? 1.15 - (0.15 * (age - 0.07)) / 0.03 : 1;
    b.box.setPosition(x, top - 2).setScale(pop).setVisible(true);
  }

  public hide(entity: Entity): void {
    const b = this.bubbles.get(entity);
    if (!b) return;
    b.box.destroy();
    this.bubbles.delete(entity);
  }

  public destroy(): void {
    for (const b of this.bubbles.values()) b.box.destroy();
    this.bubbles.clear();
  }
}
