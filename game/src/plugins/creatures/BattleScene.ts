// The battle scene of the Creatures plugin (`creatures:battle`, added with `ctx.scenes.add`, run by Start Battle over the
// paused map): the foe at the top, the player's creature at the bottom, each with its level and an HP bar, and a box
// that shows what happens line by line or the player's moves (up / down / left / right, Enter / Space / Z, or a click).
// It plays the battle with the pure model (shared/plugins/creatures/battle.ts) on the state it is handed, so the plugin
// reads the HP back from it, and calls `finish("won" | "lost")` after the last line.
import { Scene, GameObjects } from "phaser";
import { active, battleRandom, playTurn, type BattleData, type BattleState, type Battler } from "@shared/plugins/creatures/battle.ts";
import { drawDialoguePanel, drawSelection } from "@/components/dialoguePanel";
import { UI_FONT, sharpSize } from "@/ui/font";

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

export class CreaturesBattleScene extends Scene {
  private battle!: BattleSceneData;
  private random!: () => number;
  private g!: GameObjects.Graphics;
  private texts: GameObjects.BitmapText[] = [];
  private queue: string[] = [];
  private line = "";
  private lineTimer = 0;
  private shown = 0;
  private selected = 0;
  private mode: "lines" | "menu" = "lines";
  private done = false;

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
    this.selected = 0;
    this.mode = "lines";
    this.done = false;
  }

  create(): void {
    this.g = this.add.graphics();
    const onKey = (e: KeyboardEvent) => this.onKey(e.key);
    const onPointer = (p: Phaser.Input.Pointer) => this.onPointer(p.x, p.y);
    this.input.keyboard?.on("keydown", onKey);
    this.input.on("pointerdown", onPointer);
    this.scale.on("resize", this.draw, this);
    this.events.once("shutdown", () => {
      this.input.keyboard?.off("keydown", onKey);
      this.input.off("pointerdown", onPointer);
      this.scale.off("resize", this.draw, this);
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

  private onKey(key: string): void {
    if (this.done) return;
    const confirm = key === "Enter" || key === " " || key === "z" || key === "Z";
    if (this.mode === "lines") {
      if (confirm) this.nextLine();
      return;
    }
    const n = this.moves().length;
    if (n === 0) return;
    if (key === "ArrowDown" || key === "ArrowRight") this.selected = (this.selected + 1) % n;
    else if (key === "ArrowUp" || key === "ArrowLeft") this.selected = (this.selected + n - 1) % n;
    else if (/^[1-4]$/.test(key) && Number(key) <= n) this.choose(Number(key) - 1);
    else if (confirm) this.choose(this.selected);
    this.draw();
  }

  private onPointer(x: number, y: number): void {
    if (this.done) return;
    if (this.mode === "lines") return this.nextLine();
    const hit = this.menuRects().findIndex((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
    if (hit >= 0) this.choose(hit);
  }

  private layout() {
    const { width: w, height: h } = this.scale;
    const size = sharpSize(Math.min(h / 14, w / 18));
    const box = { x: w * 0.04, y: h * 0.7, w: w * 0.92, h: h * 0.26 };
    return { w, h, size, box };
  }

  private menuRects() {
    const { box } = this.layout();
    const n = this.moves().length;
    const cw = (box.w - 48) / 2;
    const ch = (box.h - 48) / 2;
    return Array.from({ length: n }, (_, i) => ({ x: box.x + 24 + (i % 2) * cw, y: box.y + 24 + Math.floor(i / 2) * ch, w: cw, h: ch }));
  }

  /** The font's own ink is in its picture, so texts are not tinted. */
  private text(x: number, y: number, value: string, size: number): GameObjects.BitmapText {
    const t = this.add.bitmapText(x, y, UI_FONT, value, sharpSize(size));
    this.texts.push(t);
    return t;
  }

  private draw(): void {
    if (!this.g) return;
    const { w, h, size, box } = this.layout();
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
    if (foe) this.creature(foe, w * 0.72, h * 0.27, h * 0.1, { x: w * 0.06, y: h * 0.08 }, size);
    if (mine) this.creature(mine, w * 0.26, h * 0.52, h * 0.12, { x: w * 0.54, y: h * 0.48 }, size);
    drawDialoguePanel(g, box.x, box.y, box.w, box.h);
    if (this.mode === "lines") {
      this.text(box.x + 28, box.y + 24, this.line, size);
    } else {
      this.menuRects().forEach((r, i) => {
        const move = this.moves()[i];
        const picked = i === this.selected;
        const row = { y: r.y + (r.h - size * 1.3) / 2, h: size * 1.3 };
        if (picked) drawSelection(g, r.x, row.y, r.w - 12, row.h);
        this.text(r.x + size * 0.8, row.y + size * 0.15, move.name, size);
      });
    }
  }

  private creature(b: Battler, cx: number, cy: number, r: number, panel: { x: number; y: number }, size: number): void {
    const g = this.g;
    const color = this.battle.colorOf?.(b.elements[0] ?? "") ?? 0xcccccc;
    g.fillStyle(0x000000, 0.15);
    g.fillEllipse(cx, cy + r * 0.9, r * 1.8, r * 0.4);
    g.fillStyle(color, 1);
    g.fillCircle(cx, cy, r);
    g.lineStyle(3, 0x333333, 0.8);
    g.strokeCircle(cx, cy, r);
    this.text(cx, cy, (b.name[0] ?? "?").toUpperCase(), size).setOrigin(0.5);
    const pw = this.scale.width * 0.4;
    const ph = size * 2.6;
    drawDialoguePanel(g, panel.x, panel.y, pw, ph, { radius: 12 });
    this.text(panel.x + 20, panel.y + 12, `${b.name}  Lv${b.level}`, size);
    const barW = pw - 40;
    const frac = b.maxHp > 0 ? b.hp / b.maxHp : 0;
    g.fillStyle(0x444444, 1);
    g.fillRect(panel.x + 20, panel.y + ph - size * 0.8, barW, size * 0.35);
    g.fillStyle(frac > 0.5 ? 0x4ade80 : frac > 0.2 ? 0xfacc15 : 0xef4444, 1);
    g.fillRect(panel.x + 20, panel.y + ph - size * 0.8, barW * frac, size * 0.35);
  }
}
