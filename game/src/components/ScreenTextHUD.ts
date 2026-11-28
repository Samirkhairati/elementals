// `game.ui` on the HUD scene: toasts at the top of the screen that fade away, and texts kept by id until changed or removed
// (`Events.UI_TOAST` / `Events.UI_TEXT`, sent by the ScriptHost). Layout in components/screenText.ts.
import { GameObjects, type Scene } from "phaser";
import type { ScreenTextOptions } from "@shared/script/index.ts";
import { EventBus, Events } from "@/utils/EventBus";
import { screenTextLayout, toastTop } from "./screenText";

const FONT = "monospace";
const TOAST_SIZE = 18;
const TOAST_LINE = 30;

export class ScreenTextHUD {
  private readonly scene: Scene;
  private readonly texts = new Map<string, { object: GameObjects.Text; options: ScreenTextOptions }>();
  private toasts: GameObjects.Text[] = [];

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
    for (const t of this.toasts) t.destroy();
    this.texts.clear();
    this.toasts = [];
  }

  private onToast(payload: { text: string; ms: number }): void {
    const toast = this.scene.add.text(0, 0, payload.text, { fontFamily: FONT, fontSize: `${TOAST_SIZE}px`, color: "#ffffff", backgroundColor: "#000000aa", padding: { x: 10, y: 4 } });
    toast.setOrigin(0.5, 0).setScrollFactor(0).setDepth(1100);
    this.toasts.unshift(toast);
    this.layout();
    this.scene.tweens.add({
      targets: toast,
      alpha: 0,
      delay: Math.max(0, payload.ms - 300),
      duration: 300,
      onComplete: () => {
        this.toasts = this.toasts.filter((t) => t !== toast);
        toast.destroy();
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
    this.toasts.forEach((t, i) => t.setPosition(width / 2, toastTop(i, height, TOAST_LINE)));
  }
}
