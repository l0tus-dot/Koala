<script lang="ts">
  import { expandPortSpec } from '../../catalog/ports';
  import type { Project, SwitchDevice } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { fieldAlerts } from '../state.svelte';
  import FieldAlerts from './FieldAlerts.svelte';

  let { sw, project, all }: { sw: SwitchDevice; project: Project; all: Alert[] } = $props();

  function add() {
    sw.access.push({ ports: '', vlanId: sw.vlanIds[0] ?? project.vlans[0]?.id ?? 1 });
  }
</script>

<fieldset>
  <legend>Ports d'accès</legend>
  {#each sw.access as a, i (i)}
    <div class="entry">
      <label>Ports <input type="text" aria-label="Ports d'accès {i + 1}" bind:value={a.ports} placeholder="Fa0/1-10" /></label>
      <label>VLAN
        <select aria-label="VLAN des ports d'accès {i + 1}" bind:value={a.vlanId}>
          {#if !project.vlans.some((v) => v.id === a.vlanId)}
            <option value={a.vlanId}>{a.vlanId} (absent du plan)</option>
          {/if}
          {#each project.vlans as v (v.id)}
            <option value={v.id}>{v.name ? `${v.id} – ${v.name}` : v.id}</option>
          {/each}
        </select>
      </label>
      <button type="button" onclick={() => sw.access.splice(i, 1)}>Retirer les ports d'accès {i + 1}</button>
      {#if a.ports && !expandPortSpec(a.ports)}
        <p class="field-err" role="alert">Saisie illisible : écris par exemple Fa0/1-10 ou Fa0/5.</p>
      {/if}
      <FieldAlerts list={fieldAlerts(all, sw.id, `access[${i}]`, true)} />
    </div>
  {/each}
  <div class="actions"><button type="button" onclick={add}>+ Ports d'accès</button></div>
</fieldset>
