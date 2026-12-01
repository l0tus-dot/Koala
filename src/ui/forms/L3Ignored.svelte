<script lang="ts">
  import { isLayer3 } from '../../catalog/models';
  import type { SwitchDevice } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { removeL3 } from '../devices';
  import { fieldAlerts } from '../state.svelte';
  import FieldAlerts from './FieldAlerts.svelte';

  /** 2960 qui garde une partie L3 (modèle repassé de 3560 en 2960) : avertissement et bouton pour la retirer. */
  let { sw, all }: { sw: SwitchDevice; all: Alert[] } = $props();
  const list = $derived(fieldAlerts(all, sw.id, 'l3'));
</script>

{#if sw.l3 && !isLayer3(sw.model)}
  <div class="entry">
    <FieldAlerts {list} />
    <button type="button" onclick={() => removeL3(sw)}>Retirer la configuration de niveau 3</button>
  </div>
{/if}
