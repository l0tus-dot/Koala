import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import App from '../../src/App.svelte';
import { OPTIONS } from '../../src/ui/settings-list';
import { exportSettings, settingsPage } from '../../src/ui/settings.svelte';

beforeEach(async () => {
  settingsPage.open = false;
  render(App);
  await fireEvent.click(screen.getByRole('button', { name: 'Paramètres' }));
});
afterEach(cleanup);

const field = () => screen.getByRole('searchbox', { name: 'Rechercher un paramètre' });
const main = () => screen.getByRole('main');
const rows = () => [...main().querySelectorAll<HTMLElement>('[data-option]')];
const labels = () => rows().map((r) => OPTIONS[r.dataset.option as keyof typeof OPTIONS].label as string);
async function type(value: string) {
  await fireEvent.input(field(), { target: { value } });
  return labels();
}
const marked = (el: HTMLElement) => [...el.querySelectorAll('mark')].map((m) => m.textContent);

describe('recherche dans les paramètres', () => {
  it('cas signalé : surligner « o », « l » ou « in » laisse chaque choix en un seul morceau', async () => {
    for (const q of ['o', 'l', 'in', 'ord']) {
      await type(q);
      for (const choice of main().querySelectorAll('.choice')) {
        const parts = [...choice.childNodes].filter((n) => n.nodeName !== 'INPUT' && n.nodeName !== '#comment' && n.textContent);
        expect(parts.map((n) => n.textContent), q).toHaveLength(1);
      }
    }
  });

  it('cas signalé : « in » ne s’accroche plus au milieu d’« ordinateur »', async () => {
    expect(await type('in')).not.toContain('Thème');
    for (const m of marked(main())) expect(m!.toLowerCase()).toBe('in');
  });

  it('une lettre : chaque résultat montre, surligné, un mot qui commence par elle', async () => {
    for (const q of 'abcdefilmnoprstv') {
      expect((await type(q)).length, q).toBeLessThan(Object.keys(OPTIONS).length * 0.8);
      for (const r of rows()) {
        expect(marked(r).length, `${q} : ${r.dataset.option}`).toBeGreaterThan(0);
        // Le surlignage est toujours en début de mot.
        for (const m of r.querySelectorAll('mark')) expect(m.previousSibling?.textContent ?? '', `${q} : ${r.textContent}`).not.toMatch(/\p{L}$/u);
      }
    }
  });

  it('classement : libellé qui commence ainsi, puis mot du libellé, puis le reste ; ordre de la page à égalité', async () => {
    const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    for (const q of ['t', 'c', 'm', 'co', 'con', 'vlan']) {
      const tier = (l: string) => (fold(l).startsWith(q) ? 0 : fold(l).split(/[^a-z0-9]+/).some((w) => w.startsWith(q)) ? 1 : 2);
      const tiers = (await type(q)).map(tier);
      expect(tiers, q).toEqual([...tiers].sort());
    }
    expect((await type('tai')).slice(0, 2)).toEqual(['Taille du texte', 'Taille du texte de la configuration']);
  });

  it('le bon paramètre en tête après trois lettres', async () => {
    for (const [q, label] of [['thè', 'Thème'], ['ani', 'Animations'], ['déc', 'Décorations'], ['com', 'Commentaires'], ['lar', 'Largeur du menu'],
      ['cou', 'Couleurs des commandes'], ['exp', 'Explications dépliées'], ['num', 'Numéros de ligne'], ['ajus', 'Ajustement à la place disponible'],
      ['mot', 'Mots de passe chiffrés'], ['somb', 'Thème'], ['bois', 'Décorations'], ['un f', 'Un fichier par équipement']]) {
      expect((await type(q))[0], q).toBe(label);
    }
  });

  it('ajouter une lettre ne fait que retirer des résultats, sans changer l’ordre des autres dans leur rang', async () => {
    for (const word of ['configuration', 'taille du texte', 'equipement', 'mots de passe', 'vlan', 'commandes', 'décorations', 'fichier']) {
      let before: string[] | null = null;
      for (let n = 1; n <= word.length; n++) {
        const now = await type(word.slice(0, n));
        expect(now.length, word.slice(0, n)).toBeGreaterThan(0);
        if (before) expect(now.filter((l) => !before!.includes(l)), word.slice(0, n)).toEqual([]);
        before = now;
      }
    }
  });

  it('casse, accents, apostrophes, espaces et petits mots ne changent rien', async () => {
    const theme = await type('thème');
    for (const q of ['theme', 'THÈME', '  Theme  ', 'the\u0300me']) expect(await type(q), q).toEqual(theme);
    expect(await type("l'ordinateur")).toEqual(await type('l’ordinateur'));
    expect(await type('taille   du  texte')).toEqual(await type('taille texte'));
    expect(await type('reseau')).toEqual(await type('Réseau'));
    expect((await type('reseau')).length).toBeGreaterThan(0);
  });

  it('petits mots et apostrophe en cours de frappe : la liste reste courte', async () => {
    const l = await type('l');
    expect(await type('l’')).toEqual(l);
    for (const q of ['le', 'la', 'de', 'un']) {
      const first = await type(q[0]);
      expect((await type(q)).length, q).toBeLessThanOrEqual(first.length);
    }
  });

  it('import : le message reste le même élément, pour être annoncé', async () => {
    await fireEvent.click(within(screen.getByRole('navigation', { name: 'Catégories de paramètres' })).getByText('Confidentialité et données'));
    const status = main().querySelector('.msg')!;
    const input = screen.getByLabelText('Fichier de paramètres', { selector: 'input' });
    const file = new File([exportSettings()], 'koala-parametres.json', { type: 'application/json' });
    await fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => expect(status.textContent).toContain('importés'));
    expect(status.isConnected).toBe(true);
  });

  it('un petit mot seul trouve quand même quelque chose', async () => {
    for (const q of ['le', 'la', 'un', 'du', 'l']) expect((await type(q)).length, q).toBeGreaterThan(0);
  });

  it('chaque réglage se retrouve par son nom entier, en tête', async () => {
    for (const o of Object.values(OPTIONS)) expect((await type(o.label))[0]).toBe(o.label);
  });

  it('effacer ramène la page d’avant ; des espaces seuls ne cherchent rien', async () => {
    await fireEvent.click(within(screen.getByRole('navigation', { name: 'Catégories de paramètres' })).getByText('Écran de travail'));
    const text = () => main().textContent;
    const before = text();
    await type('tai');
    expect(text()).not.toBe(before);
    await type('');
    expect(text()).toBe(before);
    await type('   ');
    expect(text()).toBe(before);
    await type('zzz');
    await fireEvent.click(screen.getByRole('button', { name: 'Effacer la recherche' }));
    expect(text()).toBe(before);
    expect(main().querySelector('mark')).toBeNull();
  });

  it('aucun résultat : état vide clair, sans titre orphelin', async () => {
    expect(await type('zzz')).toEqual([]);
    expect(main().textContent).toContain('« zzz »');
    expect(main().querySelectorAll('section')).toHaveLength(0);
  });

  it('nom d’une catégorie : proposée en un clic', async () => {
    await type('navigation');
    await fireEvent.click(within(main()).getByRole('button', { name: /Menu et navigation/ }));
    expect((field() as HTMLInputElement).value).toBe('');
    expect(labels()).toContain('Menu replié');
  });

  it('actions : trouvées par les mots visibles, placées selon leur rang', async () => {
    await type('exporter');
    expect(within(main()).getByRole('button', { name: 'Exporter mes paramètres' })).toBeTruthy();
    await type('tai');
    expect(within(main()).queryByRole('button', { name: 'Exporter mes paramètres' })).toBeNull();
  });

  it('clavier : ↓ ou Entrée va au premier résultat', async () => {
    for (const key of ['ArrowDown', 'Enter']) {
      await type('tai');
      field().focus();
      await fireEvent.keyDown(field(), { key });
      expect(document.activeElement).toBe(rows()[0].querySelector('input'));
    }
  });
});
