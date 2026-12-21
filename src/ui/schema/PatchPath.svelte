<script lang="ts">
  import { strands } from './cable';
  import { schema } from './schema.svelte';
  import type { Wire } from './wires';

  /** Un morceau de câble de la vue « Ports » : tresse aux couleurs des VLAN d'un trunk, brin d'un port d'accès, trait creux d'un câble routé, pointillé s'il est à compléter. */
  let { wire, d }: { wire: Wire; d: string } = $props();
  const colors = $derived(schema.project ? strands(wire, schema.project) : []);
  const DASH = 12;
</script>

<path class="sheath {wire.kind}" {d} />
{#if wire.kind === 'routed'}<path class="hollow" {d} />{/if}
{#each colors as s, i (i)}
  <path class="strand {wire.kind}" {d} style:stroke={s.color} stroke-dasharray={colors.length > 1 ? `${DASH} ${DASH * (colors.length - 1)}` : undefined} stroke-dashoffset={-i * DASH} />
{/each}

<style>
  path { fill: none; }
  .sheath { stroke: var(--field-border); stroke-width: 7; }
  .sheath.access { stroke: var(--muted); stroke-width: 4; }
  .sheath.routed { stroke: var(--text); stroke-width: 6; }
  .sheath.partial { stroke: var(--warn); stroke-width: 3; stroke-dasharray: 7 6; }
  .hollow { stroke: var(--bg); stroke-width: 2.5; }
  .strand { stroke-width: 4; }
  .strand.access { stroke-width: 3; }
</style>
