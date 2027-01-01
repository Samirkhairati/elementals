// The battle scene of the Creatures plugin (`creatures:battle`, added with `ctx.scenes.add`, run by Start Battle over the
// paused map): the foe at the top, the player's creature at the bottom, each with its level and an HP bar, and a box
// that shows what happens line by line or the player's moves (the keys of the Input Map, 1-4, or a click). The field and the
// creatures are drawn here, the windows over them are the UI's (docs/ui.md), so they follow the theme.
// It plays the battle with the pure model (shared/plugins/creatures/battle.ts) on the state it is handed, so the plugin
// reads the HP back from it, and calls `finish("won" | "lost")` after the last line.
import { Scene, GameObjects } from "phaser";
import { active, battleRandom, playTurn, type BattleData, type BattleState, type Battler } from "@shared/plugins/creatures/battle.ts";
import { dialogueBoxMetrics, dialogueStyleOf } from "@shared/text/layout.ts";
import { keyCapture } from "@/input/keyCapture";
import { ChoiceList, Gauge, uiWindow } from "@/ui/blocks";
import { el, onUiChange, setText, uiLayer, uiSize } from "@/ui/domLayer";
import { UI_FONT, sharpSize } from "@/ui/font";
import { uiTheme } from "@/ui/theme";

export interface BattleSceneData {
  state: BattleState;
  data: BattleData;
  seed: number;
  /** The colour of an element (its record's `color`), for the creature discs. */
  colorOf?: (element: string) => number;
  finish: (result: unknown) => void;
}

/** How long a line stays before the next one (a key or a click goes on sooner). */
const LINE_MS = 1100;

/** Room between the creature's box, the text box and the edge of the window. */
const GAP = 16;

/** A creature's name, level and HP. */
class BattlerBox {
  public readonly root: HTMLElement;
  private readonly name = el("div", "ui-battler-name");
  private readonly hp = new Gauge();

  constructor(side: "foe" | "mine") {
    this.root = uiWindow("battler", `ui-battler is-${side}`);
    this.root.append(this.name, this.hp.root);
  }

  public show(b: Battler | undefined): void {
    this.root.hidden = !b;
    if (!b) return;
    setText(this.name, `${b.name}  Lv${b.level}`);
    this.hp.set(b.hp, b.maxHp);
  }
}

export class CreaturesBattleScene extends Scene {
  private battle!: BattleSceneData;
  private random!: () => number;
  private g!: GameObjects.Graphics;
  private texts: GameObjects.BitmapText[] = [];
  private queue: string[] = [];
  private line = "";
  private lineTimer = 0;
  private shown = 0;
  private mode: "lines" | "menu" = "lines";
  private done = false;
  private screen!: HTMLElement;
  private box!: HTMLElement;
  private message!: HTMLElement;
  private list!: ChoiceList;
  private foeBox!: BattlerBox;
  private mineBox!: BattlerBox;

  constructor() {
    super({ key: "creatures:battle" });
  }

  init(data: BattleSceneData): void {
    this.battle = data;
    this.random = battleRandom(data.seed);
    this.queue = [...data.state.log];
    this.shown = data.state.log.length;
    this.line = "";
    this.lineTimer = 0;
    this.mode = "lines";
    this.done = false;
  }

  create(): void {
    this.g = this.add.graphics();
    this.screen = el("div", "ui-battle");
    this.foeBox = new BattlerBox("foe");
    this.mineBox = new BattlerBox("mine");
    this.box = uiWindow("dialogue", "ui-battle-box");
    this.message = el("p");
    this.list = new ChoiceList({ columns: 2, onPick: (index) => this.choose(index) });
    this.list.root.hidden = true;
    this.box.append(this.message, this.list.root);
    this.screen.append(this.foeBox.root, this.mineBox.root, this.box);
    this.screen.addEventListener("pointerdown", () => this.mode === "lines" && !this.done && this.nextLine());
    uiLayer().append(this.screen);
    const ends = [keyCapture.push((key, actions, event) => this.onKey(key, actions, event)), onUiChange(() => this.draw())];
    this.events.once("shutdown", () => {
      for (const end of ends) end();
      this.screen.remove();
      this.texts = [];
    });
    this.nextLine();
  }

  update(_time: number, delta: number): void {
    if (this.mode !== "lines" || this.done) return;
    this.lineTimer += delta;
    if (this.lineTimer >= LINE_MS) this.nextLine();
  }

  private get state(): BattleState {
    return this.battle.state;
  }

  private nextLine(): void {
    this.lineTimer = 0;
    const next = this.queue.shift();
    if (next !== undefined) {
      this.line = next;
      this.mode = "lines";
    } else if (this.state.outcome) {
      this.done = true;
      this.battle.finish(this.state.outcome);
      return;
    } else {
      this.mode = "menu";
    }
    this.draw();
  }

  private moves() {
    return active(this.state.player)?.moves ?? [];
  }

  private choose(index: number): void {
    if (this.mode !== "menu") return;
    playTurn(this.state, index, this.battle.data, this.random);
    this.queue = this.state.log.slice(this.shown);
    this.shown = this.state.log.length;
    this.nextLine();
  }

  private onKey(key: string, actions: readonly string[], event: KeyboardEvent): void {
    if (this.done || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    const is = (action: string, fixed: string) => key === fixed || actions.includes(action);
    if (this.mode === "menu") {
      for (const d of ["up", "down", "left", "right"] as const) if (is(d, d.toUpperCase())) return this.list.move(d);
    }
    if (event.repeat) return;
    const confirm = is("action", "ENTER");
    if (this.mode === "lines") {
      if (confirm) this.nextLine();
    } else if (/^[1-4]$/.test(key) && Number(key) <= this.moves().length) this.choose(Number(key) - 1);
    else if (confirm) this.list.confirm();
  }

  /** The field is drawn again and the windows say what is so now. */
  private draw(): void {
    if (!this.g) return;
    const { width: w, height: h } = this.scale;
    const g = this.g;
    g.clear();
    for (const t of this.texts) t.destroy();
    this.texts = [];
    // Solid bands, not a gradient fill: the canvas renderer (?renderer=canvas) draws gradient fills black.
    g.fillStyle(0x9bd3ff, 1);
    g.fillRect(0, 0, w, h * 0.45);
    g.fillStyle(0xc4e6d8, 1);
    g.fillRect(0, h * 0.45, w, h * 0.1);
    g.fillStyle(0xd9f2c4, 1);
    g.fillRect(0, h * 0.55, w, h * 0.45);
    // the ground under each side
    g.fillStyle(0x7cb36a, 1);
    g.fillEllipse(w * 0.72, h * 0.36, w * 0.3, h * 0.08);
    g.fillEllipse(w * 0.26, h * 0.62, w * 0.34, h * 0.09);
    const foe = active(this.state.foe);
    const mine = active(this.state.player);
    if (foe) this.creature(foe, w * 0.72, h * 0.27, h * 0.1);
    if (mine) this.creature(mine, w * 0.26, h * 0.52, h * 0.12);
    this.drawWindows(foe, mine);
  }

  private drawWindows(foe: Battler | undefined, mine: Battler | undefined): void {
    const { width, height } = uiSize();
    const m = dialogueBoxMetrics(width, height, dialogueStyleOf(uiTheme.current));
    Object.assign(this.box.style, { left: `${m.x}px`, top: `${m.y}px`, width: `${m.w}px`, height: `${m.h}px` });
    this.mineBox.root.style.bottom = `${height - m.y + GAP}px`;
    this.foeBox.show(foe);
    this.mineBox.show(mine);
    const picking = this.mode === "menu";
    this.message.hidden = picking;
    setText(this.message, this.line);
    if (picking && this.list.root.hidden) this.list.set(this.moves().map((move) => move.name), this.list.selected);
    this.list.root.hidden = !picking;
  }

  private creature(b: Battler, cx: number, cy: number, r: number): void {
    const g = this.g;
    const color = this.battle.colorOf?.(b.elements[0] ?? "") ?? 0xcccccc;
    g.fillStyle(0x000000, 0.15);
    g.fillEllipse(cx, cy + r * 0.9, r * 1.8, r * 0.4);
    g.fillStyle(color, 1);
    g.fillCircle(cx, cy, r);
    g.lineStyle(3, 0x333333, 0.8);
    g.strokeCircle(cx, cy, r);
    // The font's own ink is in its picture, so the letter is not tinted.
    this.texts.push(this.add.bitmapText(cx, cy, UI_FONT, (b.name[0] ?? "?").toUpperCase(), sharpSize(r)).setOrigin(0.5));
  }
}
