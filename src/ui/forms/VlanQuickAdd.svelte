<script lang="ts">
  import Field from './Field.svelte';
  import type { Project } from '../../model/types';
  import { isUsableVlanId } from '../../model/vlan';
  import { upsertVlan } from '../state.svelte';
  import PlanVlanList from './PlanVlanList.svelte';

  /**
   * Saisie rapide d'un VLAN (mode équipement seul) : ajouté au plan, ou mis à jour (seuls les champs remplis
   * remplacent l'existant), puis onadded(id). Liste aussi les VLAN du plan, avec leurs alertes et un bouton
   * de suppression (onremoved(id) ensuite) : en mode seul, le plan n'est visible qu'ici. hiddenLegend : légende
   * réservée aux lecteurs d'écran (titre déjà visible dans la section).
   */
  let { project, legend, hiddenLegend = false, onadded, onremoved }: {
    project: Project; legend: string; hiddenLegend?: boolean; onadded: (id: number) => void; onremoved?: (id: number) => void;
  } = $props();

  let id = $state<number | null>(null);
  let name = $state('');
  let network = $state('');
  let gateway = $state('');
  let error = $state('');
  let status = $state('');
  const errId = $props.id();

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
  <legend class:visually-hidden={hiddenLegend}>{legend}</legend>
  <PlanVlanList {project} onremove={onremoved} />
  <p class="hint">Un numéro déjà présent met à jour ce VLAN (seuls les champs remplis sont remplacés).</p>
  <div class="entry">
    <Field label="ID du VLAN" help="planId">
      {#snippet children(fid)}<input id={fid} type="number" min="1" max="4094" bind:value={id}
        aria-invalid={!!error} aria-describedby={error ? errId : undefined} />{/snippet}
    </Field>
    <Field label="Nom du VLAN" help="planName">
      {#snippet children(fid)}<input id={fid} type="text" bind:value={name} />{/snippet}
    </Field>
    <Field label="Réseau du VLAN" help="planNetwork">
      {#snippet children(fid)}<input id={fid} type="text" bind:value={network} placeholder="192.168.10.0/24" />{/snippet}
    </Field>
    <Field label="Passerelle du VLAN" help="planGateway">
      {#snippet children(fid)}<input id={fid} type="text" bind:value={gateway} placeholder="192.168.10.1" />{/snippet}
    </Field>
    <button type="button" onclick={add}>Ajouter le VLAN</button>
    {#if error}<p class="field-err" id={errId}>{error}</p>{/if}
    {#if status}<p class="hint" role="status">{status}</p>{/if}
  </div>
</fieldset>

