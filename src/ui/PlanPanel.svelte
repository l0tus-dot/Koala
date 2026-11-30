<script lang="ts">
  import Field from './forms/Field.svelte';
  import type { Project } from '../model/types';
  import { alerts } from './state.svelte';
  import FieldAlerts from './forms/FieldAlerts.svelte';
  import { describedBy } from './forms/helpers';
  import VlanIdInput from './forms/VlanIdInput.svelte';
  import VlsmAssistant from './VlsmAssistant.svelte';

  let { project }: { project: Project } = $props();
  const uid = $props.id();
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
  {#each project.vlans as v, i (v)}
    {@const list = vlanAlerts(i)}
    {@const desc = describedBy(list, `${uid}-${i}`)}
    <div class="vlan">
      <VlanIdInput bind:value={v.id} text="ID du VLAN {i + 1}" help="planId" describedby={desc} />
      <Field label="Nom du VLAN {i + 1}" help="planName">
        {#snippet children(id)}<input {id} type="text" aria-describedby={desc} bind:value={v.name} />{/snippet}
      </Field>
      <Field label="Réseau du VLAN {i + 1}" help="planNetwork">
        {#snippet children(id)}<input {id} type="text" aria-describedby={desc} bind:value={v.network} placeholder="192.168.10.0/24" />{/snippet}
      </Field>
      <Field label="Passerelle du VLAN {i + 1}" help="planGateway">
        {#snippet children(id)}<input {id} type="text" aria-describedby={desc} value={v.gateway ?? ''} oninput={(e) => (v.gateway = e.currentTarget.value || undefined)} placeholder="192.168.10.1" />{/snippet}
      </Field>
      <button onclick={() => project.vlans.splice(i, 1)}>Supprimer le VLAN {i + 1}</button>
      <FieldAlerts {list} id="{uid}-{i}" />
    </div>
  {/each}
{/if}

<style>
  .row { display: flex; gap: 0.6rem; margin: 0.6rem 0; }
  .vlan { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: end; padding: 0.6rem 0; border-bottom: 1px solid var(--border); }
  .vlan :global(.field) { flex: 1 1 8rem; }
  .ok { margin: 0; padding: 0.4rem 0.6rem; background: var(--warn-bg); border-radius: 6px; font-size: 0.85rem; }</style>
