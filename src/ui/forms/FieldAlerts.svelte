<script lang="ts">
  import type { Alert } from '../../validation/types';
  import { localMessage, visibleAlerts } from '../state.svelte';

  /**
   * Alertes sous un champ. id : référencé par aria-describedby des champs concernés. Pendant la frappe, une
   * alerte nouvelle attend que l'on quitte le champ (visibleAlerts) ; le nom de l'équipement est retiré du message.
   */
  let { list, id }: { list: Alert[]; id?: string } = $props();
  const shown = $derived(visibleAlerts(list));
</script>

{#if shown.length}
  <div class="field-alerts" {id}>
    {#each shown as a}
      <p class={a.level === 'error' ? 'field-err' : 'field-warn'}>{localMessage(a)}</p>
    {/each}
  </div>
{/if}

<style>
  .field-alerts { grid-column: 1 / -1; flex-basis: 100%; }
</style>
