// Effects over the whole screen, the windows included (docs/ui.md "Effects"): a cover that closes and opens (a fade or a wipe), a
// flash, bursts of bits and a shake of the windows. Drawn on one small canvas above every window, a pixel of it being one of the
// font's, and only while something moves. The map's own fade and shake (which leave the windows alone) are events/CameraEffects.ts.

import type { ScreenBurst, ScreenCover } from "@shared/script/index.ts";
import { el, onUiChange, uiLayer, uiSize } from "./domLayer";
import { bitAt, burstBits, circleRadius, shakeOffset, wipeRects, type Bit } from "./wipes";

interface Running {
  start: number;
  ms: number;
  finish: () => void;
}

class ScreenFx {
  private canvas: HTMLCanvasElement | null = null;
  private frame = 0;
  private cover: (Running & { kind: ScreenCover; color: string; closing: boolean }) | null = null;
  /** The colour the screen is covered with once a cover has closed. */
  private closed: string | null = null;
  private flashing: (Running & { color: string }) | null = null;
  private shaking: (Running & { power: number }) | null = null;
  private bursts: { start: number; gravity: number; bits: Bit[] }[] = [];

  /** Whether the screen is covered, or about to be. */
  public get covered(): boolean {
    return this.closed !== null || this.cover?.closing === true;
  }

  /** Covers the screen ("out") or opens it again ("in"); the one before ends at once. */
  public wipe(mode: "in" | "out", kind: ScreenCover, ms: number, color: string, signal?: AbortSignal): Promise<void> {
    const before = this.closed ?? this.cover?.color;
    this.cover?.finish();
    if (mode === "in" && before === undefined) return Promise.resolve();
    this.closed = null;
    const closing = mode === "out";
    return this.run(ms, signal, (running) => {
      const shade = closing ? color : (before ?? color);
      this.cover = { ...running, kind, color: shade, closing };
      return () => {
        this.cover = null;
        this.closed = closing ? shade : null;
      };
    });
  }

  public flash(color: string, ms: number, signal?: AbortSignal): Promise<void> {
    this.flashing?.finish();
    return this.run(ms, signal, (running) => {
      this.flashing = { ...running, color };
      return () => (this.flashing = null);
    });
  }

  /** Shakes the windows (the map is the camera's to shake). */
  public shake(power: number, ms: number, signal?: AbortSignal): Promise<void> {
    this.shaking?.finish();
    return this.run(ms, signal, (running) => {
      this.shaking = { ...running, power };
      return () => {
        this.shaking = null;
        uiLayer().style.translate = "";
      };
    });
  }

  public burst(burst: ScreenBurst): void {
    const { w, h } = this.area();
    this.bursts.push({ start: performance.now(), gravity: burst.gravity ?? 0, bits: burstBits(burst, w, h) });
    this.wake();
  }

  /** Starts something that ends by itself, by `finish` or with its signal; `begin` returns what its end does. */
  private run(ms: number, signal: AbortSignal | undefined, begin: (running: Running) => () => void): Promise<void> {
    if (signal?.aborted) return Promise.resolve();
    return new Promise((resolve) => {
      let over = false;
      const finish = () => {
        if (over) return;
        over = true;
        signal?.removeEventListener("abort", finish);
        end();
        this.wake();
        resolve();
      };
      const end = begin({ start: performance.now(), ms: Math.max(0, ms), finish });
      signal?.addEventListener("abort", finish, { once: true });
      this.wake();
    });
  }

  private area(): { w: number; h: number; px: number } {
    const { width, height } = uiSize();
    const px = parseFloat(uiLayer().style.getPropertyValue("--px")) || 2;
    return { w: Math.ceil(width / px), h: Math.ceil(height / px), px };
  }

  private wake(): void {
    if (this.frame === 0) this.frame = requestAnimationFrame((now) => this.draw(now));
  }

  private draw(now: number): void {
    this.frame = 0;
    const done = (r: Running) => (r.ms === 0 ? 1 : Math.min(1, Math.max(0, now - r.start) / r.ms));
    for (const r of [this.cover, this.flashing, this.shaking]) if (r && done(r) >= 1) r.finish();
    this.bursts = this.bursts.filter((b) => b.bits.some((bit) => now - b.start < bit.life));
    const { w, h, px } = this.area();

    if (this.shaking) {
      const { x, y } = shakeOffset(this.shaking.power, done(this.shaking));
      uiLayer().style.translate = `${x * px}px ${y * px}px`;
    }
    const shown = this.cover !== null || this.closed !== null || this.flashing !== null || this.bursts.length > 0;
    if (shown || this.canvas) this.paint(shown, now, done, w, h, px);
    if (this.cover || this.flashing || this.shaking || this.bursts.length > 0) this.wake();
  }

  private makeCanvas(): HTMLCanvasElement {
    const canvas = el("canvas", "ui-fx");
    uiLayer().append(canvas);
    onUiChange(() => this.wake()); // a covered screen stays covered at another size
    return canvas;
  }

  private paint(shown: boolean, now: number, done: (r: Running) => number, w: number, h: number, px: number): void {
    const canvas = (this.canvas ??= this.makeCanvas());
    canvas.hidden = !shown;
    const ctx = shown ? canvas.getContext("2d") : null;
    if (!ctx) return;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    Object.assign(canvas.style, { width: `${w * px}px`, height: `${h * px}px` });
    ctx.clearRect(0, 0, w, h);

    for (const b of this.bursts) {
      for (const bit of b.bits) {
        const at = bitAt(bit, now - b.start, b.gravity);
        if (!at) continue;
        ctx.fillStyle = bit.color;
        ctx.fillRect(Math.round(at.x), Math.round(at.y), bit.size, bit.size);
      }
    }
    if (this.flashing) {
      ctx.globalAlpha = 1 - done(this.flashing);
      ctx.fillStyle = this.flashing.color;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    }
    if (this.closed !== null) {
      ctx.fillStyle = this.closed;
      ctx.fillRect(0, 0, w, h);
    } else if (this.cover) {
      const { kind, color, closing } = this.cover;
      const t = closing ? done(this.cover) : 1 - done(this.cover);
      ctx.fillStyle = color;
      if (kind === "fade") {
        ctx.globalAlpha = t;
        ctx.fillRect(0, 0, w, h);
        ctx.globalAlpha = 1;
      } else if (kind === "circle") {
        ctx.beginPath();
        ctx.rect(0, 0, w, h);
        ctx.arc(w / 2, h / 2, circleRadius(t, w, h), 0, Math.PI * 2);
        ctx.fill("evenodd");
      } else for (const r of wipeRects(kind, t, w, h)) ctx.fillRect(r.x, r.y, r.w, r.h);
    }
  }
}

/** The effects of the page. */
export const screenFx = new ScreenFx();
