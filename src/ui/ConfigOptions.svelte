<script lang="ts">
  import type { Snippet } from 'svelte';
  import { outputPrefs, saveOutputPrefs } from './output-prefs.svelte';
  import { app } from './state.svelte';

  /**
   * Options de la configuration générée, repliées sur une ligne qui rappelle celles qui sont actives.
   * vlanDetailable : l'option « Détails des VLAN » aurait un effet. children : groupes propres à une page,
   * placés en premier ; active : leurs options actives, à rappeler aussi.
   */
  let { open = $bindable(), vlanDetailable, active = [], children }:
    { open: boolean; vlanDetailable: boolean; active?: string[]; children?: Snippet } = $props();

  const reminder = $derived([
    ...active,
    app.comments && 'Commentaires',
    vlanDetailable && outputPrefs.vlanDetails && 'Détails des VLAN',
    outputPrefs.colors && 'Couleurs',
    outputPrefs.lineNumbers && 'Numéros de ligne',
  ].filter(Boolean));

  // Réglages d'affichage retenus d'une visite à l'autre.
  $effect(() => saveOutputPrefs({ ...outputPrefs }));
</script>

<details class="options" bind:open>
  <summary><span class="opt-title">Options</span> <span class="active">{reminder.join(', ') || 'aucune activée'}</span></summary>
  <div class="groups">
    {@render children?.()}
    <fieldset>
      <legend>Dans le texte copié et les fichiers</legend>
      <span class="check"><label><input type="checkbox" bind:checked={app.comments} /> Commentaires</label></span>
      {#if vlanDetailable}
        <span class="check"><label><input type="checkbox" bind:checked={outputPrefs.vlanDetails} /> Détails des VLAN</label></span>
      {/if}
    </fieldset>
    <fieldset>
      <legend>À l’écran seulement</legend>
      <span class="check"><label><input type="checkbox" bind:checked={outputPrefs.colors} /> Couleurs</label></span>
      <span class="check"><label><input type="checkbox" bind:checked={outputPrefs.lineNumbers} /> Numéros de ligne</label></span>
      <label class="size">Taille du texte
        <select bind:value={outputPrefs.size}>
          <option value="s">Petite</option>
          <option value="m">Moyenne</option>
          <option value="l">Grande</option>
        </select>
      </label>
    </fieldset>
  </div>
</details>

<style>
  .options { flex: 1 1 17rem; min-width: 0; border: 1px solid var(--border); border-radius: 6px; font-size: 0.9rem; color: var(--text); }
  .options summary {
    display: flex; align-items: center; gap: 0.6rem; min-height: max(2.4rem, var(--target-size)); padding: 0.3rem 0.7rem; box-sizing: border-box;
    border-radius: 6px; cursor: pointer; list-style: none;
  }
  .options summary::-webkit-details-marker { display: none; }
  .options summary:hover { background: color-mix(in srgb, var(--text) 4%, transparent); }
  /* Même flèche que les sections du formulaire. */
  .options summary::after {
    content: ''; flex: none; width: 1rem; height: 1rem; background: var(--muted);
    mask: var(--icon-chevron) no-repeat center / contain; transition: transform 0.2s ease-out;
  }
  .options[open] summary::after { transform: rotate(180deg); }
  .opt-title { font-weight: 600; }
  /* Une seule ligne, quel que soit le nombre d'options ; inutile quand le panneau ouvert les montre toutes. */
  .active { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.85rem; color: var(--muted); }
  .options[open] .active { visibility: hidden; }
  .groups { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(14rem, 100%), 1fr)); gap: 0.8rem 1.2rem; padding: 0.7rem; border-top: 1px solid var(--border); }
  .groups :global(fieldset) { display: flex; flex-direction: column; align-items: flex-start; gap: 0.5rem; min-width: 0; margin: 0; padding: 0; border: none; }
  .groups :global(legend) { margin-bottom: 0.5rem; padding: 0; font-size: 0.8rem; font-weight: 600; color: var(--muted); }
  @media (prefers-reduced-motion: reduce) { .options summary::after { transition: none; } }
  @media (forced-colors: active) { .options summary::after { forced-color-adjust: none; background: CanvasText; } }
  .size { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; }
  .size select { flex: none; }
</style>
