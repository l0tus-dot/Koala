<script lang="ts">
  import Field from './Field.svelte';
  import Section from './Section.svelte';
  import type { Project, SwitchDevice } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { fieldAlerts } from '../state.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import { describedBy, firstFreeIface, focusRow, roomFor } from './helpers';
  import IfaceSelect from './IfaceSelect.svelte';
  import LinkPicker from './LinkPicker.svelte';
  import VlanChecks from './VlanChecks.svelte';
  import { isLayer3 } from '../../catalog/models';
  import { expandPortSpec } from '../../catalog/ports';
  import { followPort, newTrunk } from '../ports';
  import VlanIdInput from './VlanIdInput.svelte';

  let { sw, project, all }: { sw: SwitchDevice; project: Project; all: Alert[] } = $props();
  const uid = $props.id();
  let rows = $state<HTMLElement>();
  let addButton = $state<HTMLButtonElement>();

  /** Interfaces déjà prises : trunks, ports d'accès (plages développées) et ports routés d'un switch de niveau 3. */
  function usedIfaces(): string[] {
    const routed = isLayer3(sw.model) ? (sw.l3?.routedPorts ?? []).map((r) => r.iface) : [];
    return [...sw.trunks.map((t) => t.iface), ...sw.access.map((a) => a.ports), ...routed]
      .flatMap((spec) => expandPortSpec(spec.trim()) ?? [spec]);
  }

  function add() {
    if (!roomFor(sw.trunks)) return;
    sw.trunks.push(newTrunk(sw, firstFreeIface(sw.model, usedIfaces(), 'Gi')));
    focusRow(rows, sw.trunks.length - 1);
  }

  function remove(i: number) {
    sw.trunks.splice(i, 1);
    focusRow(rows, i, addButton);
  }
</script>

<Section key="trunks">
<fieldset>
  <legend class="visually-hidden">Trunks</legend>
  <div class="same-rows" bind:this={rows}>
    {#each sw.trunks as t, i (t)}
      {@const list = fieldAlerts(all, sw.id, `trunks[${i}]`, true)}
      {@const desc = describedBy(list, `${uid}-${i}`)}
      <div class="entry">
        <Field label="Interface">
          {#snippet children(id)}<IfaceSelect {id} bind:value={() => t.iface, (v) => { followPort(project, sw, t, v); t.iface = v; }} model={sw.model} label="Interface du trunk {i + 1}" describedby={desc} />{/snippet}
        </Field>
        <VlanIdInput bind:value={t.nativeVlan} text="VLAN natif" label="VLAN natif du trunk {i + 1}" help="trunkNative" helpLabel="VLAN natif (trunk {i + 1})" describedby={desc} />
        <LinkPicker owner={t} {project} selfId={sw.id} what="au trunk {i + 1}" />
        <button type="button" class="small remove" aria-label="Retirer le trunk {i + 1}" onclick={() => remove(i)}>Retirer</button>
        <VlanChecks ids={t.allowedVlans} vlans={project.vlans} legend="VLANs autorisés sur le trunk {i + 1}" help="trunkAllowed" />
        <FieldAlerts {list} id="{uid}-{i}" />
      </div>
    {/each}
  </div>
  <div class="actions"><button type="button" class="add" bind:this={addButton} onclick={add}><span class="plus">+</span> Trunk</button></div>
</fieldset>
</Section>
