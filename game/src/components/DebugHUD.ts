import { Scene, GameObjects } from 'phaser';
import { settingsStore } from '@/core/SettingsStore';
import { gameState } from '@/core/GameState';
import { formatLocation, scriptErrors, scriptLogs } from '@/scripting/errors';
import { scriptTimingLines, scriptTimings } from '@/scripting/timings';
import { COLLIDERS_KEY, debugView } from '@/core/debugView';

// The debug text is kept small so it covers little of the view (the font's native line is 72).
const FONT_SIZE = 16;
const MARGIN = 4;
const PADDING = 3;

export class DebugHUD {
    private text: GameObjects.BitmapText;
    private background: GameObjects.Graphics;
    private scene: Scene;
    private pressedKeys: Set<string> = new Set();

    constructor(scene: Scene) {
        this.scene = scene;

        this.background = scene.add.graphics();
        this.background.setScrollFactor(0);
        this.background.setDepth(1001);

        this.text = scene.add.bitmapText(MARGIN + PADDING, MARGIN + PADDING, 'PokemonFont', '', FONT_SIZE);
        this.text.setScrollFactor(0);
        this.text.setDepth(1002);

        const MODIFIERS = ['Meta', 'Shift', 'Control', 'Alt'];

        // Track keys
        this.scene.input.keyboard?.on('keydown', (event: KeyboardEvent) => {
            if (!MODIFIERS.includes(event.key)) {
                this.pressedKeys.add(event.key);
            }
        });
        this.scene.input.keyboard?.on('keyup', (event: KeyboardEvent) => {
            this.pressedKeys.delete(event.key);
        });

        // Clear keys when switching back to the game to prevent "stuck" keys (like Meta)
        this.scene.game.events.on('focus', () => this.pressedKeys.clear());
        this.scene.events.on('resume', () => this.pressedKeys.clear());

        // Initialize display immediately
        this.update();
    }

    update() {
        if (!settingsStore.debug.enabled) {
            this.text.setVisible(false);
            this.background.setVisible(false);
            return;
        }

        this.text.setVisible(true);
        this.background.setVisible(true);
        const lines: string[] = [];

        if (settingsStore.debug.showKeys) {
            const keysString = Array.from(this.pressedKeys).join(', ') || 'None';
            lines.push(`Keys: ${keysString}`);
        }

        if (settingsStore.debug.showCoords) {
            const pos = gameState.playerPosition;
            lines.push(`Pos: (${Math.round(pos.worldX)}, ${Math.round(pos.worldY)}) [${pos.gridX}, ${pos.gridY}]`);
        }

        if (settingsStore.debug.showGrid) {
            lines.push(`Grid: ON`);
        }

        lines.push(`Colliders: ${debugView.colliders ? 'ON' : 'OFF'} (Press '${COLLIDERS_KEY}' to toggle)`);
        lines.push(`Movement: ${settingsStore.tileBasedMovement ? 'Tile-Based' : 'Continuous'} (Press 'T' to toggle)`);

        // What the scripts take per frame: the total and the costliest few
        if (settingsStore.debug.showScriptTimes) lines.push(...scriptTimingLines(scriptTimings.list(), 3));

        // Errors of project scripts (caught per call; the game goes on): the last few
        const problems = scriptErrors.list();
        if (problems.length > 0) {
            lines.push(`Script errors: ${problems.length}`);
            for (const p of problems.slice(-3)) {
                lines.push(`${p.script}: ${p.where}: ${p.message}`.slice(0, 64) + (p.count > 1 ? ` x${p.count}` : ''));
                if (p.at) lines.push(`  at ${formatLocation(p.at)}`);
            }
        }
        // What scripts logged (game.log / this.log): the last few
        const logged = scriptLogs.list();
        if (logged.length > 0) {
            lines.push('Script log:');
            for (const l of logged.slice(-4)) lines.push(`  ${l.source}: ${l.text}`.slice(0, 72));
        }

        this.text.setText(lines.join('\n'));
        
        // Redraw background
        this.background.clear();
        this.background.fillStyle(0xffffff, 0.75);
        this.background.fillRect(MARGIN, MARGIN, this.text.width + PADDING * 2, this.text.height + PADDING * 2);
    }
}
