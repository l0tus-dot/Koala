<script lang="ts">
  import { ViewportPortal } from '@xyflow/svelte';
  import { schema } from './schema.svelte';

  /** Câble pas encore enregistré : pointillés verts, dans les deux vues. Vue « Réseau » : sous les équipements, comme les câbles, pour laisser lire leur nom. */
</script>

{#if schema.draftLine}
  <ViewportPortal target={schema.view === 'net' ? 'back' : 'front'}>
    <svg class="draft-line" width="1" height="1" aria-hidden="true"><path d={schema.draftLine.d} /></svg>
  </ViewportPortal>
{/if}

<style>
  svg { position: absolute; left: 0; top: 0; overflow: visible; pointer-events: none; }
  path { fill: none; stroke: var(--accent); stroke-width: 3.5; stroke-dasharray: 8 6; }
</style>
