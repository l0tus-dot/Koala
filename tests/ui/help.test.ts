import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import App from '../../src/App.svelte';
import { openTab } from './tab';
import { ESSENTIAL_HELP_KEYS, HELP } from '../../src/ui/help';
import { closeProject, openProject } from '../../src/ui/state.svelte';
import { newAcl, newNatConfig, newProject, newRouter, newSwitch, newSwitchL3 } from '../../src/model/factories';

beforeEach(() => {
  closeProject();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function svelteFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? svelteFiles(path) : path.endsWith('.svelte') ? [path] : [];
  });
}

/** Clés écrites littéralement dans les composants : help="clé". */
const usedKeys = (() => {
  const keys = new Set<string>();
  for (const f of svelteFiles(join(__dirname, '../../src'))) {
    for (const m of readFileSync(f, 'utf8').matchAll(/\bhelp="([^"{}]+)"/g)) keys.add(m[1]);
  }
  return keys;
})();

describe('textes d’aide', () => {
  it('chaque clé de help.ts est utilisée par un composant', () => {
    const unused = Object.keys(HELP).filter((k) => !usedKeys.has(k));
    expect(unused).toEqual([]);
  });

  it('chaque aide utilisée a un texte (pas de clé manquante)', () => {
    const missing = [...usedKeys].filter((k) => !(k in HELP));
    expect(missing).toEqual([]);
    for (const k of usedKeys) expect((HELP as Record<string, string>)[k].trim().length).toBeGreaterThan(20);
  });

  it('help.ts ne contient que les aides essentielles', () => {
    expect(Object.keys(HELP).sort()).toEqual([...ESSENTIAL_HELP_KEYS].sort());
    expect(ESSENTIAL_HELP_KEYS.length).toBe(30);
    // Pas de « ? » sur le mot de passe enable ni sur le chiffrement (demande du 06/12/2026).
    expect(ESSENTIAL_HELP_KEYS).not.toContain('enableSecret');
    expect(ESSENTIAL_HELP_KEYS).not.toContain('encryptPasswords');
  });

  it('chaque texte d’aide fait 2 phrases au plus, sans URL, avec la commande entre « »', () => {
    for (const [k, text] of Object.entries(HELP)) {
      expect(text.replace(/…/g, '').match(/[.!?](\s|$)/g)?.length ?? 0, k).toBeLessThanOrEqual(2);
      expect(text, k).not.toMatch(/https?:/);
    }
    expect(HELP.noDomainLookup).toContain('« no ip domain-lookup »');
    expect(HELP.loggingSync).toContain('« logging synchronous »');
    expect(HELP.save).toContain('« write memory »');
    expect(HELP.trunkNative).toContain('« switchport trunk native vlan 99 »');
    expect(HELP.roasHelper).toContain('« ip helper-address');
    expect(HELP.defaultRoute).toContain('« ip route 0.0.0.0 0.0.0.0');
    expect(HELP.dhcpExclusions).toContain('« ip dhcp excluded-address');
    expect(HELP.vtyPassword).toContain('« line vty 0 4 » (routeur) ou « line vty 0 15 » (switch)');
    // Les textes nomment la notion (switch de niveau 3), pas un modèle : le catalogue s'agrandit.
    expect(Object.values(HELP).join(' ')).not.toMatch(/\b(2960|3560|3650|1941|2911|43[23]1)\b/);
    expect(HELP.accessPortsSpec).toContain('« switchport access vlan 10 »');
    expect(HELP.natRole).toContain('« ip nat inside »');
    expect(HELP.natRole).toContain('« ip nat outside »');
    expect(HELP.natPat).toContain('« ip nat inside source list 1 interface … overload »');
    expect(HELP.aclDirection).toContain('« ip access-group 110 in »');
    // Juste aussi sur un switch 3560 (C6) : on ne parle pas que du routeur.
    expect(HELP.aclDirection).not.toContain('dans le routeur');
    expect(HELP.aclDirection).toContain('switch de niveau 3');
    expect(HELP.aclVty).toContain('« access-class 10 in »');
    expect(HELP.ipRouting).toContain('« ip routing »');
    expect(HELP.ripNetworks).toContain('« network 172.16.0.0 »');
    expect(HELP.ripPassive).toContain('« passive-interface GigabitEthernet0/0.10 »');
    expect(HELP.routedPort).toContain('« no switchport »');
    expect(HELP.natStatic).toContain('« ip nat inside source static tcp 172.16.0.200 80 203.0.113.2 80 »');
  });

  it('les 32 aides essentielles sont rendues quelque part (switch, 3560, routeur complet avec NAT, RIP et ACL, assistant VLSM)', async () => {
    const shown = new Set<string>();
    const collect = () => {
      for (const el of document.querySelectorAll('.bubble')) {
        const key = (Object.keys(HELP) as (keyof typeof HELP)[]).find((k) => HELP[k] === el.textContent);
        if (key) shown.add(key);
      }
    };
    const vlans = [{ id: 10, name: 'Admin', network: '192.168.10.0/24', gateway: '192.168.10.1' }];
    const sw = newSwitch();
    sw.mgmt = { vlanId: 10, ip: '', defaultGateway: '' };
    sw.parkUnused = { vlanId: 999, name: 'Inutilises' };
    sw.access.push({ ports: 'Fa0/1-10', vlanId: 10 });
    sw.trunks.push({ iface: 'Gi0/1', allowedVlans: [10], nativeVlan: 1 });
    sw.security.ssh.enabled = true;
    const swTelnet = newSwitch();
    const l3 = newSwitch('3560-24PS');
    l3.l3 = newSwitchL3();
    const r = newRouter();
    r.roas = { iface: 'Gi0/0', vlanIds: [10], nativeVlan: 99, helperAddress: '', link: undefined };
    r.staticRoutes.push({ network: '10.1.0.0/24', nextHop: '10.0.0.2' });
    r.defaultRoute = '10.0.0.2';
    r.dhcp.push({ vlanId: 10, dns: '', domainName: '', excluded: [{ from: '192.168.10.1', to: '192.168.10.10' }] });
    r.interfaces.push({ iface: 'Gi0/1', ip: '203.0.113.2/30', description: '', nat: 'outside' });
    r.nat = newNatConfig();
    r.rip = { excluded: [], passive: [], defaultOriginate: false };
    r.acls = [newAcl('extended', [])];
    r.aclBindings = [{ aclId: r.acls[0].id, iface: 'Gi0/1', direction: 'in' }];
    for (const device of [sw, swTelnet, l3, r]) {
      const p = newProject('TP', 'project');
      p.vlans.push(...vlans);
      p.devices.push(device);
      openProject(p);
      render(App);
      for (const tab of document.querySelectorAll('[data-cat]')) {
        await fireEvent.click(tab);
        collect();
      }
      cleanup();
    }
    const p = newProject('TP', 'project');
    p.devices.push(newRouter());
    openProject(p);
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: /^Plan d'adressage/ }));
    await fireEvent.click(screen.getByRole('button', { name: 'Assistant VLSM' }));
    await fireEvent.click(screen.getByRole('button', { name: '+ Besoin' }));
    collect();
    expect([...ESSENTIAL_HELP_KEYS].filter((k) => !shown.has(k))).toEqual([]);
  }, 15_000); // quatre formulaires complets : lent quand toute la suite tourne avec la couverture
});

describe('infobulle HelpTip', () => {
  it('icône dessinée : « i » dans un cercle ouvert, en SVG, sans caractère « ? »', () => {
    oneRouter();
    const btn = document.querySelector('.help-btn')!;
    const svg = btn.querySelector('svg.icon')!;
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.querySelector('.arc')).toBeTruthy();
    expect(svg.querySelector('.stem')).toBeTruthy();
    expect(btn.textContent?.trim()).toBe('');
    const src = readFileSync(join(__dirname, '../../src/ui/HelpTip.svelte'), 'utf8');
    expect(src).toMatch(/\.icon\s*\{[^}]*width:\s*1em[^}]*height:\s*1em/);
    expect(src).toMatch(/\.icon\s*\{[^}]*color:\s*var\(--muted\)/);
    // Ouverture visible à 14 px : au moins 4 unités sur 16 entre les deux bouts de l'arc.
    const [, x1, y1, x2, y2] = /^M([\d.]+) ([\d.]+)A.* ([\d.]+) ([\d.]+)$/.exec(svg.querySelector('.arc')!.getAttribute('d')!)!.map(Number);
    expect(Math.hypot(x2 - x1, y2 - y1)).toBeGreaterThan(4);
    // Recentrée sur le texte du libellé (compense la marge haute de -4px du bouton).
    expect(src).toMatch(/\.icon\s*\{[^}]*translate: 0 2px/);
    // Contraste élevé : un SVG garde ses couleurs, il faut donc lui donner celle du système.
    expect(src).toMatch(/forced-colors: active\) \{[^}]*\.icon, \.help-btn:hover \.icon, \.help-btn:focus-visible \.icon \{ color: ButtonText; \}/);
    // Bulle ouverte : le cercle se remplit de la couleur d'accent.
    expect(src).toMatch(/\[data-open='true'\] \.fill \{[^}]*fill: var\(--accent\)/);
  });

  it('le bouton d’aide reste à côté du libellé, même à 44 px sur écran tactile', () => {
    const theme = readFileSync(join(__dirname, '../../src/ui/theme.css'), 'utf8');
    expect(/\.field-label \{([^}]*)\}/.exec(theme)![1]).not.toMatch(/flex-wrap: wrap/);
  });

  it('aucune section n’a de « ? » (switch puis routeur complets)', () => {
    const sw = newSwitch();
    sw.mgmt = { vlanId: 1, ip: '', defaultGateway: '' };
    sw.parkUnused = { vlanId: 999, name: 'Inutilises' };
    sw.access.push({ ports: 'Fa0/1-10', vlanId: 1 });
    sw.trunks.push({ iface: 'Gi0/1', allowedVlans: [], nativeVlan: 1 });
    for (const device of [sw, newRouter()]) {
      const p = newProject('TP', 'project');
      p.devices.push(device);
      openProject(p);
      render(App);
      expect(document.querySelectorAll('summary').length).toBeGreaterThan(3);
      expect(document.querySelectorAll('.section-help').length).toBe(0);
      cleanup();
    }
  });

  it('les lignes répétées ont des boutons d’aide distincts', async () => {
    const p = newProject('TP', 'project');
    const sw = newSwitch();
    sw.access.push({ ports: 'Fa0/1', vlanId: 1 }, { ports: 'Fa0/2', vlanId: 1 });
    p.devices.push(sw);
    openProject(p);
    render(App);
    await openTab('access');
    expect(screen.getByRole('button', { name: 'Aide : Ports (ligne 1)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Aide : Ports (ligne 2)' })).toBeTruthy();
  });

  it('un clic ailleurs ferme la bulle épinglée', async () => {
    const p = newProject('TP', 'project');
    p.devices.push(newRouter());
    openProject(p);
    render(App);
    const button = screen.getByRole('button', { name: 'Aide : Enregistrer la configuration (write memory)' });
    const tip = document.getElementById(button.getAttribute('aria-describedby')!)!;
    await fireEvent.click(button);
    expect(tip.hidden).toBe(false);
    await fireEvent.pointerDown(document.body);
    expect(tip.hidden).toBe(true);
  });

  function oneRouter() {
    const p = newProject('TP', 'project');
    p.devices.push(newRouter());
    openProject(p);
    render(App);
  }

  it('focus clavier : bulle visible, reliée par aria-describedby ; Échap la ferme', async () => {
    oneRouter();
    const button = screen.getByRole('button', { name: 'Aide : Désactiver la résolution DNS des commandes' });
    const tipId = button.getAttribute('aria-describedby')!;
    const tip = document.getElementById(tipId)!;
    expect(tip.getAttribute('role')).toBe('tooltip');
    expect(tip.textContent).toBe(HELP.noDomainLookup);
    expect(tip.hidden).toBe(true);
    expect(button.hasAttribute('aria-expanded')).toBe(false);
    await fireEvent.focus(button);
    expect(tip.hidden).toBe(false);
    expect(button.dataset.open).toBe('true');
    expect(screen.getByRole('tooltip').textContent).toBe(HELP.noDomainLookup);
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(tip.hidden).toBe(true);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('survol ouvre, sortie ferme ; un clic épingle puis referme', async () => {
    oneRouter();
    const button = screen.getByRole('button', { name: 'Aide : Enregistrer la configuration (write memory)' });
    const tip = document.getElementById(button.getAttribute('aria-describedby')!)!;
    await fireEvent.mouseEnter(button);
    expect(tip.hidden).toBe(false);
    await fireEvent.mouseLeave(button.parentElement!);
    await vi.waitFor(() => expect(tip.hidden).toBe(true));
    await fireEvent.click(button);
    expect(tip.hidden).toBe(false);
    vi.useFakeTimers();
    try {
      await fireEvent.mouseLeave(button.parentElement!);
      await vi.advanceTimersByTimeAsync(200);
      expect(tip.hidden).toBe(false);
    } finally {
      vi.useRealTimers();
    }
    await fireEvent.click(button);
    expect(tip.hidden).toBe(true);
  });

  it('le bouton d’aide ne change pas le nom accessible ; un champ sans aide n’a pas de bouton', () => {
    oneRouter();
    expect(screen.getByLabelText('Nom (hostname)').tagName).toBe('INPUT');
    expect(screen.getByRole('textbox', { name: 'Nom (hostname)' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Aide : Nom (hostname)' })).toBeNull();
    expect(screen.getByRole('checkbox', { name: 'Désactiver la résolution DNS des commandes' })).toBeTruthy();
  });

  it('la bulle reste dans la fenêtre (repositionnée au-dessus / à gauche)', async () => {
    oneRouter();
    const button = screen.getByRole('button', { name: 'Aide : Enregistrer la configuration (write memory)' });
    const tip = document.getElementById(button.getAttribute('aria-describedby')!)!;
    vi.spyOn(button, 'getBoundingClientRect').mockReturnValue(
      { top: 740, bottom: 760, left: 1000, right: 1020, width: 20, height: 20, x: 1000, y: 740, toJSON: () => ({}) });
    vi.spyOn(tip, 'getBoundingClientRect').mockReturnValue(
      { top: 0, bottom: 100, left: 0, right: 300, width: 300, height: 100, x: 0, y: 0, toJSON: () => ({}) });
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 768, configurable: true });
    await fireEvent.focus(button);
    await vi.waitFor(() => expect(tip.style.top).toBe('634px'));
    expect(parseFloat(tip.style.left) + 300).toBeLessThanOrEqual(1024 - 8);
  });
});
