// `game.ui` on the screen: toasts at the top that fade away, and texts kept by id until changed or removed
// (`Events.UI_TOAST` / `Events.UI_TEXT`, sent by the ScriptHost). Where a text sits is components/screenText.ts.
import type { ScreenTextOptions } from "@shared/script/index.ts";
import { EventBus, Events } from "@/utils/EventBus";
import { uiWindow } from "@/ui/blocks";
import { el, setText } from "@/ui/domLayer";
import { screenTextStyle } from "./screenText";

/** How long a toast takes to fade. */
const FADE_MS = 300;

export class ScreenTextHUD {
  private readonly root = el("div", "ui-screen-texts");
  private readonly toasts = el("div", "ui-toasts");
  private readonly texts = new Map<string, HTMLElement>();

  constructor(layer: HTMLElement) {
    this.toasts.setAttribute("role", "status");
    layer.append(this.root, this.toasts);
    EventBus.on(Events.UI_TOAST, this.onToast, this);
    EventBus.on(Events.UI_TEXT, this.onText, this);
  }

  public destroy(): void {
    EventBus.off(Events.UI_TOAST, this.onToast, this);
    EventBus.off(Events.UI_TEXT, this.onText, this);
    this.root.remove();
    this.toasts.remove();
  }

  private onToast(payload: { text: string; ms: number }): void {
    const toast = uiWindow("toast", "ui-toast");
    toast.textContent = payload.text;
    this.toasts.prepend(toast);
    const fade = toast.animate([{ opacity: 1 }, { opacity: 0 }], { delay: Math.max(0, payload.ms - FADE_MS), duration: FADE_MS, fill: "forwards" });
    fade.onfinish = () => toast.remove();
  }

  private onText(payload: { id: string; text: string | null; options: ScreenTextOptions }): void {
    let node = this.texts.get(payload.id);
    if (payload.text === null) {
      node?.remove();
      this.texts.delete(payload.id);
      return;
    }
    if (!node) {
      node = el("div", "ui-screen-text");
      this.texts.set(payload.id, node);
      this.root.append(node);
    }
    setText(node, payload.text);
    Object.assign(node.style, screenTextStyle(payload.options));
  }
}
