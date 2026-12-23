import type { Scene } from 'phaser';
import { settingsStore } from '@/core/SettingsStore';
import { gameState } from '@/core/GameState';
import { heldKeys } from '@/input/keys';
import { scriptErrors, scriptLogs } from '@/scripting/errors';
import { scriptTimings } from '@/scripting/timings';
import { el, setText } from '@/ui/domLayer';
import { debugRows, type DebugRow } from '@/components/debugRows';

/** How often the panel is read again (ms): quick enough to follow the player, slow enough to read. */
const UPDATE_MS = 100;

/** The debug panel, shown while debug mode is on (`?debug=1` or the menu's Debug page, which also picks its parts). */
export class DebugHUD {
    private readonly scene: Scene;
    private readonly panel = el('div', 'debug-panel');
    private rows: { root: HTMLElement; label: HTMLElement; value: HTMLElement }[] = [];
    private sinceUpdate = UPDATE_MS;

    constructor(scene: Scene, parent: HTMLElement) {
        this.scene = scene;
        this.panel.hidden = true;
        parent.append(this.panel);
    }

    update(delta: number) {
        if (!settingsStore.debug.enabled) {
            this.panel.hidden = true;
            this.sinceUpdate = UPDATE_MS;
            return;
        }
        this.sinceUpdate += delta;
        if (this.sinceUpdate < UPDATE_MS) return;
        this.sinceUpdate = 0;
        this.draw(debugRows({
            show: settingsStore.debug,
            fps: this.scene.game.loop.actualFps,
            position: gameState.playerPosition,
            keys: heldKeys.names(),
            timings: scriptTimings.list(),
            errors: scriptErrors.list(),
            logs: scriptLogs.list(),
        }));
    }

    destroy() {
        this.panel.remove();
    }

    private draw(rows: readonly DebugRow[]) {
        this.panel.hidden = rows.length === 0;
        while (this.rows.length > rows.length) this.rows.pop()?.root.remove();
        while (this.rows.length < rows.length) {
            const row = { root: el('div'), label: el('span', 'debug-label'), value: el('span', 'debug-value') };
            row.root.append(row.label, row.value);
            this.panel.append(row.root);
            this.rows.push(row);
        }
        rows.forEach((row, i) => {
            const { root, label, value } = this.rows[i];
            root.className = row.tone ? `debug-row is-${row.tone}` : 'debug-row';
            setText(label, row.label);
            setText(value, row.value ?? '');
        });
    }
}
