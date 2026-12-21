<script lang="ts">
  /**
   * « Copier », puis « Copié » : la feuille de l'icône se replie en coche. Les deux formes ont les mêmes points, donc un clic
   * en pleine transition repart de la forme affichée. Les deux mots se superposent : le bouton ne change pas de largeur.
   */
  let { done }: { done: boolean } = $props();
</script>

<span class="copy" class:done>
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
    <path class="back" d="M3 11L3 2L10 2" /><path class="sheet" d="M6 5L13 5L13 14L6 14L6 5" />
  </svg>
  <span class="words"><span class="now">{done ? 'Copié' : 'Copier'}</span><span class="room" aria-hidden="true"></span></span>
</span>

<style>
  /* Alignés sur le mot, pas sur l’icône : un texte qui suit (« le tableau ») reste sur la même ligne. */
  .copy { display: inline-flex; align-items: baseline; gap: 0.45em; }
  svg { flex: none; align-self: center; width: 1em; height: 1em; overflow: visible; }
  path { fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; transition: d var(--motion-base) var(--ease-out), opacity var(--motion-fast); }
  .done .sheet { d: path('M3 8.5L6.5 12L13 4.5L13 4.5L13 4.5'); }
  .done .back { d: path('M3 8.5L3 8.5L3 8.5'); opacity: 0; }
  .words { display: inline-grid; text-align: left; }
  .words > * { grid-area: 1 / 1; }
  .room::before { content: 'Copier'; visibility: hidden; }
</style>
