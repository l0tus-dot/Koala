import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import SearchField from '../../src/ui/SearchField.svelte';
import { markParts } from '../../src/ui/setting-index';

afterEach(cleanup);

describe('champ de recherche', () => {
  const open = (value = '') => {
    render(SearchField, { value, 'aria-label': 'Chercher' });
    return screen.getByRole<HTMLInputElement>('textbox', { name: 'Chercher' });
  };

  it('« / » y mène, sauf pendant une saisie ailleurs', async () => {
    const box = open();
    const other = document.body.appendChild(document.createElement('input'));
    other.focus();
    await fireEvent.keyDown(other, { key: '/' });
    expect(document.activeElement).toBe(other);
    other.remove();
    await fireEvent.keyDown(document.body, { key: '/' });
    expect(document.activeElement).toBe(box);
  });

  it('« / » laissé aux listes, aux raccourcis du navigateur et aux boîtes de dialogue', async () => {
    const box = open();
    const list = document.body.appendChild(document.createElement('select'));
    await fireEvent.keyDown(list, { key: '/' });
    await fireEvent.keyDown(document.body, { key: '/', ctrlKey: true });
    const dialog = document.body.appendChild(document.createElement('dialog'));
    dialog.setAttribute('open', '');
    await fireEvent.keyDown(document.body, { key: '/' });
    expect(document.activeElement).not.toBe(box);
    list.remove();
    dialog.remove();
  });

  it('Échap et le bouton effacent ; le bouton rend la main au champ', async () => {
    const box = open('vlan');
    await fireEvent.keyDown(box, { key: 'Escape' });
    expect(box.value).toBe('');
    expect(screen.queryByRole('button')).toBeNull();
    await fireEvent.input(box, { target: { value: 'ssh' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Effacer la recherche' }));
    expect(box.value).toBe('');
    expect(document.activeElement).toBe(box);
  });
});

describe('surlignage', () => {
  const marked = (text: string, query: string) => markParts(text, query).map((p) => (p.hit ? `[${p.text}]` : p.text)).join('');
  it('sans accents ni majuscules, tous les mots, texte jamais changé', () => {
    expect(marked('Bannière (MOTD)', 'banniere motd')).toBe('[Bannière] ([MOTD])');
    expect(marked('Route par défaut', 'de')).toBe('Route par [dé]faut');
    expect(marked('VLAN natif', 'ssh')).toBe('VLAN natif');
    expect(marked('Réseau', 'reseau')).toBe('[Réseau]');
    expect(marked('VLAN', '  ')).toBe('VLAN');
    expect(marked('Re\u0301seau', 're')).toBe('[Re\u0301]seau');
    expect(marked('a😀b', 'b')).toBe('a😀[b]');
  });
});
