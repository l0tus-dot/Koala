<script lang="ts">
  import { tick } from 'svelte';
  import type { Project } from '../model/types';
  import { addDevice, app, removeDevice, selectDevice } from './state.svelte';

  let { project }: { project: Project } = $props();

  const nameOf = (hostname: string) => hostname || '(sans nom)';

  let list = $state<HTMLElement>();
  let addSwitch = $state<HTMLButtonElement>();
  // Mode équipement seul : pas d'ajout, sauf s'il ne reste aucun équipement.
  const canAdd = $derived(project.mode !== 'single' || project.devices.length === 0);

  async function remove(id: string, name: string) {
    if (!window.confirm(`Supprimer ${name} ?`)) return;
    removeDevice(id);
    await tick();
    (list?.querySelector<HTMLElement>('.pick[aria-pressed="true"]') ?? addSwitch)?.focus();
  }
</script>

<ul class="devices" bind:this={list}>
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
{#if canAdd}
  <div class="actions">
    <button type="button" bind:this={addSwitch} onclick={() => addDevice('switch')}>+ Switch</button>
    <button type="button" onclick={() => addDevice('router')}>+ Routeur</button>
  </div>
{/if}

<style>
  .devices { list-style: none; margin: 0.6rem 0 0; padding: 0; display: flex; flex-direction: column; gap: 0.3rem; }
  li { display: flex; gap: 0.4rem; }
  .pick { flex: 1; text-align: left; display: flex; justify-content: space-between; gap: 0.5rem; }
  li.current .pick { border-color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); }
  .kind { color: var(--muted); font-size: 0.85rem; }
</style>
