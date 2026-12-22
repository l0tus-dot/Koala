<script lang="ts">
  import { countLevels, plural } from './devices';
  import Ticker from './motion/Ticker.svelte';
  import MarkerButton from './MarkerButton.svelte';
  import { alertPanel, alerts } from './state.svelte';

  /** Résumé des alertes, dans la barre du projet ; la liste détaillée (AlertList) s'ouvre sous la barre. */
  const list = $derived(alerts());
  const counts = $derived(countLevels(list));
  const errors = $derived(counts.errors);
  const warnings = $derived(counts.warnings);

  /** Seuls les comptes non nuls : « 1 erreur », « 2 avertissements », « 1 erreur, 2 avertissements ». */
  const summary = $derived(
    [errors ? plural(errors, 'erreur') : '', warnings ? plural(warnings, 'avertissement') : ''].filter(Boolean).join(', ')
      || 'Aucune alerte',
  );
  const level = $derived(errors > 0 ? 'error' : warnings > 0 ? 'warning' : 'ok');

  // Plus aucune alerte : la liste se referme d'elle-même.
  $effect(() => {
    if (list.length === 0) alertPanel.open = false;
  });
</script>

{#snippet count(n: number, word: string)}<Ticker value={n} /><span class="unit">{plural(n, word).replace(/^\d+/, '')}</span>{/snippet}

<section class="alert-summary {level}" aria-label="Alertes">
  <svg class="sign" viewBox="0 0 14 14" width="15" height="15" aria-hidden="true" focusable="false"><path d={level === 'ok' ? 'M2 7.5l3.2 3.2L12 3.5' : 'M7 1.5l6 10.5H1zM7 5.5v3M7 10.2v.1'} /></svg>
  <!-- Une seule zone d'annonce, toujours présente : seul son texte change. -->
  <!-- Des erreurs d'abord : le nombre d'avertissements attend dans la liste (et reste lu). -->
  <p role="status" title={summary}>{#if errors && warnings}{@render count(errors, 'erreur')}<span class="visually-hidden">{`, ${plural(warnings, 'avertissement')}`}</span>{:else if errors || warnings}{@render count(errors || warnings, errors ? 'erreur' : 'avertissement')}{:else}<span class="unit">{summary}</span>{/if}</p>
  {#if list.length > 0}
    <MarkerButton id="alert-toggle" aria-expanded={alertPanel.open}
      aria-controls={alertPanel.open ? 'alert-list' : undefined} onclick={() => (alertPanel.open = !alertPanel.open)}>
      <span class="words">{alertPanel.open ? 'Masquer les alertes' : 'Afficher les alertes'}</span><span class="arrow" aria-hidden="true"></span>
    </MarkerButton>
  {/if}
</section>

<style>
  .alert-summary { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; min-width: 0; }
  p { margin: 0; font-size: 0.9rem; font-weight: 600; }
  /* Une forme par état, pas seulement une couleur : les mots se masquent sur écran étroit. */
  .sign { flex: none; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  .alert-summary > :global(.marker) { font-size: 0.9rem; font-weight: 600; }
  /* La place du plus long des deux libellés : rien ne bouge autour quand il change. */
  .words { display: inline-block; vertical-align: top; text-decoration: underline 2px var(--marker-2); text-underline-offset: 5px; }
  .words::after { content: 'Afficher les alertes\A Masquer les alertes'; white-space: pre; display: block; height: 0; overflow: hidden; visibility: hidden; }
  .ok :is(p, .sign) { color: var(--ok); }
  .warning :is(p, .sign) { color: var(--warn); }
  .error :is(p, .sign) { color: var(--danger); }
  /* Écran étroit : une pointe à la place des mots, puis le nombre seul. Tout reste lu. */
  .arrow { display: none; width: 0.9rem; height: 0.9rem; vertical-align: middle; background: currentColor; mask: var(--icon-chevron) center / contain no-repeat; }
  :global([aria-expanded='true']) > :global(.word) > .arrow { rotate: 180deg; }
  @media (max-width: 56.25rem) {
    .alert-summary { gap: 0.35rem; }
    .arrow { display: inline-block; }
    .words { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  }
  @media (max-width: 37.5rem) {
    .unit { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  }
</style>
