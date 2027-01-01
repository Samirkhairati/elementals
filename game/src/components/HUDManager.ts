import { Scene } from 'phaser';
import { DebugHUD } from '@/components/DebugHUD';
import { GameMenu } from '@/menu/GameMenu';
import { gameMenu } from '@/menu/registry';
import { uiLayer } from '@/ui/domLayer';
import { DialogueHUD } from '@/components/DialogueHUD';
import { ChoiceMenuHUD } from '@/components/ChoiceMenuHUD';
import { ScreenTextHUD } from '@/components/ScreenTextHUD';
import type { DialoguePayload } from '@/components/dialogueText';
import { gameState } from '@/core/GameState';
import { keyCapture } from '@/input/keyCapture';
import { EventBus, Events } from '@/utils/EventBus';

export interface ShowChoicesRequest {
    id: number;
    options: string[];
    allowCancel: boolean;
}

export class HUDManager {
    private scene: Scene;
    private debugHUD!: DebugHUD;
    /** The game menu (menu/): it takes the keys itself while it is open. */
    private menu!: GameMenu;
    private dialogueHUD!: DialogueHUD;
    private choiceMenuHUD!: ChoiceMenuHUD;
    /** game.ui: toasts and screen texts of the scripts. */
    private screenText!: ScreenTextHUD;
    private activeChoiceId: number | null = null;
    /** Gives the keys back to the window that had them when the box opened over it; null = none had. */
    private releaseKeys: (() => void) | null = null;

    constructor(scene: Scene) {
        this.scene = scene;
        this.initializeHUDs();
        
        // Bind events
        this.onMenuToggled = this.onMenuToggled.bind(this);
        this.onInputUIDirection = this.onInputUIDirection.bind(this);
        this.onInputAction = this.onInputAction.bind(this);
        this.onInputCancel = this.onInputCancel.bind(this);
        this.onShowDialogue = this.onShowDialogue.bind(this);
        this.onHideDialogue = this.onHideDialogue.bind(this);
        this.onShowChoices = this.onShowChoices.bind(this);
        this.onHideChoices = this.onHideChoices.bind(this);
        
        EventBus.on(Events.MENU_TOGGLED, this.onMenuToggled);
        EventBus.on(Events.INPUT_UI_DIRECTION, this.onInputUIDirection);
        EventBus.on(Events.INPUT_ACTION, this.onInputAction);
        EventBus.on(Events.INPUT_CANCEL, this.onInputCancel);
        EventBus.on(Events.SHOW_DIALOGUE, this.onShowDialogue);
        EventBus.on(Events.DIALOGUE_CLOSED, this.onHideDialogue);
        EventBus.on(Events.SHOW_CHOICES, this.onShowChoices);
        EventBus.on(Events.HIDE_CHOICES, this.onHideChoices);
        
        this.scene.events.on('destroy', this.cleanup, this);
    }

    private cleanup() {
        EventBus.off(Events.MENU_TOGGLED, this.onMenuToggled);
        EventBus.off(Events.INPUT_UI_DIRECTION, this.onInputUIDirection);
        EventBus.off(Events.INPUT_ACTION, this.onInputAction);
        EventBus.off(Events.INPUT_CANCEL, this.onInputCancel);
        EventBus.off(Events.SHOW_DIALOGUE, this.onShowDialogue);
        EventBus.off(Events.DIALOGUE_CLOSED, this.onHideDialogue);
        EventBus.off(Events.SHOW_CHOICES, this.onShowChoices);
        EventBus.off(Events.HIDE_CHOICES, this.onHideChoices);
        this.dialogueHUD.destroy();
        this.choiceMenuHUD.destroy();
        this.screenText.destroy();
        this.debugHUD.destroy();
        this.menu.destroy();
    }

    private initializeHUDs() {
        const layer = uiLayer();
        this.debugHUD = new DebugHUD(this.scene, layer);
        this.menu = new GameMenu(layer, gameMenu);

        this.dialogueHUD = new DialogueHUD(layer);
        this.choiceMenuHUD = new ChoiceMenuHUD(layer, (index) => this.onChoiceResult(index));
        this.screenText = new ScreenTextHUD(layer);
    }

    public update(delta: number) {
        this.debugHUD.update(delta);
        this.menu.update(delta);
        this.dialogueHUD.update(delta);
    }

    private onMenuToggled() {
        // Don't open the menu over a dialogue or a choice menu
        if (this.dialogueHUD.isVisible || this.choiceMenuHUD.isVisible) return;
        this.menu.toggle();
    }

    private onShowDialogue(payload: DialoguePayload) {
        this.dialogueHUD.show(payload);
        this.takeKeys();
        gameState.setInputLocked(true, 'dialogue');
    }

    private onHideDialogue() {
        this.dialogueHUD.hide();
        this.takeKeys();
        gameState.setInputLocked(false, 'dialogue');
    }

    private onShowChoices(request: ShowChoicesRequest) {
        this.activeChoiceId = request.id;
        this.choiceMenuHUD.show(request.options, request.allowCancel);
        this.takeKeys();
    }

    private onHideChoices() {
        this.activeChoiceId = null;
        this.choiceMenuHUD.hide();
        this.takeKeys();
    }

    private onChoiceResult(index: number) {
        this.takeKeys();
        const id = this.activeChoiceId;
        this.activeChoiceId = null;
        if (id !== null) EventBus.emit(Events.CHOICE_SELECTED, id, index);
    }

    /** A box that opens over a window with the keys (a script's menu) gets them while it is open. */
    private takeKeys() {
        const open = this.dialogueHUD.isVisible || this.choiceMenuHUD.isVisible;
        if (!open) {
            this.releaseKeys?.();
            this.releaseKeys = null;
        } else if (!this.releaseKeys && keyCapture.handler) {
            this.releaseKeys = keyCapture.push((_key, actions, event) => {
                if (event.repeat) return;
                event.preventDefault();
                for (const action of actions) {
                    if (action === 'action') EventBus.emit(Events.INPUT_ACTION);
                    else if (action === 'cancel') EventBus.emit(Events.INPUT_CANCEL);
                    else if (action === 'up' || action === 'down') EventBus.emit(Events.INPUT_UI_DIRECTION, action);
                }
            });
        }
    }

    /** A key of the Input Map's up / down / left / right was pressed (the action's name). */
    private onInputUIDirection(direction: string) {
        const delta = direction === 'up' ? -1 : direction === 'down' ? 1 : 0;
        if (delta === 0) return;
        if (this.choiceMenuHUD.isVisible) this.choiceMenuHUD.moveSelection(delta);
    }
    
    private onInputAction() {
        if (this.choiceMenuHUD.isVisible) {
            this.choiceMenuHUD.confirm();
        } else if (this.dialogueHUD.isVisible) {
            // Next page, or close after the last one
            if (!this.dialogueHUD.advance()) EventBus.emit(Events.DIALOGUE_CLOSED);
        }
    }

    private onInputCancel() {
        this.choiceMenuHUD.cancel();
    }
}
