<script lang="ts">
  import { ViewportPortal } from '@xyflow/svelte';
  import { plural } from '../devices';
  import { schema, select } from './schema.svelte';
  import { NAME } from './zones';

  /**
   * Zones : le cadre tout au fond, derrière câbles et équipements ; le nom au-dessus de tout, posé sur le contour. Rien
   * d'autre que le nom ne reçoit la souris : il choisit tout le groupe, à déplacer ensemble.
   */
  let over = $state<string | null>(null);
  const zones = $derived(schema.frames.map((f) => ({
    ...f, at: schema.names.get(f.id)!, over: over === f.id, fresh: schema.fresh.has(f.id),
    on: schema.devices.length === f.ids.length && f.ids.every((id) => schema.devices.includes(id)),
  })));
  const size = $derived(NAME[schema.lod]);
</script>

<ViewportPortal target="back">
  {#each zones as z (z.id)}
    <div class="zone" class:over={z.over} class:on={z.on} class:fresh={z.fresh} style:translate="{z.l}px {z.t}px" style:width="{z.r - z.l}px" style:height="{z.b - z.t}px"></div>
  {/each}
</ViewportPortal>
<ViewportPortal target="front">
  {#each zones as z (z.id)}
    <button type="button" class="act title nopan nodrag" class:on={z.on} class:fresh={z.fresh} aria-current={z.on || undefined} title="{z.name || 'Zone sans nom'} : choisir ses {plural(z.ids.length, 'équipement')}"
      style:translate="{z.at.l}px {z.at.t}px" style:max-width="{z.at.r - z.at.l}px" style:height="{size.h}px" style:padding-inline="{size.pad - 2}px" style:font-size="{size.font}px"
      onpointerenter={() => (over = z.id)} onpointerleave={() => (over = null)} onfocus={() => (over = z.id)} onblur={() => (over = null)} onclick={() => select(z.ids)}><span>{z.name || 'Zone sans nom'}</span></button>
  {/each}
</ViewportPortal>

<style>
  /* Vert du thème, qu'aucun VLAN ne prend : contour net et continu, fond à peine teinté pour laisser voir ce qu'il contient. */
  .zone { position: absolute; box-sizing: border-box; border: 2px solid var(--accent); border-radius: 12px; background: color-mix(in srgb, var(--accent) 6%, transparent); pointer-events: none; transition: background-color var(--motion-fast); }
  .over, .on { background: color-mix(in srgb, var(--accent) 13%, transparent); }
  .on { outline: 2px solid var(--accent); outline-offset: 1px; }
  .title {
    position: absolute; box-sizing: border-box; min-height: 0; display: flex; align-items: center; padding-block: 0; border: 2px solid var(--accent); border-radius: 6px;
    background: var(--surface); color: var(--accent); font-weight: 600; line-height: 1; white-space: nowrap; pointer-events: all; cursor: pointer;
  }
  .title span { overflow: hidden; text-overflow: ellipsis; line-height: 1.3; }
  .title:hover { background: var(--marker); color: var(--marker-ink); }
  .title.on { background: var(--accent); color: var(--surface); }
  :global([data-lod='far']) .zone { border-width: 6px; }
  .fresh { animation: show var(--motion-slow) backwards; }
  @keyframes show { from { opacity: 0; } }
  @media (forced-colors: active) { .title.on { outline: 3px solid Highlight; } }
  @media (prefers-reduced-motion: reduce) { .zone { transition: none; } .fresh { animation: none; } }
</style>
