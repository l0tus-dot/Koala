<script lang="ts">
  import { networkInfo } from '../../addressing/ip';
  import type { Project } from '../../model/types';
  import { tick } from 'svelte';
  import { askConfirm } from '../confirm.svelte';
  import { alertsByVlanRow } from '../devices';
  import { alerts, planFocus } from '../state.svelte';
  import { fiberOf } from '../fibres';
  import FieldAlerts from './FieldAlerts.svelte';
  import { describedBy, VLAN_REMOVE_DETAIL, vlanLabel } from './helpers';
  import VlanDetails from './VlanDetails.svelte';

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
  /** Alertes des lignes du plan, regroupées une seule fois par calcul des alertes. */
  const byRow = $derived(alertsByVlanRow(alerts()));
  const vlanAlerts = (i: number) => byRow.get(i) ?? [];

  /** Même confirmation qu'au plan d'adressage (PlanPanel) : la suppression retire aussi le VLAN des équipements. */
  async function remove(i: number) {
    const v = project.vlans[i];
    if (!v) return;
    const num = Number.isNaN(v.id) ? 'sans numéro' : String(v.id);
    const ok = await askConfirm({
      title: `Supprimer le VLAN ${vlanLabel(v)} ?`,
      detail: VLAN_REMOVE_DETAIL,
      confirm: `Supprimer le VLAN ${num}`,
      cancel: 'Garder',
      danger: true,
    });
    // La ligne a pu bouger pendant la question : on retire bien celle qui a été nommée.
    const at = project.vlans.indexOf(v);
    if (!ok || at < 0) return;
    project.vlans.splice(at, 1);
    onremove?.(v.id);
  }
</script>

{#if project.vlans.length}
  <ul class="plan" bind:this={list}>
    {#each project.vlans as v, i (v)}
      {@const found = vlanAlerts(i)}
      {@const desc = describedBy(found, `${uid}-v${i}`)}
      {@const fiber = fiberOf(project.vlans, v.id)}
      <li style:--strand={fiber ? `var(--fiber-${fiber})` : null}>
        <strong>{vlanLabel(v)}{v.network ? ` (${v.network})` : ''}</strong>
        <button type="button" class="small remove" aria-label="Supprimer le VLAN {Number.isNaN(v.id) ? 'sans numéro' : v.id}" aria-describedby={desc} onclick={() => remove(i)}>Supprimer</button>
        {#if networkInfo(v.network)}<div class="wide"><VlanDetails vlan={v} gateway /></div>{/if}
        <FieldAlerts list={found} id="{uid}-v{i}" />
      </li>
    {/each}
  </ul>
{/if}

<style>
  .plan { list-style: none; margin: 0 0 0.6rem; padding: 0; display: grid; gap: 0.8rem; }
  .wide { flex-basis: 100%; }
  .plan li { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; font-size: 0.9rem; box-shadow: inset 4px 0 0 var(--strand, transparent); padding-left: 0.8rem; }
</style>
