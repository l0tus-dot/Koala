import { describe, expect, it } from 'vitest';
import { addSorted, describedBy, firstFreeIface, vlanLabel } from '../../src/ui/forms/helpers';
import type { Alert } from '../../src/validation/types';

describe('helpers des formulaires', () => {
  it('vlanLabel', () => {
    expect(vlanLabel({ id: 10, name: 'Admin', network: '' })).toBe('10 – Admin');
    expect(vlanLabel({ id: 20, name: '', network: '' })).toBe('20');
  });

  it('addSorted ajoute sans doublon et trie', () => {
    const a = [30, 10];
    addSorted(a, 20);
    addSorted(a, 20);
    expect(a).toEqual([10, 20, 30]);
  });

  it('firstFreeIface', () => {
    expect(firstFreeIface('2911', ['Gi0/0', undefined])).toBe('Gi0/1');
    expect(firstFreeIface('1941', ['Gi0/0', 'Gi0/1'])).toBe('');
    expect(firstFreeIface('2960-24TT', [], true)).toBe('Gi0/1');
    expect(firstFreeIface('2960-24TT', ['Gi0/1', 'Gi0/2'], true)).toBe('Fa0/1');
    expect(firstFreeIface('3650-24PS', ['Gi1/1/1'], true)).toBe('Gi1/1/2');
    expect(firstFreeIface('inconnu', [])).toBe('');
  });

  it('describedBy', () => {
    const a: Alert = { level: 'error', code: 'ip-invalid', message: 'x' };
    expect(describedBy([], 'id')).toBeUndefined();
    expect(describedBy([a], 'id')).toBe('id');
  });
});
