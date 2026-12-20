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

{#snippet count(n: number, word: string)}<Ticker value={n} />{plural(n, word).replace(/^\d+/, '')}{/snippet}

<section class="alert-summary {level}" aria-label="Alertes">
  <span class="dot" aria-hidden="true"></span>
  <!-- Une seule zone d'annonce, toujours présente : seul son texte change. -->
  <!-- Des erreurs d'abord : le nombre d'avertissements attend dans la liste (et reste lu). -->
  <p role="status" title={summary}>{#if errors && warnings}{@render count(errors, 'erreur')}<span class="visually-hidden">{`, ${plural(warnings, 'avertissement')}`}</span>{:else if errors || warnings}{@render count(errors || warnings, errors ? 'erreur' : 'avertissement')}{:else}{summary}{/if}</p>
  {#if list.length > 0}
    <MarkerButton id="alert-toggle" aria-expanded={alertPanel.open}
      aria-controls={alertPanel.open ? 'alert-list' : undefined} onclick={() => (alertPanel.open = !alertPanel.open)}>
      <span class="words">{alertPanel.open ? 'Masquer les alertes' : 'Afficher les alertes'}</span>
    </MarkerButton>
  {/if}
</section>

<style>
  .alert-summary { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; min-width: 0; }
  p { margin: 0; font-size: 0.9rem; font-weight: 600; }
  .dot { width: 0.6rem; height: 0.6rem; border-radius: 50%; flex: none; background: var(--ok); }
  .alert-summary > :global(.marker) { font-size: 0.9rem; font-weight: 600; }
  /* La place du plus long des deux libellés : rien ne bouge autour quand il change. */
  .words { display: inline-block; vertical-align: top; text-decoration: underline 2px var(--marker-2); text-underline-offset: 5px; }
  .words::after { content: 'Afficher les alertes\A Masquer les alertes'; white-space: pre; display: block; height: 0; overflow: hidden; visibility: hidden; }
  .ok p { color: var(--ok); }
  .warning .dot { background: var(--warn); }
  .warning p { color: var(--warn); }
  .error .dot { background: var(--danger); }
  .error p { color: var(--danger); }
</style>
