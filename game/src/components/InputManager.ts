import { Scene } from 'phaser';
import { EventBus, Events } from '@/utils/EventBus';
import { settingsStore } from '@/core/SettingsStore';
import type { InputSnapshot } from '@/input/InputSnapshot';
import { actionsOf, heldKeys, keyName } from '@/input/keys';
import { COLLIDERS_KEY, debugView } from '@/core/debugView';
import { readMoveInput } from '@/input/moveInput';

/**
 * The keyboard, read through the Input Map (Game Settings › Controls): a key press sends `INPUT_KEY` (the key's name) and the
 * game's events of the actions it belongs to (action, cancel, menu, a direction for menus); `update` turns the held keys of
 * up / down / left / right and run into the player's movement snapshot.
 */
export class InputManager {
    private scene: Scene;
    private currentSnapshot: InputSnapshot = {
        direction: null,
        vector: { x: 0, y: 0 },
        isRunning: false,
        holdDuration: 0,
    };

    constructor(scene: Scene) {
        this.scene = scene;
        // The page must not scroll on these keys while the game has them.
        scene.input.keyboard?.addCapture('UP,DOWN,LEFT,RIGHT,SPACE,SHIFT');
        this.setupGlobalListeners();
    }

    private setupGlobalListeners() {
        this.scene.input.keyboard?.on('keyup', (event: KeyboardEvent) => heldKeys.release(keyName(event.key)));
        this.scene.game.events.on('blur', () => heldKeys.clear());
        this.scene.input.keyboard?.on('keydown', (event: KeyboardEvent) => {
            const key = keyName(event.key);
            heldKeys.press(key);
            if (event.repeat) return;
            EventBus.emit(Events.INPUT_KEY, key);

            const actions = actionsOf(key);
            for (const action of actions) {
                if (action === 'menu') EventBus.emit(Events.MENU_TOGGLED);
                else if (action === 'action') EventBus.emit(Events.INPUT_ACTION);
                else if (action === 'cancel') EventBus.emit(Events.INPUT_CANCEL);
                else if (action === 'up' || action === 'down' || action === 'left' || action === 'right') EventBus.emit(Events.INPUT_UI_DIRECTION, action);
            }
            if (key === COLLIDERS_KEY && settingsStore.debug.enabled) {
                event.preventDefault();
                debugView.colliders = !debugView.colliders;
            } else if (key === 'T' && actions.length === 0) {
                // T switches tile / free movement while playing, unless the Input Map gives it an action.
                settingsStore.toggleTileBasedMovement();
            }
        });
    }

    public update() {
        this.currentSnapshot = readMoveInput(heldKeys, settingsStore.controls.actions, performance.now());
    }

    public getSnapshot(): InputSnapshot {
        return this.currentSnapshot;
    }
}
