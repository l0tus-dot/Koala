<script lang="ts">
  import { useConnection } from '@xyflow/svelte';
  import { NODE } from './layout';
  import { schema } from './schema.svelte';

  /** Câble en train d'être tiré : il s'accroche au centre de l'équipement visé s'il peut le recevoir. */
  const connection = useConnection();
  const from = $derived(schema.nodes.find((n) => n.id === schema.linkFrom)?.position);
  const on = $derived(schema.target && !schema.verdicts?.get(schema.target) ? schema.nodes.find((n) => n.id === schema.target)?.position : undefined);
  const refused = $derived(!!schema.target && !on);
  const to = $derived(on ?? connection.current.to);
  /** Le trait sort du bord de l'équipement, sans barrer son nom. */
  const out = $derived.by(() => {
    if (!from || !to) return null;
    const [dx, dy] = [to.x - from.x, to.y - from.y];
    const t = Math.min(NODE.w / 2 / Math.abs(dx || 1e-6), NODE.h / 2 / Math.abs(dy || 1e-6));
    return t < 1 ? { x: from.x + dx * t, y: from.y + dy * t } : null;
  });
</script>

{#if out && to}
  <path d="M{out.x} {out.y}L{to.x} {to.y}" class:on={!!on} class:refused />
  {#if !on}<circle cx={to.x} cy={to.y} r="5" class:refused />{/if}
{/if}

<style>
  path { fill: none; stroke: var(--accent); stroke-width: 3; stroke-dasharray: 8 6; }
  circle { fill: var(--accent); }
  .on { stroke-width: 5; stroke-dasharray: none; }
  path.refused { stroke: var(--danger); }
  circle.refused { fill: var(--danger); }
</style>
