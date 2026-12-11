<script lang="ts">
  import { getContext, type Snippet } from 'svelte';
  import type { HelpKey } from '../help';
  import HelpTip from '../HelpTip.svelte';
  import { countLevels, plural, type SectionContext, type SectionKey } from '../devices';
  import { sectionMemory } from '../state.svelte';

  /**
   * Section repliable du formulaire (un fieldset principal). Ouverte par défaut si DeviceForm l'a décidé
   * (Général, première section en erreur) ; un ouvrir/fermer à la main est mémorisé pour l'équipement.
   */
  let { key, title, help, children }: { key: SectionKey; title: string; help?: HelpKey; children: Snippet } = $props();
  const ctx = getContext<SectionContext>('device-sections');

  const deviceId = $derived(ctx.device().id);
  const open = $derived(sectionMemory[deviceId]?.[key] ?? ctx.defaults.has(key));
  const counts = $derived(countLevels(ctx.alerts().get(key) ?? []));

  function ontoggle(e: Event & { currentTarget: HTMLDetailsElement }) {
    const now = e.currentTarget.open;
    if (now === open) return; // ouverture programmée (rendu initial) : rien à mémoriser
    // Pas de « ??= » : il renverrait l'objet brut et non sa version réactive.
    if (!sectionMemory[deviceId]) sectionMemory[deviceId] = {};
    sectionMemory[deviceId][key] = now;
  }
</script>

<!--
  Le bouton d'aide est hors du <summary> (pas de contrôle imbriqué) : placé après <details> dans le DOM,
  donc après le summary dans l'ordre de tabulation, mais affiché sur la ligne du summary.
-->
<div class="section-wrap" class:has-help={!!help}>
<details class="section" {open} {ontoggle}>
  <summary>
    <span class="title">{title}</span>
    {#if counts.errors}<span class="count error">{plural(counts.errors, 'erreur')}</span>
    {:else if counts.warnings}<span class="count warning">{plural(counts.warnings, 'avertissement')}</span>{/if}
  </summary>
  {@render children()}
</details>
{#if help}<span class="section-help"><HelpTip {help} label={title} /></span>{/if}
</div>

<style>
  .section-wrap { position: relative; }
  .section-help { position: absolute; top: 0.5rem; right: 0.6rem; z-index: 1; }
  .has-help summary { padding-right: 2.3rem; }
  /* Écran tactile : le bouton d'aide fait 44 px (--target-size) ; le titre lui laisse la place, un toucher dessus déplie. */
  @media (pointer: coarse) {
    .has-help summary { padding-right: calc(var(--target-size) + 0.6rem + 0.3rem); }
  }
  .section { margin: 0 0 0.6rem; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); }
  summary {
    display: flex; align-items: center; gap: 0.5rem; padding: 0.6rem 0.8rem; cursor: pointer; font-weight: 600;
    border-radius: 8px; list-style: none;
  }
  summary:hover { background: color-mix(in srgb, var(--text) 4%, transparent); }
  .section[open] > summary { border-bottom: 1px solid var(--border); border-radius: 8px 8px 0 0; margin-bottom: 0.6rem; }
  .title { flex: 1; }
  /* Flèche dessinée à droite ; elle se retourne quand la section est ouverte. */
  summary::after {
    content: ''; flex: none; width: 1rem; height: 1rem; background: var(--muted);
    mask: var(--icon-chevron) no-repeat center / contain; transition: transform 0.2s ease-out;
  }
  .section[open] > summary::after { transform: rotate(180deg); }
  summary::-webkit-details-marker { display: none; }
  .count { font-size: 0.78rem; padding: 0.05rem 0.45rem; border-radius: 999px; }
  .count.error { color: var(--danger); background: var(--danger-bg); }
  .count.warning { color: var(--warn); background: var(--warn-bg); }
  /* Le titre visible est dans le summary ; la légende du fieldset (classe visually-hidden) reste pour les lecteurs d'écran. */
  .section > :global(fieldset:first-of-type) { border: none; margin: 0; padding: 0 0.7rem 0.6rem; }
  @media (prefers-reduced-motion: reduce) { summary::after { transition: none; } }
  @media (forced-colors: active) { summary::after { forced-color-adjust: none; background: CanvasText; } }
</style>
