<script lang="ts">
  import { motif, type DecorSet, type DecorZone } from './decor';
  import { settings } from './settings.svelte';

  /**
   * Décoration d'une zone : derrière le contenu, jamais cliquable, ignorée des lecteurs d'écran.
   * area : case de la grille parente, ses quatre bords (sans fin, un élément absolu irait jusqu'au bord de la grille). set : choix montré dans une vignette, au lieu de celui des Paramètres.
   * host et after : le dessin ne s'affiche que s'il tient entre le bas de after et celui de host.
   */
  let { zone, set, area, host, after }:
    { zone: DecorZone; set?: DecorSet; area?: string; host?: HTMLElement; after?: Element } = $props();

  const drawing = $derived(motif(set ?? (settings.decor as DecorSet), zone));
  /** Place libre et largeur de la zone, en pixels ; null : rien à mesurer. */
  let room = $state<{ free: number; width: number } | null>(null);
  $effect(() => {
    if (!host || !after) return;
    const measure = () => {
      const box = host.getBoundingClientRect();
      room = { free: box.bottom - after.getBoundingClientRect().bottom, width: box.width };
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    observer.observe(after);
    return () => observer.disconnect();
  });
  const fits = $derived(!room || !drawing || room.free >= (room.width * drawing.share * drawing.h) / drawing.w + 12);
</script>

{#if drawing && fits}
  <span class="decor" class:real={set === undefined} data-zone={zone} aria-hidden="true" style:grid-area={area}>
    <svg class:fade={drawing.fade} viewBox="0 0 {drawing.w} {drawing.h}" style:--share="{drawing.share * 100}%" focusable="false">
      {#each drawing.groups as g, i (i)}
        <g class={g.c}>{#each g.paths as p, j (j)}<path class={p.c} d={p.d} style:--w={p.w} />{/each}</g>
      {/each}
    </svg>
  </span>
{/if}

<style>
  /* --px : agrandit traits et ombres dans les vignettes des Paramètres, où le dessin est réduit. */
  .decor { position: absolute; inset: 0; overflow: hidden; pointer-events: none; --g: var(--bg); --k: var(--accent); }
  .decor, .decor * { user-select: none; }
  svg { position: absolute; right: 0; bottom: 0; width: calc(var(--share) * var(--zoom, 1)); height: auto; }
  [data-zone='page'] svg { max-width: 45rem; }
  [data-zone='hero'] { z-index: -1; }
  .fade { mask-image: linear-gradient(315deg, #000 30%, transparent 80%); }

  /* Gravé : la couleur du fond ; seuls une ombre et un reflet le dessinent. */
  .decor { --line: color-mix(in oklab, var(--g) 91%, #000); --shade: rgb(20 45 38 / 0.2); --glint: rgb(255 255 255 / 0.95); --cast: rgb(0 0 0 / 0.2); }
  :global(:root[data-theme='dark']) .decor { --line: color-mix(in oklab, var(--g) 89%, #fff); --shade: rgb(0 0 0 / 0.6); --glint: rgb(255 255 255 / 0.22); --cast: rgb(0 0 0 / 0.35); }
  .decor:is([data-zone='rail'], [data-zone='hero']) { --g: var(--rail); --line: color-mix(in oklab, var(--g) 90%, #000); --shade: rgb(0 0 0 / 0.26); --glint: rgb(255 255 255 / 0.2); }
  path { stroke-width: calc(var(--w) * var(--px, 1) * 1px); stroke-linecap: round; }
  .ground { fill: var(--g); }
  .line { fill: none; stroke: var(--line); }
  .raised {
    filter: drop-shadow(calc(1.2px * var(--px, 1)) calc(1.6px * var(--px, 1)) calc(1.4px * var(--px, 1)) var(--shade))
      drop-shadow(calc(-1.2px * var(--px, 1)) calc(-1.4px * var(--px, 1)) calc(1px * var(--px, 1)) var(--glint));
  }
  .glint { filter: drop-shadow(0 1.2px 0.5px var(--glint)); }
  :global(:root[data-theme='dark']) .glint { filter: drop-shadow(0 1.2px 0.5px var(--shade)); }

  /* Découpé : des épaisseurs superposées, chacune porte son ombre sur la précédente. */
  .layer { filter: drop-shadow(0 -2px 4px var(--cast)); }
  .star { fill: color-mix(in oklab, var(--rail) 78%, #fff); }
  .far0 { fill: color-mix(in oklab, var(--rail) 90%, #04120d); }
  .far1 { fill: color-mix(in oklab, var(--rail) 81%, #04120d); }
  .far2 { fill: color-mix(in oklab, var(--rail) 70%, #04120d); }
  .plant0 { --p: color-mix(in oklab, var(--rail) 88%, #fff); }
  .plant1 { --p: color-mix(in oklab, var(--rail) 91%, #000); }
  .plant2 { --p: color-mix(in oklab, var(--rail) 78%, #000); }
  [class*='plant'] { fill: var(--p); }
  .stem { fill: none; stroke: var(--p); }

  /* À côté d'un titre : hors du flux, rien ne bouge. */
  [data-zone='title'] { inset: auto; display: inline-block; width: 6.5em; max-width: 8rem; height: 1.2em; margin: 0.1em 0 0 0.7em; }
  [data-zone='title'] svg { right: auto; left: 0; bottom: 50%; translate: 0 50%; }
  [data-zone='title'] .fade { mask-image: linear-gradient(90deg, #000 30%, transparent); }
  .thread { fill: none; stroke: color-mix(in oklab, var(--bg) 50%, var(--accent)); }
  .bud { fill: color-mix(in oklab, var(--bg) 60%, var(--accent)); }

  /* Écran étroit (les zones s'empilent), impression, contraste renforcé ou couleurs forcées : seul le contenu compte. Les vignettes restent. */
  @media (max-width: 56.25rem) { .real { display: none; } }
  @media print { .real { display: none; } }
  @media (forced-colors: active) { .real { display: none; } }
  :global(:root[data-contrast='high']) .real { display: none; }
  /* Le panneau de l'accueil est trop étroit : le dessin passerait derrière « Hors ligne ». */
  @media (max-width: 75rem) { .real[data-zone='hero'] { display: none; } }
</style>
