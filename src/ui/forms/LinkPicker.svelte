<script lang="ts">
  import HelpTip from '../HelpTip.svelte';
  import { getModel } from '../../catalog/models';
  import type { Project } from '../../model/types';
  import { deviceName } from '../devices';
  import { completable, plug, portsTo, replug, unplug, wireOf, type Plug } from '../plug';
  import { wireText, wireTitle } from '../schema/wires';
  import { portMemory } from '../state.svelte';

  /**
   * « Gi0/1 est relié à R1 sur Gi0/0 » : le câble est écrit des deux bouts. owner : la ligne qui le décrit (trunk,
   * interface, ROAS). what complète les libellés : « à l'interface 1 » donne « Équipement relié à l'interface 1 ».
   */
  let { owner, project, selfId, what }:
    { owner: Plug; project: Project; selfId: string; what: string } = $props();
  const uid = $props.id();

  const self = $derived(project.devices.find((d) => d.id === selfId));
  const others = $derived(project.devices.filter((d) => d.id !== selfId));
  const target = $derived(others.find((d) => d.id === owner.link?.deviceId));
  const key = $derived([owner.iface, owner.link?.deviceId, owner.link?.iface].join(' '));
  /** Équipement choisi, port pas encore : rien n'est écrit, le câble en place ne bouge pas. Oublié dès que la ligne change. */
  let pending = $state.raw<{ id: string; owner: Plug; key: string } | null>(null);
  const next = $derived(pending?.owner === owner && pending.key === key ? others.find((d) => d.id === pending!.id) : undefined);
  const wire = $derived(self && wireOf(project, self, owner));
  /** Ports proposés, dans l'ordre de la façade. */
  const ports = $derived.by(() => {
    const to = next ?? target;
    if (!self || !to) return [];
    const { list } = portsTo(project, self, owner, to);
    return (getModel(to.model)?.interfaces ?? []).filter((x) => list.includes(x));
  });

  /** Pourquoi le dernier choix n'a pas pu être fait ; oublié dès que le câble change. */
  let refusal = $state({ why: '', key: '' });
  const refused = $derived(refusal.key === key ? refusal.why : '');
  const say = (why: string | null) => (refusal = { why: why ?? '', key });
  const toComplete = $derived(!!self && completable(project, self, owner));
  let phrase = $state<HTMLElement>();
  function pickDevice(e: Event & { currentTarget: HTMLSelectElement }) {
    const select = e.currentTarget;
    const to = others.find((d) => d.id === select.value);
    if (!self) return;
    pending = null;
    say(null);
    if (!to) {
      if (!select.value) unplug(project, self, owner);
    } else if (to !== target) {
      const { refused: why } = portsTo(project, self, owner, to);
      say(why);
      if (!why) pending = { id: to.id, owner, key };
    }
    // Refusé : la liste remontre le câble en place.
    select.value = next?.id ?? owner.link?.deviceId ?? '';
  }
  function pickPort(e: Event & { currentTarget: HTMLSelectElement }) {
    const select = e.currentTarget;
    if (self && select.value) say(next ? plug(project, self, owner, next, portMemory, select.value) : replug(project, self, owner, select.value, portMemory));
    select.value = next ? '' : owner.link?.iface ?? '';
  }
  function onkeydown(e: KeyboardEvent) {
    if (e.key !== 'Escape' || !next) return;
    e.stopPropagation();
    pending = null;
    say(null);
    // Le choix du port peut s'en aller : le clavier reste dans la phrase.
    phrase?.querySelector('select')?.focus();
  }
  /** Câble décrit de ce seul côté (fichier d'une version précédente) : l'autre bout est écrit à son tour. */
  function complete() {
    if (!self || !target || !owner.link) return;
    say(plug(project, self, owner, target, portMemory, owner.link.iface));
    // Le bouton s'en va : le clavier reste dans la phrase.
    phrase?.querySelector('select')?.focus();
  }
</script>

<div class="cable">
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <p class="phrase" bind:this={phrase} {onkeydown}>
    <span>{owner.iface || 'Ce port'} est relié à</span>
    <label class="visually-hidden" for="{uid}-device">Équipement relié {what}</label>
    <select id="{uid}-device" aria-label="Équipement relié {what}" aria-describedby="{uid}-state" value={next?.id ?? owner.link?.deviceId ?? ''} onchange={pickDevice}>
      <option value="">rien</option>
      {#if owner.link && !target}
        <option value={owner.link.deviceId}>(équipement supprimé)</option>
      {/if}
      {#each others as d (d.id)}
        <option value={d.id}>{deviceName(d)}</option>
      {/each}
    </select>
    {#if next || owner.link}
      {@const iface = next ? '' : owner.link?.iface ?? ''}
      <span>sur</span>
      <select aria-label="Interface reliée {what}" aria-describedby="{uid}-state" value={iface} onchange={pickPort}>
        {#if !ports.includes(iface)}
          <option value={iface}>{iface || 'Choisir le port'}</option>
        {/if}
        {#each ports as name (name)}
          <option value={name}>{name}</option>
        {/each}
      </select>
    {/if}
    <HelpTip help="link" label="Équipement relié" helpLabel="Équipement relié {what}" />
  </p>
  <p class="state" id="{uid}-state" role="status">
    {#if refused}<span class="no">{refused}</span>
    {:else if next}Pas encore enregistré : choisis le port de {deviceName(next)}.{target ? ` Le câble vers ${deviceName(target)} reste en place d’ici là.` : ''}
    {:else if target && wire && !wire.oneSided && wire.kind !== 'partial'}Écrit des deux côtés : {wireTitle(wire, project)}, {wireText(wire)}.
    {:else if target}Écrit de ce côté seulement{toComplete ? '' : ' : Koala ne peut pas régler ce port d’en face'}.{/if}
  </p>
  {#if target && toComplete && !next}
    <button type="button" class="small" onclick={complete}>Écrire aussi sur {deviceName(target)}</button>
  {/if}
</div>

<style>
  .cable { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: 0.2rem 0.75rem; min-width: 0; }
  .phrase { display: flex; flex-wrap: wrap; align-items: center; gap: 0.3rem 0.45rem; margin: 0; }
  .phrase select { align-self: center; width: auto; max-width: 100%; }
  .state { margin: 0; font-size: 0.85rem; color: var(--muted); }
  .state:empty { display: none; }
  .no { color: var(--danger); }
</style>
