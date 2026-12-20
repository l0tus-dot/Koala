<script lang="ts">
  import Field from './Field.svelte';
  import Section from './Section.svelte';
  import type { SwitchL3 } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { fieldAlerts } from '../state.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import { describedBy, focusRow, joinIds } from './helpers';

  /** holder : routeur ou partie L3 d'un 3560 ; prefix : chemin des champs (« » ou « l3. »). */
  let { holder: r, deviceId, prefix = '', all }:
    { holder: Pick<SwitchL3, 'staticRoutes' | 'defaultRoute'>; deviceId: string; prefix?: string; all: Alert[] } = $props();
  const uid = $props.id();
  let rows = $state<HTMLElement>();
  let addButton = $state<HTMLButtonElement>();
  const defList = $derived(fieldAlerts(all, deviceId, `${prefix}defaultRoute`));

  function add() {
    r.staticRoutes.push({ network: '', nextHop: '' });
    focusRow(rows, r.staticRoutes.length - 1);
  }

  function remove(i: number) {
    r.staticRoutes.splice(i, 1);
    focusRow(rows, i, addButton);
  }
</script>

<Section key="routes">
<fieldset>
  <legend class="visually-hidden">Routage statique</legend>
  <div class="same-rows one-head" bind:this={rows}>
    {#each r.staticRoutes as route, i (route)}
      {@const list = fieldAlerts(all, deviceId, `${prefix}staticRoutes[${i}]`, true)}
      {@const desc = describedBy(list, `${uid}-${i}`)}
      <div class="entry">
        <Field label="Réseau">
          {#snippet children(id)}<input class="w-cidr" {id} type="text" spellcheck="false" autocapitalize="off" aria-label="Réseau de la route {i + 1}" aria-describedby={desc} bind:value={route.network} placeholder="192.168.30.0/24" />{/snippet}
        </Field>
        <Field label="Prochain saut" help="routeNextHop" helpLabel="Prochain saut (route {i + 1})">
          {#snippet children(id)}<input class="w-ip" {id} type="text" spellcheck="false" autocapitalize="off" aria-label="Prochain saut de la route {i + 1}" aria-describedby={desc} bind:value={route.nextHop} placeholder="10.0.0.2" />{/snippet}
        </Field>
        <button type="button" class="small remove" aria-label="Retirer la route {i + 1}" onclick={() => remove(i)}>Retirer</button>
        <FieldAlerts {list} id="{uid}-{i}" />
      </div>
    {/each}
  </div>
  <div class="actions"><button type="button" class="add" bind:this={addButton} onclick={add}><span class="plus">+</span> Route statique</button></div>
  <div class="entry" style:--cell="15rem">
    <Field label="Route par défaut (prochain saut)" help="defaultRoute">
      {#snippet children(id)}<input class="w-ip" {id} type="text" spellcheck="false" autocapitalize="off" aria-describedby={joinIds(`${uid}-defhint`, describedBy(defList, `${uid}-def`))}
        bind:value={r.defaultRoute} placeholder="10.0.0.1" />
        <p class="hint" id="{uid}-defhint">Laisse vide si aucune route par défaut.</p>{/snippet}
    </Field>
    <FieldAlerts list={defList} id="{uid}-def" />
  </div>
</fieldset>
</Section>
