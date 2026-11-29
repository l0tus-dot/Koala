<script lang="ts">
  import { getModel } from '../../catalog/models';
  import type { Project, RouterDevice } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { fieldAlerts } from '../state.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import IfaceSelect from './IfaceSelect.svelte';
  import LinkPicker from './LinkPicker.svelte';

  let { r, project, all }: { r: RouterDevice; project: Project; all: Alert[] } = $props();

  function add() {
    const used = new Set([...r.interfaces.map((x) => x.iface), r.roas?.iface]);
    const free = getModel(r.model)?.interfaces.find((n) => !used.has(n)) ?? '';
    r.interfaces.push({ iface: free, ip: '', description: '' });
  }
</script>

<fieldset>
  <legend>Interfaces</legend>
  {#each r.interfaces as x, i (i)}
    <div class="entry">
      <label>Interface <IfaceSelect bind:value={x.iface} model={r.model} label="Nom de l'interface {i + 1}" /></label>
      <label>IP/CIDR <input type="text" aria-label="Adresse IP/CIDR de l'interface {i + 1}" bind:value={x.ip} placeholder="10.0.0.1/30" /></label>
      <label>Description <input type="text" aria-label="Description de l'interface {i + 1}" bind:value={x.description} /></label>
      <LinkPicker bind:link={x.link} {project} selfId={r.id} what="à l'interface {i + 1}" />
      <button type="button" onclick={() => r.interfaces.splice(i, 1)}>Retirer l'interface {i + 1}</button>
      <FieldAlerts list={fieldAlerts(all, r.id, `interfaces[${i}]`, true)} />
    </div>
  {/each}
  <div class="actions"><button type="button" onclick={add}>+ Interface</button></div>
</fieldset>
