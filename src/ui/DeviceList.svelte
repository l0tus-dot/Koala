<script lang="ts">
  import { getModel } from '../catalog/models';
  import type { Project } from '../model/types';
  import DeviceIcon from './DeviceIcon.svelte';
  import StatusBadge from './StatusBadge.svelte';
  import { addDevice, app, selectDevice } from './state.svelte';

  let { project }: { project: Project } = $props();

  const nameOf = (hostname: string) => hostname || '(sans nom)';
  const modelOf = (key: string) => getModel(key)?.label ?? key;

  // Mode équipement seul : pas d'ajout, sauf s'il ne reste aucun équipement.
  const canAdd = $derived(project.mode !== 'single' || project.devices.length === 0);
</script>

<ul class="devices">
  {#each project.devices as d (d.id)}
    {@const current = d.id === app.selectedDeviceId}
    <li>
      <button type="button" class="card {d.kind}" class:current aria-current={current ? 'true' : undefined}
        aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown" data-device-id={d.id} onclick={() => selectDevice(d.id)}>
        <DeviceIcon kind={d.kind} />
        <span class="names">
          <strong class="host">{nameOf(d.hostname)}</strong>
          <small class="model">{modelOf(d.model)}</small>
        </span>
        <StatusBadge deviceId={d.id} />
      </button>
    </li>
  {/each}
</ul>
{#if project.devices.length > 1}
  <p class="hint">Alt + ↑/↓ pour changer d’équipement</p>
{/if}
{#if project.devices.length === 0}
  <p class="hint">Aucun équipement : ajoute un switch ou un routeur.</p>
{/if}
{#if canAdd}
  <div class="actions">
    <button type="button" class="add-switch" onclick={() => addDevice('switch')}>+ Switch</button>
    <button type="button" onclick={() => addDevice('router')}>+ Routeur</button>
  </div>
{/if}

<style>
  .devices { list-style: none; margin: 0.6rem 0 0; padding: 0; display: flex; flex-direction: column; gap: 0.35rem; }
  .card {
    width: 100%; display: flex; align-items: center; gap: 0.6rem; text-align: left; padding: 0.45rem 0.7rem;
    border-left-width: 4px;
  }
  .card.switch { border-left-color: var(--switch-tint); }
  .card.router { border-left-color: var(--router-tint); }
  .card.current {
    border-color: var(--accent); border-left-width: 4px; box-shadow: 0 0 0 1px var(--accent);
    background: color-mix(in srgb, var(--accent) 9%, var(--surface));
  }
  .card.current.switch { border-left-color: var(--switch-tint); }
  .card.current.router { border-left-color: var(--router-tint); }
  .names { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.2; }
  .host { overflow-wrap: anywhere; }
  .model { color: var(--muted); font-size: 0.78rem; }
</style>
