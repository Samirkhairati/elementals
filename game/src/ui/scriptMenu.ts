// A menu a script opens (`game.ui.menu`, docs/ui.md "Menus of scripts"): a window of the theme with rows, which may hold the map or let
// it run on, and may leave the keys to the player.

import { gameState } from "@/core/GameState";
import type { MenuControl, MenuRequest } from "@/events/types";
import { keyCapture } from "@/input/keyCapture";
import { ChoiceList, uiWindow } from "./blocks";
import { el, uiLayer } from "./domLayer";

const fraction = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback);
let opened = 0;

export function openScriptMenu({ items, options, onClose }: MenuRequest): MenuControl {
  const keys = options.keys !== false;
  const node = uiWindow("choice", "ui-menu");
  if (options.size === "small") node.dataset.size = "small";
  const [x, y] = [fraction(options.x, 1), fraction(options.y, 0)];
  // (at 0 the window begins at the edge, at 1 it ends there, so it is never cut off)
  // (whole pixels: between two, lines show where the parts of a frame meet)
  Object.assign(node.style, { left: `round(${2 + x * 96}%, 1px)`, top: `round(${2 + y * 96}%, 1px)`, transform: `translate(round(${-x * 100}%, 1px), round(${-y * 100}%, 1px))` });

  const list = new ChoiceList({
    columns: Math.max(1, Math.round(options.columns ?? 1)),
    onMove: options.onMove,
    onPick: (index) => {
      options.onPick?.(index);
      if (!options.stay) close(index);
    },
  });
  if (options.title) node.append(el("div", "ui-menu-title", options.title));
  node.append(list.root);
  // A tap on the window is the window's: the game below must not take it.
  node.addEventListener("pointerdown", (e) => e.stopPropagation());
  uiLayer().append(node);
  list.set(items, options.selected);

  const release: (() => void)[] = [];
  let open = true;
  const close = (index: number | null) => {
    if (!open) return;
    open = false;
    for (const r of release) r();
    node.remove();
    onClose(index);
  };
  if (keys) {
    if (options.world !== "run") release.push(gameState.lockInput(`menu-${++opened}`));
    release.push(
      keyCapture.push((key, actions, event) => {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        event.preventDefault();
        const is = (action: string, fixed: string) => key === fixed || actions.includes(action);
        for (const d of ["up", "down", "left", "right"] as const) if (is(d, d.toUpperCase())) return list.move(d);
        if (event.repeat) return;
        if (is("cancel", "ESCAPE")) {
          if (options.cancel !== false) close(null);
        } else if (is("action", "ENTER")) list.confirm();
      }),
    );
  }
  return {
    get selected() {
      return list.selected;
    },
    set: (next, selected = 0) => open && list.set(next, selected),
    select: (index) => open && list.select(index),
    pick: () => open && list.confirm(),
    close: () => close(null),
  };
}
