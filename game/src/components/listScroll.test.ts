import { describe, expect, it } from 'vitest';
import { clampTop, rowsThatFit, scrollToShow } from './listScroll';

describe('list scrolling', () => {
    it('fits whole rows, at least one', () => {
        expect(rowsThatFit(720, 72)).toBe(10);
        expect(rowsThatFit(700, 72)).toBe(9);
        expect(rowsThatFit(10, 72)).toBe(1);
    });

    it('keeps the window inside the list', () => {
        expect(clampTop(-3, 5, 20)).toBe(0);
        expect(clampTop(18, 5, 20)).toBe(15);
        expect(clampTop(4, 10, 6)).toBe(0); // everything fits: no scrolling
    });

    it('scrolls just enough to show the selected row', () => {
        expect(scrollToShow(3, 0, 5, 20)).toBe(0); // already in view
        expect(scrollToShow(5, 0, 5, 20)).toBe(1); // one past the bottom
        expect(scrollToShow(2, 6, 5, 20)).toBe(2); // above the top
        expect(scrollToShow(19, 0, 5, 20)).toBe(15); // wrapped to the last row
        expect(scrollToShow(0, 15, 5, 20)).toBe(0); // wrapped to the first row
    });
});
