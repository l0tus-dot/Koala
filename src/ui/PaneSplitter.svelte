<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { paneWidths, savePaneWidths, type PaneWidths } from './panes.svelte';

  /**
   * Séparateur à faire glisser, posé au début de la colonne column : règle la largeur de la zone qui le précède.
   * Les limites sont dans la grille (Workspace) : on demande une largeur, puis on retient celle obtenue.
   */
  let { pane, label, column }: { pane: keyof PaneWidths; label: string; column: number } = $props();

  let handle = $state<HTMLElement>();
  /** Largeur de la zone, en pour cent de la fenêtre (annoncée par les lecteurs d'écran). */
  let percent = $state(0);
  let drag = $state<{ x: number; width: number } | null>(null);

  const paneWidth = () => handle?.previousElementSibling?.getBoundingClientRect().width ?? 0;
  const measure = () => (percent = Math.round((100 * paneWidth()) / window.innerWidth));
  onMount(() => {
    measure();
    // La zone change aussi quand l'autre séparateur bouge.
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(handle!.previousElementSibling!);
    return () => {
      observer?.disconnect();
      // Retiré en plein réglage (passage au plan) : la largeur demandée est gardée.
      if (drag) savePaneWidths();
    };
  });

  /** Fin d'un réglage : la largeur obtenue remplace celle demandée, qui pouvait dépasser les limites. */
  async function keep() {
    await tick();
    if (!handle) return;
    // Masqué (écran devenu étroit) : les zones sont empilées, leur largeur ne veut rien dire.
    const hidden = getComputedStyle(handle).display === 'none';
    if (paneWidths[pane] !== null && !hidden) paneWidths[pane] = paneWidth() || paneWidths[pane];
    savePaneWidths();
    measure();
  }

  function reset() {
    paneWidths[pane] = null;
    void keep();
  }

  function onPointerDown(e: PointerEvent) {
    if (e.button !== 0) return;
    handle!.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, width: paneWidth() };
  }

  function onPointerMove(e: PointerEvent) {
    // Un simple clic (ou le double-clic) ne fige pas la largeur automatique.
    if (drag && e.clientX !== drag.x) paneWidths[pane] = Math.max(1, drag.width + e.clientX - drag.x);
  }

  function onPointerEnd() {
    if (!drag) return;
    drag = null;
    void keep();
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const wanted = { ArrowLeft: paneWidth() - 16, ArrowRight: paneWidth() + 16, Home: 1, End: window.innerWidth }[e.key];
    if (wanted === undefined && e.key !== 'Enter') return;
    e.preventDefault();
    if (wanted === undefined) return reset();
    paneWidths[pane] = Math.max(1, wanted);
    void keep();
  }
</script>

<svelte:window onresize={measure} />

<!-- Un séparateur réglable est un contrôle (ARIA) : il reçoit le focus et les flèches. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div bind:this={handle} class="splitter" class:dragging={!!drag} style:grid-column={column} role="separator" tabindex="0"
  aria-orientation="vertical" aria-label={label} aria-valuenow={percent} aria-valuetext="{percent} % de la fenêtre"
  title="Glisse pour régler la largeur ; double-clic (ou Entrée) pour la largeur automatique"
  onpointerdown={onPointerDown} onpointermove={onPointerMove} onlostpointercapture={onPointerEnd}
  ondblclick={reset} onkeydown={onKeydown}></div>

<style>
  /* Dans la marge de la zone suivante, juste après la barre de défilement de la zone réglée. Hors de la grille (absolu). */
  .splitter {
    position: absolute; z-index: 5; top: 0; bottom: 0; left: 0; width: 0.75rem;
    cursor: col-resize; touch-action: none; user-select: none;
  }
  /* Au doigt : toute la marge de la zone suivante. */
  @media (pointer: coarse) { .splitter { width: 1.25rem; } }
  /* Poignée toujours visible ; trait sur toute la hauteur au survol, au focus et pendant le réglage. */
  .splitter::before {
    content: ''; position: absolute; left: 3px; top: calc(50% - 1.25rem); height: 2.5rem; width: 3px; border-radius: 2px;
    background: var(--field-border);
  }
  .splitter:hover::before, .splitter:focus-visible::before, .dragging::before { top: 0; height: 100%; border-radius: 0; background: var(--accent); }
  .splitter:focus-visible { outline-offset: -2px; }
  @media (forced-colors: active) {
    .splitter::before { forced-color-adjust: none; background: CanvasText; }
    .splitter:hover::before, .splitter:focus-visible::before, .dragging::before { background: Highlight; }
  }
  /* Écran étroit : les zones sont empilées, rien à régler. */
  @media (max-width: 56.25rem) { .splitter { display: none; } }
</style>
