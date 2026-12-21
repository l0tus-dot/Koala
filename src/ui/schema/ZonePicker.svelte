<script lang="ts">
  import { tick } from 'svelte';
  import Field from '../forms/Field.svelte';
  import { app } from '../state.svelte';
  import { edit, schema, setZone, zoneMembers } from './schema.svelte';

  /** Zone d'un ou de plusieurs équipements : existante, nouvelle, ou aucune. */
  let { ids }: { ids: string[] } = $props();
  const zones = $derived(schema.project?.zones ?? []);
  const now = $derived([...new Set(ids.map((id) => schema.byId.get(id)?.zone ?? ''))]);
  let naming = $state(false);
  let name = $state('');
  let input = $state<HTMLInputElement>();
  let picker = $state<HTMLSelectElement>();
  /** Exactement les équipements d'une zone, même un seul : son nom se change ici. */
  const whole = $derived(zones.find((z) => zoneMembers(z.id).length === ids.length && ids.every((x) => schema.byId.get(x)?.zone === z.id)));
  function rename(field: HTMLInputElement) {
    const [z, name] = [whole, field.value.trim()];
    if (!z) return;
    if (!name) field.value = z.name;
    else {
      field.value = name;
      if (name !== z.name) edit('Nom de la zone', () => { app.project!.zones!.find((x) => x.id === z.id)!.name = name; });
    }
  }
  async function back() {
    naming = false;
    name = '';
    await tick();
    picker?.focus();
  }

  async function pick(v: string) {
    if (v !== '+') return void setZone(ids, v ? { id: v } : null);
    naming = true;
    await tick();
    input?.focus();
  }
  async function create() {
    setZone(ids, { name });
    naming = false;
    name = '';
    await tick();
    picker?.focus();
  }
</script>

{#if naming}
  <form class="new" onsubmit={(e) => { e.preventDefault(); void create(); }}>
    <Field label="Nom de la zone">
      {#snippet children(id)}<input {id} bind:this={input} type="text" maxlength="60" placeholder="Bâtiment A" bind:value={name}
        onkeydown={(e) => { if (e.key === 'Escape') { e.preventDefault(); void back(); } }} />{/snippet}
    </Field>
    <div class="actions"><button class="small">Créer la zone</button><button type="button" class="small cancel" onclick={back}>Renoncer</button></div>
  </form>
{:else}
  {#if whole}
    <Field label="Nom de la zone">
      {#snippet children(f)}<input id={f} type="text" maxlength="60" value={whole.name} onchange={(e) => rename(e.currentTarget)} />{/snippet}
    </Field>
  {/if}
  <Field label="Zone">
    {#snippet children(id)}
      <select {id} bind:this={picker} value={now.length === 1 ? now[0] : '?'} onchange={(e) => pick(e.currentTarget.value)}>
        {#if now.length > 1}<option value="?" disabled>Zones différentes</option>{/if}
        <option value="">Aucune</option>
        {#each zones as z (z.id)}<option value={z.id}>{z.name}</option>{/each}
        <option value="+">Nouvelle zone…</option>
      </select>
    {/snippet}
  </Field>
{/if}
