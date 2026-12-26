<script lang="ts">
  import type { EdgeProps } from '@xyflow/svelte';
  import { fits, labelAt, line, run, strands } from './cable';
  import PatchCable from './PatchCable.svelte';
  import Packet from './Packet.svelte';
  import { schema, sizeOf, type CableEdge } from './schema.svelte';
  import { wireText } from './wires';

  /** Câble : gaine à brins pour un trunk, un brin pour un port d'accès, deux traits pour un câble routé, pointillé s'il est à compléter. */
  let { id, sourceX, sourceY, targetX, targetY, data, selected }: EdgeProps<CableEdge> = $props();
  const wire = $derived(schema.wireById.get(id));
  const r = $derived(run({ x: sourceX, y: sourceY }, { x: targetX, y: targetY }, data?.index ?? 0, data?.count ?? 1, wire && sizeOf(wire.b.id)));
  const d = $derived(line(r));
  const text = $derived(wire ? wireText(wire) : '');
  const wide = $derived(text.length * 6.6 + 8);
  const name = $derived(schema.tags.get(id) ?? labelAt(r, wide));
  const lit = $derived(schema.lit?.wires.has(id) ?? false);
  /** Longueur ramenée à 1 le temps du tracé animé ; ensuite, les pointillés se comptent en pixels. */
  const unit = $derived(schema.fresh.has(id) && wire?.kind !== 'partial' ? 1 : undefined);
  const course = $derived(schema.course.get(id));
  /** Vu de près : étiquette si elle tient. Sinon, seulement pour les câbles choisis ou survolés. */
  const named = $derived(lit || selected);
  const cut = $derived(schema.broken && (selected || (!!wire && schema.devices.some((x) => x === wire.a.id || x === wire.b.id))));
</script>

{#if schema.view === 'ports'}<PatchCable {id} {selected} />
{:else if wire}
  <g class="cable {wire.kind}" class:dim={(schema.lit && !lit && !cut) || schema.draft?.wire === id} class:lit={named} class:selected class:cut class:fresh={schema.fresh.has(id)}>
    <path class="svelte-flow__edge-interaction" {d} fill="none" stroke="transparent" stroke-width="22" />
    <path class="glow" {d} />
    <path class="sheath" {d} pathLength={unit} />
    {#if wire.kind !== 'partial'}<path class="core" {d} pathLength={unit} />{/if}
    {#if schema.project && (wire.kind === 'trunk' || wire.kind === 'access')}
      {#each strands(wire, schema.project) as s (s.side)}<path class="strand" d={line(r, s.side)} style:stroke={s.color} pathLength={unit} />{/each}
    {/if}
    {#if course !== undefined}<path class="flow" class:back={!course} {d} />{/if}
    <g class="name" class:tight={!fits(r, text)} style:translate="{name.x}px {name.y}px"><g class="tag">
      <rect x={-wide / 2} y="-9" width={wide} height="18" rx="3" /><text y="4" text-anchor="middle">{text}</text>
    </g></g>
    {#each [wire.a, wire.b] as e, i (i)}
      <text class="port" class:tight={r.free < 90 || schema.busy.has(e.id)} x={r.ports[i].x} y={r.ports[i].y} text-anchor={r.ports[i].anchor}>{e.port || (schema.hostById.has(e.id) ? '' : 'port ?')}</text>
    {/each}
    {#if schema.dot?.wire === id}{#key schema.step}<Packet {d} span={r.span} />{/key}{/if}
  </g>
{/if}

<style>
  path { fill: none; }
  .cable { transition: opacity var(--motion-base); }
  .dim { opacity: 0.12; }
  .sheath { stroke: var(--field-border); stroke-width: 2; }
  .core { stroke: none; }
  .trunk .sheath { stroke-width: 13; }
  .trunk .core { stroke: var(--surface); stroke-width: 10.5; }
  .access .sheath { stroke-width: 1.5; stroke: var(--muted); }
  .strand { stroke-width: 1.8; }
  .access .strand { stroke-width: 3; }
  .routed .sheath { stroke: var(--text); stroke-width: 7; }
  .routed .core { stroke: var(--bg); stroke-width: 3.5; }
  .partial .sheath { stroke: var(--warn); stroke-width: 2.5; stroke-dasharray: 7 6; }
  /* Halo du câble choisi, ou visé au clavier : il suit le tracé, quand un cadre engloberait les voisins. */
  .glow { display: none; stroke: var(--accent); stroke-width: 19; }
  .selected .glow, :global(.svelte-flow__edge:focus-visible) .glow { display: inline; }
  .lit:not(.selected, .partial, .routed) .sheath { stroke: var(--accent); }
  .cut .sheath { stroke: var(--danger); stroke-dasharray: 6 7; }
  .cut :is(.core, .strand) { display: none; }
  .flow { stroke: var(--accent); stroke-width: 5; stroke-linecap: round; stroke-dasharray: 0.1 18; animation: flow 900ms linear infinite; }
  .back { animation-direction: reverse; }
  @keyframes flow { from { stroke-dashoffset: 18.1; } to { stroke-dashoffset: 0; } }
  /* Câble qui vient d'être posé : il se tire d'un bout à l'autre. */
  .fresh:not(.partial) :is(.sheath, .core, .strand) { stroke-dasharray: 1; animation: pull var(--motion-travel) var(--ease-out) backwards; }
  @keyframes pull { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
  .fresh :is(.port, .name) { animation: show var(--motion-base) var(--motion-travel) backwards; }
  @keyframes show { from { opacity: 0; } }
  text { font-size: 12px; fill: var(--text); stroke: var(--bg); stroke-width: 5px; stroke-linejoin: round; paint-order: stroke; pointer-events: none; }
  .name text { font-weight: 600; stroke: none; }
  rect { fill: var(--bg); pointer-events: none; }
  .port { font-size: 11px; fill: var(--muted); }
  .partial .name text { fill: var(--warn); }
  /* Étiquettes : jamais de loin, et un câble trop court ne montre la sienne que si on le regarde. */
  .cable:not(.lit) .tight { display: none; }
  :global(.schema:not([data-lod='near'])) .cable:not(.lit) :is(text, .name), :global([data-lod='far']) :is(text, .name) { display: none; }
  :global([data-lod='mid']) .tag { scale: 1.65; }
  :global([data-lod='mid']) .port { font-size: 17px; stroke-width: 7px; }
  :global([data-lod='far']) .trunk .core, :global([data-lod='far']) .trunk .strand { display: none; }
  :global([data-lod='far']) .trunk .sheath { stroke-width: 9; }
  :global(.svelte-flow__edge:focus-visible) .sheath { stroke: var(--accent); }
  :global(.svelte-flow__edge:focus-visible) .dim { opacity: 1; }
  @media (forced-colors: active) { .cable { forced-color-adjust: none; } }
  @media (prefers-reduced-motion: reduce) { .flow { animation: none; } .cable { transition: none; } .fresh :is(path, text, .name) { animation: none !important; } }
</style>
