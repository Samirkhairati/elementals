import { describe, expect, it } from 'vitest';
import { applyChange, JsonConflict } from './jsonPatch';

const a = { id: 'a', name: 'A' };
const b = { id: 'b', name: 'B' };
const c = { id: 'c', name: 'C' };

describe('applyChange', () => {
  it('gives the other side when nothing else changed', () => {
    expect(applyChange({ n: 1 }, { n: 1 }, { n: 2 })).toEqual({ n: 2 });
  });
  it('puts a deleted record back where it was and keeps what was added since', () => {
    expect(applyChange({ list: [a, c] }, { list: [a] }, { list: [a, b] })).toEqual({ list: [a, b, c] });
  });
  it('takes an added record away and keeps another change of the list', () => {
    expect(applyChange({ list: [{ ...a, name: 'New' }, b] }, { list: [a, b] }, { list: [a] })).toEqual({ list: [{ ...a, name: 'New' }] });
  });
  it('changes a field back beside a field that was changed since', () => {
    expect(applyChange({ x: 2, y: 9 }, { x: 2, y: 1 }, { x: 1, y: 1 })).toEqual({ x: 1, y: 9 });
  });
  it('puts the order back', () => {
    expect(applyChange([{ ...b, name: 'B2' }, a], [b, a], [a, b])).toEqual([a, { ...b, name: 'B2' }]);
  });
  it('refuses when the very thing changed again', () => {
    expect(() => applyChange({ x: 3 }, { x: 2 }, { x: 1 })).toThrow(JsonConflict);
    expect(() => applyChange({ list: [1, 2, 3] }, { list: [1] }, { list: [1, 2] })).toThrow(JsonConflict);
  });
});
