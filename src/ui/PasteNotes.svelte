<script lang="ts">
  import { getModel } from '../catalog/models';
  import type { Device } from '../model/types';

  /** Consignes de collage, à la demande ; les mêmes reviennent dans le message qui suit une copie ou un téléchargement. */
  let { devices }: { devices: Device[] } = $props();
  /** Préparation demandée par les modèles présents, une fois chacune. */
  const prepared = $derived([...new Set(devices.flatMap((d) => getModel(d.model)?.packetTracer ?? []))]);
</script>

<details class="paste">
  <summary>Avant de coller</summary>
  <ul>
    {#each prepared as note (note)}<li>{note}</li>{/each}
    <li>Équipement vierge : réponds « no » au dialogue initial, puis colle.</li>
    <li>Équipement déjà configuré : retire d'abord les lignes enable et crypto key.</li>
    <li>Le texte et les fichiers contiennent les mots de passe en clair : ne les partage pas.</li>
  </ul>
</details>

<style>
  .paste { margin: 0.5rem 0 0; font-size: 0.85rem; color: var(--muted); }
  ul { margin: 0.3rem 0; padding-left: 1.2rem; }
</style>
