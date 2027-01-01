import { dialogueBoxMetrics } from "./dialogueText";
import { dialogueStyleOf } from "@shared/text/layout.ts";
import { ChoiceList, uiWindow } from "@/ui/blocks";
import { onUiChange, uiSize } from "@/ui/domLayer";
import { uiTheme } from "@/ui/theme";
import { EventBus, Events } from "@/utils/EventBus";

/** Room between the choices and the dialogue box, and the top of the window. */
const GAP = 12;

/**
 * Choice menu shown above the dialogue box: the picked row is marked, keyboard (up/down + action /
 * cancel) and touch (tap an option) driven. It reports a result through `onResult(index)`; -1 means cancelled.
 */
export class ChoiceMenuHUD {
  private readonly window = uiWindow("choice", "ui-choices");
  private readonly list: ChoiceList;
  private readonly stopListening: () => void;
  private readonly onResult: (index: number) => void;
  private allowCancel = false;

  public isVisible = false;

  constructor(layer: HTMLElement, onResult: (index: number) => void) {
    this.onResult = onResult;
    this.list = new ChoiceList({ onPick: (index) => this.finish(index) });
    this.window.append(this.list.root);
    this.window.hidden = true;
    layer.append(this.window);
    this.stopListening = onUiChange(() => this.layout());
  }

  public get canCancel(): boolean {
    return this.allowCancel;
  }

  public show(options: string[], allowCancel: boolean) {
    this.allowCancel = allowCancel;
    this.isVisible = true;
    this.window.hidden = false;
    this.layout();
    this.list.set(options.length > 0 ? options : ["..."]);
  }

  public moveSelection(delta: number) {
    if (!this.isVisible) return;
    this.list.move(delta < 0 ? "up" : "down");
    EventBus.emit(Events.UI_CUE, "move");
  }

  public confirm() {
    if (this.isVisible) this.list.confirm();
  }

  /** Cancel key: reports -1 when the command allows cancelling (otherwise nothing happens). */
  public cancel() {
    if (this.isVisible && this.allowCancel) this.finish(-1);
  }

  public hide() {
    this.isVisible = false;
    this.window.hidden = true;
  }

  public destroy() {
    this.stopListening();
    this.window.remove();
  }

  private finish(index: number) {
    if (!this.isVisible) return;
    this.hide();
    EventBus.emit(Events.UI_CUE, index < 0 ? "close" : "pick");
    this.onResult(index);
  }

  /** Above the dialogue box, at its right edge. */
  private layout() {
    const { width, height } = uiSize();
    const box = dialogueBoxMetrics(width, height, dialogueStyleOf(uiTheme.current));
    Object.assign(this.window.style, { right: `${width - box.x - box.w}px`, bottom: `${height - box.y + GAP}px`, maxWidth: `${box.w}px`, maxHeight: `${box.y - GAP * 2}px` });
  }
}
