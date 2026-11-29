<script lang="ts">
  import type { Project } from '../model/types';
  import { addDevice, app, removeDevice, selectDevice } from './state.svelte';

  let { project }: { project: Project } = $props();

  const nameOf = (hostname: string) => hostname || '(sans nom)';

  function remove(id: string, name: string) {
    if (window.confirm(`Supprimer ${name} ?`)) removeDevice(id);
  }
</script>

<ul class="devices">
  {#each project.devices as d (d.id)}
    <li class:current={d.id === app.selectedDeviceId}>
      <button type="button" class="pick" aria-pressed={d.id === app.selectedDeviceId} onclick={() => selectDevice(d.id)}>
        {nameOf(d.hostname)} <span class="kind">{d.kind === 'switch' ? 'switch' : 'routeur'}</span>
      </button>
      <button type="button" onclick={() => remove(d.id, nameOf(d.hostname))}>Supprimer {nameOf(d.hostname)}</button>
    </li>
  {/each}
</ul>
{#if project.devices.length === 0}
  <p class="hint">Aucun équipement : ajoute un switch ou un routeur.</p>
{/if}
<div class="actions">
  <button type="button" onclick={() => addDevice('switch')}>+ Switch</button>
  <button type="button" onclick={() => addDevice('router')}>+ Routeur</button>
</div>

<style>
  .devices { list-style: none; margin: 0.6rem 0 0; padding: 0; display: flex; flex-direction: column; gap: 0.3rem; }
  li { display: flex; gap: 0.4rem; }
  .pick { flex: 1; text-align: left; display: flex; justify-content: space-between; gap: 0.5rem; }
  li.current .pick { border-color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); }
  .kind { color: var(--muted); font-size: 0.85rem; }
</style>
