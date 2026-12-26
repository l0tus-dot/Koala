<script lang="ts">
  import { Handle, Position, type NodeProps } from '@xyflow/svelte';
  import { deviceName, deviceStatus, modelName } from '../devices';
  import DeviceIcon from '../DeviceIcon.svelte';
  import StateMark from '../StateMark.svelte';
  import { alerts } from '../state.svelte';
  import FacePorts from './FacePorts.svelte';
  import { LONG } from './layout';
  import { draftSide, featureLine, schema, startLink, type DeviceNode } from './schema.svelte';

  /** Équipement sur le schéma. De loin : son type ; plus près : son nom, son état ; au plus près : son modèle et ses fonctions. */
  let { id, selected }: NodeProps<DeviceNode> = $props();
  const device = $derived(schema.byId.get(id));
  const status = $derived(deviceStatus(alerts(), id));
  const line = $derived(device && schema.project ? featureLine(device, schema.project) : '');
  const name = $derived(device ? deviceName(device) : '');
  const verdict = $derived(schema.verdicts?.get(id));
  const from = $derived(schema.linkFrom === id || !!draftSide(id));
  const SIDES = [Position.Top, Position.Right, Position.Bottom, Position.Left];
</script>

{#if device}
  <div class="plate {device.kind}" class:face={schema.view === 'ports'} class:selected class:dim={schema.lit && !schema.lit.devices.has(id) && !schema.cut.has(id)}
    class:lit={schema.lit?.devices.has(id)} class:fresh={schema.fresh.has(id)}
    class:cut={schema.cut.has(id)} class:gone={schema.broken && selected}
    class:from class:able={schema.verdicts && !from && !verdict} class:refused={schema.verdicts && !from && !!verdict} class:target={schema.target === id}>
    <span class="icon"><DeviceIcon kind={device.kind} /></span>
    <strong title={name} class:long={name.length > LONG} class:wide={name.length > 7}>{name}</strong>
    {#if status.level !== 'ok'}<span class="mark"><StateMark state={status.level} count={status.errors || status.warnings} said={status.text} /></span>{/if}
    <span class="model">{modelName(device.model).replace(/^(Switch|Routeur) /, '')}</span>
    {#if schema.view === 'ports'}<FacePorts {device} />{:else}<span class="does">{line}</span>{/if}
    {#if schema.cut.has(id)}<span class="word">Coupé</span>{/if}
    {#if schema.stopped === id}<span class="word stop">✕ Arrêté ici</span>{/if}
  </div>
  <!-- Bout des câbles : au centre, sous la plaque. -->
  <Handle type="source" position={Position.Top} id="c" class="center" isConnectable={false} aria-hidden="true" role="presentation" tabindex={undefined} />
  {#if schema.view === 'net'}{#each SIDES as side (side)}
    <Handle type="source" position={side} id={side} class="pull" aria-hidden="true" role="presentation" tabindex={undefined} title="Tirer un câble (ou touche L)"
      onclick={(e: MouseEvent) => { e.stopPropagation(); startLink(id); }} />
  {/each}{/if}
{/if}

<style>
  .plate {
    position: relative; width: 100%; height: 100%; display: grid; grid-template-columns: auto 1fr auto; grid-template-rows: auto auto auto; align-content: center;
    column-gap: 0.6rem; padding: 0.4rem 0.8rem; border: 1.5px solid var(--field-border); border-radius: 6px; background: var(--surface); color: var(--text);
    line-height: 1.25; transition: opacity var(--motion-base), border-color var(--motion-fast), background-color var(--motion-fast);
  }
  /* La forme dit le type, comme son pictogramme : switch en boîtier, routeur en galet. */
  .router { border-radius: 999px; padding-inline: 1.1rem; }
  /* Façade : le nom à gauche, comme sur un appareil en baie, puis les ports. */
  .plate.face { grid-template-columns: auto 1fr auto; padding: 0.4rem calc(100% - 142px) 0.4rem 14px; column-gap: 0.45rem; border-radius: 6px; }
  .face .long { -webkit-line-clamp: 3; line-clamp: 3; }
  .router.face { border-radius: 20px; }
  .icon { grid-row: 1 / -1; align-self: center; display: grid; color: var(--switch-tint); }
  .router .icon { color: var(--router-tint); }
  /* Nom long : deux lignes, à la place du modèle ; souvent, seule la fin distingue deux équipements. */
  .long { font-size: 0.85rem; white-space: normal; overflow-wrap: anywhere; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; }
  .long ~ .model { display: none; }
  strong { font-weight: 600; overflow: hidden; }
  strong:not(.long) { font-size: 0.95rem; text-overflow: ellipsis; white-space: nowrap; }
  .mark { display: grid; align-self: center; }
  .model, .does { grid-column: 2 / -1; font-size: 0.75rem; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .does { color: var(--text); }
  .does:empty { display: none; }
  .plate:hover { border-color: var(--accent); }
  .lit, .able { border-color: var(--accent); }
  .selected, .from { border-color: var(--accent); outline: 2.5px solid var(--accent); outline-offset: -1px; background: color-mix(in srgb, var(--accent) 9%, var(--surface)); }
  /* Le contenu s'estompe, pas le fond : le câble qui passe dessous ne se voit pas. */
  .dim, .refused { border-color: var(--border); }
  .dim > :global(*), .refused:not(.target) > :global(*) { opacity: 0.25; }
  /* Câble en cours : ce qui peut le recevoir ressort, le reste s'efface. */
  .able { outline: 2px dashed var(--accent); outline-offset: 2px; }
  .able.target { outline-style: solid; background: var(--marker); color: var(--marker-ink); }
  .refused.target { border-color: var(--danger); outline: 2px solid var(--danger); outline-offset: 2px; }
  /* Analyse d'impact : hachures et mot, pas seulement une couleur. */
  .cut { border-style: dashed; border-color: var(--danger); background: repeating-linear-gradient(-45deg, var(--surface) 0 8px, var(--danger-bg) 8px 14px); }
  .gone { border-style: dashed; color: var(--muted); outline-color: var(--danger); }
  .word { position: absolute; white-space: nowrap; left: 50%; top: 100%; translate: -50% 4px; padding: 0 0.4rem; border-radius: 4px; background: var(--danger); color: var(--surface); font-size: 0.75rem; font-weight: 700; }
  /* À cheval sur le coin : les câbles et leurs noms de ports partent plutôt du milieu. */
  .stop { left: auto; right: 0.9rem; translate: 0 -50%; }
  .fresh { animation: land var(--motion-slow) var(--ease-spring) backwards; }
  @keyframes land { from { opacity: 0; scale: 0.86; } }

  /* Niveau de détail, posé par SchemaCanvas selon le zoom. */
  :global([data-lod='mid']) :is(.model, .does), :global([data-lod='far']) :is(.model, .does, strong, .mark) { display: none; }
  :global([data-lod='mid']) strong { font-size: 1.45rem; }
  :global([data-lod='mid']) .word { font-size: 1.3rem; }
  :global([data-lod='mid']) .wide { font-size: 1.15rem; }
  :global([data-lod='mid']) .plate { column-gap: 0.5rem; padding-inline: 0.7rem; grid-template-columns: auto minmax(0, 1fr) auto; border-width: 2.5px; }
  :global([data-lod='mid']) .plate.face { grid-template-columns: auto minmax(0, 1fr) auto; padding: 0.4rem calc(100% - 144px) 0.4rem 10px; column-gap: 0.35rem; }
  :global([data-lod='mid']) .face .icon { zoom: 1; }
  :global([data-lod='far']) .face .icon { scale: 2; }
  /* zoom et non scale : l'icône agrandie garde sa place à côté du nom. */
  :global([data-lod='mid']) .mark { zoom: 1.7; }
  :global([data-lod='mid']) .mark :global(span[aria-hidden]) { display: none; }
  :global([data-lod='mid']) .icon { zoom: 1.2; }
  :global([data-lod='far']) .plate { display: grid; grid-template-columns: 1fr; place-items: center; border-width: 4px; }
  :global([data-lod='far']) .icon { scale: 2.4; }

  :global(.schema .svelte-flow__handle.center) { top: 50%; left: 50%; width: 1px; height: 1px; min-width: 0; min-height: 0; translate: none; transform: none; opacity: 0; pointer-events: none; }
  /* Prises d'où tirer un câble : au survol, sur l'équipement choisi ou au clavier. */
  :global(.schema .svelte-flow__handle.pull) {
    width: 18px; height: 18px; border: 2px solid var(--surface); border-radius: 50%; background: var(--accent); opacity: 0; cursor: crosshair; pointer-events: none;
    transition: opacity var(--motion-fast);
  }
  :global(.schema .svelte-flow__handle.pull)::after { content: ''; position: absolute; inset: -5px; border-radius: 50%; }
  :global(.schema .svelte-flow__handle.pull)::before { content: ''; position: absolute; inset: 3px; background: linear-gradient(var(--surface), var(--surface)) center / 8px 2px no-repeat, linear-gradient(var(--surface), var(--surface)) center / 2px 8px no-repeat; }
  :global(.schema:not([data-linking], [data-lod='far']) .svelte-flow__node:is(:hover, .selected, :focus-visible) .svelte-flow__handle.pull) { opacity: 1; pointer-events: all; }
  @media (forced-colors: active) { .selected, .from { outline-color: Highlight; } .cut { background: none; } }
  @media (prefers-reduced-motion: reduce) { .plate { transition: none; } .fresh { animation: none; } }
</style>
