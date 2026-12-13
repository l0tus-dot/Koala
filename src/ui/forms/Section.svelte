<script lang="ts">
  import { getContext, type Snippet } from 'svelte';
  import { SECTION_TITLES, type SectionContext, type SectionKey } from '../devices';

  /** Panneau d'une catégorie : rendu seulement quand elle est ouverte dans la navigation (SectionNav). */
  let { key, children }: { key: SectionKey; children: Snippet } = $props();
  const ctx = getContext<SectionContext>('device-sections');
</script>

{#if ctx.tab() === key}
  <div class="section" role="tabpanel" id="section-panel" aria-labelledby="tab-{key}">
    <h3>{SECTION_TITLES[key]}</h3>
    {@render children()}
  </div>
{/if}
