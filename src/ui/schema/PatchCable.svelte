<script lang="ts">
  import Packet from './Packet.svelte';
  import PatchPath from './PatchPath.svelte';
  import { lost, schema } from './schema.svelte';

  /** Câble de la vue « Ports », d'un bord de façade à l'autre ; le reste, jusqu'au port, est posé sur la façade (Face). */
  let { id, selected = false }: { id: string; selected?: boolean } = $props();
  const wire = $derived(schema.wireById.get(id));
  const d = $derived(schema.patches.get(id)?.body);
  const lit = $derived(schema.lit?.wires.has(id) ?? false);
  const course = $derived(schema.course.get(id));
  const cut = $derived(schema.broken && (selected || (!!wire && schema.devices.some((x) => x === wire.a.id || x === wire.b.id))));
</script>

{#if wire && d}
  <g class:dim={(schema.lit && !lit && !selected && !cut) || schema.draft?.wire === id} class:cut class:fresh={schema.fresh.has(id)} data-lost={lost(wire, 'a') || lost(wire, 'b') ? '' : undefined}>
    <path class="svelte-flow__edge-interaction" {d} fill="none" stroke="transparent" stroke-width="16" />
    <!-- Liseré de la couleur du fond : à un croisement, on voit quel câble passe dessus. -->
    <path class="edge" {d} />
    <path class="glow" class:on={lit || selected} {d} />
    <PatchPath {wire} {d} />
    {#if course !== undefined}<path class="flow" class:back={!course} {d} />{/if}
    {#if schema.dot?.wire === id}{#key schema.step}<Packet {d} />{/key}{/if}
  </g>
{/if}

<style>
  path { fill: none; }
  g { transition: opacity var(--motion-base); }
  .dim { opacity: 0.12; }
  .edge { stroke: var(--bg); stroke-width: 12; }
  .glow { display: none; stroke: var(--accent); stroke-width: 13; }
  .glow.on, :global(.svelte-flow__edge:focus-visible) .glow { display: inline; }
  .cut :global(.sheath) { stroke: var(--danger); stroke-dasharray: 6 7; }
  .cut :global(:is(.strand, .hollow)) { display: none; }
  .flow { stroke: var(--surface); stroke-width: 5; stroke-linecap: round; stroke-dasharray: 0.1 18; animation: flow 900ms linear infinite; }
  .back { animation-direction: reverse; }
  @keyframes flow { from { stroke-dashoffset: 18.1; } to { stroke-dashoffset: 0; } }
  .fresh { animation: show var(--motion-travel) backwards; }
  @keyframes show { from { opacity: 0; } }
  @media (forced-colors: active) { g { forced-color-adjust: none; } }
  @media (prefers-reduced-motion: reduce) { g { transition: none; } .flow, .fresh { animation: none; } }
</style>
