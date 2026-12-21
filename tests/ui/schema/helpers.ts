import type { Device, Project } from '../../../src/model/types';
import type { Stash } from '../../../src/ui/ports';
import { connectPorts, linkOptions } from '../../../src/ui/schema/link-edit';

/** Pour préparer un réseau d'essai : relie par les premiers ports possibles. L'application, elle, ne choisit jamais de port. */
export function connect(p: Project, a: Device, b: Device, stash: Stash): string | null {
  const o = a.id === b.id ? undefined : linkOptions(p, a, b).find((x) => !x.refused);
  return o ? connectPorts(p, a, o.ports[0][0], b, o.ports[1][0], stash, o.kind) : null;
}
