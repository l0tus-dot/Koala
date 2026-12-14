<script lang="ts">
  import { tick } from 'svelte';
  import type { Device, Project } from '../model/types';
  import type { Alert } from '../validation/types';
  import { countLevels, plural, SECTION_TITLES, sectionFilled, type SectionKey } from './devices';
  import StateMark from './StateMark.svelte';

  /**
   * Catégories de réglages d'un équipement : onglets à icône (flèches, Début, Fin) qui disent si chacune est
   * configurée, vide ou en erreur. last : dernière catégorie ouverte (arrêt de
   * tabulation) ; current : null quand ce sont les réglages d'un port qui sont affichés.
   */
  let { device, project, sections, last, current, alerts, onpick }: {
    device: Device; project: Project; sections: SectionKey[]; last: SectionKey; current: SectionKey | null;
    alerts: Map<SectionKey, Alert[]>; onpick: (key: SectionKey) => void;
  } = $props();

  /** Dessins de 20 × 20, au trait, comme les autres icônes de l'application. */
  const ICONS: Record<SectionKey, string> = {
    general: 'M3 5h14M3 10h14M3 15h14M7 3v4M13 8v4M6 13v4',
    passwords: 'M7 13.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7zM10.5 10H17v3M14 10v2.5',
    ssh: 'M2.5 4h15v12h-15zM5.5 8l2.5 2-2.5 2M10 12.5h4',
    vlans: 'M10 3l7 3.5-7 3.5-7-3.5zM3 10l7 3.5 7-3.5M3 13.5L10 17l7-3.5',
    access: 'M3.5 4h13v9H14v3H6v-3H3.5zM7 4v3.5M10 4v3.5M13 4v3.5',
    trunks: 'M2.5 10h15M5.5 7l-3 3 3 3M14.5 7l3 3-3 3M8 5.5h4M8 14.5h4',
    mgmt: 'M3 4h14v9H3zM7 16.5h6M10 13v3.5M7 8.5h6',
    park: 'M6 5a7 7 0 1 0 8 0M10 2.5V10',
    interfaces: 'M2.5 6h15v8h-15zM6 9v2M9 9v2M12 9v2M15 9v2',
    roas: 'M10 17v-5M10 12L4.5 7M10 12V6.5M10 12l5.5-5M3 4.5h2.5M8.8 4h2.5M14.5 4.5H17',
    routing: 'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM6 10h8M11.5 7.5L14 10l-2.5 2.5M8.5 7.5L6 10l2.5 2.5',
    routes: 'M4 17V9a3 3 0 0 1 3-3h9M13 3l3 3-3 3M9 13h1',
    rip: 'M16 8A6.5 6.5 0 0 0 4.5 6.5L3 8M3 4v4h4M4 12a6.5 6.5 0 0 0 11.5 1.5L17 12M17 16v-4h-4',
    dhcp: 'M7 3h6v4H7zM10 7v3M4.5 13v-3h11v3M3 13h3v3.5H3zM14 13h3v3.5h-3zM10 10v3M8.5 13h3v3.5h-3z',
    acl: 'M10 2.5l6.5 2.5v4.5c0 4-2.7 6.7-6.5 8-3.8-1.3-6.5-4-6.5-8V5zM7 10l2 2 4-4',
    nat: 'M3 7h12M12 4l3 3-3 3M17 13H5M8 10l-3 3 3 3',
  };

  const items = $derived(sections.map((key) => {
    const { errors, warnings } = countLevels(alerts.get(key) ?? []);
    const state: 'error' | 'warning' | 'set' | 'empty' = errors ? 'error' : warnings ? 'warning' : sectionFilled(device, project, key) ? 'set' : 'empty';
    const said = errors ? plural(errors, 'erreur') : warnings ? plural(warnings, 'avertissement') : state === 'set' ? 'configuré' : 'vide';
    return { key, state, said, count: errors || warnings };
  }));

  let list = $state<HTMLElement>();
  async function onkeydown(e: KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const i = sections.indexOf(last);
    const n = sections.length;
    const to = { ArrowDown: (i + 1) % n, ArrowRight: (i + 1) % n, ArrowUp: (i - 1 + n) % n, ArrowLeft: (i - 1 + n) % n, Home: 0, End: n - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    onpick(sections[to]);
    await tick();
    list?.querySelector<HTMLElement>(`[data-cat="${sections[to]}"]`)?.focus();
  }

</script>

<div class="nav">
  <div class="tabs" role="tablist" aria-label="Catégories de réglages" aria-orientation="vertical" tabindex="-1" bind:this={list} {onkeydown}>
    {#each items as t (t.key)}
      <button type="button" role="tab" id="tab-{t.key}" data-cat={t.key} class={t.state} tabindex={t.key === last ? 0 : -1}
        aria-selected={t.key === current} aria-controls={t.key === current ? 'section-panel' : undefined} onclick={() => onpick(t.key)}>
        <svg class="icon" viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false"><path d={ICONS[t.key]} /></svg>
        <span class="name">{SECTION_TITLES[t.key]}</span>
        <StateMark state={t.state} count={t.count} said={t.said} />
      </button>
    {/each}
  </div>
</div>

<style>
  svg { flex: none; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
  /* Formulaire étroit : tuiles sur plusieurs colonnes ; large : barre verticale à gauche du panneau. */
  .tabs { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(9.5rem, 100%), 1fr)); gap: 0.2rem; }
  .tabs button {
    display: flex; align-items: center; gap: 0.55rem; padding: 0.3rem 0.55rem; text-align: left; font-size: 0.9rem; line-height: 1.2;
    border-color: transparent; background: transparent; min-height: max(2.1rem, var(--target-size)); transition: none;
  }
  .tabs button:hover { background: color-mix(in srgb, var(--accent) 10%, transparent); }
  .icon { color: var(--accent); }
  .name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  /* Ouverte : plaque pleine et gras, pas seulement une teinte. */
  .tabs button[aria-selected='true'] { background: var(--accent); color: var(--accent-text); font-weight: 600; --mark-ok: currentColor; --mark-warn: currentColor; --mark-error: currentColor; }
  .tabs button[aria-selected='true'] .icon { color: inherit; }
  @container device-form (width < 36rem) { .tabs button { gap: 0.4rem; padding-inline: 0.5rem; font-size: 0.85rem; } }
  @container device-form (width >= 36rem) { .tabs { grid-template-columns: 1fr; } }
  @media (forced-colors: active) {
    .tabs button[aria-selected='true'] { outline: 2px solid Highlight; outline-offset: -2px; }
  }
</style>
