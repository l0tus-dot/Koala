<script lang="ts">
  import { flushSync, onMount, tick, untrack } from 'svelte';
  import { newId } from '../../model/factories';
  import type { NetTest, Project } from '../../model/types';
  import { MAX_NET_TESTS } from '../../persistence/file';
  import { flowOf, suggestions } from '../../simulation/plan';
  import Decor from '../Decor.svelte';
  import { plural } from '../devices';
  import { act, offerUndo } from '../history.svelte';
  import { copiedState } from '../motion/copied.svelte';
  import CopyLabel from '../motion/CopyLabel.svelte';
  import type { Gone } from '../schema/analysis';
  import { clearAnalysis } from '../schema/schema.svelte';
  import { openTrace } from '../schema/tracing.svelte';
  import { formFocus, projectSnapshot, showSchema } from '../state.svelte';
  import { CALCULATED, EXPECT, MARKS, REMINDERS, REPORT_HEAD, endLabel, lineOf, outages, reportCells, reportText, sameNetwork, serviceLabel, summary, tracer } from './results';
  import TestForm from './TestForm.svelte';

  /** Onglet « Tests » : ce que l'étudiant attend de son réseau, comparé à ce que Koala prévoit. */
  let { project }: { project: Project } = $props();
  let root = $state<HTMLElement>();
  let title = $state<HTMLElement>();
  onMount(() => {
    if (!formFocus.pending) return;
    formFocus.pending = false;
    title?.focus();
  });

  /** Copie partagée du projet, gardée tant que le réseau est le même : nom ou tests changés, aucun trajet n'est recalculé. */
  let kept: Project | null = null;
  const net = $derived.by((): Project => {
    const p = projectSnapshot() ?? project;
    if (!kept || !sameNetwork(kept, p)) kept = p;
    return kept;
  });
  const tests = $derived((projectSnapshot() ?? project).tests ?? []);

  /** Panne supposée, jamais enregistrée ; oubliée si son câble ou son équipement disparaît. */
  let picked = $state('');
  const cuts = $derived(outages(net));
  const outage = $derived([...cuts.wires, ...cuts.devices].find((x) => x.value === picked));
  const outageValue = $derived(outage?.value ?? '');
  const outageText = $derived(outage?.label ?? '');
  const before = $derived(tracer(net));
  const gone = $derived.by((): Gone | null => {
    const id = outageValue.slice(2);
    return !outageValue ? null : outageValue[0] === 'w' ? { wire: id } : { device: id };
  });
  const now = $derived(gone ? tracer(net, gone, before) : before);
  const lines = $derived(tests.map((t, i) => lineOf(net, t, i, now, before)));
  const changes = $derived(lines.filter((l) => l.changed).length);
  const effectText = $derived(!changes ? 'aucun ne change' : changes === 1 ? '1 change' : `${changes} changent`);

  const full = $derived(tests.length >= MAX_NET_TESTS);
  const asked = $derived(full ? [] : suggestions(projectSnapshot() ?? project));
  /** Même question, même ligne à l'écran, bien que son identifiant change à chaque calcul. */
  const keyOf = (t: NetTest) => JSON.stringify([t.from, t.to, t.protocol, t.port]);
  let proposing = $state(untrack(() => !tests.length));

  /** Test en cours de saisie : son identifiant, 'new', ou rien. */
  let editing = $state<string | null>(null);
  const write = (label: string, list: NetTest[]) => act(label, () => {
    if (list.length) project.tests = list;
    else delete project.tests;
  });
  const focus = async (selector: string, at = 0) => {
    await tick();
    const all = root?.querySelectorAll<HTMLElement>(selector);
    (all?.[Math.min(at, all.length - 1)] ?? title)?.focus();
  };
  const plain = () => $state.snapshot(project.tests ?? []) as NetTest[];

  function answer(t: NetTest, expect: 'pass' | 'block', at: number) {
    write('Ajout d’un test', [...plain(), { ...t, expect }]);
    // Plus de place : une saisie restée ouverte ne pourrait plus être ajoutée.
    if (editing === 'new' && plain().length >= MAX_NET_TESTS) editing = null;
    void focus('.asked li button:first-of-type', at);
  }
  function save(set: Omit<NetTest, 'id'>) {
    const id = editing;
    // Un projet de plus de MAX_NET_TESTS tests ne se rouvrirait pas.
    if (id === 'new') plain().length < MAX_NET_TESTS && write('Ajout d’un test', [...plain(), { id: newId(), ...set }]);
    else write('Modification d’un test', plain().map((t) => (t.id === id ? { id: t.id, ...set } : t)));
    close();
  }
  function close() {
    const at = tests.findIndex((t) => t.id === editing);
    editing = null;
    void (at < 0 ? focus('.new') : focus('.edit', at));
  }
  function remove(id: string, i: number) {
    if (!write('Suppression d’un test', plain().filter((t) => t.id !== id))) return;
    if (editing === id) editing = null;
    offerUndo(`Test ${i + 1} supprimé`);
    void focus('td .remove', i);
  }

  const today = () => new Date().toLocaleDateString('fr-FR', { dateStyle: 'long' });
  const copied = copiedState();
  let failed = $state(false);
  async function copy() {
    failed = false;
    try {
      await navigator.clipboard.writeText(reportText(project.name, today(), outageText, lines, net));
      copied.show('report');
    } catch {
      failed = true;
    }
  }
  $effect(() => copied.clear);
  /** Le rapport n'est dans la page que pendant l'impression, par le bouton comme par Ctrl + P. */
  let printing = $state(false);
</script>

<svelte:window onbeforeprint={() => flushSync(() => (printing = lines.length > 0))} onafterprint={() => (printing = false)} />

{#snippet editor(test: NetTest | null)}<TestForm project={net} {test} onsave={save} oncancel={close} />{/snippet}

<div class="net-tests" bind:this={root}>
  <div class="head">
    <h2 tabindex="-1" bind:this={title}>Tests<Decor zone="title" /></h2>
    {#if lines.length}
      <button type="button" class="small" onclick={copy}><CopyLabel done={!!copied.key} /> le rapport</button>
      <button type="button" class="small" onclick={() => window.print()}>Imprimer le rapport</button>
    {/if}
  </div>
  <p class="msg" class:failed role="status">{copied.key ? 'Rapport copié.' : failed ? 'Copie impossible : imprime le rapport à la place.' : ''}</p>

  {#if !lines.length && !net.hosts?.length}
    <p>Pour tester ton réseau, pose d’abord un poste ou un serveur dans le schéma.</p>
    <button type="button" class="small go" onclick={showSchema}>Ouvrir le schéma</button>
  {:else}
    {#if lines.length}
      <p class="summary"><strong role="status">{summary(lines)}{outage ? `, ${effectText} avec cette panne` : ''}</strong>
        <span class="hint">{CALCULATED}</span></p>
      <div class="outage"><label for="net-outage">Et si…</label>
        <select id="net-outage" value={outageValue} onchange={(e) => (picked = e.currentTarget.value)}>
          <option value="">aucune panne</option>
          {#if cuts.wires.length}<optgroup label="Câbles">{#each cuts.wires as x (x.value)}<option value={x.value}>{x.label}</option>{/each}</optgroup>{/if}
          {#if cuts.devices.length}<optgroup label="Équipements">{#each cuts.devices as x (x.value)}<option value={x.value}>{x.label}</option>{/each}</optgroup>{/if}
        </select>
      </div>
      <!-- Zone de défilement atteignable au clavier (flèches) et nommée : le tableau peut être plus large que le volet. -->
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <div class="scroll" tabindex="0" role="region" aria-label="Tests">
        <table>
          <caption class="visually-hidden">Plan de tests</caption>
          <thead><tr>{#each REPORT_HEAD.slice(0, 6) as name (name)}<th scope="col">{name}</th>{/each}<th scope="col"><span class="visually-hidden">Actions</span></th></tr></thead>
          <tbody>
            {#each lines as l, i (l.test.id)}
              {@const flow = flowOf(net, l.test)}
              <tr>
                <th scope="row">{l.n}</th><td>{l.from}</td><td>{l.to}</td><td>{l.service}</td><td>{EXPECT[l.test.expect]}</td>
                <td class="verdict"><span class="mark {l.state}"><span aria-hidden="true">{MARKS[l.state].sign}</span> {MARKS[l.state].word}</span>{#if l.detail}<span class="detail">, {l.detail}</span>{/if}{#if l.changed}{' '}<span class="changed">change</span>{/if}</td>
                <td class="tools">
                  {#if flow}<button type="button" class="small go" onclick={() => { clearAnalysis(); openTrace(flow, gone && { gone, label: outageText }); }}>Voir le trajet{' '}<span class="visually-hidden">du test {l.n}</span></button>{/if}
                  <button type="button" class="quiet edit" onclick={() => (editing = l.test.id)}>Modifier{' '}<span class="visually-hidden">le test {l.n}</span></button>
                  <button type="button" class="icon-btn remove" aria-label="Supprimer le test {l.n}" title="Supprimer le test {l.n}" onclick={() => remove(l.test.id, i)}><span aria-hidden="true">✕</span></button>
                </td>
              </tr>
              {#if editing === l.test.id}<tr><td colspan="7">{@render editor(l.test)}</td></tr>{/if}
            {/each}
          </tbody>
        </table>
      </div>
    {/if}

    {#if editing === 'new'}{@render editor(null)}
    {:else}
      {#if !lines.length}<p>Dis ce que ton réseau doit laisser passer et ce qu’il doit bloquer : Koala compare avec ta configuration.</p>{/if}
      <div class="actions"><button type="button" class="add new" disabled={full} aria-describedby={full ? 'net-full' : undefined} onclick={() => (editing = 'new')}><span class="plus" aria-hidden="true">+</span>Test</button>
        {#if full}<span class="hint" id="net-full">Un projet compte {MAX_NET_TESTS} tests au plus : supprimes-en un pour en ajouter.</span>{/if}</div>
    {/if}

    {#if asked.length}
      <details class="asked" bind:open={proposing}>
        <summary>Koala propose {plural(asked.length, 'test')}</summary>
        <ul>
          {#each asked as t, i (keyOf(t))}
            {@const question = `${endLabel(net, t.from)} vers ${endLabel(net, t.to)}, ${serviceLabel(t)}`}
            <li><span class="question">{question}</span>
              <button type="button" class="quiet" onclick={() => answer(t, 'pass', i)}>Doit passer<span class="visually-hidden"> : {question}</span></button>
              <button type="button" class="quiet" onclick={() => answer(t, 'block', i)}>Doit être bloqué<span class="visually-hidden"> : {question}</span></button></li>
          {/each}
        </ul>
      </details>
    {/if}
  {/if}

  {#if printing}
    <section class="net-report">
      <h1>Plan de tests : {project.name}</h1>
      <p>{today()}{outageText && `. Panne supposée : ${outageText}`}. {summary(lines)}. {CALCULATED}</p>
      <table>
        <thead><tr>{#each REPORT_HEAD as name (name)}<th scope="col">{name}</th>{/each}</tr></thead>
        <tbody>{#each lines as l (l.test.id)}<tr>{#each reportCells(net, l) as cell, i (i)}<td>{cell}</td>{/each}</tr>{/each}</tbody>
      </table>
      <h2>À vérifier avant de conclure</h2>
      <ul>{#each REMINDERS as r (r)}<li>{r}</li>{/each}</ul>
    </section>
  {/if}
</div>

<style>
  .net-tests { max-width: 76rem; }
  .head { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 0.75rem; }
  .head h2 { margin-right: auto; font-size: 1.25rem; }
  .msg { margin: 0.2rem 0 0; font-size: 0.85rem; }
  .msg:empty { margin: 0; }
  .failed { color: var(--danger); }
  .summary { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.1rem 0.75rem; margin: 0.75rem 0 0.4rem; }
  .outage { display: flex; align-items: center; gap: 0.5rem; }
  .outage select { max-width: 24rem; }
  .scroll { overflow-x: auto; margin: 0.5rem 0 0.75rem; }
  table { width: 100%; border-collapse: collapse; }
  th, td { padding: 0.35rem 0.9rem 0.35rem 0.4rem; border-bottom: 1px solid var(--border); text-align: left; overflow-wrap: break-word; }
  thead th { white-space: nowrap; font-size: 0.85rem; font-weight: 600; color: var(--muted); }
  tbody th { font-weight: 400; color: var(--muted); font-variant-numeric: tabular-nums; }
  /* Noms : assez larges pour ne pas être coupés au premier tiret ; un nom interminable passe à la ligne. */
  tbody td:is(:nth-child(2), :nth-child(3)) { min-width: 8.5rem; max-width: 16rem; }
  tbody td:nth-child(5) { white-space: nowrap; }
  .verdict { min-width: 14rem; }
  .mark { font-weight: 600; white-space: nowrap; }
  .ok { color: var(--ok); }
  .ko, .fault { color: var(--danger); }
  .detail { color: var(--muted); }
  /* Un mot encadré : la panne choisie a changé ce résultat. */
  .changed { padding: 0 0.4rem; border: 1px solid var(--field-border); border-radius: 4px; font-size: 0.85rem; }
  .tools { width: 1%; padding-right: 0; white-space: nowrap; text-align: right; }
  .actions { align-items: center; }
  .actions .add { flex: none; }
  .asked { margin-top: 1rem; }
  summary { font-weight: 600; cursor: pointer; }
  .asked ul { margin: 0.4rem 0 0; padding: 0; list-style: none; max-width: 40rem; }
  li { display: flex; flex-wrap: wrap; align-items: center; gap: 0.2rem 0.75rem; }
  .asked li { padding: 0.3rem 0; border-bottom: 1px solid var(--border); }
  .question { flex: 1 1 16rem; overflow-wrap: anywhere; }

  .net-report { display: none; }
  /* Feuille du rapport : couchée, pour ses huit colonnes ; elle ne touche pas aux autres impressions de Koala. */
  @page rapport { size: A4 landscape; margin: 12mm; }
  @media print {
    :global(body:has(.net-report) :not(:has(.net-report), .net-report, .net-report *)) { display: none !important; }
    :global(:root:has(.net-report)) { color-scheme: light !important; }
    :global(:root:has(.net-report), :has(.net-report)) { display: block !important; position: static !important; height: auto !important; max-width: none !important; margin: 0 !important; padding: 0 !important; overflow: visible !important; background: none !important; }
    .net-report { page: rapport; display: block; color: #000; font-size: 10pt; }
    .net-report h1 { font-size: 15pt; }
    .net-report h2 { margin: 12pt 0 4pt; font-size: 11pt; }
    .net-report :is(th, td) { padding: 4pt 6pt; border: 1px solid #888; color: #000; }
    .net-report td:is(:nth-child(2), :nth-child(3)) { min-width: 0; }
    .net-report td:nth-child(5) { white-space: normal; }
    .net-report :is(th, td):last-child { width: 18%; }
    .net-report tr { break-inside: avoid; }
    .net-report li { display: list-item; }
  }
</style>
