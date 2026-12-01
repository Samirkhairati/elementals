import { describe, it, expect } from 'vitest';
import { coerceVarValue, defaultVarValue, nextEnumValue, normalizeVarDecls, parseVarList, sameVarValue, setOpsOfType, typesOfScope, varValueText } from '@shared/engine/index.ts';

describe('position and list variable types (shared/engine/variables.ts)', () => {
  it('live on nodes and maps, not in the game database', () => {
    expect(typesOfScope('node')).toContain('position');
    expect(typesOfScope('map')).toContain('list');
    expect(typesOfScope('game')).not.toContain('list');
  });

  it('defaults, coercion and equality', () => {
    expect(defaultVarValue('position')).toEqual({ x: 0, y: 0 });
    expect(defaultVarValue('list')).toEqual([]);
    expect(coerceVarValue('position', { x: 1, y: 'a' })).toEqual({ x: 0, y: 0 });
    expect(coerceVarValue('list', [1, null, [2], 'a', { x: 1, y: 2 }, NaN])).toEqual([1, 'a', { x: 1, y: 2 }]);
    expect(sameVarValue([1, { x: 1, y: 2 }], [1, { x: 1, y: 2 }])).toBe(true);
    expect(sameVarValue([1], [1, 2])).toBe(false);
    expect(setOpsOfType('list')).toEqual(['set', 'push', 'removeAt', 'removeValue', 'clear']);
  });

  it('typed-in lists and text', () => {
    expect(parseVarList('1, true, (2, 3.5), ruby , ')).toEqual([1, true, { x: 2, y: 3.5 }, 'ruby']);
    expect(varValueText([1, { x: 2, y: 3 }, 'a'])).toBe('1, (2, 3), a');
    expect(varValueText(1 / 3)).toBe('0.333');
  });
});

describe('enum variables', () => {
  it('live on nodes and maps (a game-wide one is a Stage); their declaration lists their values', () => {
    expect(typesOfScope('node')).toContain('enum');
    expect(typesOfScope('game')).not.toContain('enum');
    expect(normalizeVarDecls([{ name: 'mood', type: 'enum', options: [' calm ', 'angry', '', 'calm', 3], initial: 'nope' }])).toEqual([
      { name: 'mood', type: 'enum', options: ['calm', 'angry', '3'], initial: 'calm' },
    ]);
    expect(normalizeVarDecls([{ name: 'mood', type: 'enum', options: ['calm', 'angry'], initial: 'angry' }])[0].initial).toBe('angry');
    expect(setOpsOfType('enum')).toEqual(['set', 'advance']);
  });

  it('the next value wraps to the first', () => {
    expect(nextEnumValue(['a', 'b'], 'a')).toBe('b');
    expect(nextEnumValue(['a', 'b'], 'b')).toBe('a');
    expect(nextEnumValue(['a', 'b'], 'zzz')).toBe('a');
    expect(nextEnumValue([], 'x')).toBe('x');
  });
});
