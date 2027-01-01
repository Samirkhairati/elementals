import { Scene, type GameObjects, type Geom } from "phaser";
import { dialogueBoxMetrics, moveCursor } from "./dialogueText";
import { drawDialoguePanel, drawSelection } from "./dialoguePanel";
import { UI_FONT } from "@/ui/font";
import { EventBus, Events } from "@/utils/EventBus";

/**
 * Choice menu shown above the dialogue box: the picked row is highlighted, keyboard (up/down + action /
 * cancel) and touch (tap an option) driven. It reports a result through `onResult(index)`; -1 means cancelled.
 */
export class ChoiceMenuHUD {
  private scene: Scene;
  private container: GameObjects.Container;
  private background: GameObjects.Graphics;
  private items: GameObjects.BitmapText[] = [];
  private labels: string[] = [];
  private selected = 0;
  private allowCancel = false;
  private readonly onResult: (index: number) => void;

  public isVisible = false;

  constructor(scene: Scene, onResult: (index: number) => void) {
    this.scene = scene;
    this.onResult = onResult;
    this.container = scene.add.container(0, 0);
    this.container.setScrollFactor(0);
    this.container.setDepth(1010);
    this.background = scene.add.graphics();
    this.container.add(this.background);
    this.container.setVisible(false);
    this.scene.scale.on("resize", this.layout, this);
  }

  public get canCancel(): boolean {
    return this.allowCancel;
  }

  public show(options: string[], allowCancel: boolean) {
    this.labels = options.length > 0 ? options : ["..."];
    this.allowCancel = allowCancel;
    this.selected = 0;
    for (const item of this.items) item.destroy();
    this.items = this.labels.map((label, index) => {
      const item = this.scene.add.bitmapText(0, 0, UI_FONT, label);
      item.setInteractive({ useHandCursor: true });
      item.on("pointerover", () => {
        this.selected = index;
        this.layout();
      });
      item.on("pointerdown", () => {
        this.selected = index;
        this.confirm();
      });
      this.container.add(item);
      return item;
    });
    this.isVisible = true;
    this.container.setVisible(true);
    this.layout();
  }

  public moveSelection(delta: number) {
    if (!this.isVisible) return;
    this.selected = moveCursor(this.selected, delta, this.labels.length);
    EventBus.emit(Events.UI_CUE, "move");
    this.layout();
  }

  public confirm() {
    if (!this.isVisible) return;
    this.finish(this.selected);
  }

  /** Cancel key: reports -1 when the command allows cancelling (otherwise nothing happens). */
  public cancel() {
    if (!this.isVisible || !this.allowCancel) return;
    this.finish(-1);
  }

  public hide() {
    this.isVisible = false;
    this.container.setVisible(false);
  }

  public destroy() {
    this.scene.scale.off("resize", this.layout, this);
    this.container.destroy();
  }

  private finish(index: number) {
    this.hide();
    EventBus.emit(Events.UI_CUE, index < 0 ? "close" : "pick");
    this.onResult(index);
  }

  private layout() {
    if (this.items.length === 0) return;
    const { width, height } = this.scene.scale;
    const box = dialogueBoxMetrics(width, height);
    const { line, padding } = box;
    let textWidth = 0;
    for (const item of this.items) textWidth = Math.max(textWidth, item.setFontSize(line).width);
    // The arrow of the picked row sits left of the texts.
    const arrow = Math.round(line * 0.8);
    const row = Math.round(line * 1.15);
    const edge = Math.round(padding * 0.7);
    const w = arrow + textWidth + padding + edge * 2;
    const h = this.items.length * row + edge * 2;
    const x = box.x + box.w - w;
    const y = Math.max(10, box.y - h - 12);

    this.background.clear();
    drawDialoguePanel(this.background, x, y, w, h, { radius: 16, alpha: 0.98 });
    drawSelection(this.background, x + edge, y + edge + this.selected * row, w - edge * 2, row);
    const above = Math.round((row - line) / 2);
    this.items.forEach((item, i) => {
      item.setPosition(x + edge + arrow, y + edge + i * row + above);
      // The whole row takes the pointer, not only its text.
      (item.input?.hitArea as Geom.Rectangle | undefined)?.setTo(-arrow, -above, w - edge * 2, row);
    });
  }
}
