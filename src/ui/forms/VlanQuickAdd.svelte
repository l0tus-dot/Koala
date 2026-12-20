<script lang="ts">
  import { tick } from 'svelte';
  import Field from './Field.svelte';
  import type { Project } from '../../model/types';
  import { isUsableVlanId } from '../../model/vlan';
  import { upsertVlan } from '../state.svelte';
  import { shake } from '../motion/motion';
  import PlanVlanList from './PlanVlanList.svelte';

  /**
   * Saisie rapide d'un VLAN (mode équipement seul) : ajouté au plan, ou mis à jour (seuls les champs remplis
   * remplacent l'existant), puis onadded(id). Liste aussi les VLAN du plan, avec leurs alertes et un bouton
   * de suppression : en mode seul, le plan n'est visible qu'ici. hiddenLegend : légende
   * réservée aux lecteurs d'écran (titre déjà visible dans la section).
   */
  let { project, legend, hiddenLegend = false, onadded }: {
    project: Project; legend: string; hiddenLegend?: boolean; onadded: (id: number) => void;
  } = $props();

  let id = $state<number | null>(null);
  let name = $state('');
  let network = $state('');
  let gateway = $state('');
  let error = $state('');
  let status = $state('');
  const errId = $props.id();
  let idInput = $state<HTMLInputElement>();

  function add() {
    if (!isUsableVlanId(id)) {
      error = 'Numéro de VLAN entre 1 et 4094, hors 1002 à 1005.';
      status = '';
      // Focus sur le champ fautif : le lecteur d'écran lit son nom puis le message, relié par aria-describedby.
      tick().then(() => { idInput?.focus(); shake(idInput); });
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
  <PlanVlanList {project} />
  <p class="hint">Un numéro déjà présent met à jour ce VLAN (seuls les champs remplis sont remplacés).</p>
  <div class="entry">
    <Field label="ID du VLAN">
      {#snippet children(fid)}<input class="w-num" id={fid} type="number" min="1" max="4094" bind:value={id} bind:this={idInput}
        aria-invalid={!!error} aria-describedby={error ? errId : undefined} />{/snippet}
    </Field>
    <Field label="Nom du VLAN">
      {#snippet children(fid)}<input class="w-name" id={fid} type="text" spellcheck="false" autocapitalize="off" bind:value={name} />{/snippet}
    </Field>
    <Field label="Réseau du VLAN">
      {#snippet children(fid)}<input class="w-cidr" id={fid} type="text" spellcheck="false" autocapitalize="off" bind:value={network} placeholder="192.168.10.0/24" />{/snippet}
    </Field>
    <Field label="Passerelle du VLAN">
      {#snippet children(fid)}<input class="w-ip" id={fid} type="text" spellcheck="false" autocapitalize="off" bind:value={gateway} placeholder="192.168.10.1" />{/snippet}
    </Field>
    <button type="button" class="small" onclick={add}>Ajouter le VLAN</button>
    {#if error}<p class="field-err" id={errId}>{error}</p>{/if}
    <!-- Zone d'annonce toujours présente : seul son texte change. -->
    <p class="hint status" role="status">{status}</p>
  </div>
</fieldset>

<style>
  /* Zone d'annonce sur toute la largeur de la grille, sans hauteur quand elle est vide. */
  .status { grid-column: 1 / -1; margin: 0; }
</style>
