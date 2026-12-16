import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { APP_VERSION, BUILD_DATE } from '../src/version';

describe('version de l’application', () => {
  it('reprend la version de package.json, qui n’est plus 0.0.0', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
    expect(APP_VERSION).toBe(pkg.version);
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(APP_VERSION).not.toBe('0.0.0');
  });

  it('donne la date de construction (AAAA-MM-JJ)', () => {
    expect(BUILD_DATE).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // Date d'ici, pas celle de Londres : la veille entre minuit et 1 h. Comparée au jour du démarrage des tests
    // (elle est fixée à ce moment-là), pour qu'une suite qui passe minuit reste verte.
    expect(BUILD_DATE).toBe(new Date(performance.timeOrigin).toLocaleDateString('sv-SE'));
  });
});
