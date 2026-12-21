<script lang="ts">
  import { ViewportPortal } from '@xyflow/svelte';
  import { schema } from './schema.svelte';

  /** Câble que l'on tire d'un port, jusqu'au pointeur ou au port visé. */
  const spot = (id: string | null, port: string | null) => {
    const n = schema.nodes.find((x) => x.id === id);
    const j = id && schema.faces.get(id)?.jacks.find((x) => x.key === port);
    return n && j ? { x: n.position.x + j.x, y: n.position.y + j.y } : null;
  };
  const from = $derived(spot(schema.linkFrom, schema.linkPort));
  const aimed = $derived(spot(schema.target, schema.targetPort));
  const to = $derived(aimed ?? schema.pointer);
  /** Le trait s'arrête au bord des ports : leur numéro reste lisible. */
  const ends = $derived.by(() => {
    if (!from || !to) return null;
    const [dx, dy] = [to.x - from.x, to.y - from.y];
    const length = Math.hypot(dx, dy);
    if (length < 44) return null;
    const step = 19 / length;
    return [{ x: from.x + dx * step, y: from.y + dy * step }, aimed ? { x: to.x - dx * step, y: to.y - dy * step } : to];
  });
</script>

{#if ends}
  <ViewportPortal target="front">
    <svg width="1" height="1"><path d="M{ends[0].x} {ends[0].y}L{ends[1].x} {ends[1].y}" class:on={!!aimed} />{#if !aimed}<circle cx={ends[1].x} cy={ends[1].y} r="5" />{/if}</svg>
  </ViewportPortal>
{/if}

<style>
  svg { position: absolute; left: 0; top: 0; overflow: visible; pointer-events: none; }
  path { fill: none; stroke: var(--accent); stroke-width: 3.5; stroke-dasharray: 8 6; }
  .on { stroke-dasharray: none; }
  circle { fill: var(--accent); }
</style>
