<script lang="ts">
  import { MODELS } from '../catalog/models';
  import type { Device, Project } from '../model/types';
  import CommonFields from './forms/CommonFields.svelte';
  import RouterFields from './forms/RouterFields.svelte';
  import SwitchFields from './forms/SwitchFields.svelte';
  import { alerts } from './state.svelte';

  let { device, project }: { device: Device; project: Project } = $props();

  const all = $derived(alerts());
  const models = $derived(MODELS.filter((m) => m.kind === device.kind));
</script>

<div class="device-form">
  <div class="actions">
    <label class="stack">Modèle
      <select bind:value={device.model}>
        {#if !models.some((m) => m.key === device.model)}
          <option value={device.model}>{device.model} (inconnu)</option>
        {/if}
        {#each models as m (m.key)}
          <option value={m.key}>{m.label}</option>
        {/each}
      </select>
    </label>
  </div>
  <CommonFields {device} {all} />
  {#if device.kind === 'switch'}
    <SwitchFields sw={device} {project} {all} />
  {:else}
    <RouterFields r={device} {project} {all} />
  {/if}
</div>
