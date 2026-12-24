import { describe, expect, it } from 'vitest';
import { equal, keepList, keepMap } from '../../../src/ui/schema/keep';

describe('valeurs gardées quand rien ne change', () => {
  it('compare à toute profondeur', () => {
    expect(equal({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })).toBe(true);
    expect(equal({ a: undefined }, { b: undefined })).toBe(false);
    expect(equal([1], { 0: 1 })).toBe(false);
    expect(equal(null, {})).toBe(false);
  });

  it('rend l’ancienne table si elle dit la même chose, sinon garde ce qui n’a pas changé', () => {
    const old = new Map([['a', { x: 1 }], ['b', { x: 2 }]]);
    expect(keepMap(old, new Map([['a', { x: 1 }], ['b', { x: 2 }]]))).toBe(old);
    const next = keepMap(old, new Map([['a', { x: 1 }], ['b', { x: 3 }]]));
    expect(next.get('a')).toBe(old.get('a'));
    expect(next.get('b')).toEqual({ x: 3 });
    expect(keepMap(old, new Map([['a', { x: 1 }]])).size).toBe(1);
  });

  it('un autre ordre est un changement', () => {
    const old = new Map([['a', { x: 1 }], ['b', { x: 2 }]]);
    expect([...keepMap(old, new Map([['b', { x: 2 }], ['a', { x: 1 }]])).keys()]).toEqual(['b', 'a']);
    const list = [{ id: 'a' }, { id: 'b' }];
    expect(keepList(list, [{ id: 'b' }, { id: 'a' }]).map((x) => x.id)).toEqual(['b', 'a']);
    expect(keepList(list, [{ id: 'a' }, { id: 'b' }])).toBe(list);
  });
});
