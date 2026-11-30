<script lang="ts">
  import { getContext, type Snippet } from 'svelte';
  import type { HelpKey } from '../help';
  import HelpTip from '../HelpTip.svelte';
  import { plural, sectionAlerts, type SectionContext, type SectionKey } from '../devices';
  import { alerts, sectionMemory } from '../state.svelte';

  /**
   * Section repliable du formulaire (un fieldset principal). Ouverte par défaut si DeviceForm l'a décidé
   * (Général, première section en erreur) ; un ouvrir/fermer à la main est mémorisé pour l'équipement.
   */
  let { key, title, help, children }: { key: SectionKey; title: string; help?: HelpKey; children: Snippet } = $props();
  const ctx = getContext<SectionContext>('device-sections');

  const open = $derived(sectionMemory[ctx.deviceId]?.[key] ?? ctx.defaults.has(key));
  const list = $derived(sectionAlerts(alerts(), ctx.deviceId, key));
  const errors = $derived(list.filter((a) => a.level === 'error').length);
  const warnings = $derived(list.length - errors);

  function ontoggle(e: Event & { currentTarget: HTMLDetailsElement }) {
    const now = e.currentTarget.open;
    if (now === open) return; // ouverture programmée (rendu initial) : rien à mémoriser
    (sectionMemory[ctx.deviceId] ??= {})[key] = now;
  }
</script>

<!-- Le bouton d'aide est hors du <summary> (pas de contrôle imbriqué) mais posé sur sa ligne. -->
<div class="section-wrap" class:has-help={!!help}>
{#if help}<span class="section-help"><HelpTip {help} label={title} /></span>{/if}
<details class="section" {open} {ontoggle}>
  <summary>
    <span class="title">{title}</span>
    {#if errors}<span class="count error">{plural(errors, 'erreur')}</span>
    {:else if warnings}<span class="count warning">{plural(warnings, 'avertissement')}</span>{/if}
  </summary>
  {@render children()}
</details>
</div>

<style>
  .section-wrap { position: relative; }
  .section-help { position: absolute; top: 0.5rem; right: 0.6rem; z-index: 1; }
  .has-help summary { padding-right: 2.3rem; }
  .section { margin: 0 0 0.6rem; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); }
  summary {
    display: flex; align-items: center; gap: 0.5rem; padding: 0.45rem 0.7rem; cursor: pointer; font-weight: 600;
    border-radius: 8px; list-style: none;
  }
  summary::before { content: '▸'; display: inline-block; transition: transform 0.12s; color: var(--muted); }
  .section[open] > summary::before { transform: rotate(90deg); }
  summary::-webkit-details-marker { display: none; }
  .count { margin-left: auto; font-size: 0.78rem; padding: 0.05rem 0.45rem; border-radius: 999px; }
  .count.error { color: var(--danger); background: var(--danger-bg); }
  .count.warning { color: var(--warn); background: var(--warn-bg); }
  /* Le fieldset garde sa légende pour les lecteurs d'écran ; le titre visible est dans le summary. */
  .section > :global(fieldset:first-of-type) { border: none; margin: 0; padding: 0 0.7rem 0.6rem; }
  .section > :global(fieldset:first-of-type > legend) {
    position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap;
  }
  @media (prefers-reduced-motion: reduce) { summary::before { transition: none; } }
</style>
