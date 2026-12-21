<script lang="ts">
  import { onMount, tick } from 'svelte';
  import Field from '../forms/Field.svelte';
  import Segmented from '../forms/Segmented.svelte';
  import type { PortChoice } from './draft';
  import { cancelDraft, confirmDraft, draftMissing, draftReady, draftSide, focusItem, nameOf, pickKind, pickPort, schema } from './schema.svelte';

  /** Câble à confirmer, posé à côté de son tracé, dans les deux vues. Avant « Confirmer », rien n'est enregistré. */
  const d = $derived(schema.draft!);
  const view = $derived(schema.draftView!);
  const missing = $derived(draftMissing());
  const ready = $derived(draftReady());
  let form = $state<HTMLFormElement>();
  let w = $state(0);
  let h = $state(0);
  let why = $state('');

  const GROUPS: { state: PortChoice['state']; label: string }[] = [
    { state: 'free', label: 'Libres' }, { state: 'ready', label: 'Libres, déjà réglés' },
    { state: 'used', label: 'Occupés' }, { state: 'other', label: 'Réglés pour autre chose' },
  ];
  const said = $derived.by(() => {
    if (why) return why;
    if (missing) return `${missing[0].toUpperCase()}${missing.slice(1)}${schema.view === 'ports' ? ', ici ou sur le dessin' : ''}.`;
    return ready ? 'Prêt à enregistrer.' : view.kind ? 'Rien n’a changé.' : 'Ces deux ports ne vont pas ensemble.';
  });

  /** Près du milieu du câble ; parmi les places voisines, celle qui cache le moins les équipements, les deux reliés avant tout. */
  const at = $derived.by(() => {
    const { x, y, zoom } = schema.viewport;
    const [W, H] = [schema.size.w, schema.size.h];
    const mid = schema.draftLine?.mid ?? { x: 0, y: 0 };
    const c = { x: mid.x * zoom + x, y: mid.y * zoom + y };
    const all = [...schema.boxes].map(([id, r]) => ({ weight: draftSide(id) ? 10 : 1, l: r.l * zoom + x, t: r.t * zoom + y, r: r.r * zoom + x, b: r.b * zoom + y }));
    const boxes = all.filter((r) => r.weight > 1);
    const spots = [
      { x: c.x + 24, y: c.y - h / 2 }, { x: c.x - w - 24, y: c.y - h / 2 },
      { x: c.x - w / 2, y: Math.max(...boxes.map((r) => r.b)) + 16 }, { x: c.x - w / 2, y: Math.min(...boxes.map((r) => r.t)) - h - 16 },
      { x: 12, y: H }, { x: W, y: H }, { x: 12, y: 0 }, { x: W, y: 0 },
    ].map((s) => ({ x: Math.max(12, Math.min(s.x, W - w - 60)), y: Math.max(60, Math.min(s.y, H - h - 12)) }));
    const hidden = (s: { x: number; y: number }) => all.reduce((sum, r) =>
      sum + r.weight * Math.max(0, Math.min(r.r, s.x + w) - Math.max(r.l, s.x)) * Math.max(0, Math.min(r.b, s.y + h) - Math.max(r.t, s.y)), 0);
    return spots.reduce((best, s) => (hidden(s) < hidden(best) - 1 ? s : best));
  });

  function confirm(e: SubmitEvent) {
    e.preventDefault();
    why = confirmDraft() ?? '';
    if (!schema.draft && schema.cables[0]) focusItem(schema.cables[0]);
  }
  function drop() {
    const id = d.wire ?? d.a.id;
    cancelDraft();
    focusItem(id);
  }
  onMount(() => {
    // Le premier port à choisir ; aucun : le premier champ.
    void tick().then(() => (form?.querySelector<HTMLElement>('select.empty') ?? form?.querySelector<HTMLElement>('select'))?.focus({ preventScroll: true }));
  });
</script>

<form bind:this={form} class="draft" class:narrow={schema.view === 'net'} data-keep-draft aria-label={d.wire ? 'Câble en cours de modification' : 'Nouveau câble'} bind:offsetWidth={w} bind:offsetHeight={h}
  style:left="{at.x}px" style:top="{at.y}px" onsubmit={confirm}>
  <p class="head"><strong>{d.wire ? 'Modifier le câble' : 'Nouveau câble'}</strong> <small>Pas encore enregistré</small></p>
  <div class="ends">
    {#each ['a', 'b'] as const as side (side)}
      <Field label="Port de {nameOf(d[side].id)}">
        {#snippet children(f)}
          <select id={f} class:empty={!d[side].port} value={d[side].port} onchange={(e) => (why = pickPort(side, e.currentTarget.value) ?? '')}>
            <option value="">Choisir le port</option>
            {#each GROUPS as g (g.state)}
              {@const list = view[side].filter((c) => c.state === g.state)}
              {#if list.length}
                <optgroup label={g.label}>
                  {#each list as c (c.port)}<option value={c.port} disabled={g.state === 'used' || g.state === 'other'}>{c.port}{c.said ? ` (${c.said})` : ''}</option>{/each}
                </optgroup>
              {/if}
            {/each}
          </select>
        {/snippet}
      </Field>
    {/each}
  </div>
  {#if view.uses.length > 1}
    <div class="stack">
      <span class="field-label">Usage</span>
      <Segmented label="Usage du câble" options={view.uses} bind:value={() => view.kind, pickKind} />
    </div>
  {/if}
  <p class="say" class:refused={!!why} role="status">{said}</p>
  <div class="actions">
    <button type="button" class="small cancel" onclick={drop}>Annuler</button>
    <button class="small primary" disabled={!ready}>Confirmer</button>
  </div>
</form>

<style>
  .draft {
    position: absolute; z-index: 6; box-sizing: border-box; width: 24rem; max-width: calc(100% - 1.5rem); padding: 0.7rem 0.9rem;
    border: 1.5px dashed var(--accent); border-radius: 8px; background: var(--surface);
  }
  /* Vue « Réseau » : les équipements sont étroits, une carte étroite tient à côté d'eux. */
  .narrow { width: 16rem; }
  .narrow .ends { grid-template-columns: 1fr; }
  .head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 0.6rem; margin: 0 0 0.4rem; }
  .head small { color: var(--muted); }
  .ends { display: grid; grid-template-columns: 1fr 1fr; gap: 0.6rem; margin-bottom: 0.4rem; }
  .ends select { width: 100%; }
  .empty { border-style: dashed; border-color: var(--accent); }
  .say { margin: 0.4rem 0 0; font-size: 0.88rem; }
  .refused { color: var(--danger); }
  .actions { justify-content: flex-end; margin: 0.5rem 0 0; }
</style>
