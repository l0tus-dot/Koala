<script lang="ts">
  import Field from './Field.svelte';
  import Section from './Section.svelte';
  import type { RouterDevice } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { fieldAlerts } from '../state.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import { describedBy, focusRow } from './helpers';

  let { r, all }: { r: RouterDevice; all: Alert[] } = $props();
  const uid = $props.id();
  let rows = $state<HTMLElement>();
  let addButton = $state<HTMLButtonElement>();
  const defList = $derived(fieldAlerts(all, r.id, 'defaultRoute'));

  function add() {
    r.staticRoutes.push({ network: '', nextHop: '' });
    focusRow(rows, r.staticRoutes.length - 1);
  }

  function remove(i: number) {
    r.staticRoutes.splice(i, 1);
    focusRow(rows, i, addButton);
  }
</script>

<Section key="routes" title="Routage statique" help="staticRoutes">
<fieldset>
  <legend class="visually-hidden">Routage statique</legend>
  <div bind:this={rows}>
    {#each r.staticRoutes as route, i (route)}
      {@const list = fieldAlerts(all, r.id, `staticRoutes[${i}]`, true)}
      {@const desc = describedBy(list, `${uid}-${i}`)}
      <div class="entry">
        <Field label="Réseau" help="routeNetwork" helpLabel="Réseau (route {i + 1})">
          {#snippet children(id)}<input {id} type="text" aria-label="Réseau de la route {i + 1}" aria-describedby={desc} bind:value={route.network} placeholder="192.168.30.0/24" />{/snippet}
        </Field>
        <Field label="Prochain saut" help="routeNextHop" helpLabel="Prochain saut (route {i + 1})">
          {#snippet children(id)}<input {id} type="text" aria-label="Prochain saut de la route {i + 1}" aria-describedby={desc} bind:value={route.nextHop} placeholder="10.0.0.2" />{/snippet}
        </Field>
        <button type="button" onclick={() => remove(i)}>Retirer la route {i + 1}</button>
        <FieldAlerts {list} id="{uid}-{i}" />
      </div>
    {/each}
  </div>
  <div class="actions"><button type="button" bind:this={addButton} onclick={add}>+ Route statique</button></div>
  <div class="entry">
    <Field label="Route par défaut (prochain saut)" help="defaultRoute">
      {#snippet children(id)}<input {id} type="text" aria-describedby={describedBy(defList, `${uid}-def`)}
        bind:value={r.defaultRoute} placeholder="laisser vide si aucune" />{/snippet}
    </Field>
    <FieldAlerts list={defList} id="{uid}-def" />
  </div>
</fieldset>
</Section>
