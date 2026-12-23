// `game.ui` on the HUD scene: toasts at the top of the screen that fade away, and texts kept by id until changed or removed
// (`Events.UI_TOAST` / `Events.UI_TEXT`, sent by the ScriptHost). Layout in components/screenText.ts.
import { GameObjects, type Scene } from "phaser";
import type { ScreenTextOptions } from "@shared/script/index.ts";
import { EventBus, Events } from "@/utils/EventBus";
import { screenTextLayout, toastTops } from "./screenText";
import { drawDialoguePanel } from "./dialoguePanel";

const FONT = "monospace";
/** The game's own font (index.html loads it), with a fallback for what it has no letters for. */
const TOAST_FONT = "PokemonDS, monospace";
const TOAST_SIZE = 28;
const TOAST_GAP = 8;
const TOAST_PAD = { x: 20, y: 9 };

export class ScreenTextHUD {
  private readonly scene: Scene;
  private readonly texts = new Map<string, { object: GameObjects.Text; options: ScreenTextOptions }>();
  private toasts: Array<{ box: GameObjects.Container; height: number }> = [];

  constructor(scene: Scene) {
    this.scene = scene;
    EventBus.on(Events.UI_TOAST, this.onToast, this);
    EventBus.on(Events.UI_TEXT, this.onText, this);
    this.scene.scale.on("resize", this.layout, this);
  }

  public destroy(): void {
    EventBus.off(Events.UI_TOAST, this.onToast, this);
    EventBus.off(Events.UI_TEXT, this.onText, this);
    this.scene.scale.off("resize", this.layout, this);
    for (const t of this.texts.values()) t.object.destroy();
    for (const t of this.toasts) t.box.destroy();
    this.texts.clear();
    this.toasts = [];
  }

  private onToast(payload: { text: string; ms: number }): void {
    const label = this.scene.add
      .text(0, TOAST_PAD.y, payload.text, { fontFamily: TOAST_FONT, fontSize: `${TOAST_SIZE}px`, color: "#1f2433", align: "center", wordWrap: { width: this.scene.scale.width * 0.8 } })
      .setOrigin(0.5, 0);
    const w = label.width + TOAST_PAD.x * 2;
    const h = label.height + TOAST_PAD.y * 2;
    const panel = this.scene.add.graphics();
    drawDialoguePanel(panel, -w / 2, 0, w, h, { radius: 12, alpha: 1 });
    const box = this.scene.add.container(0, 0, [panel, label]).setScrollFactor(0).setDepth(1100);
    const toast = { box, height: h };
    this.toasts.unshift(toast);
    this.layout();
    this.scene.tweens.add({
      targets: box,
      alpha: 0,
      delay: Math.max(0, payload.ms - 300),
      duration: 300,
      onComplete: () => {
        this.toasts = this.toasts.filter((t) => t !== toast);
        box.destroy();
        this.layout();
      },
    });
  }

  private onText(payload: { id: string; text: string | null; options: ScreenTextOptions }): void {
    const existing = this.texts.get(payload.id);
    if (payload.text === null) {
      existing?.object.destroy();
      this.texts.delete(payload.id);
      return;
    }
    if (existing) {
      existing.object.setText(payload.text);
      existing.options = payload.options;
    } else {
      const object = this.scene.add.text(0, 0, payload.text, { fontFamily: FONT, stroke: "#000000", strokeThickness: 3 });
      object.setScrollFactor(0).setDepth(1050);
      this.texts.set(payload.id, { object, options: payload.options });
    }
    this.layout();
  }

  private layout(): void {
    const { width, height } = this.scene.scale;
    for (const { object, options } of this.texts.values()) {
      const l = screenTextLayout(options, width, height);
      object.setPosition(l.x, l.y).setOrigin(l.originX, 0).setFontSize(l.size).setColor(l.color);
    }
    const tops = toastTops(this.toasts.map((t) => t.height), height, TOAST_GAP);
    this.toasts.forEach((t, i) => t.box.setPosition(width / 2, tops[i]));
  }
}
