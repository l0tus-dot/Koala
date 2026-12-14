<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLButtonAttributes } from 'svelte/elements';

  /**
   * Bouton de la barre du projet : un mot, sans boîte. Au survol, au focus ou ouvert (aria-expanded), un trait de
   * surligneur passe dessus. main : action en attente, déjà surlignée ; le survol repasse une seconde couche.
   */
  let { main = false, element = $bindable(), children, ...rest }:
    HTMLButtonAttributes & { main?: boolean; element?: HTMLButtonElement; children: Snippet } = $props();
</script>

<button type="button" bind:this={element} class="marker" class:main {...rest}>
  <svg viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <path d="M3 18C22 12 60 13 97 10M4 22C35 18 66 19 95 17" />
    <path class="second" d="M4 13C30 10 70 15 96 13M3 20C40 22 64 16 97 20" />
  </svg>
  <span class="word">{@render children()}</span>
</button>

<style>
  .marker {
    position: relative; min-block-size: 44px; padding: 0.3rem 0.7rem; border: 0; background: none;
    font-size: 1.05rem; font-weight: 700; letter-spacing: -0.005em; white-space: nowrap;
  }
  .word { position: relative; }
  svg { position: absolute; inset: 8px 3px; width: calc(100% - 6px); height: calc(100% - 16px); overflow: visible; }
  /* Le trait se découvre de gauche à droite, comme la main qui surligne. Marges négatives : ses bouts arrondis dépassent. */
  path {
    fill: none; stroke: var(--marker); stroke-width: 12; stroke-linecap: round; vector-effect: non-scaling-stroke;
    clip-path: inset(-12px 110% -12px -12px); transition: clip-path 0.26s cubic-bezier(0.3, 0.7, 0.3, 1);
  }
  .second { stroke: var(--marker-2); }
  .main path:not(.second), .marker:is(:hover, :focus-visible, :active, [aria-expanded='true']) path:not(.second),
  .main:is(:hover, :focus-visible) .second, .marker:active .second { clip-path: inset(-12px); }
  /* Couleurs forcées : le trait disparaît, un soulignement le remplace ; au survol, le mot change de couleur. */
  @media (forced-colors: active) {
    path { display: none; }
    .marker:is(:hover, [aria-expanded='true']), .main { text-decoration: underline 3px; text-underline-offset: 5px; }
    .marker:hover { color: Highlight; }
  }
  @media (prefers-reduced-motion: reduce) { path { transition: none; } }
</style>
