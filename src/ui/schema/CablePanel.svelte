<script lang="ts">
  import type { Device, RouterDevice, SwitchDevice } from '../../model/types';
  import Field from '../forms/Field.svelte';
  import FieldAlerts from '../forms/FieldAlerts.svelte';
  import { addSorted } from '../forms/helpers';
  import VlanChecks from '../forms/VlanChecks.svelte';
  import VlanIdInput from '../forms/VlanIdInput.svelte';
  import VlanSelect from '../forms/VlanSelect.svelte';
  import { accessRow, portFields, setPortVlan, trunkRow } from '../ports';
  import { alerts, app, dropRoasVlan, fieldAlerts, returnRoasVlan } from '../state.svelte';
  import { cableState } from './cable-state';
  import ImpactBox from './ImpactBox.svelte';
  import { cutWire, editWire, lost, nameOf, schema, select, wireSentence } from './schema.svelte';
  import { holderOf, wireTitle } from './wires';

  /** Un câble : ce qui y passe, écrit dans les réglages des deux équipements. Ses ports et son usage passent par un brouillon à confirmer (DraftCard). */
  let { id }: { id: string } = $props();
  const w = $derived(schema.wireById.get(id));
  const live = (x: string): Device | undefined => app.project?.devices.find((d) => d.id === x);
  const ends = $derived(w ? [w.a, w.b].flatMap((e, i) => { const d = live(e.id); return d ? [{ ...e, d, side: (i ? 'b' : 'a') as 'a' | 'b' }] : []; }) : []);
  /** Bouts sans port connu : rien n'est choisi à la place de l'utilisateur. */
  const holes = $derived(w ? (['a', 'b'] as const).filter((s) => lost(w, s)) : []);
  const list = $derived(ends.flatMap((e) => [...new Set(portFields(e.d, e.port))].flatMap((f) => fieldAlerts(alerts(), e.id, f, true))));

  const state = $derived(w && schema.project && ends.length === 2 && !holes.length ? cableState(schema.project, w, list.map((a) => a.code)) : null);

  /** VLAN de chaque bout d'un trunk, tels que le projet les garde. */
  const carriers = $derived(w?.kind !== 'trunk' ? [] : ends.flatMap((e): { ids: number[]; sw?: SwitchDevice; r?: RouterDevice }[] => {
    if (e.d.kind === 'router') return e.d.roas ? [{ ids: e.d.roas.vlanIds, r: e.d }] : [];
    const row = e.d.trunks[trunkRow(e.d, e.port)];
    return row ? [{ ids: row.allowedVlans, sw: e.d }] : [];
  }));
  const native = $derived(ends[0] ? nativeOf(ends[0].d, ends[0].port) : 1);
  /** Le natif d'un trunk passe même s'il n'est pas coché ; côté routeur, il lui faut sa sous-interface. */
  const nativePasses = $derived(ends.every((e) => nativeOf(e.d, e.port) === native) && carriers.every((c) => !!c.sw || c.ids.includes(native)));
  const access = $derived(ends.find((e) => e.mode === 'access' && e.d.kind === 'switch'));

  function nativeOf(d: Device, port: string): number {
    return d.kind === 'router' ? (d.roas?.nativeVlan ?? 1) : (d.trunks[trunkRow(d, port)]?.nativeVlan ?? 1);
  }
  function setNative(v: number) {
    for (const { d, port } of ends) {
      if (d.kind === 'switch') d.trunks[trunkRow(d, port)].nativeVlan = v;
      else if (d.roas) {
        if (v === 1) delete d.roas.nativeVlan;
        else d.roas.nativeVlan = v;
      }
    }
  }
</script>

{#if w && schema.project && ends.length === 2}
  <h2 id="schema-panel-title" tabindex="-1">{nameOf(w.a.id)} – {nameOf(w.b.id)}</h2>
  <p class="sub">{wireTitle(w, schema.project)}</p>
  <p class="run">{wireSentence(w)}</p>
  <!-- Coupure simulée : plus rien ne passe, et l'analyse plus bas le dit. -->
  {#if state && !schema.gone && (state.passes || state.blocks.length)}
    <p class="state">{#if state.passes}<span><span aria-hidden="true">✓</span> Laisse passer : {state.passes}.</span>{/if}
      {#each state.blocks as text, i (i)}<span><span aria-hidden="true">✕</span> Bloque : {text}.</span>{/each}</p>
  {/if}

  {#if !holes.length && (w.oneSided || w.kind === 'partial')}
    <div class="result loss">
      <p>{w.kind === 'partial' ? 'Les deux ports n’ont pas des usages qui vont ensemble.' : 'Un seul des deux équipements décrit ce câble.'}</p>
    </div>
  {/if}
  {#each holes as s (s)}<div class="result loss"><p>{w[s].port ? `${nameOf(w[s].id)} n’a pas de port ${w[s].port}.` : `Le port de ${nameOf(w[s].id)} n’est pas défini.`}</p></div>{/each}
  <button type="button" class="small" onclick={() => editWire(id)}>{holes.length ? 'Choisir le port' : w.oneSided || w.kind === 'partial' ? 'Accorder les deux bouts' : 'Changer les ports ou l’usage'}</button>

  {#each ends as e (e.side)}
    {#if e.mode === 'routed' && !holes.includes(e.side)}
      {@const holder = holderOf(e.d, e.port)}
      {#if holder}
        <Field label="Adresse de {nameOf(e.id)}">
          {#snippet children(f)}<input class="w-cidr" id={f} type="text" spellcheck="false" placeholder="10.0.0.1/30" bind:value={holder.ip} />{/snippet}
        </Field>
      {/if}
    {/if}
  {/each}

  {#if carriers.length}
    <VlanChecks ids={carriers[0].ids} also={carriers.slice(1).map((c) => c.ids)} vlans={app.project!.vlans} legend="VLAN qui passent"
      native={nativePasses ? native : undefined}
      onremove={(v) => carriers.forEach((c) => c.r && dropRoasVlan(c.r, v))}
      onadd={(v) => carriers.forEach((c) => { if (c.sw) addSorted(c.sw.vlanIds, v); if (c.r) returnRoasVlan(c.r, v); })} />
    <VlanIdInput text="VLAN natif" label="VLAN natif des deux bouts" help="trunkNative" bind:value={() => native, setNative} />
  {:else if access && access.d.kind === 'switch'}
    {@const sw = access.d}
    <Field label="VLAN">
      {#snippet children(f)}<VlanSelect id={f} vlans={app.project!.vlans} bind:value={() => sw.access[accessRow(sw, access.port)]?.vlanId, (v) => {
        setPortVlan(sw, [access.port], v);
        if (app.project!.vlans.some((x) => x.id === v)) addSorted(sw.vlanIds, v);
      }} />{/snippet}
    </Field>
  {/if}
  <FieldAlerts {list} />

  <h3>Comprendre</h3>
  <ImpactBox label="Simuler sa coupure" />

  <div class="actions foot">
    {#each ends as e (e.side)}<button type="button" class="small go" onclick={() => select([e.id])}>{nameOf(e.id)}</button>{/each}
    <button type="button" class="small remove" onclick={() => cutWire(id)}>Supprimer</button>
  </div>
{/if}

<style>
  .state { margin: 0.4rem 0 0.7rem; font-size: 0.9rem; }
  .state > span { display: block; }
</style>
