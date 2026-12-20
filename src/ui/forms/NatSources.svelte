<script lang="ts">
  import Field from './Field.svelte';
  import type { NatConfig } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { fieldAlerts } from '../state.svelte';
  import { shake } from '../motion/motion';
  import FieldAlerts from './FieldAlerts.svelte';
  import { describedBy } from './helpers';

  /** Réseaux traduits par le PAT : cases pour les candidats, lignes libres pour les autres sources. */
  let { nat, candidates, all, deviceId }: { nat: NatConfig; candidates: string[]; all: Alert[]; deviceId: string } = $props();
  const uid = $props.id();
  const list = $derived(fieldAlerts(all, deviceId, 'nat.sources', true));
  const desc = $derived(describedBy(list, `${uid}-src`));
  const extras = $derived(nat.sources.flatMap((s, i) => candidates.includes(s) ? [] : [{ s, i }]));
  let draft = $state('');
  let duplicate = $state(false);
  let input = $state<HTMLInputElement>();

  function toggle(c: string, on: boolean) {
    const i = nat.sources.indexOf(c);
    if (on && i < 0) nat.sources.push(c);
    if (!on && i >= 0) nat.sources.splice(i, 1);
  }

  function add() {
    const text = draft.trim();
    if (!text) return;
    if (nat.sources.includes(text)) {
      duplicate = true;
      shake(input);
      return;
    }
    nat.sources.push(text);
    draft = '';
    input?.focus();
  }

  function remove(i: number) {
    nat.sources.splice(i, 1);
    input?.focus();
  }
</script>

<fieldset class="sources" aria-describedby={desc}>
  <legend>Réseaux à traduire</legend>
  <div class="checks">
    {#each candidates as c (c)}
      <label><input type="checkbox" checked={nat.sources.includes(c)} onchange={(e) => toggle(c, e.currentTarget.checked)} /> {c}</label>
    {/each}
    {#if candidates.length === 0}<span class="hint">Aucun réseau connu : ajoute-le ci-dessous.</span>{/if}
  </div>
  {#each extras as x (x.s)}
    <div class="extra">
      <span>{x.s}</span>
      <button type="button" class="small remove" aria-label="Retirer la source {x.i + 1}" onclick={() => remove(x.i)}>Retirer</button>
    </div>
  {/each}
  <div class="actions">
    <Field label="Réseau à traduire">
      {#snippet children(id)}<input class="w-cidr" {id} type="text" spellcheck="false" autocapitalize="off" bind:this={input} bind:value={draft} placeholder="192.168.50.0/24"
        aria-invalid={duplicate} aria-describedby={duplicate ? `${uid}-dup` : undefined} oninput={() => (duplicate = false)}
        onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />{/snippet}
    </Field>
    <button type="button" class="small" aria-label="Ajouter le réseau" onclick={add}>Ajouter</button>
  </div>
  {#if duplicate}<p class="field-warn" id="{uid}-dup">Ce réseau est déjà dans la liste.</p>{/if}
  <FieldAlerts {list} id="{uid}-src" />
</fieldset>

<style>
  .sources { border: 1px solid var(--border); border-radius: 6px; margin: 0.5rem 0; padding: 0.3rem 0.6rem; }
  .sources .checks { margin-top: 0; }
  .sources legend { font-size: 0.85rem; font-weight: 600; }
  .extra { display: flex; align-items: center; gap: 0.6rem; font-size: 0.9rem; margin: 0.3rem 0; }
</style>
