<script lang="ts">
  import { countLevels, plural } from './devices';
  import { alertPanel, alerts } from './state.svelte';

  /** Résumé des alertes, dans la barre du projet ; la liste détaillée (AlertList) s'ouvre sous la barre. */
  const list = $derived(alerts());
  const counts = $derived(countLevels(list));
  const errors = $derived(counts.errors);
  const warnings = $derived(counts.warnings);

  /** Seuls les comptes non nuls : « 1 erreur », « 2 avertissements », « 1 erreur, 2 avertissements ». */
  const summary = $derived(
    [errors ? plural(errors, 'erreur') : '', warnings ? plural(warnings, 'avertissement') : ''].filter(Boolean).join(', ')
      || 'Aucune alerte.',
  );
  const level = $derived(errors > 0 ? 'error' : warnings > 0 ? 'warning' : 'ok');

  // Plus aucune alerte : la liste se referme d'elle-même.
  $effect(() => {
    if (list.length === 0) alertPanel.open = false;
  });
</script>

<section class="alert-summary {level}" aria-label="Alertes">
  <span class="dot" aria-hidden="true"></span>
  <!-- Une seule zone d'annonce, toujours présente : seul son texte change. -->
  <p role="status">{summary}</p>
  {#if list.length > 0}
    <button type="button" id="alert-toggle" class="toggle" aria-expanded={alertPanel.open}
      aria-controls={alertPanel.open ? 'alert-list' : undefined} onclick={() => (alertPanel.open = !alertPanel.open)}>
      {alertPanel.open ? 'Masquer les alertes' : 'Afficher les alertes'}
    </button>
  {/if}
</section>

<style>
  .alert-summary { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; min-width: 0; }
  p { margin: 0; font-size: 0.9rem; font-weight: 600; }
  .dot { width: 0.6rem; height: 0.6rem; border-radius: 50%; flex: none; background: var(--ok); }
  .ok p { color: var(--ok); }
  .warning .dot { background: var(--warn); }
  .warning p { color: var(--warn); }
  .error .dot { background: var(--danger); }
  .error p { color: var(--danger); }
  .toggle { padding: 0.25rem 0.6rem; font-size: 0.85rem; }
</style>
