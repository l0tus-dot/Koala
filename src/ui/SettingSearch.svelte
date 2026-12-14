<script lang="ts">
  import { groupContiguous } from '../catalog/ports';
  import type { Device } from '../model/types';
  import { plural, type SectionKey } from './devices';
  import { findSettings, type Found } from './setting-index';

  /** Recherche d'un réglage ou d'un port de l'équipement, dans son en-tête. */
  let { device, sections, onfound }: { device: Device; sections: SectionKey[]; onfound: (f: Found) => void } = $props();

  let query = $state('');
  let at = $state(0);
  const uid = $props.id();
  const found = $derived(findSettings(device, sections, query));
  function choose(f: Found | undefined) {
    if (!f) return;
    query = '';
    onfound(f);
  }
  function onSearchKey(e: KeyboardEvent) {
    if (e.altKey) return;
    if (e.key === 'Escape') query = '';
    else if (e.key === 'Enter') choose(found[at]);
    else if (e.key === 'ArrowDown' && found.length) at = (at + 1) % found.length;
    else if (e.key === 'ArrowUp' && found.length) at = (at - 1 + found.length) % found.length;
    else return;
    e.preventDefault();
  }
</script>

<div class="search" onfocusout={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) query = ''; }}>
  <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" focusable="false"><path d="M9 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM13 13l4 4" /></svg>
  <input type="text" role="combobox" aria-label="Rechercher un réglage" placeholder="Rechercher" autocomplete="off" spellcheck="false" autocapitalize="off"
    aria-expanded={query.trim() !== ''} aria-controls="{uid}-found" aria-activedescendant={found[at] ? `${uid}-${at}` : undefined}
    bind:value={query} oninput={() => (at = 0)} onkeydown={onSearchKey} />
  {#if query.trim()}
    <div class="found">
      <ul id="{uid}-found" role="listbox" aria-label="Réglages trouvés">
        {#each found as f, i}
          <!-- Le clavier passe par le champ (aria-activedescendant) ; mousedown y garde le focus jusqu'au clic. -->
          <!-- svelte-ignore a11y_click_events_have_key_events -->
          <li id="{uid}-{i}" role="option" aria-selected={i === at} tabindex="-1" onmousedown={(e) => e.preventDefault()} onclick={() => choose(f)}>
            {#if 'ports' in f}{f.ports.length > 1 ? 'Ports' : 'Port'} {groupContiguous(f.ports).join(', ')} <small>Façade</small>{:else}{f.label} <small>{f.where}</small>{/if}
          </li>
        {/each}
      </ul>
      <p role="status" class:visually-hidden={found.length > 0}>{found.length ? plural(found.length, 'réglage') : 'Aucun réglage trouvé.'}</p>
    </div>
  {/if}
</div>

<style>
  svg { flex: none; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
  .search { position: relative; flex: 1 1 9rem; max-width: 18rem; }
  .search > svg { position: absolute; left: 0.6rem; top: 50%; translate: 0 -50%; color: var(--muted); pointer-events: none; }
  .search input { width: 100%; padding-left: 2rem; }
  .found {
    position: absolute; z-index: 3; top: calc(100% + 0.3rem); right: 0; width: max(100%, min(20rem, 90cqi)); padding: 0.25rem;
    background: var(--surface); border: 1px solid var(--field-border); border-radius: 8px;
  }
  .found ul { list-style: none; margin: 0; padding: 0; }
  .found li {
    display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0 0.75rem; padding: 0.3rem 0.5rem;
    border-radius: 6px; font-size: 0.9rem; cursor: pointer; min-height: var(--target-size);
  }
  .found li:hover { background: color-mix(in srgb, var(--accent) 10%, transparent); }
  .found li[aria-selected='true'] { background: var(--accent); color: var(--accent-text); }
  .found small { color: var(--muted); }
  .found li[aria-selected='true'] small { color: inherit; }
  .found p { margin: 0; padding: 0.3rem 0.5rem; font-size: 0.9rem; color: var(--muted); }
  @media (forced-colors: active) { .found li[aria-selected='true'] { outline: 2px solid Highlight; outline-offset: -2px; } }
</style>
