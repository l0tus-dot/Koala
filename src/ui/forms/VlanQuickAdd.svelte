<script lang="ts">
  import type { Project } from '../../model/types';
  import { upsertVlan } from '../state.svelte';

  /** Saisie rapide d'un VLAN (mode équipement seul) : ajouté ou mis à jour dans le plan, puis onadded(id). */
  let { project, legend, onadded }: { project: Project; legend: string; onadded: (id: number) => void } = $props();

  let id = $state<number | null>(null);
  let name = $state('');
  let network = $state('');
  let gateway = $state('');
  let error = $state('');
  let status = $state('');

  function add() {
    if (id === null || !Number.isInteger(id) || id < 1 || id > 4094) {
      error = 'Indique un numéro de VLAN entre 1 et 4094.';
      return;
    }
    const exists = project.vlans.some((v) => v.id === id);
    upsertVlan(project, { id, name: name.trim(), network: network.trim(), ...(gateway.trim() ? { gateway: gateway.trim() } : {}) });
    onadded(id);
    error = '';
    status = exists ? `VLAN ${id} mis à jour.` : `VLAN ${id} ajouté.`;
    id = null; name = ''; network = ''; gateway = '';
  }
</script>

<fieldset>
  <legend>{legend}</legend>
  <p class="hint">Un numéro déjà présent met à jour ce VLAN.</p>
  <div class="entry">
    <label>ID du VLAN <input type="number" min="1" max="4094" bind:value={id} /></label>
    <label>Nom du VLAN <input type="text" bind:value={name} /></label>
    <label>Réseau du VLAN <input type="text" bind:value={network} placeholder="192.168.10.0/24" /></label>
    <label>Passerelle du VLAN <input type="text" bind:value={gateway} placeholder="192.168.10.1" /></label>
    <button type="button" onclick={add}>Ajouter le VLAN</button>
    {#if error}<p class="field-err" role="alert">{error}</p>{/if}
    {#if status}<p class="hint" role="status">{status}</p>{/if}
  </div>
</fieldset>
