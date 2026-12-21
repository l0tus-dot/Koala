<script lang="ts">
  import { Background, BackgroundVariant, ConnectionMode, MiniMap, SvelteFlow, useSvelteFlow, type OnConnectEnd } from '@xyflow/svelte';
  import '@xyflow/svelte/base.css';
  import { onMount, tick } from 'svelte';
  import type { Place } from '../../model/types';
  import { fade } from 'svelte/transition';
  import { DEVICE_KINDS } from '../devices';
  import { redo, undo } from '../history.svelte';
  import { ms } from '../motion/motion';
  import { facePorts } from '../ports';
  import { alerts } from '../state.svelte';
  import AddMenu from './AddMenu.svelte';
  import CableEdge from './CableEdge.svelte';
  import CableLine from './CableLine.svelte';
  import DeviceNode from './DeviceNode.svelte';
  import DraftCard from './DraftCard.svelte';
  import DraftLine from './DraftLine.svelte';
  import { GRID } from './layout';
  import { portRefusal } from './link-edit';
  import PortLine from './PortLine.svelte';
  import { add, cancelDraft, draftSide, editWire, enter, focusItem, halt, link, lost, nameOf, pickPort, placed, removeSelection, schema, select, sizeOf, startLink, stopLink, sync, wireSentence } from './schema.svelte';
  import { wireText, wireTitle } from './wires';
  import ZoneLayer from './ZoneLayer.svelte';

  const flow = useSvelteFlow();
  const nodeTypes = { device: DeviceNode };
  const edgeTypes = { cable: CableEdge };
  let box = $state<HTMLElement>();
  const FIT = { padding: { x: '48px', top: '84px', bottom: '76px' }, maxZoom: 1 } as const;

  // Vue gardée d'un passage à l'autre sur le même projet ; sinon, tout le réseau.
  const known = enter();

  onMount(() => {
    schema.camera = {
      center: (ids) => {
        const at = schema.nodes.filter((n) => ids.includes(n.id));
        if (at.length === 1) void flow.setCenter(at[0].position.x, at[0].position.y, { zoom: Math.max(0.9, Math.min(1.2, flow.getZoom())), duration: ms('--motion-travel') });
        else if (at.length) void flow.fitView({ ...FIT, nodes: at, duration: ms('--motion-travel') });
      },
      // Une vue à peine déplacée : juste de quoi montrer l'équipement entier, au-dessus des aides du bas.
      reveal: (id) => {
        const n = schema.nodes.find((x) => x.id === id);
        if (!n) return;
        const r = box!.getBoundingClientRect();
        const { x, y, zoom } = flow.getViewport();
        const [w, h] = [(sizeOf(id).w / 2) * zoom, (sizeOf(id).h / 2) * zoom];
        const [cx, cy] = [n.position.x * zoom + x, n.position.y * zoom + y];
        const dx = Math.max(0, 24 - (cx - w)) - Math.max(0, cx + w - (r.width - 72));
        const dy = Math.max(0, 24 - (cy - h)) - Math.max(0, cy + h - (r.height - 96));
        if (dx || dy) void flow.setViewport({ x: x + dx, y: y + dy, zoom }, { duration: ms('--motion-travel') });
      },
      fit: () => void flow.fitView({ ...FIT, duration: ms('--motion-travel') }),
      zoom: (by) => void flow.setZoom(flow.getZoom() * (by > 0 ? 1.35 : 1 / 1.35), { duration: ms('--motion-base') }),
      toFlow: (p) => flow.screenToFlowPosition(p, { snapToGrid: false }),
      middle: () => {
        const r = box!.getBoundingClientRect();
        return flow.screenToFlowPosition({ x: r.x + r.width / 2, y: r.y + r.height / 2 }, { snapToGrid: false });
      },
    };
    return () => {
      clearTimeout(wait);
      clearTimeout(hold);
      schema.camera = null;
      schema.menu = null;
      schema.bubble = null;
      schema.hover = null;
      cancelDraft();
      stopLink();
      halt();
    };
  });

  // Le projet a changé, ici ou ailleurs (formulaires, annulation) : le tableau suit.
  $effect(() => {
    void schema.project;
    void alerts();
    sync();
  });

  /* ---------- Tirer un câble ---------- */

  const at = (e: MouseEvent | TouchEvent): Place => {
    const p = 'changedTouches' in e ? e.changedTouches[0] : e;
    return { x: p.clientX, y: p.clientY };
  };
  /** Équipement sous ce point de l'écran. */
  const under = (p: Place): string | null =>
    document.elementsFromPoint(p.x, p.y).find((el) => box?.contains(el) && el.closest('.svelte-flow__node'))?.closest<HTMLElement>('.svelte-flow__node')?.dataset.id ?? null;

  /** Port dessiné sous ce point : son équipement, son emplacement, et son nom s'il en a un. */
  type Spot = { id: string; key: string; port?: string };
  const jackOf = (el: Element | null | undefined): Spot | null => {
    const jack = el?.closest<HTMLElement>('[data-jack]');
    const id = jack?.closest<HTMLElement>('.svelte-flow__node')?.dataset.id;
    return jack && id ? { id, key: jack.dataset.jack!, port: jack.dataset.port } : null;
  };
  const jackAt = (p: Place): Spot | null => jackOf(document.elementsFromPoint(p.x, p.y).find((el) => box?.contains(el) && el.closest('[data-jack]')));

  let hold: ReturnType<typeof setTimeout> | undefined;
  function say(p: Place, text: string, refused: boolean, stay = false) {
    clearTimeout(hold);
    const r = box!.getBoundingClientRect();
    // Un refus se lit aussi, une fois : la bulle redessinée à chaque mouvement ne le répète pas.
    if (refused && schema.bubble?.text !== text) schema.said = text;
    schema.bubble = { x: Math.min(p.x - r.x, r.width - 280), y: p.y - r.y, text, refused };
    if (stay) hold = setTimeout(() => (schema.bubble = null), 6000);
  }
  const NO_PORT = 'Cet emplacement est celui d’un câble sans port défini : choisis un port numéroté.';
  function aim(p: Place) {
    const from = schema.linkFrom;
    if (!from) return;
    const to = under(p);
    schema.target = to === from ? null : to;
    schema.targetPort = null;
    if (schema.linkPort) {
      schema.pointer = flow.screenToFlowPosition(p, { snapToGrid: false });
      const jack = jackAt(p);
      if (schema.target && jack?.id === to) {
        if (!jack.port) return say(p, NO_PORT, true);
        schema.targetPort = jack.port;
      }
      if (!schema.target && jack && jack.key !== schema.linkPort) return say(p, 'Un équipement ne se relie pas à lui-même.', true);
    }
    if (!schema.target) return void (schema.bubble = null);
    if (schema.linkPort) {
      const [a, b, to] = [schema.byId.get(from)!, schema.byId.get(schema.target)!, schema.targetPort];
      const why = to ? portRefusal(schema.project!, a, schema.linkPort, b, to) : schema.verdicts?.get(b.id);
      return say(p, why ?? `${nameOf(from)} port ${schema.linkPort} → ${nameOf(b.id)}${to ? ` port ${to}` : ', port à choisir ensuite'}`, !!why);
    }
    const why = schema.verdicts?.get(schema.target);
    say(p, why ?? `${nameOf(from)} vers ${nameOf(schema.target)}, ports à choisir ensuite`, !!why);
  }
  function finish(from: string, to: string | null, p: Place) {
    const port = schema.linkPort;
    const jack = port ? jackAt(p) : null;
    stopLink();
    if (!to) return void (schema.bubble = null);
    if (to === from) {
      schema.said = 'Câble abandonné.';
      return void (schema.bubble = null);
    }
    if (jack?.id === to && !jack.port) return say(p, NO_PORT, true, true);
    const why = link(from, to, port ? { from: port, to: jack?.id === to ? jack.port : undefined } : undefined);
    if (why) say(p, why, true, true);
    else schema.bubble = null;
  }
  const onconnectend: OnConnectEnd = (e, state) => {
    const from = schema.linkFrom ?? state.fromNode?.id;
    if (!from) return;
    const p = at(e);
    const to = under(p);
    finish(from, to, p);
    // Lâché dans le vide : l'équipement à relier se crée là.
    if (!to && box?.contains(document.elementFromPoint(p.x, p.y))) openMenu(p, from);
  };
  function openMenu(p: Place, from: string | null = null, port: string | null = null) {
    const r = box!.getBoundingClientRect();
    schema.menu = { x: Math.min(p.x - r.x, r.width - 190), y: Math.min(p.y - r.y, r.height - 130), at: flow.screenToFlowPosition(p, { snapToGrid: false }), from, port };
  }

  /* ---------- Vue « Ports » : tirer un câble d'un port, lire un port ou un câble ---------- */

  let press: { at: Place; spot: Spot; moved: boolean } | null = null;
  const wireAt = (s: Spot) => schema.plugged.get(`${s.id} ${s.key}`)?.wire;
  const taken = (s: Spot): string => `${s.port ?? 'Ce port'} de ${nameOf(s.id)} est déjà occupé : ${wireSentence(wireAt(s)!, schema.plugged.get(`${s.id} ${s.key}`)!.side)}.`;

  function onpointerdown(e: PointerEvent) {
    const spot = e.button === 0 ? jackOf(e.target as Element) : null;
    press = spot && !schema.linkFrom ? { at: at(e), spot, moved: false } : null;
  }
  function onpointermove(e: PointerEvent) {
    const p = at(e);
    if (press && !press.moved && Math.hypot(p.x - press.at.x, p.y - press.at.y) > 4) {
      press.moved = true;
      tip = null;
      if (wireAt(press.spot)) say(p, taken(press.spot), true, true);
      else if (press.spot.port) startLink(press.spot.id, true, press.spot.port);
    }
    if (schema.linkFrom) aim(p);
    else if (schema.view === 'ports') read(e);
  }
  function onpointerup(e: PointerEvent) {
    if (!press?.moved || !schema.linkFrom || !schema.byDrag) return;
    const [p, from, port] = [at(e), schema.linkFrom, schema.linkPort];
    const to = under(p);
    finish(from, to, p);
    if (!to && box?.contains(document.elementFromPoint(p.x, p.y))) openMenu(p, from, port);
  }
  /** Clic sur un port : choisit son câble, ou commence (puis termine) un câble sans garder le bouton enfoncé. */
  function onjack(e: MouseEvent) {
    const spot = jackOf(e.target as Element);
    const dragged = press?.moved;
    press = null;
    if (!spot) return;
    e.stopPropagation();
    if (dragged) return;
    const side = draftSide(spot.id);
    if (side) {
      const why = spot.port ? pickPort(side, spot.port) : NO_PORT;
      if (why) say(at(e), why, true, true);
      else schema.bubble = null;
      return;
    }
    cancelDraft();
    const wire = wireAt(spot);
    if (schema.linkFrom) finish(schema.linkFrom, spot.id, at(e));
    else if (wire) {
      if (spot.port) select([], [wire.id]);
      else editWire(wire.id);
    } else startLink(spot.id, false, spot.port!);
  }

  /** Ce que dit le port ou le câble sous le pointeur. */
  let tip = $state.raw<{ x: number; y: number; text: string; more: string } | null>(null);
  let over = '';
  /** État du port sous le pointeur, relu seulement quand on change de port. */
  let stateOf: { key: string; project?: unknown; said?: string } = { key: '' };
  function read(e: PointerEvent) {
    const spot = jackOf(e.target as Element);
    const wire = spot ? wireAt(spot) : schema.wireById.get((e.target as Element).closest<HTMLElement>('.svelte-flow__edge')?.dataset.id ?? '');
    const now = spot ? `${spot.id} ${spot.key}` : (wire?.id ?? '');
    if (now !== over) {
      if (spot) hover(wire ? { wire: wire.id } : null);
      else if (!wire) {
        const device = under(at(e));
        hover(device ? { device } : null);
      }
      over = now;
    }
    if (!now || schema.moving) return void (tip = null);
    const r = box!.getBoundingClientRect();
    if (now !== stateOf.key || schema.project !== stateOf.project) stateOf = { key: now, project: schema.project, said: spot?.port && schema.project ? facePorts(schema.project, schema.byId.get(spot.id)!).find((x) => x.name === spot.port)?.said : '' };
    const state = stateOf.said;
    const side = spot && wire ? schema.plugged.get(`${spot.id} ${spot.key}`)!.side : 'a';
    const hole = wire && (lost(wire, 'a') || lost(wire, 'b'));
    tip = {
      x: Math.min(e.clientX - r.x, r.width - 330), y: Math.min(e.clientY - r.y, r.height - 90),
      text: wire ? wireSentence(wire, side) : `${nameOf(spot!.id)} port ${spot!.port} : libre`,
      more: hole ? 'Clique pour choisir le port' : wire ? `${spot?.port ? 'Occupé. ' : ''}${wireTitle(wire, schema.project!)}, ${wireText(wire)}` : `${state![0].toUpperCase()}${state!.slice(1)}. Tire un câble d’ici`,
    };
  }

  /* ---------- Brouillon : ce qui l'annule ---------- */

  // Autre chose de choisi que ce câble et ses deux équipements : on est passé à autre chose.
  $effect(() => {
    const d = schema.draft;
    if (d && (schema.devices.some((id) => !draftSide(id)) || schema.cables.some((id) => id !== d.wire))) cancelDraft();
  });
  /** Clic ailleurs. Dans le dessin, un appui peut commencer un déplacement de la vue : les clics y sont jugés à part (onpaneclick, sélection). */
  function outside(e: Event) {
    if (schema.draft && !(e.target as Element).closest?.('[data-keep-draft], .svelte-flow__pane, .svelte-flow__node, .svelte-flow__edge, .svelte-flow__minimap')) cancelDraft();
  }
  function onescape(e: KeyboardEvent) {
    const d = schema.draft;
    if (!d || e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    cancelDraft();
    focusItem(d.wire ?? d.a.id);
  }

  /* ---------- Survol ---------- */

  let wait: ReturnType<typeof setTimeout> | undefined;
  /** Un instant d'attente : traverser le schéma ne fait pas clignoter le réseau. */
  function hover(x: typeof schema.hover) {
    clearTimeout(wait);
    if (schema.moving || schema.linkFrom || schema.draft) return;
    wait = setTimeout(() => (schema.hover = x), x ? 110 : 60);
  }

  /* ---------- Clavier ---------- */

  const focused = (): string | undefined => document.activeElement?.closest<HTMLElement>('.svelte-flow__node')?.dataset.id;
  function onkeydown(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).closest('input, select, textarea')) return;
    const id = focused();
    // Câble en cours : Suppr n'emporte pas l'équipement dont il part.
    if (schema.draft && (e.key === 'Delete' || e.key === 'Backspace')) return e.preventDefault();
    if (e.key === 'Escape') {
      if (schema.linkFrom) schema.said = 'Câble abandonné.';
      stopLink();
      schema.menu = null;
      schema.bubble = null;
      return;
    }
    if (schema.linkFrom && id && (e.key === 'Enter' || e.key === ' ')) {
      const r = document.activeElement!.getBoundingClientRect();
      finish(schema.linkFrom, id, { x: r.x, y: r.bottom + 8 });
    } else if ((e.key === 'l' || e.key === 'L') && (id ?? schema.devices[0]) && (id || !(e.target as Element).closest('button'))) startLink(id ?? schema.devices[0]);
    else if ((e.key === 'Delete' || e.key === 'Backspace') && !(e.target as Element).closest('button:not(.svelte-flow__node *)')) removeSelection();
    else if (e.key === 'Enter' && ((id && schema.devices.includes(id)) || schema.cables.includes(document.activeElement?.closest<HTMLElement>('.svelte-flow__edge')?.dataset.id ?? ''))) {
      schema.panel = true;
      void tick().then(() => document.getElementById('schema-panel-title')?.focus());
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }
  /** Annuler, rétablir : avant l'annulation des messages (ToastStack), et jamais pendant la saisie d'un texte. */
  function onhistory(e: KeyboardEvent) {
    const key = e.key.toLowerCase();
    if (!(e.ctrlKey || e.metaKey) || e.altKey || (key !== 'z' && key !== 'y')) return;
    if ((e.target as Element).closest?.('input:not([type="checkbox"], [type="radio"]), textarea, dialog')) return;
    e.preventDefault();
    e.stopPropagation();
    // Un brouillon n'est pas une étape : l'annuler ne touche pas à ce qui est enregistré.
    if (schema.draft) return cancelDraft();
    const back = key === 'z' && !e.shiftKey;
    const label = back ? undo() : redo();
    schema.said = label ? `${back ? 'Annulé' : 'Rétabli'} : ${label}.` : `Rien à ${back ? 'annuler' : 'rétablir'}.`;
  }

  const A11Y = {
    'node.a11yDescription.default': 'Entrée pour choisir l’équipement, flèches pour le déplacer, L pour tirer un câble, Suppr pour le supprimer, Échap pour renoncer.',
    'node.a11yDescription.keyboardDisabled': '',
    'node.a11yDescription.ariaLiveMessage': () => 'Équipement déplacé.',
    'edge.a11yDescription.default': 'Entrée pour choisir le câble, Suppr pour le débrancher, Échap pour renoncer.',
    'minimap.ariaLabel': 'Vue d’ensemble du schéma', 'handle.ariaLabel': 'Tirer un câble',
  };
</script>

<svelte:window onkeydowncapture={(e) => { onescape(e); onhistory(e); }} onpointerdowncapture={outside} onclickcapture={(e) => { if (!e.detail) outside(e); }} {onpointerup} onpointercancel={() => { press = null; if (schema.linkPort) stopLink(); }} />

<!-- Raccourcis délégués : les touches viennent des équipements et des câbles, qui sont interactifs. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div class="schema" bind:this={box} bind:clientWidth={schema.size.w} bind:clientHeight={schema.size.h} role="application" aria-label="Schéma du réseau" tabindex="-1" data-lod={schema.lod} data-linking={schema.linkFrom ? '' : undefined}
  data-linking-port={schema.linkPort ?? (schema.draft ? '' : undefined)}
  onkeydowncapture={onkeydown} onpointerdowncapture={onpointerdown} {onpointermove} onpointerleave={() => { tip = null; over = ''; if (!press?.moved) press = null; }} onclickcapture={onjack}
  ondblclick={(e) => { if ((e.target as Element).classList.contains('svelte-flow__pane')) openMenu(at(e)); }}
  ondragover={(e) => { if (e.dataTransfer?.types.includes('application/x-koala')) e.preventDefault(); }}
  ondrop={(e) => {
    const kind = DEVICE_KINDS.find((k) => k.kind === e.dataTransfer?.getData('application/x-koala'))?.kind;
    if (!kind) return;
    e.preventDefault();
    e.stopPropagation();
    add(kind, flow.screenToFlowPosition(at(e), { snapToGrid: false }));
  }}>
  <SvelteFlow bind:nodes={schema.nodes} bind:edges={schema.edges} bind:viewport={schema.viewport} {nodeTypes} {edgeTypes} nodeOrigin={[0.5, 0.5]}
    fitView={!known} fitViewOptions={FIT} minZoom={schema.view === 'ports' ? 0.04 : 0.08} maxZoom={2} snapGrid={[GRID, GRID]}
    connectionMode={ConnectionMode.Loose} connectionLineComponent={CableLine} clickConnect={false} connectionDragThreshold={4} onbeforeconnect={() => false}
    onconnectstart={(_, { nodeId }) => { if (nodeId) startLink(nodeId, true); }} {onconnectend}
    onbeforedelete={async () => false} zoomOnDoubleClick={false} elevateEdgesOnSelect={false} elevateNodesOnSelect={false} ariaLabelConfig={A11Y} attributionPosition="bottom-right"
    onnodeschange={(changes) => {
      const done = changes.getByType('position').filter((c) => c.dragging === false).map((c) => c.id);
      if (done.length) queueMicrotask(() => placed(done));
    }}
    onnodedragstart={() => { schema.moving = true; schema.hover = null; schema.menu = null; }} onnodedragstop={() => (schema.moving = false)}
    onselectiondragstart={() => (schema.moving = true)} onselectiondragstop={() => (schema.moving = false)}
    onnodeclick={({ node, event }) => { const [from, p] = [schema.linkFrom, at(event)]; if (from && !schema.byDrag) void tick().then(() => finish(from, node.id, p)); }}
    onpaneclick={() => { cancelDraft(); stopLink(); schema.menu = null; schema.bubble = null; }}
    onnodepointerenter={({ node }) => hover({ device: node.id })} onnodepointerleave={() => hover(null)}
    onedgepointerenter={({ edge }) => hover({ wire: edge.id })} onedgepointerleave={() => hover(null)}>
    <!-- Grille seulement pendant un déplacement : elle montre où l'équipement s'aligne. -->
    {#if schema.moving}<Background variant={BackgroundVariant.Dots} gap={GRID * 2} size={1.4} />{/if}
    <ZoneLayer />
    {#if schema.linkPort}<PortLine />{/if}
    <DraftLine />
    {#if schema.mapShown && schema.nodes.length}
      <MiniMap position="bottom-left" pannable zoomable width={180} height={120} nodeBorderRadius={14}
        nodeClass={(n) => `${schema.byId.get(n.id)?.kind ?? ''}${n.selected ? ' on' : ''}${schema.lit && !schema.lit.devices.has(n.id) ? ' off' : ''}`} />
    {/if}
  </SvelteFlow>

  {#if schema.bubble}
    <p class="bubble" class:refused={schema.bubble.refused} style:left="{schema.bubble.x}px" style:top="{schema.bubble.y}px" transition:fade={{ duration: ms('--motion-fast') }}>{schema.bubble.text}</p>
  {/if}
  {#if tip && !schema.bubble}<p class="bubble tip" style:left="{tip.x}px" style:top="{tip.y}px">{tip.text}<small>{tip.more}</small></p>{/if}
  {#if schema.draft}<DraftCard />
  {:else if schema.linkFrom && !schema.byDrag}
    <p class="strip">Câble depuis <strong>{nameOf(schema.linkFrom)}{schema.linkPort ? ` port ${schema.linkPort}` : ''}</strong> : choisis {schema.linkPort ? 'le port' : 'l’équipement'} à relier. <button type="button" class="small cancel" onclick={stopLink}>Renoncer</button></p>
  {:else if schema.view === 'ports' && schema.nodes.length}
    {@const chosen = schema.cables.length === 1 ? schema.wireById.get(schema.cables[0]) : undefined}
    <p class="strip" class:chosen={!!chosen}>{#if chosen}<strong>{wireSentence(chosen)}</strong>
      {:else}<span class="key used"></span>occupé <span class="key"></span>libre{#if schema.wires.some((w) => lost(w, 'a') || lost(w, 'b'))} <span class="key missing">?</span>port non défini{/if}{/if}</p>
  {:else if schema.nodes.length === 1}
    <p class="strip">Ajoute un deuxième équipement : tire un trait depuis le bord de <strong>{nameOf(schema.nodes[0].id)}</strong> et lâche-le où tu veux.</p>
  {:else if schema.nodes.length > 1 && !schema.edges.length}
    <p class="strip">Relie-les : passe sur un équipement, puis tire un trait depuis l’un de ses points verts jusqu’à un autre.</p>
  {/if}
  {#if !schema.nodes.length && !schema.menu}
    <div class="empty">
      <h2>Ton réseau commence ici</h2>
      <p>Pose un premier équipement. Tu en tireras ensuite un câble vers le suivant.</p>
      <div class="actions">
        {#each DEVICE_KINDS as k, i (k.kind)}<button type="button" class:primary={!i} onclick={() => add(k.kind, { x: 0, y: 0 })}>Poser {k.one}</button>{/each}
      </div>
    </div>
  {/if}
  {#if schema.menu}{#key schema.menu}<AddMenu menu={schema.menu} onclose={(back) => { schema.menu = null; if (back) box?.focus(); }} />{/key}{/if}
</div>

<style>
  .schema { container: schema / inline-size; outline: none; position: relative; min-width: 0; min-height: 0; overflow: hidden; background: var(--bg); --xy-background-color: transparent; }
  /*
   * Ordre des calques du dessin, du fond vers le dessus : il ne se règle qu'ici. Sans lui, la bibliothèque empile selon l'ordre
   * du code : un nom de zone resté avec son cadre passerait sous les câbles et sous leurs étiquettes.
   * Restent au-dessus, par la bibliothèque : le câble en train d'être tiré (1001) et le cadre d'un groupe choisi (2000).
   */
  .schema { --layer-zone-frame: 1; --layer-cable: 2; --layer-device: 3; --layer-zone-name: 4; }
  .schema :global(.svelte-flow__viewport-back) { z-index: var(--layer-zone-frame); }
  .schema :global(.svelte-flow__edges) { position: absolute; z-index: var(--layer-cable); }
  .schema :global(.svelte-flow__nodes) { position: absolute; z-index: var(--layer-device); }
  .schema :global(.svelte-flow__viewport-front) { z-index: var(--layer-zone-name); }
  .schema :global(.svelte-flow__node) { border-radius: 6px; cursor: grab; }
  .schema :global(.svelte-flow__node.dragging) { cursor: grabbing; }
  .schema :global(.svelte-flow__node:focus-visible) { outline: 3px solid var(--accent); outline-offset: 4px; }
  .schema :global(.svelte-flow__edge) { cursor: pointer; outline: none; }
  .schema :global(.svelte-flow__background circle) { fill: var(--field-border); opacity: 0.6; }
  .schema :global(:is(.svelte-flow__selection, .svelte-flow__selection-wrapper .selection, .svelte-flow__nodesselection-rect)) { background: color-mix(in srgb, var(--accent) 8%, transparent); border: 1.5px dashed var(--accent); border-radius: 6px; }
  .schema[data-linking] :global(.svelte-flow__node) { cursor: crosshair; }
  .schema :global(.svelte-flow__attribution) { padding: 0.1rem 0.4rem; background: none; font-size: 0.7rem; }
  .schema :global(.svelte-flow__attribution a) { color: var(--muted); }
  .schema :global(.svelte-flow__minimap) { margin: 0.75rem; border: 1px solid var(--border); border-radius: 6px; background: var(--surface); overflow: hidden; }
  .schema :global(.svelte-flow__minimap-mask) { fill: color-mix(in srgb, var(--bg) 72%, transparent); stroke: var(--accent); stroke-width: 1.5; vector-effect: non-scaling-stroke; }
  .schema :global(.svelte-flow__minimap-node) { fill: var(--switch-tint); stroke: none; }
  .schema :global(.svelte-flow__minimap-node.router) { fill: var(--text); }
  .schema :global(.svelte-flow__minimap-node.off) { opacity: 0.25; }
  .schema :global(.svelte-flow__minimap-node.on) { fill: var(--accent); stroke: var(--accent); stroke-width: 24; }
  .bubble {
    position: absolute; z-index: 6; margin: 1.1rem 0 0 0.9rem; max-width: 17rem; padding: 0.35rem 0.6rem; border-radius: 6px; background: var(--marker); color: var(--marker-ink);
    font-size: 0.88rem; font-weight: 600; pointer-events: none;
  }
  .tip { max-width: 22rem; border: 1px solid var(--accent); background: var(--surface); color: var(--text); }
  .tip small { display: block; font-weight: 400; color: var(--muted); }
  .key { display: inline-grid; place-items: center; width: 14px; height: 16px; margin: 0 0.35rem 0 0.7rem; vertical-align: -3px; border: 1.5px solid var(--field-border); border-radius: 3px; font-size: 11px; font-weight: 700; }
  .key:first-child { margin-left: 0; }
  .key.used { border-color: var(--text); background: var(--text); }
  .key.missing { border: 1.5px dashed var(--warn); color: var(--warn); }
  .bubble.refused { background: var(--danger-bg); color: var(--danger); border: 1px solid var(--danger); }
  .strip {
    position: absolute; z-index: 5; left: 50%; bottom: 1rem; translate: -50% 0; margin: 0; width: max-content; max-width: calc(100% - 26rem); padding: 0.45rem 0.8rem;
    border: 1px solid var(--border); border-radius: 6px; background: var(--surface); font-size: 0.9rem;
  }
  /* Tableau étroit (fenêtre de 1024 px, panneaux ouverts) : la bande passe en haut, sur toute la largeur. */
  @container schema (width < 46rem) { .strip { top: 3.4rem; bottom: auto; max-width: calc(100% - 2rem); } }
  .chosen { max-width: calc(100% - 2rem); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .empty { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; text-align: center; padding: 1rem; pointer-events: none; }
  .empty h2 { font-size: 1.5rem; }
  .empty p { max-width: 30rem; margin: 0.4rem 0 0.8rem; color: var(--muted); }
  .empty .actions { align-items: stretch; }
  .empty button { pointer-events: all; }
</style>
