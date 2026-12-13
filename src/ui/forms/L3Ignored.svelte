<script lang="ts">
  import { isLayer3 } from '../../catalog/models';
  import type { SwitchDevice } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { removeL3 } from '../devices';
  import { fieldAlerts } from '../state.svelte';
  import FieldAlerts from './FieldAlerts.svelte';

  /** 2960 qui garde une partie L3 (modèle repassé de 3560 en 2960) : avertissement et bouton pour la retirer. */
  /** onremoved : appelé après le retrait, pour placer le focus sur un élément stable (le bouton disparaît). */
  let { sw, all, onremoved }: { sw: SwitchDevice; all: Alert[]; onremoved?: () => void } = $props();
  const uid = $props.id();

  function remove() {
    removeL3(sw);
    onremoved?.();
  }
  const list = $derived(fieldAlerts(all, sw.id, 'l3'));
</script>

{#if sw.l3 && !isLayer3(sw.model)}
  <FieldAlerts {list} id="{uid}-alerts" />
  <div class="actions">
    <button type="button" class="small remove" aria-describedby={list.length ? `${uid}-alerts` : undefined} onclick={remove}>Retirer la configuration de niveau 3</button>
  </div>
{/if}
