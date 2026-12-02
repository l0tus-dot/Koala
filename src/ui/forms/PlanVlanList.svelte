<script lang="ts">
  import type { Project } from '../../model/types';
  import { tick } from 'svelte';
  import { alerts, planFocus } from '../state.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import { describedBy, vlanLabel } from './helpers';

  /**
   * VLAN du plan (mode équipement seul, où le plan n'a pas de colonne) : chacun avec ses alertes
   * (réseau, passerelle, chevauchement) et un bouton de suppression ; onremove(id) est appelé après.
   */
  let { project, onremove }: { project: Project; onremove?: (id: number) => void } = $props();
  const uid = $props.id();
  let list = $state<HTMLElement>();

  // Alerte du plan cliquée : focus sur le VLAN.
  $effect(() => {
    const i = planFocus.index;
    if (i === null) return;
    planFocus.index = null;
    tick().then(() => list?.querySelectorAll('li')[i]?.querySelector('button')?.focus());
  });
  const vlanAlerts = (i: number) => alerts().filter((a) => a.field?.startsWith(`vlans[${i}].`));

  function remove(i: number) {
    const [v] = project.vlans.splice(i, 1);
    if (v) onremove?.(v.id);
  }
</script>

{#if project.vlans.length}
  <ul class="plan" bind:this={list}>
    {#each project.vlans as v, i (v)}
      {@const found = vlanAlerts(i)}
      {@const desc = describedBy(found, `${uid}-v${i}`)}
      <li>
        <span>{vlanLabel(v)}{v.network ? ` (${v.network})` : ''}</span>
        <button type="button" aria-describedby={desc} onclick={() => remove(i)}>Supprimer le VLAN {Number.isNaN(v.id) ? 'sans numéro' : v.id}</button>
        <FieldAlerts list={found} id="{uid}-v{i}" />
      </li>
    {/each}
  </ul>
{/if}

<style>
  .plan { list-style: none; margin: 0 0 0.6rem; padding: 0; display: grid; gap: 0.3rem; }
  .plan li { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; font-size: 0.9rem; }
</style>
