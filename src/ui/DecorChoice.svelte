<script lang="ts">
  import { DECORS } from './decor';
  import Decor from './Decor.svelte';
  import Marked from './Marked.svelte';
  import type { Finder } from './settings-search';

  /** Choix des décorations : chaque bouton radio montre Koala en miniature, avec les vrais dessins et les couleurs du thème. */
  let { value = $bindable(), label, describedby, query = '' }: { value: string; label: string; describedby?: string; query?: string | Finder } = $props();
  const name = $props.id();
</script>

<div class="choices" role="radiogroup" aria-label={label} aria-describedby={describedby}>
  {#each DECORS as d (d.value)}
    <label>
      <span class="mini" aria-hidden="true">
        <span class="bar"></span>
        <span class="menu"><i class="on"></i><i></i><i></i></span>
        <Decor zone="rail" set={d.value} area="2 / 1 / 3 / 2" />
        <Decor zone="page" set={d.value} area="2 / 2 / 3 / 3" />
        <span class="sheet"><b>Plan<Decor zone="title" set={d.value} /></b><i></i><i></i></span>
      </span>
      <span class="pick"><input type="radio" {name} value={d.value} checked={value === d.value} onchange={() => (value = d.value)} /><Marked text={d.label} {query} /></span>
      <span class="note">{d.note}</span>
    </label>
  {/each}
</div>

<style>
  /* Trois par ligne au plus. */
  .choices { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(13rem, 100%), 1fr)); gap: 0.75rem; width: 100%; }
  label {
    display: flex; flex-direction: column; align-items: stretch; gap: 0.35rem; padding: 0.5rem; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); cursor: pointer;
  }
  label:hover { border-color: var(--accent); }
  /* Choisi : bordure doublée et gras, en plus du bouton radio. */
  label:has(:checked) { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
  label:has(:focus-visible) { outline: 3px solid var(--accent); outline-offset: 2px; }
  input { margin: 0; }
  input:focus-visible { outline: none; }
  .pick { display: flex; align-items: center; gap: 0.5rem; }
  label:has(:checked) .pick { font-weight: 600; }
  .note { color: var(--muted); font-size: 0.85rem; }

  .mini {
    --px: 3; container-type: inline-size; position: relative; display: grid; grid-template: 11% 1fr / 27% 1fr; aspect-ratio: 16 / 10;
    overflow: hidden; border: 1px solid var(--border); border-radius: 5px; background: var(--bg);
  }
  /* Le motif du fond occupe toute la vignette, sinon il serait trop petit pour être comparé. */
  .mini > :global([data-zone='page']) { --zoom: 1.5; }
  .mini :global([data-zone='title']) { --px: 2; }
  .bar { grid-column: 1 / -1; background: var(--surface); border-bottom: 1px solid var(--border); }
  .menu, .sheet { display: flex; flex-direction: column; min-width: 0; }
  .menu { gap: 3cqi; padding: 4cqi 3cqi; background: var(--rail); }
  .menu i { height: 5cqi; border-radius: 2px; background: color-mix(in srgb, var(--rail-ink) 18%, transparent); }
  .menu .on { background: var(--rail-on); }
  .sheet { position: relative; gap: 2.5cqi; padding: 4cqi 5cqi; }
  .sheet b { font-size: 6.5cqi; line-height: 1.2; font-weight: 600; }
  .sheet i { height: 6cqi; border: 1px solid var(--border); border-radius: 2px; background: var(--surface); }
</style>
