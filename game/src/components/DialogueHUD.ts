import { EventBus, Events } from "@/utils/EventBus";
import { dialogueStyleOf } from "@shared/text/layout.ts";
import { dialogueBoxMetrics, dialogueTextArea, marksOfPages, normalizeDialogue, paginateLines, wrapWords, type DialogueContent, type DialoguePayload, type PageMarks } from "./dialogueText";
import { uiWindow } from "@/ui/blocks";
import { el, onUiChange, uiSize } from "@/ui/domLayer";
import { textWidth } from "@/ui/font";
import { PageReveal } from "@/ui/pageReveal";
import { textRuns } from "@shared/text/runs.ts";
import { uiTheme } from "@/ui/theme";
import { pictureUrl } from "@/world/pictureUrl";

/** A tap this soon after the box opened belongs to what opened it. */
const TAP_AFTER_MS = 150;

/**
 * Dialogue box with an optional speaker plate (its name in the speaker's colour) and portrait. Long text is word-wrapped to the box and
 * split into pages; `advance()` shows the next page and returns false after the last one (the caller
 * then closes the box). Tapping the box does the same as the action key. A bobbing arrow at the bottom
 * right says there is more; a small square marks the last page. A `{pause:500}` holds the rest of its page back, and a theme may
 * type the letters one by one; the action key brings the whole page at once.
 */
export class DialogueHUD {
  /** Fills the screen while the box is open: a tap anywhere advances the dialogue. */
  private readonly root = el("div", "ui-dialogue");
  private readonly box = uiWindow("dialogue", "ui-dialogue-box");
  private readonly plate = uiWindow("plate", "ui-plate");
  private readonly portrait = el("img", "ui-portrait");
  private readonly text = el("div", "ui-dialogue-text");
  private readonly more = el("i", "ui-more");
  private readonly stopListening: () => void;
  private openedAt = 0;
  private content: DialogueContent = normalizeDialogue("");
  private pages: string[] = [""];
  /** The pages as the text was folded last; null = not folded yet. */
  private folded: string | null = null;
  private marks: PageMarks[] = [{ colors: [], pauses: [] }];
  private pageIndex = 0;
  private reveal = new PageReveal(0, [], 0);

  public isVisible: boolean = false;

  constructor(layer: HTMLElement) {
    this.root.hidden = true;
    this.root.addEventListener("pointerdown", () => {
      if (Date.now() - this.openedAt > TAP_AFTER_MS) EventBus.emit(Events.INPUT_ACTION);
    });
    this.portrait.alt = "";
    // A portrait the game does not have: the text takes its place.
    this.portrait.addEventListener("error", () => {
      if (!this.content.portrait) return;
      this.content = { ...this.content, portrait: "" };
      this.layout();
    });
    this.box.append(this.portrait, this.text, this.more, this.plate);
    this.root.append(this.box);
    layer.append(this.root);
    this.stopListening = onUiChange(() => this.isVisible && this.layout());
  }

  public show(payload: DialoguePayload) {
    this.content = normalizeDialogue(payload);
    this.openedAt = Date.now();
    this.isVisible = true;
    this.pageIndex = 0;
    this.folded = null;
    this.root.hidden = true; // hidden and shown again: the box slides in anew
    void this.root.offsetWidth;
    this.root.hidden = false;
    this.layout();
    this.showPage(0);
  }

  /** Shows the rest of the page, or the next one. Returns false when the last page was already showing (nothing changed). */
  public advance(): boolean {
    if (!this.reveal.done) {
      this.reveal.finish();
      this.draw();
      return true;
    }
    if (this.pageIndex >= this.pages.length - 1) return false;
    this.showPage(this.pageIndex + 1);
    return true;
  }

  public update(delta: number): void {
    if (this.isVisible && this.reveal.update(delta)) this.draw();
  }

  public hide() {
    this.isVisible = false;
    this.root.hidden = true;
  }

  public destroy() {
    this.stopListening();
    this.root.remove();
  }

  private showPage(index: number) {
    this.pageIndex = index;
    this.reveal = new PageReveal(this.pages[index].length, this.marks[index].pauses, uiTheme.current.layout.letterMs);
    this.draw();
    EventBus.emit(Events.UI_CUE, "text");
  }

  private draw(): void {
    this.text.replaceChildren(
      ...textRuns(this.pages[this.pageIndex], this.marks[this.pageIndex].colors, this.reveal.shown).map((run) => {
        const span = el("span", "", run.text);
        if (run.color) span.style.color = run.color;
        return span;
      }),
    );
    this.more.hidden = !this.reveal.done;
    this.more.classList.toggle("is-last", this.pageIndex >= this.pages.length - 1);
  }

  /** Places the box for the window's size and the theme, and folds the text into it again; the page stays whole once it was read. */
  private layout() {
    const { width, height } = uiSize();
    const m = dialogueBoxMetrics(width, height, dialogueStyleOf(uiTheme.current));
    Object.assign(this.box.style, { left: `${m.x}px`, top: `${m.y}px`, width: `${m.w}px`, height: `${m.h}px` });

    const { speaker, speakerColor, portrait } = this.content;
    this.plate.hidden = !speaker;
    this.plate.textContent = speaker;
    this.plate.style.color = speakerColor;
    // a plain plate is paper behind a coloured name
    this.plate.style.setProperty("--fill", speakerColor ? "var(--paper)" : "");

    const area = dialogueTextArea(m, portrait !== "");
    this.portrait.hidden = area.portrait === null;
    if (area.portrait) {
      const { x, y, size } = area.portrait;
      const src = pictureUrl(portrait);
      if (this.portrait.getAttribute("src") !== src) this.portrait.src = src;
      Object.assign(this.portrait.style, { left: `${x}px`, top: `${y}px`, width: `${size}px`, height: `${size}px` });
    }
    Object.assign(this.text.style, { left: `${area.left}px`, top: `${area.top}px` });

    const pages = paginateLines(wrapWords(this.content.text, area.width, (s) => textWidth(s, m.line)), m.maxLines);
    const folded = pages.join("\f");
    if (folded !== this.folded) {
      this.folded = folded;
      this.pages = pages;
      this.marks = marksOfPages(pages, this.content.colors, this.content.pauses);
      this.pageIndex = Math.min(this.pageIndex, pages.length - 1);
      this.reveal = new PageReveal(pages[this.pageIndex].length, [], 0);
    }
    this.draw();
  }
}
