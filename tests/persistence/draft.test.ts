import { beforeEach, describe, expect, it, vi } from 'vitest';
import { newProject, newSwitch } from '../../src/model/factories';
import { clearDraft, loadDraft, saveDraft } from '../../src/persistence/draft';

function sample() {
  const p = newProject('Brouillon', 'project');
  const sw = newSwitch();
  sw.security.enableSecret = 'cisco';
  sw.security.consolePassword = 'cons1';
  sw.security.vtyPassword = 'vty1';
  sw.security.ssh.userSecret = 'ssh1';
  p.devices.push(sw);
  return p;
}

describe('brouillon', () => {
  beforeEach(() => localStorage.clear());

  it('n\'écrit aucun mot de passe', () => {
    saveDraft(sample());
    const raw = localStorage.getItem('koala:draft') ?? '';
    expect(raw).not.toBe('');
    expect(raw).not.toContain('cisco');
    expect(raw).not.toContain('ssh1');
    expect(raw).not.toContain('cons1');
    expect(raw).not.toContain('vty1');
  });

  it('loadDraft renvoie le projet sans mots de passe', () => {
    saveDraft(sample());
    const p = loadDraft();
    expect(p?.name).toBe('Brouillon');
    expect(p?.devices[0].security.enableSecret).toBe('');
    expect(p?.devices[0].security.consolePassword).toBe('');
    expect(p?.devices[0].security.vtyPassword).toBe('');
  });

  it('renvoie null sans brouillon, ou si corrompu ou invalide', () => {
    expect(loadDraft()).toBeNull();
    localStorage.setItem('koala:draft', '{corrompu');
    expect(loadDraft()).toBeNull();
    localStorage.setItem('koala:draft', '{"foo":1}');
    expect(loadDraft()).toBeNull();
  });

  it('clearDraft supprime le brouillon', () => {
    saveDraft(sample());
    clearDraft();
    expect(localStorage.getItem('koala:draft')).toBeNull();
  });

  it('ne masque pas une erreur de sérialisation', () => {
    const p = sample();
    (p as unknown as { self: unknown }).self = p;
    expect(() => saveDraft(p)).toThrow();
  });

  it('avale les erreurs de quota', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    expect(() => saveDraft(sample())).not.toThrow();
    spy.mockRestore();
  });
});

describe('stockage inaccessible', () => {
  it("tolère un accès à localStorage qui lève une exception", () => {
    const spy = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    try {
      expect(loadDraft()).toBeNull();
      expect(() => clearDraft()).not.toThrow();
      expect(() => saveDraft(newProject('x', 'project'))).not.toThrow();
    } finally {
      spy.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});
