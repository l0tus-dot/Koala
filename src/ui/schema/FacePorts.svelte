<script lang="ts">
  import type { Device } from '../../model/types';
  import { fiberOf } from '../fibres';
  import { facePorts } from '../ports';
  import { FACE } from './face';
  import { portsFrom } from './link-edit';
  import PatchPath from './PatchPath.svelte';
  import { draftSide, schema } from './schema.svelte';
  import { touches } from './wires';

  /**
   * Ports d'une façade, chacun à sa place, et bout des câbles jusqu'à eux. Plein : occupé ; creux : libre ; « ? » : câble
   * sans port connu. Les gestes sont dans SchemaCanvas ; au clavier, le panneau du câble donne les mêmes choix.
   */
  let { device }: { device: Device } = $props();
  const face = $derived(schema.faces.get(device.id)!);
  const state = $derived(new Map(schema.project ? facePorts(schema.project, device).map((p) => [p.name, p]) : []));
  const side = $derived(draftSide(device.id));
  /** Ports qui peuvent recevoir le câble en cours : brouillon, ou trait que l'on tire. */
  const able = $derived(side ? new Set(schema.draftView?.[side].filter((c) => c.state === 'free' || c.state === 'ready').map((c) => c.port)) : schema.linkPort && schema.linkFrom && schema.linkFrom !== device.id && schema.project
    ? portsFrom(schema.project, schema.byId.get(schema.linkFrom)!, schema.linkPort, device).ports : null);
  const jacks = $derived(face.jacks.map((j) => {
    const plug = schema.plugged.get(`${device.id} ${j.key}`);
    const vlan = state.get(j.port)?.vlan;
    const fiber = vlan === undefined || !schema.project ? null : fiberOf(schema.project.vlans, vlan);
    return { ...j, plug, kind: state.get(j.port)?.kind ?? 'free', strand: fiber && `var(--fiber-${fiber})`, lit: !!plug && !!schema.lit?.wires.has(plug.wire.id) };
  }));
</script>

<div class="ports" aria-hidden="true">
  {#each jacks as j (j.key)}
    <span class="jack nodrag nopan {j.kind}" class:used={!!j.plug && !j.missing} class:missing={j.missing} class:lit={j.lit} class:wide={j.row === null}
      class:able={able?.has(j.port)} class:aimed={schema.target === device.id && schema.targetPort === j.port}
      class:origin={(schema.linkFrom === device.id && schema.linkPort === j.port) || (!!side && !j.missing && schema.draft?.[side].port === j.port)}
      data-jack={j.key} data-port={j.missing ? undefined : j.port} data-used={j.plug ? '' : undefined}
      style:left="{face.w / 2 + j.x - j.w / 2}px" style:top="{face.h / 2 + j.y - j.h / 2}px" style:width="{j.w}px" style:height="{j.h}px" style:--strand={j.strand}>{j.label}</span>
  {/each}
  <svg class="stubs" width={face.w} height={face.h} style:translate="-1.5px -1.5px">
    <g transform="translate({face.w / 2} {face.h / 2})">
      {#each jacks as j (j.key)}
        {@const stub = j.plug && schema.patches.get(j.plug.wire.id)?.stubs[j.plug.side]}
        {#if j.plug && stub}
          <g class:dim={(schema.lit && !j.lit) || schema.draft?.wire === j.plug.wire.id} class:cut={schema.broken && (schema.cables.includes(j.plug.wire.id) || schema.devices.some((x) => touches(j.plug!.wire, x)))}>
            {#if j.lit}<path class="glow" d={stub} />{/if}
            <PatchPath wire={j.plug.wire} d={stub} />
          </g>
        {/if}
      {/each}
    </g>
  </svg>
</div>

<style>
  .ports { position: absolute; inset: 0; }
  .jack {
    position: absolute; display: grid; place-items: center; box-sizing: border-box; margin: -1.5px; border: 1.5px solid var(--field-border); border-radius: 4px;
    background: var(--surface); color: var(--text); font-size: 14px; line-height: 1; font-variant-numeric: tabular-nums; cursor: crosshair;
  }
  .wide { font-size: 13px; }
  /* Languette de la prise : la silhouette d'un port réseau, libre ou non. */
  .jack::after { content: ''; position: absolute; left: 22%; right: 22%; bottom: 2.5px; height: 4px; border-radius: 1px; background: var(--strand, var(--border)); }
  .free:not(.used)::after { opacity: 0.6; }
  .trunk:not(.used)::after { background: repeating-linear-gradient(90deg, var(--text) 0 3px, transparent 3px 5px); }
  .park:not(.used) { border-style: dotted; color: var(--muted); }
  /* Occupé : prise pleine, numéro en clair sur foncé. */
  .used { border-color: var(--text); background: var(--text); color: var(--surface); font-weight: 600; cursor: pointer; }
  .used::after { display: none; }
  .missing { border: 2px dashed var(--warn); background: var(--warn-bg); color: var(--warn); font-weight: 700; font-size: 17px; cursor: pointer; }
  .missing::after { display: none; }
  .jack:hover:not(.used, .missing) { border-color: var(--accent); background: var(--marker); color: var(--marker-ink); }
  .lit:not(.missing) { border-color: var(--accent); background: var(--accent); color: var(--surface); }
  .lit { outline: 2.5px solid var(--accent); outline-offset: 1.5px; }
  /* Câble en cours : les ports qui vont ressortent, les autres s'effacent. */
  .able { border: 2px solid var(--accent); }
  :global([data-linking-port]) .jack:not(.able, .origin) { opacity: 0.35; }
  .aimed.able, .origin { border-color: var(--accent); background: var(--marker-2); color: var(--marker-ink); font-weight: 700; }
  .jack.aimed:not(.able) { opacity: 1; outline: 2.5px solid var(--danger); }
  .stubs { position: absolute; inset: 0; overflow: visible; pointer-events: none; }
  .stubs path { fill: none; }
  .glow { stroke: var(--accent); stroke-width: 12; }
  .dim { opacity: 0.12; }
  .cut :global(.sheath) { stroke: var(--danger); stroke-dasharray: 6 7; }
  .cut :global(:is(.strand, .hollow)) { display: none; }
  :global([data-lod='mid']) .jack { font-size: 20px; letter-spacing: -0.04em; }
  :global([data-lod='mid']) .wide { font-size: 17px; }
  :global([data-lod='far']) .jack { font-size: 0; }
  @media (forced-colors: active) { .used, .lit:not(.missing) { forced-color-adjust: none; } .stubs { forced-color-adjust: none; } }
</style>
