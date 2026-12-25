<script lang="ts">
  import { tick } from 'svelte';
  import { shake } from './motion/motion';
  import HelpTip from './HelpTip.svelte';
  import Field from './forms/Field.svelte';
  import { computeVlsm, type VlsmError, type VlsmRow } from '../addressing/vlsm';
  import type { Project } from '../model/types';
  import { isUsableVlanId } from '../model/vlan';
  import { askConfirm } from './confirm.svelte';
  import { endName, wiresOf } from './schema/wires';
  import { applyVlsm, linkAddresses, vlsmInput, vlsmPlanKey, type VlsmNeed } from './state.svelte';
  import VlsmTable from './VlsmTable.svelte';
  import { focusRow } from './forms/helpers';

  let { project, onclose, onapplied }: { project: Project; onclose: () => void; onapplied: (vlans: number, links: number) => void } = $props();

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
  let result = $state<{ rows: VlsmRow[]; errors: VlsmError[]; needErrors: string[]; unlinked: number; uncabled: number } | null>(null);

  /** Câbles qui portent une adresse à chaque bout : ceux qu'une liaison peut recevoir. */
  const cables = $derived(wiresOf(project).filter((w) => w.kind === 'routed'));
  const cableOf = (n: VlsmNeed) => (n.kind === 'link' && cables.some((w) => w.id === n.wire) ? n.wire : undefined);
  const badCable = (n: VlsmNeed) => !!result && !!cableOf(n) && needs.filter((x) => cableOf(x) === n.wire).length > 1;
  function pickCable(n: VlsmNeed, id: string) {
    n.wire = id || undefined;
    if (id) n.hosts ??= 2; // une adresse à chaque bout
  }

  const uid = $props.id();
  let form = $state<HTMLFormElement>();
  /** Champs en cause, reliés au message qui les concerne. */
  const badBase = $derived(!!result?.errors.some((e) => e.code !== 'hosts-invalid'));
  const badHosts = (n: VlsmNeed) => !!result?.errors.some((e) => e.code === 'hosts-invalid') && !(Number.isInteger(n.hosts) && n.hosts! >= 1);
  const badVlan = (n: VlsmNeed) => !!result && n.kind === 'vlan' && n.vlanId !== null && n.vlanId !== undefined
    && (!validId(n.vlanId) || needs.filter((x) => x.kind === 'vlan' && x.vlanId === n.vlanId).length > 1);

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
    for (const w of cables) {
      if (needs.filter((n) => cableOf(n) === w.id).length > 1) needErrors.push(`Le câble ${endName(project, w.a)} – ${endName(project, w.b)} apparaît dans plusieurs besoins.`);
    }
    const out = computeVlsm(
      vlsmInput.base.trim(),
      needs.map((n, i) => ({
        label: labelOf(n, i),
        hosts: n.hosts ?? 0,
        kind: n.kind,
        ...(n.kind === 'vlan' && validId(n.vlanId) ? { vlanId: n.vlanId as number } : {}),
        ...(cableOf(n) ? { wire: cableOf(n) } : {}),
      })),
      vlsmInput.gateway,
    );
    const unlinked = out.rows.filter((r) => r.kind === 'vlan' && r.vlanId === undefined).length;
    const uncabled = out.rows.filter((r) => r.kind === 'link' && !r.wire).length;
    result = { ...out, needErrors, unlinked: needErrors.length ? 0 : unlinked, uncabled: needErrors.length ? 0 : uncabled };
    tick().then(() => form?.querySelectorAll('[aria-invalid="true"]').forEach(shake));
  }

  function useSuggestion(s: string) {
    vlsmInput.base = s;
    compute();
  }

  async function apply() {
    if (!result || result.errors.length > 0 || result.needErrors.length > 0) return;
    const { rows } = result;
    const addresses = linkAddresses(project, rows);
    const replaced = addresses.filter((x) => x.before && x.before !== x.after);
    if (replaced.length && !(await askConfirm({
      title: replaced.length > 1 ? `Remplacer ${replaced.length} adresses déjà saisies ?` : 'Remplacer une adresse déjà saisie ?',
      detail: `${replaced.map((x) => `${x.name} : ${x.before} devient ${x.after}`).join(' ; ')}.`,
      confirm: 'Remplacer',
      cancel: 'Annuler',
    }))) return;
    applyVlsm(project, rows);
    // Nom saisi reporté aussi sur un VLAN déjà au plan ; nom vide : le VLAN garde le sien.
    for (const n of needs) {
      const v = n.kind === 'vlan' && n.label.trim() ? project.vlans.find((x) => x.id === n.vlanId) : undefined;
      if (v) v.name = n.label.trim();
    }
    vlsmInput.needs = null;
    onapplied(rows.filter((r) => r.kind === 'vlan' && r.vlanId !== undefined).length, addresses.length / 2);
  }

  const canApply = $derived(!!result && result.errors.length === 0 && result.needErrors.length === 0 && result.rows.length > 0);
</script>

<form
  novalidate
  bind:this={form}
  class="assistant"
  aria-label="Assistant VLSM"
  oninput={() => (result = null)}
  onchange={() => (result = null)}
  onsubmit={(e) => { e.preventDefault(); compute(); }}
>
  <h3>Assistant VLSM</h3>
  <Field label="Réseau de départ">
    {#snippet children(id)}<input class="w-cidr" {id} type="text" spellcheck="false" autocapitalize="off" aria-invalid={badBase} aria-describedby={badBase ? `${uid}-errors` : undefined} bind:value={vlsmInput.base} placeholder="192.168.1.0/24" />{/snippet}
  </Field>
  <fieldset>
    <legend>Passerelle</legend>
    <HelpTip help="vlsmGateway" label="Passerelle" />
    <label><input type="radio" name="gw" value="first" bind:group={vlsmInput.gateway} /> Première adresse utilisable</label>
    <label><input type="radio" name="gw" value="last" bind:group={vlsmInput.gateway} /> Dernière adresse utilisable</label>
  </fieldset>

  <div class="needs same-rows" bind:this={needRows}>
  {#each needs as n, i (i)}
    <!-- Même forme que la ligne du dessus : ses intitulés suffisent. -->
    <div class="need" class:same={i > 0 && n.kind === needs[i - 1].kind} data-row>
      <Field label="Nom">{#snippet children(id)}<input class="w-name" {id} type="text" aria-label="Nom du besoin {i + 1}" spellcheck="false" autocapitalize="off" bind:value={n.label} />{/snippet}</Field>
      <Field label="Hôtes" help="vlsmHosts">
        {#snippet children(id)}<input class="w-num" {id} aria-label="Hôtes du besoin {i + 1}" type="number" min="1" aria-invalid={badHosts(n)} aria-describedby={badHosts(n) ? `${uid}-errors` : undefined} bind:value={n.hosts} />{/snippet}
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
          {#snippet children(id)}<input class="w-num" {id} aria-label="VLAN du besoin {i + 1}" type="number" min="1" max="4094" aria-invalid={badVlan(n)} aria-describedby={badVlan(n) ? `${uid}-need-errors` : undefined} bind:value={n.vlanId} />{/snippet}
        </Field>
      {/if}
      {#if n.kind === 'link' && cables.length}
        <Field label="Câble">
          {#snippet children(id)}
          <select class="cable" {id} aria-label="Câble du besoin {i + 1}" aria-invalid={badCable(n)} aria-describedby={badCable(n) ? `${uid}-need-errors` : undefined}
            value={cableOf(n) ?? ''} onchange={(e) => pickCable(n, e.currentTarget.value)}>
            <option value="">aucun</option>
            {#each cables as w (w.id)}<option value={w.id}>{endName(project, w.a)} – {endName(project, w.b)}</option>{/each}
          </select>
          {/snippet}
        </Field>
      {/if}
      <button type="button" class="small remove" aria-label="Retirer le besoin {i + 1}" onclick={() => removeNeed(i)}>Retirer</button>
    </div>
  {/each}
  </div>
  <div class="row">
    <button type="button" class="add" bind:this={addNeedButton} onclick={() => { needs.push({ label: '', hosts: null, kind: 'vlan', vlanId: null }); result = null; }}><span class="plus">+</span> Besoin</button>
    <button type="submit" class="primary">Calculer</button>
  </div>

  {#if result}
    <div class="errors" id="{uid}-errors">
    {#each result.errors as e}
      <p class="err" role="alert">
        {#if e.code === 'base-invalid'}
          Réseau de départ illisible (format attendu : 192.168.1.0/24).
        {:else if e.code === 'base-misaligned'}
          Le réseau de départ n'est pas une adresse de réseau.
          <button type="button" class="quiet" onclick={() => useSuggestion(e.suggestion)}>Utiliser {e.suggestion}</button>
        {:else if e.code === 'hosts-invalid'}
          Indique au moins 1 hôte pour {e.label}.
        {:else}
          Il manque {e.missing} adresses : choisis un réseau de départ plus grand.
        {/if}
      </p>
    {/each}
    </div>
    <div class="errors" id="{uid}-need-errors">
    {#each result.needErrors as m}
      <p class="err" role="alert">{m}</p>
    {/each}
    </div>
    {#if result.rows.length > 0}
      <VlsmTable rows={result.rows} />
    {/if}
    {#if result.unlinked > 0}
      <p class="warn">{result.unlinked} besoin(s) sans numéro de VLAN ne seront pas appliqués au plan.</p>
    {/if}
    {#if result.uncabled > 0}
      <p class="warn">{result.uncabled > 1 ? `${result.uncabled} liaisons n'ont pas de câble : leurs adresses ne seront pas posées.` : "Une liaison n'a pas de câble : ses adresses ne seront pas posées."}{cables.length ? '' : ' Relie d’abord deux interfaces routées, dans « Équipement relié ».'}</p>
    {/if}
  {/if}

  <div class="row">
    {#if result}<button type="button" class="primary" disabled={!canApply} onclick={apply}>Appliquer au plan</button>{/if}
    <button type="button" class="cancel" onclick={onclose}>Fermer l'assistant</button>
  </div>
</form>

<style>
  .assistant { display: grid; gap: 0.7rem; }
  h3 { margin: 0; font-size: 0.95rem; }
  .errors { display: grid; gap: inherit; }
  .errors:not(:has(p)) { display: none; }
  fieldset { border: 1px solid var(--border); border-radius: 6px; display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem 1rem; }
  .needs { display: grid; gap: 0.7rem; }
  /* Seul sur sa ligne : la place du besoin qui va arriver. */
  .add { flex-basis: 100%; }
  .need { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: end; padding-bottom: 0.5rem; border-bottom: 1px solid var(--border); }
  input[type='number'], select { width: 7rem; }
  .need .cable { width: auto; max-width: 100%; }
  .row { display: flex; gap: 0.6rem; flex-wrap: wrap; }
  .warn { margin: 0; padding: 0.5rem 0.7rem; background: var(--warn-bg); border-radius: 6px; }
  .err { margin: 0; padding: 0.5rem 0.7rem; background: var(--danger-bg); color: var(--danger); border-radius: 6px; }
</style>
