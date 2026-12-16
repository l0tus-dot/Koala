import { describe, expect, it } from 'vitest';
import { generateDevice } from '../../src/generators/cisco-ios';
import { withVlanDetails } from '../../src/generators/cisco-ios/vlan-details';
import { renderConfig } from '../../src/generators/render';
import { r1, sw1, validProject } from '../validation/helpers';

/**
 * Défauts mineurs du générateur trouvés par la relecture de décembre 2026, corrigés depuis : ces tests empêchent leur retour.
 * Un défaut connu et pas encore corrigé s'écrit `it.fails` (la suite reste verte) ; une fois corrigé, `it`.
 */
describe('défauts connus du générateur', () => {
  it('GEN 1 : une interface saisie deux fois (« Gi0/1 », « gi0/1 ») n’est configurée qu’une fois', () => {
    const p = validProject();
    r1(p).interfaces.push({ iface: 'gi0/1', ip: '10.1.0.1/24', description: '' });
    const text = renderConfig(generateDevice(p, r1(p)), { comments: false });
    expect(text.match(/^interface GigabitEthernet0\/1$/gm)).toHaveLength(1);
  });

  it('GEN 2 : VLAN des ports inutilisés pris dans le plan : pas de détails de réseau du plan au-dessus', () => {
    const p = validProject();
    sw1(p).vlanIds = [10];
    sw1(p).access = [{ ports: 'Fa0/1-10', vlanId: 10 }];
    sw1(p).parkUnused = { vlanId: 20, name: 'Poubelle' };
    const text = renderConfig(withVlanDetails(generateDevice(p, sw1(p)), p.vlans), { comments: true });
    const unused = text.slice(text.indexOf('name Poubelle') - 300, text.indexOf('name Poubelle'));
    expect(unused).not.toContain('192.168.20.1');
  });
});
