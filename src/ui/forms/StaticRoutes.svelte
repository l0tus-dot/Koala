<script lang="ts">
  import type { RouterDevice } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { fieldAlerts } from '../state.svelte';
  import FieldAlerts from './FieldAlerts.svelte';

  let { r, all }: { r: RouterDevice; all: Alert[] } = $props();
</script>

<fieldset>
  <legend>Routage statique</legend>
  {#each r.staticRoutes as route, i (i)}
    <div class="entry">
      <label>Réseau <input type="text" aria-label="Réseau de la route {i + 1}" bind:value={route.network} placeholder="192.168.30.0/24" /></label>
      <label>Prochain saut <input type="text" aria-label="Prochain saut de la route {i + 1}" bind:value={route.nextHop} placeholder="10.0.0.2" /></label>
      <button type="button" onclick={() => r.staticRoutes.splice(i, 1)}>Retirer la route {i + 1}</button>
      <FieldAlerts list={fieldAlerts(all, r.id, `staticRoutes[${i}]`, true)} />
    </div>
  {/each}
  <div class="actions"><button type="button" onclick={() => r.staticRoutes.push({ network: '', nextHop: '' })}>+ Route statique</button></div>
  <div class="entry">
    <label>Route par défaut (prochain saut) <input type="text" bind:value={r.defaultRoute} placeholder="laisser vide si aucune" /></label>
    <FieldAlerts list={fieldAlerts(all, r.id, 'defaultRoute')} />
  </div>
</fieldset>
