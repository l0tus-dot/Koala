<script lang="ts">
  import type { Project } from '../model/types';
  import { alerts } from './state.svelte';
  import VlsmAssistant from './VlsmAssistant.svelte';

  let { project }: { project: Project } = $props();
  let assistant = $state(false);
  let status = $state('');

  function addVlan() {
    const used = new Set(project.vlans.map((v) => v.id));
    let id = 10;
    while (used.has(id)) id += 10;
    project.vlans.push({ id, name: '', network: '' });
  }

  const allAlerts = $derived(alerts());
  const vlanAlerts = (i: number) => allAlerts.filter((a) => a.field?.startsWith(`vlans[${i}].`));
</script>

{#if assistant}
  <VlsmAssistant {project} onclose={() => (assistant = false)}
    onapplied={(n) => { assistant = false; status = `Plan mis à jour : ${n} VLAN.`; }} />
{:else}
  <div class="row">
    <button onclick={() => { status = ''; addVlan(); }}>+ VLAN</button>
    <button onclick={() => { status = ''; assistant = true; }}>Assistant VLSM</button>
  </div>
  {#if status}<p class="ok" role="status">{status}</p>{/if}
  {#each project.vlans as v, i (i)}
    <div class="vlan">
      <label>ID du VLAN {i + 1} <input type="number" min="1" max="4094" bind:value={v.id} /></label>
      <label>Nom du VLAN {i + 1} <input type="text" bind:value={v.name} /></label>
      <label>Réseau du VLAN {i + 1} <input type="text" bind:value={v.network} placeholder="192.168.10.0/24" /></label>
      <label>Passerelle du VLAN {i + 1} <input type="text" value={v.gateway ?? ''} oninput={(e) => (v.gateway = e.currentTarget.value || undefined)} placeholder="192.168.10.1" /></label>
      <button onclick={() => project.vlans.splice(i, 1)}>Supprimer le VLAN {i + 1}</button>
      {#each vlanAlerts(i) as a}
        <p class="err" role="alert">{a.message}</p>
      {/each}
    </div>
  {/each}
{/if}

<style>
  .row { display: flex; gap: 0.6rem; margin: 0.6rem 0; }
  .vlan { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: end; padding: 0.6rem 0; border-bottom: 1px solid var(--border); }
  .vlan label { flex-direction: column; align-items: start; gap: 0.15rem; font-size: 0.85rem; }
  input[type='number'] { padding: 0.4rem 0.6rem; border: 1px solid var(--border); border-radius: 6px; background: var(--surface); width: 6rem; }
  .ok { margin: 0; padding: 0.4rem 0.6rem; background: var(--warn-bg); border-radius: 6px; font-size: 0.85rem; }
  .err { flex-basis: 100%; margin: 0; padding: 0.4rem 0.6rem; background: var(--danger-bg); color: var(--danger); border-radius: 6px; font-size: 0.85rem; }
</style>
