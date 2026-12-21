import { Scene, GameObjects } from 'phaser';
import { MAPS } from '@/constants/assets';
import { mapTitle } from '@/world/mapProps';
import { clampTop, rowsThatFit, scrollToShow } from '@/components/listScroll';

/** A map in the switcher: its id and the name the editor shows. */
interface MapEntry { key: string; name: string }

/** Where the menu sits from the screen's top-left, its inner padding and one row's height (screen pixels). */
const MARGIN = 40;
const PAD = 20;
const LINE = 72;
/** Rows one wheel notch scrolls. */
const WHEEL_ROWS = 3;

/**
 * The map menu (the menu key): every map of the game by name. When there are more maps than the screen holds it shows
 * one window of them, scrolled by the arrows (the selection stays in view, wrapping round at the ends) or the mouse
 * wheel, with "... n more" above and below.
 */
export class MapSwitcherHUD {
    private scene: Scene;
    private container: GameObjects.Container;
    private background: GameObjects.Graphics;
    private headerText: GameObjects.BitmapText;
    private moreAbove: GameObjects.BitmapText;
    private moreBelow: GameObjects.BitmapText;
    private menuItems: GameObjects.BitmapText[] = [];
    private isOpen: boolean = false;
    private selectedIndex: number = 0;
    /** The first map in view. */
    private top: number = 0;
    private onSelect: (mapKey: string) => void;
    private maps: MapEntry[];

    constructor(scene: Scene, onSelect: (mapKey: string) => void) {
        this.scene = scene;
        this.onSelect = onSelect;
        // Every map is loaded by the Preloader: list each by the name the editor shows (its id when it has none).
        this.maps = MAPS.map(({ key }) => ({ key, name: mapTitle(scene.cache.tilemap.get(key)?.data, key) }))
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));

        this.container = scene.add.container(MARGIN, MARGIN);
        this.container.setScrollFactor(0);
        this.container.setVisible(false);
        this.container.setDepth(1000); // Always on top

        this.background = scene.add.graphics();
        this.container.add(this.background);

        this.headerText = scene.add.bitmapText(PAD, PAD, 'PokemonFont', 'SELECT MAP:\n----------', LINE);
        this.container.add(this.headerText);
        this.moreAbove = scene.add.bitmapText(PAD, 0, 'PokemonFont', '', LINE).setAlpha(0.6);
        this.moreBelow = scene.add.bitmapText(PAD, 0, 'PokemonFont', '', LINE).setAlpha(0.6);
        this.container.add([this.moreAbove, this.moreBelow]);

        this.maps.forEach((map, index) => {
            const item = scene.add.bitmapText(PAD, 0, 'PokemonFont', map.name, LINE);
            item.setInteractive({ useHandCursor: true });

            item.on('pointerover', () => {
                this.selectedIndex = index;
                this.updateMenu();
            });

            item.on('pointerdown', () => {
                this.selectedIndex = index;
                this.confirm();
            });

            this.menuItems.push(item);
            this.container.add(item);
        });

        scene.input.on('wheel', this.onWheel, this);
        scene.scale.on('resize', this.onResize, this);
        scene.events.once('shutdown', () => {
            scene.input.off('wheel', this.onWheel, this);
            scene.scale.off('resize', this.onResize, this);
        });
    }

    toggle() {
        this.isOpen = !this.isOpen;
        this.container.setVisible(this.isOpen);
        if (this.isOpen) {
            this.updateMenu();
        }
    }

    moveSelection(delta: number) {
        if (!this.isOpen) return;
        this.selectedIndex = (this.selectedIndex + delta + this.maps.length) % this.maps.length;
        this.top = scrollToShow(this.selectedIndex, this.top, this.visibleRows(), this.maps.length);
        this.updateMenu();
    }

    confirm() {
        if (!this.isOpen) return;
        this.onSelect(this.maps[this.selectedIndex].key);
        this.toggle();
    }

    /** The wheel scrolls the list; the selection is pulled along so it stays on a row in view. */
    private onWheel(_pointer: unknown, _over: unknown, _dx: number, dy: number) {
        if (!this.isOpen || dy === 0) return;
        const visible = this.visibleRows();
        this.top = clampTop(this.top + Math.sign(dy) * WHEEL_ROWS, visible, this.maps.length);
        this.selectedIndex = Math.min(Math.max(this.selectedIndex, this.top), this.top + visible - 1);
        this.updateMenu();
    }

    private onResize() {
        if (this.isOpen) this.updateMenu();
    }

    /** Whether the maps need scrolling at the current screen size: they do not all fit under the header. */
    private listHeight(): number {
        return this.scene.scale.height - 2 * MARGIN - 2 * PAD - this.headerText.height;
    }

    private scrolls(): boolean {
        return this.maps.length * LINE > this.listHeight();
    }

    /** How many maps are in view: all of them, or what fits with a "more" row above and below. */
    private visibleRows(): number {
        if (!this.scrolls()) return this.maps.length;
        return Math.min(this.maps.length, rowsThatFit(this.listHeight() - 2 * LINE, LINE));
    }

    private updateMenu() {
        const total = this.maps.length;
        const scrolls = this.scrolls();
        const visible = this.visibleRows();
        this.top = scrollToShow(this.selectedIndex, this.top, visible, total);
        const listY = PAD + this.headerText.height + (scrolls ? LINE : 0);

        let maxWidth = this.headerText.width;
        this.menuItems.forEach((item, index) => {
            const isSelected = index === this.selectedIndex;
            // Using '*' because '>' is missing from PokemonFont2
            item.setText(isSelected ? `* ${this.maps[index].name}` : `  ${this.maps[index].name}`);
            // the width of every map, so the box does not change size while scrolling
            if (item.width > maxWidth) maxWidth = item.width;
            const shown = index >= this.top && index < this.top + visible;
            item.setVisible(shown);
            if (item.input) item.input.enabled = shown;
            if (shown) item.setY(listY + (index - this.top) * LINE);
        });

        const above = this.top;
        const below = total - this.top - visible;
        this.moreAbove.setVisible(scrolls).setText(above > 0 ? `  ... ${above} more` : '').setY(listY - LINE);
        this.moreBelow.setVisible(scrolls).setText(below > 0 ? `  ... ${below} more` : '').setY(listY + visible * LINE);

        const totalHeight = this.headerText.height + (visible + (scrolls ? 2 : 0)) * LINE;
        this.background.clear();
        this.background.fillStyle(0x000000, 0.8);
        this.background.fillRect(0, 0, maxWidth + 2 * PAD, totalHeight + 2 * PAD);
    }

    get isVisible() {
        return this.isOpen;
    }
}
