<script lang="ts">
  import type { Project } from '../../model/types';
  import { isUsableVlanId } from '../../model/vlan';
  import { alerts, upsertVlan } from '../state.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import { describedBy, vlanLabel } from './helpers';

  /**
   * Saisie rapide d'un VLAN (mode équipement seul) : ajouté au plan, ou mis à jour (seuls les champs remplis
   * remplacent l'existant), puis onadded(id). Liste aussi les VLAN du plan, avec leurs alertes (réseau,
   * passerelle, chevauchement) et un bouton de suppression : en mode seul, le plan n'est visible qu'ici.
   */
  let { project, legend, onadded }: { project: Project; legend: string; onadded: (id: number) => void } = $props();

  let id = $state<number | null>(null);
  let name = $state('');
  let network = $state('');
  let gateway = $state('');
  let error = $state('');
  let status = $state('');
  const errId = $props.id();
  const vlanAlerts = (i: number) => alerts().filter((a) => a.field?.startsWith(`vlans[${i}].`));

  function add() {
    if (!isUsableVlanId(id)) {
      error = 'Numéro de VLAN entre 1 et 4094, hors 1002 à 1005.';
      status = '';
      return;
    }
    const existing = project.vlans.find((v) => v.id === id);
    const gw = gateway.trim() || existing?.gateway;
    upsertVlan(project, {
      id,
      name: name.trim() || existing?.name || '',
      network: network.trim() || existing?.network || '',
      ...(gw ? { gateway: gw } : {}),
    });
    onadded(id);
    error = '';
    status = existing ? `VLAN ${id} mis à jour.` : `VLAN ${id} ajouté.`;
    id = null; name = ''; network = ''; gateway = '';
  }
</script>

<fieldset>
  <legend>{legend}</legend>
  {#if project.vlans.length}
    <ul class="plan">
      {#each project.vlans as v, i (v)}
        {@const list = vlanAlerts(i)}
        {@const desc = describedBy(list, `${errId}-v${i}`)}
        <li>
          <span>{vlanLabel(v)}{v.network ? ` (${v.network})` : ''}</span>
          <button type="button" aria-describedby={desc} onclick={() => project.vlans.splice(i, 1)}>Supprimer le VLAN {v.id}</button>
          <FieldAlerts {list} id="{errId}-v{i}" />
        </li>
      {/each}
    </ul>
  {/if}
  <p class="hint">Un numéro déjà présent met à jour ce VLAN (seuls les champs remplis sont remplacés).</p>
  <div class="entry">
    <label>ID du VLAN <input type="number" min="1" max="4094" bind:value={id}
      aria-invalid={!!error} aria-describedby={error ? errId : undefined} /></label>
    <label>Nom du VLAN <input type="text" bind:value={name} /></label>
    <label>Réseau du VLAN <input type="text" bind:value={network} placeholder="192.168.10.0/24" /></label>
    <label>Passerelle du VLAN <input type="text" bind:value={gateway} placeholder="192.168.10.1" /></label>
    <button type="button" onclick={add}>Ajouter le VLAN</button>
    {#if error}<p class="field-err" id={errId}>{error}</p>{/if}
    {#if status}<p class="hint" role="status">{status}</p>{/if}
  </div>
</fieldset>

<style>
  .plan { list-style: none; margin: 0 0 0.6rem; padding: 0; display: grid; gap: 0.3rem; }
  .plan li { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; font-size: 0.9rem; }
</style>
