<script lang="ts">
  import Field from './Field.svelte';
  import Section from './Section.svelte';
  import type { Project, SwitchDevice } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { fieldAlerts } from '../state.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import { describedBy, firstFreeIface, focusRow } from './helpers';
  import IfaceSelect from './IfaceSelect.svelte';
  import LinkPicker from './LinkPicker.svelte';
  import VlanChecks from './VlanChecks.svelte';
  import VlanIdInput from './VlanIdInput.svelte';

  let { sw, project, all }: { sw: SwitchDevice; project: Project; all: Alert[] } = $props();
  const uid = $props.id();
  let rows = $state<HTMLElement>();
  let addButton = $state<HTMLButtonElement>();

  function add() {
    const iface = firstFreeIface(sw.model, sw.trunks.map((t) => t.iface), 'Gi');
    sw.trunks.push({ iface, allowedVlans: [...sw.vlanIds], nativeVlan: 1 });
    focusRow(rows, sw.trunks.length - 1);
  }

  function remove(i: number) {
    sw.trunks.splice(i, 1);
    focusRow(rows, i, addButton);
  }
</script>

<Section key="trunks" title="Trunks" help="trunks">
<fieldset>
  <legend class="visually-hidden">Trunks</legend>
  <div bind:this={rows}>
    {#each sw.trunks as t, i (t)}
      {@const list = fieldAlerts(all, sw.id, `trunks[${i}]`, true)}
      {@const desc = describedBy(list, `${uid}-${i}`)}
      <div class="entry">
        <Field label="Interface" help="trunkIface" helpLabel="Interface (trunk {i + 1})">
          {#snippet children(id)}<IfaceSelect {id} bind:value={t.iface} model={sw.model} label="Interface du trunk {i + 1}" describedby={desc} />{/snippet}
        </Field>
        <VlanIdInput bind:value={t.nativeVlan} text="VLAN natif" label="VLAN natif du trunk {i + 1}" help="trunkNative" helpLabel="VLAN natif (trunk {i + 1})" describedby={desc} />
        <LinkPicker owner={t} {project} selfId={sw.id} what="au trunk {i + 1}" />
        <button type="button" onclick={() => remove(i)}>Retirer le trunk {i + 1}</button>
        <VlanChecks ids={t.allowedVlans} vlans={project.vlans} legend="VLANs autorisés sur le trunk {i + 1}" help="trunkAllowed" />
        <FieldAlerts {list} id="{uid}-{i}" />
      </div>
    {/each}
  </div>
  <div class="actions"><button type="button" bind:this={addButton} onclick={add}>+ Trunk</button></div>
</fieldset>
</Section>
