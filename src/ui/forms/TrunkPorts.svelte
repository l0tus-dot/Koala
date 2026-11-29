<script lang="ts">
  import { getModel } from '../../catalog/models';
  import type { Project, SwitchDevice } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { fieldAlerts } from '../state.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import IfaceSelect from './IfaceSelect.svelte';
  import LinkPicker from './LinkPicker.svelte';
  import VlanChecks from './VlanChecks.svelte';

  let { sw, project, all }: { sw: SwitchDevice; project: Project; all: Alert[] } = $props();

  function add() {
    const used = new Set(sw.trunks.map((t) => t.iface));
    const ifaces = getModel(sw.model)?.interfaces ?? [];
    const free = [...ifaces].reverse().find((n) => n.startsWith('Gi') && !used.has(n)) ?? ifaces.find((n) => !used.has(n)) ?? '';
    sw.trunks.push({ iface: free, allowedVlans: [...sw.vlanIds], nativeVlan: 1 });
  }
</script>

<fieldset>
  <legend>Trunks</legend>
  {#each sw.trunks as t, i (i)}
    <div class="entry">
      <label>Interface <IfaceSelect bind:value={t.iface} model={sw.model} label="Interface du trunk {i + 1}" /></label>
      <label>VLAN natif <input type="number" min="1" max="4094" aria-label="VLAN natif du trunk {i + 1}" bind:value={t.nativeVlan} /></label>
      <LinkPicker bind:link={t.link} {project} selfId={sw.id} what="au trunk {i + 1}" />
      <button type="button" onclick={() => sw.trunks.splice(i, 1)}>Retirer le trunk {i + 1}</button>
      <VlanChecks ids={t.allowedVlans} vlans={project.vlans} legend="VLANs autorisés sur le trunk {i + 1}" />
      <FieldAlerts list={fieldAlerts(all, sw.id, `trunks[${i}]`, true)} />
    </div>
  {/each}
  <div class="actions"><button type="button" onclick={add}>+ Trunk</button></div>
</fieldset>
