import { describe, it, expect } from 'vitest';
import { computeVlsm, vlsmTableText } from '../../src/addressing/vlsm';

const reqs = [
  { label: 'Profs', hosts: 50, kind: 'vlan' as const, vlanId: 20 },
  { label: 'Élèves', hosts: 100, kind: 'vlan' as const, vlanId: 10 },
  { label: 'R1-R2', hosts: 2, kind: 'link' as const },
  { label: 'Admin', hosts: 20, kind: 'vlan' as const, vlanId: 30 },
];

describe('computeVlsm', () => {
  it('trie du plus grand au plus petit et attribue à la suite', () => {
    const { rows, errors } = computeVlsm('192.168.1.0/24', reqs, 'first');
    expect(errors).toEqual([]);
    expect(rows.map(r => [r.label, r.network, r.prefix, r.gateway])).toEqual([
      ['Élèves', '192.168.1.0', 25, '192.168.1.1'],
      ['Profs', '192.168.1.128', 26, '192.168.1.129'],
      ['Admin', '192.168.1.192', 27, '192.168.1.193'],
      ['R1-R2', '192.168.1.224', 30, '192.168.1.225'],
    ]);
    expect(rows[0]).toMatchObject({ mask: '255.255.255.128', blockSize: 128, lastUsable: '192.168.1.126', broadcast: '192.168.1.127', wasted: 26 });
  });
  it('passerelle en dernière adresse utilisable', () => {
    expect(computeVlsm('192.168.1.0/24', reqs, 'last').rows[0].gateway).toBe('192.168.1.126');
  });
  it('1 hôte donne un /30 minimum', () => {
    expect(computeVlsm('10.0.0.0/24', [{ label: 'x', hosts: 1, kind: 'vlan' }], 'first').rows[0].prefix).toBe(30);
  });
  it('remplissage exact : pas d\'erreur', () => {
    const r = computeVlsm('10.0.0.0/24', [{ label: 'a', hosts: 126, kind: 'vlan' }, { label: 'b', hosts: 126, kind: 'vlan' }], 'first');
    expect(r.errors).toEqual([]);
    expect(r.rows.map(x => x.network)).toEqual(['10.0.0.0', '10.0.0.128']);
    expect(r.rows).toHaveLength(2);
  });
  it('dépassement : nombre exact d\'adresses manquantes', () => {
    const r = computeVlsm('10.0.0.0/24', [{ label: 'a', hosts: 200, kind: 'vlan' }, { label: 'b', hosts: 60, kind: 'vlan' }], 'first');
    expect(r.errors).toContainEqual({ code: 'overflow', missing: 64 });
    expect(r.rows).toEqual([]);
  });
  it('dépassement d\'une seule adresse : 1 adresse manquante', () => {
    const r = computeVlsm('10.0.0.0/30', [{ label: 'a', hosts: 2, kind: 'vlan' }, { label: 'b', hosts: 1, kind: 'vlan' }], 'first');
    expect(r.errors).toContainEqual({ code: 'overflow', missing: 4 });
    const r2 = computeVlsm('10.0.0.0/29', [{ label: 'a', hosts: 2, kind: 'vlan' }, { label: 'b', hosts: 2, kind: 'vlan' }, { label: 'c', hosts: 2, kind: 'vlan' }], 'first');
    expect(r2.errors).toContainEqual({ code: 'overflow', missing: 4 });
  });
  it('bases /32 et /31 : dépassement avec le nombre exact manquant', () => {
    expect(computeVlsm('10.0.0.1/32', [{ label: 'a', hosts: 1, kind: 'vlan' }], 'first').errors).toContainEqual({ code: 'overflow', missing: 3 });
    expect(computeVlsm('10.0.0.0/31', [{ label: 'a', hosts: 1, kind: 'vlan' }], 'first').errors).toContainEqual({ code: 'overflow', missing: 2 });
  });
  it("tri stable : à hôtes égaux, l'ordre de saisie est conservé", () => {
    const r = computeVlsm('10.0.0.0/24', [{ label: 'B', hosts: 10, kind: 'vlan' }, { label: 'A', hosts: 10, kind: 'vlan' }], 'first');
    expect(r.rows.map(x => x.label)).toEqual(['B', 'A']);
  });
  it('ligne de liaison : /30, taille 4, passerelle en première adresse', () => {
    const link = computeVlsm('192.168.1.0/24', reqs, 'first').rows.find(x => x.label === 'R1-R2')!;
    expect(link).toMatchObject({ blockSize: 4, prefix: 30, gateway: '192.168.1.225' });
  });
  it("VLAN à 100 % : alerte ; à exactement 90 % : pas d'alerte", () => {
    const full = computeVlsm('10.0.0.0/25', [{ label: 'f', hosts: 126, kind: 'vlan' }], 'first').rows[0];
    expect(full.usagePct).toBe(100);
    expect(full.nearlyFull).toBe(true);
    const ninety = computeVlsm('10.0.0.0/24', [{ label: 'n', hosts: 27, kind: 'vlan' }], 'first').rows[0];
    expect(ninety.usagePct).toBe(90);
    expect(ninety.nearlyFull).toBe(false);
  });
  it('hôtes invalides et base mal alignée', () => {
    expect(computeVlsm('10.0.0.0/24', [{ label: 'z', hosts: 0, kind: 'vlan' }], 'first').errors).toContainEqual({ code: 'hosts-invalid', label: 'z' });
    expect(computeVlsm('10.0.0.0/24', [{ label: 'n', hosts: -5, kind: 'vlan' }], 'first').errors).toContainEqual({ code: 'hosts-invalid', label: 'n' });
    expect(computeVlsm('10.0.0.0/24', [{ label: 'f', hosts: 2.5, kind: 'vlan' }], 'first').errors).toContainEqual({ code: 'hosts-invalid', label: 'f' });
    expect(computeVlsm('10.0.0.0/24', [{ label: 'N', hosts: NaN, kind: 'vlan' }], 'first').errors).toContainEqual({ code: 'hosts-invalid', label: 'N' });
    expect(computeVlsm('192.168.1.5/24', reqs, 'first').errors).toContainEqual({ code: 'base-misaligned', suggestion: '192.168.1.0/24' });
    expect(computeVlsm('abc', reqs, 'first').errors).toContainEqual({ code: 'base-invalid' });
  });
  it('erreur bloquante : aucune ligne', () => {
    expect(computeVlsm('192.168.1.5/24', reqs, 'first').rows).toEqual([]);
    expect(computeVlsm('abc', reqs, 'first').rows).toEqual([]);
  });
  it('alerte > 90 % sauf pour les liaisons', () => {
    const r = computeVlsm('10.0.0.0/24', [{ label: 'plein', hosts: 60, kind: 'vlan' }, { label: 'l', hosts: 2, kind: 'link' }], 'first');
    expect(r.rows.find(x => x.label === 'plein')!.nearlyFull).toBe(true);
    expect(r.rows.find(x => x.label === 'l')!.nearlyFull).toBe(false);
  });
  it('export texte contient en-têtes et lignes', () => {
    const t = vlsmTableText(computeVlsm('192.168.1.0/24', reqs, 'first').rows);
    expect(t).toContain('Hôtes demandés');
    expect(t).toContain('192.168.1.128/26');
  });
  it('export texte aligné : chaque colonne commence au même caractère, accents décomposés et sauts de ligne compris', () => {
    const rows = computeVlsm('10.0.0.0/24', [
      { label: 'É', hosts: 100, kind: 'vlan' }, { label: 'Salle très longue', hosts: 5, kind: 'vlan' },
      { label: 'Élèves', hosts: 20, kind: 'vlan' }, { label: 'a\tb\nc', hosts: 3, kind: 'vlan' },
    ], 'first').rows;
    const lines = vlsmTableText(rows).split('\n');
    expect(lines).toHaveLength(5);
    const shown = (s: string) => [...s.replace(/\p{M}/gu, '')].length;
    const column = (line: string, cell: string) => shown(line.slice(0, line.indexOf(`  ${cell}  `)));
    const at = column(lines[0], 'Réseau/CIDR');
    rows.forEach((r, i) => expect(column(lines[i + 1], `${r.network}/${r.prefix}`)).toBe(at));
  });
});
