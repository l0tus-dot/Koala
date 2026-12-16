<script lang="ts">
  import HelpTip from './HelpTip.svelte';
  import Field from './forms/Field.svelte';
  import { computeVlsm, type VlsmError, type VlsmRow } from '../addressing/vlsm';
  import type { Project } from '../model/types';
  import { isUsableVlanId } from '../model/vlan';
  import { applyVlsm, vlsmInput, vlsmPlanKey, type VlsmNeed } from './state.svelte';
  import VlsmTable from './VlsmTable.svelte';
  import { focusRow } from './forms/helpers';

  let { project, onclose, onapplied }: { project: Project; onclose: () => void; onapplied: (count: number) => void } = $props();

  // Saisie gardée hors du composant : fermer l'assistant ne la perd pas. Sans saisie en cours, ou si le plan a changé
  // depuis (VLAN supprimé, renommé, ajouté), besoins repris du plan ; base et passerelle gardées.
  // svelte-ignore state_referenced_locally
  const planKey = vlsmPlanKey(project);
  // svelte-ignore state_referenced_locally
  if (vlsmInput.needs === null || vlsmInput.planKey !== planKey) {
    vlsmInput.planKey = planKey;
    vlsmInput.needs = project.vlans.filter((v) => !Number.isNaN(v.id))
      .map((v) => ({ label: v.name, hosts: v.hostsWanted ?? null, kind: 'vlan', vlanId: v.id }));
  }
  const needs = vlsmInput.needs;
  let result = $state<{ rows: VlsmRow[]; errors: VlsmError[]; needErrors: string[]; unlinked: number } | null>(null);

  let needRows = $state<HTMLElement>();
  let addNeedButton = $state<HTMLButtonElement>();

  function removeNeed(i: number) {
    needs.splice(i, 1);
    result = null;
    focusRow(needRows, i, addNeedButton);
  }

  /** Même règle que partout ailleurs : 1 à 4094, hors 1002 à 1005 (réservés). */
  const validId = (id: number | null): boolean => isUsableVlanId(id);

  function compute() {
    const labelOf = (n: VlsmNeed, i: number) => n.label.trim() || `besoin ${i + 1}`;
    const needErrors: string[] = [];
    const seen = new Set<number>();
    const reported = new Set<number>();
    needs.forEach((n, i) => {
      if (n.kind !== 'vlan' || n.vlanId === null || n.vlanId === undefined) return;
      if (!validId(n.vlanId)) needErrors.push(`Numéro de VLAN invalide pour ${labelOf(n, i)}.`);
      else if (seen.has(n.vlanId) && !reported.has(n.vlanId)) {
        reported.add(n.vlanId);
        needErrors.push(`Le VLAN ${n.vlanId} apparaît dans plusieurs besoins.`);
      }
      seen.add(n.vlanId);
    });
    const out = computeVlsm(
      vlsmInput.base.trim(),
      needs.map((n, i) => ({
        label: labelOf(n, i),
        hosts: n.hosts ?? 0,
        kind: n.kind,
        ...(n.kind === 'vlan' && validId(n.vlanId) ? { vlanId: n.vlanId as number } : {}),
      })),
      vlsmInput.gateway,
    );
    const unlinked = out.rows.filter((r) => r.kind === 'vlan' && r.vlanId === undefined).length;
    result = { ...out, needErrors, unlinked: needErrors.length ? 0 : unlinked };
  }

  function useSuggestion(s: string) {
    vlsmInput.base = s;
    compute();
  }

  function apply() {
    if (!result || result.errors.length > 0 || result.needErrors.length > 0) return;
    applyVlsm(project, result.rows);
    // Nom saisi reporté aussi sur un VLAN déjà au plan ; nom vide : le VLAN garde le sien.
    for (const n of needs) {
      const v = n.kind === 'vlan' && n.label.trim() ? project.vlans.find((x) => x.id === n.vlanId) : undefined;
      if (v) v.name = n.label.trim();
    }
    vlsmInput.needs = null;
    onapplied(result.rows.filter((r) => r.kind === 'vlan' && r.vlanId !== undefined).length);
  }

  const canApply = $derived(!!result && result.errors.length === 0 && result.needErrors.length === 0 && result.rows.length > 0);
</script>

<form
  novalidate
  class="assistant"
  aria-label="Assistant VLSM"
  oninput={() => (result = null)}
  onchange={() => (result = null)}
  onsubmit={(e) => { e.preventDefault(); compute(); }}
>
  <h3>Assistant VLSM</h3>
  <Field label="Réseau de départ">
    {#snippet children(id)}<input class="w-cidr" {id} type="text" spellcheck="false" autocapitalize="off" bind:value={vlsmInput.base} placeholder="192.168.1.0/24" />{/snippet}
  </Field>
  <fieldset>
    <legend>Passerelle</legend>
    <HelpTip help="vlsmGateway" label="Passerelle" />
    <label><input type="radio" name="gw" value="first" bind:group={vlsmInput.gateway} /> Première adresse utilisable</label>
    <label><input type="radio" name="gw" value="last" bind:group={vlsmInput.gateway} /> Dernière adresse utilisable</label>
  </fieldset>

  <div class="needs same-rows" bind:this={needRows}>
  {#each needs as n, i (i)}
    <div class="need" data-row>
      <label>Nom <input class="w-name" type="text" aria-label="Nom du besoin {i + 1}" spellcheck="false" autocapitalize="off" bind:value={n.label} /></label>
      <Field label="Hôtes" help="vlsmHosts">
        {#snippet children(id)}<input class="w-num" {id} aria-label="Hôtes du besoin {i + 1}" type="number" min="1" bind:value={n.hosts} />{/snippet}
      </Field>
      <Field label="Type">
        {#snippet children(id)}
        <select class="w-short" {id} aria-label="Type du besoin {i + 1}" bind:value={n.kind}>
          <option value="vlan">VLAN</option>
          <option value="link">Liaison</option>
        </select>
        {/snippet}
      </Field>
      {#if n.kind === 'vlan'}
        <Field label="VLAN">
          {#snippet children(id)}<input class="w-num" {id} aria-label="VLAN du besoin {i + 1}" type="number" min="1" max="4094" bind:value={n.vlanId} />{/snippet}
        </Field>
      {/if}
      <button type="button" class="small remove" aria-label="Retirer le besoin {i + 1}" onclick={() => removeNeed(i)}>Retirer</button>
    </div>
  {/each}
  </div>
  <div class="row">
    <button type="button" class="add" bind:this={addNeedButton} onclick={() => { needs.push({ label: '', hosts: null, kind: 'vlan', vlanId: null }); result = null; }}>+ Besoin</button>
    <button type="submit" class="primary">Calculer</button>
  </div>

  {#if result}
    {#each result.errors as e}
      <p class="err" role="alert">
        {#if e.code === 'base-invalid'}
          Réseau de départ illisible (format attendu : 192.168.1.0/24).
        {:else if e.code === 'base-misaligned'}
          Le réseau de départ n'est pas une adresse de réseau.
          <button type="button" class="small" onclick={() => useSuggestion(e.suggestion)}>Utiliser {e.suggestion}</button>
        {:else if e.code === 'hosts-invalid'}
          Indique au moins 1 hôte pour {e.label}.
        {:else}
          Il manque {e.missing} adresses : choisis un réseau de départ plus grand.
        {/if}
      </p>
    {/each}
    {#each result.needErrors as m}
      <p class="err" role="alert">{m}</p>
    {/each}
    {#if result.rows.length > 0}
      <VlsmTable rows={result.rows} />
    {/if}
    {#if result.unlinked > 0}
      <p class="warn">{result.unlinked} besoin(s) sans numéro de VLAN ne seront pas appliqués au plan.</p>
    {/if}
  {/if}

  <div class="row">
    {#if result}<button type="button" class="primary" disabled={!canApply} onclick={apply}>Appliquer au plan</button>{/if}
    <button type="button" onclick={onclose}>Fermer l'assistant</button>
  </div>
</form>

<style>
  .assistant { display: grid; gap: 0.7rem; }
  h3 { margin: 0; font-size: 0.95rem; }
  fieldset { border: 1px solid var(--border); border-radius: 6px; display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem 1rem; }
  .needs { display: grid; gap: 0.7rem; }
  .need { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: end; padding-bottom: 0.5rem; border-bottom: 1px solid var(--border); }
  .need > label { flex-direction: column; align-items: start; gap: 0.15rem; font-size: 0.85rem; }
  input[type='number'], select { width: 7rem; }
  .row { display: flex; gap: 0.6rem; flex-wrap: wrap; }
  .warn { margin: 0; padding: 0.5rem 0.7rem; background: var(--warn-bg); border-radius: 6px; }
  .err { margin: 0; padding: 0.5rem 0.7rem; background: var(--danger-bg); color: var(--danger); border-radius: 6px; }
</style>
