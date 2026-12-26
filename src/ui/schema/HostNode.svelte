<script lang="ts">
  import { Handle, Position, type NodeProps } from '@xyflow/svelte';
  import { deviceStatus, hostName } from '../devices';
  import DeviceIcon from '../DeviceIcon.svelte';
  import StateMark from '../StateMark.svelte';
  import { alerts } from '../state.svelte';
  import { schema, startLink, type DeviceNode } from './schema.svelte';

  /** Poste ou serveur : plus petit qu'un équipement, son nom et son adresse. */
  let { id, selected }: NodeProps<DeviceNode> = $props();
  const host = $derived(schema.hostById.get(id));
  const status = $derived(deviceStatus(alerts(), id));
  const verdict = $derived(schema.verdicts?.get(id));
  const from = $derived(schema.linkFrom === id);
  const SIDES = [Position.Top, Position.Right, Position.Bottom, Position.Left];
</script>

{#if host}
  <div class="plate" class:selected class:dim={schema.lit && !schema.lit.devices.has(id) && !schema.cut.has(id)} class:lit={schema.lit?.devices.has(id)} class:fresh={schema.fresh.has(id)}
    class:cut={schema.cut.has(id)} class:from class:able={schema.verdicts && !from && !verdict} class:refused={schema.verdicts && !from && !!verdict} class:target={schema.target === id}>
    <span class="icon"><DeviceIcon kind={host.kind} /></span>
    <strong title={hostName(host)}>{hostName(host)}</strong>
    {#if status.level !== 'ok'}<span class="mark"><StateMark state={status.level} count={status.errors || status.warnings} said={status.text} /></span>{/if}
    <span class="ip">{host.dhcp ? 'DHCP' : host.ip.trim() || 'sans adresse'}</span>
    {#if schema.cut.has(id)}<span class="word">Coupé</span>{/if}
    {#if schema.stopped === id}<span class="word stop">✕ Arrêté ici</span>{/if}
  </div>
  <Handle type="source" position={Position.Top} id="c" class="center" isConnectable={false} aria-hidden="true" role="presentation" tabindex={undefined} />
  {#if schema.view === 'net'}{#each SIDES as side (side)}
    <Handle type="source" position={side} id={side} class="pull" aria-hidden="true" role="presentation" tabindex={undefined} title="Tirer un câble (ou touche L)"
      onclick={(e: MouseEvent) => { e.stopPropagation(); startLink(id); }} />
  {/each}{/if}
{/if}

<style>
  .plate {
    position: relative; width: 100%; height: 100%; display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-content: center; column-gap: 0.5rem; padding: 0.3rem 0.7rem;
    border: 1.5px solid var(--field-border); border-radius: 14px; background: var(--surface); color: var(--text); line-height: 1.2;
    transition: opacity var(--motion-base), border-color var(--motion-fast), background-color var(--motion-fast);
  }
  .icon { grid-row: 1 / -1; align-self: center; display: grid; }
  strong { font-size: 0.85rem; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .mark { display: grid; align-self: center; }
  .ip { grid-column: 2 / -1; font-size: 0.75rem; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .plate:hover, .lit, .able { border-color: var(--accent); }
  .selected, .from { border-color: var(--accent); outline: 2.5px solid var(--accent); outline-offset: -1px; background: color-mix(in srgb, var(--accent) 9%, var(--surface)); }
  .dim, .refused { border-color: var(--border); }
  .dim > :global(*), .refused:not(.target) > :global(*) { opacity: 0.25; }
  .able { outline: 2px dashed var(--accent); outline-offset: 2px; }
  .able.target { outline-style: solid; background: var(--marker); color: var(--marker-ink); }
  .refused.target { border-color: var(--danger); outline: 2px solid var(--danger); outline-offset: 2px; }
  .cut { border-style: dashed; border-color: var(--danger); background: repeating-linear-gradient(-45deg, var(--surface) 0 8px, var(--danger-bg) 8px 14px); }
  .word { position: absolute; white-space: nowrap; left: 50%; top: 100%; translate: -50% 4px; padding: 0 0.4rem; border-radius: 4px; background: var(--danger); color: var(--surface); font-size: 0.75rem; font-weight: 600; }
  /* À cheval sur le coin : les câbles et leurs noms de ports partent plutôt du milieu. */
  .stop { left: auto; right: 0.9rem; translate: 0 -50%; }
  .fresh { animation: land var(--motion-slow) var(--ease-spring) backwards; }
  @keyframes land { from { opacity: 0; scale: 0.86; } }

  /* Niveau de détail, posé par SchemaCanvas selon le zoom. */
  :global([data-lod='mid']) .ip, :global([data-lod='far']) :is(.ip, strong, .mark) { display: none; }
  :global([data-lod='mid']) strong { font-size: 1.1rem; }
  :global([data-lod='mid']) .plate { border-width: 2.5px; column-gap: 0.4rem; padding-inline: 0.5rem; }
  :global([data-lod='mid']) .mark { zoom: 1.5; }
  :global([data-lod='mid']) .mark :global(span[aria-hidden]) { display: none; }
  :global([data-lod='mid']) .word { font-size: 1.3rem; }
  :global([data-lod='far']) .plate { grid-template-columns: 1fr; place-items: center; border-width: 4px; }
  :global([data-lod='far']) .icon { scale: 1.8; }
  @media (prefers-reduced-motion: reduce) { .plate { transition: none; } .fresh { animation: none; } }
</style>
