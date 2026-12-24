// Fonctions pures de Koala, réunies pour les comparer d'une version à l'autre hors du navigateur (bench/build.mjs).
export { MODELS } from '../src/catalog/models';
export { generateDevice } from '../src/generators/cisco-ios';
export { withVlanDetails } from '../src/generators/cisco-ios/vlan-details';
export { renderConfig } from '../src/generators/render';
export { parseProjectFile, projectKey, serializeProject, stripPasswords } from '../src/persistence/file';
export { validateProject } from '../src/validation';
export { hostNet } from '../src/validation/host-net';
export { EXAMPLES } from '../src/ui/examples';
export { endName, wiresOf, wireText, wireTitle } from '../src/ui/schema/wires';
export { cordsOf, hostSheet } from '../src/ui/schema/hosts';
export { layout, places, freeSpot, NET } from '../src/ui/schema/layout';
export { route, impact, remarks, routersOf, islands } from '../src/ui/schema/analysis';
export { faceOf } from '../src/ui/schema/face';
export { facePorts } from '../src/ui/ports';
export { schemaSvg } from '../src/ui/schema/export-image';
export { featureLine, filterOptions } from '../src/ui/schema/schema.svelte';
