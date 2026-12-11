<script lang="ts">
  import HelpTip from '../HelpTip.svelte';
  import Field from './Field.svelte';
  import type { Project, SwitchDevice, SwitchL3 } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { expandPortSpec } from '../../catalog/ports';
  import { fieldAlerts } from '../state.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import { describedBy, firstFreeIface, focusRow } from './helpers';
  import IfaceSelect from './IfaceSelect.svelte';
  import LinkPicker from './LinkPicker.svelte';

  /** Ports routés d'un 3560 (« no switchport ») : interface, IP/CIDR, description et équipement relié. */
  let { sw, l3, project, all }: { sw: SwitchDevice; l3: SwitchL3; project: Project; all: Alert[] } = $props();
  const uid = $props.id();
  let rows = $state<HTMLElement>();
  let addButton = $state<HTMLButtonElement>();

  /** Nouveau port : premier port Gigabit libre (lien montant), sinon premier port libre, hors ports routés, trunks et ports d'accès. */
  function add() {
    const used = [...l3.routedPorts.map((x) => x.iface), ...sw.trunks.map((t) => t.iface),
      ...sw.access.flatMap((a) => expandPortSpec(a.ports) ?? [])];
    const iface = firstFreeIface(sw.model, used, 'Gi');
    l3.routedPorts.push({ iface, ip: '', description: '' });
    focusRow(rows, l3.routedPorts.length - 1);
  }

  function remove(i: number) {
    l3.routedPorts.splice(i, 1);
    focusRow(rows, i, addButton);
  }
</script>

<div role="group" aria-labelledby="{uid}-title">
  <p class="sub-title"><span id="{uid}-title">Ports routés</span> <HelpTip help="routedPort" label="Ports routés" /></p>
  <div bind:this={rows}>
    {#each l3.routedPorts as x, i (x)}
      {@const list = fieldAlerts(all, sw.id, `l3.routedPorts[${i}]`, true)}
      {@const desc = describedBy(list, `${uid}-${i}`)}
      {@const n = i + 1}
      <div class="entry port">
        <Field label="Interface">
          {#snippet children(id)}<IfaceSelect {id} bind:value={x.iface} model={sw.model} label="Interface du port routé {n}" describedby={desc} />{/snippet}
        </Field>
        <Field label="IP/CIDR">
          {#snippet children(id)}<input {id} type="text" spellcheck="false" autocapitalize="off" aria-label="IP/CIDR du port routé {n}" aria-describedby={desc} bind:value={x.ip} placeholder="10.0.0.2/30" />{/snippet}
        </Field>
        <Field label="Description">
          {#snippet children(id)}<input {id} type="text" aria-label="Description du port routé {n}" aria-describedby={desc} bind:value={x.description} />{/snippet}
        </Field>
        <LinkPicker owner={x} {project} selfId={sw.id} what="au port routé {n}" />
        <button type="button" class="row-remove" aria-label="Retirer le port routé {n}" onclick={() => remove(i)}>Retirer</button>
        <FieldAlerts {list} id="{uid}-{i}" />
      </div>
    {/each}
  </div>
  <div class="actions"><button type="button" class="add" bind:this={addButton} onclick={add}>+ Port routé</button></div>
</div>

<style>
  .port { grid-template-columns: repeat(3, minmax(0, 1fr)); padding-top: 0.4rem; border-top: 1px dashed var(--border); }
  /* Formulaire étroit (conteneur « device-form ») : une colonne sur téléphone ; trois gardées à 1024 px, barre de défilement comprise. */
  @container device-form (width < 25rem) { .port { grid-template-columns: 1fr; } }
</style>
