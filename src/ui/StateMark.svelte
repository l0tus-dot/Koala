<script lang="ts">
  /** État en une forme (coche, triangle avec le nombre ; rien si vide), et en toutes lettres pour les lecteurs d'écran (said). bare : sans le nombre. */
  let { state, count, said, bare = false }: { state: 'error' | 'warning' | 'set' | 'empty'; count: number; said: string; bare?: boolean } = $props();
</script>

<span class="state {state}" title={said}>
  {#if state !== 'empty'}
    {#if count && !bare}<span aria-hidden="true">{count}</span>{/if}
    <svg viewBox="0 0 14 14" width="13" height="13" aria-hidden="true" focusable="false">
      <path d={count ? 'M7 1.5l6 10.5H1zM7 5.5v3M7 10.2v.1' : 'M2 7.5l3.2 3.2L12 3.5'} />
    </svg>
  {/if}
  <span class="visually-hidden">{said}</span>
</span>

<style>
  .state { flex: none; display: inline-flex; align-items: center; gap: 0.2rem; font-size: 0.8rem; font-weight: 600; }
  svg { flex: none; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
  .set { color: var(--mark-ok, var(--ok)); }
  .warning { color: var(--mark-warn, var(--warn)); }
  .error { color: var(--mark-error, var(--danger)); }
</style>
