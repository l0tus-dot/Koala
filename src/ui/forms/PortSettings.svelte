<script lang="ts">
  import { isLayer3 } from '../../catalog/models';
  import { groupContiguous } from '../../catalog/ports';
  import type { Device, Project } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import type { SectionKey } from '../devices';
  import { accessRow, portFields, portMode, routedRow, setPortMode, setPortVlan, trunkRow, type PortMode } from '../ports';
  import { fieldAlerts, portMemory } from '../state.svelte';
  import Field from './Field.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import { describedBy } from './helpers';
  import IfaceFields from './IfaceFields.svelte';
  import LinkPicker from './LinkPicker.svelte';
  import Segmented from './Segmented.svelte';
  import VlanChecks from './VlanChecks.svelte';
  import VlanIdInput from './VlanIdInput.svelte';
  import VlanSelect from './VlanSelect.svelte';

  /** Réglages des ports choisis sur la façade : un changement vaut pour tous. */
  let { device, project, ports, all, onclose, ongoto }:
    { device: Device; project: Project; ports: string[]; all: Alert[]; onclose: () => void; ongoto: (key: SectionKey) => void } = $props();
  const uid = $props.id();

  const one = $derived(ports.length === 1);
  const names = $derived(groupContiguous(ports).join(', '));
  const modes = $derived(ports.map((p) => portMode(device, p)));
  /** Usage commun aux ports choisis ; undefined s'ils diffèrent. */
  const mode = $derived(modes.every((m) => m === modes[0]) ? modes[0] : undefined);
  const usages = $derived.by((): { value: PortMode; label: string }[] => {
    if (device.kind === 'router') return [{ value: 'free', label: 'Libre' }, { value: 'routed', label: 'Adresse IP' }, { value: 'trunk', label: 'Router-on-a-stick' }];
    const list: { value: PortMode; label: string }[] = [{ value: 'free', label: 'Libre' }, { value: 'access', label: 'Accès' }, { value: 'trunk', label: 'Trunk' }];
    return isLayer3(device.model) ? [...list, { value: 'routed', label: 'Routé' }] : list;
  });

  const list = $derived([...new Set(ports.flatMap((p) => portFields(device, p)))].flatMap((f) => fieldAlerts(all, device.id, f, true)));
  const desc = $derived(describedBy(list, `${uid}-alerts`));

  const vlans = $derived(device.kind === 'switch' && mode === 'access' ? [...new Set(ports.map((p) => device.access[accessRow(device, p)].vlanId))] : []);
  const trunks = $derived(device.kind === 'switch' && mode === 'trunk' ? ports.map((p) => device.trunks[trunkRow(device, p)]) : []);
  const sameTrunks = $derived(trunks.every((t) => t.nativeVlan === trunks[0].nativeVlan && String(t.allowedVlans) === String(trunks[0].allowedVlans)));
  const row = $derived(one && mode === 'routed' ? (device.kind === 'router' ? device.interfaces : device.l3!.routedPorts)[routedRow(device, ports[0])] : undefined);
</script>

<div class="section ports" role="region" aria-labelledby="{uid}-title">
  <div class="head">
    <h3 id="{uid}-title">{one ? names : `${ports.length} ports : ${names}`}</h3>
    <button type="button" class="icon-btn" aria-label="Fermer les réglages du port" title="Fermer les réglages du port" onclick={onclose}>
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" /></svg>
    </button>
  </div>
  <div class="usage">
    <Segmented label="Usage de {names}" describedby={mode ? undefined : `${uid}-mixed`} options={usages}
      bind:value={() => mode, (m) => m && setPortMode(project, device, ports, m, portMemory)} />
    {#if !mode}<p class="hint" id="{uid}-mixed">Ces ports ont des usages différents. En choisir un l'applique à tous.</p>{/if}
  </div>

  <div class="entry">
    {#if mode === 'free'}
      <p class="hint">
        {#if device.kind === 'router'}Interface non configurée : elle reste éteinte.
        {:else if device.parkUnused}Sans réglage : rangé dans le VLAN {device.parkUnused.vlanId} et éteint, comme tous les ports inutilisés.
        {:else}Sans réglage : le port reste dans le VLAN 1, allumé.{/if}
      </p>
    {:else if device.kind === 'switch' && mode === 'access'}
      <Field label="VLAN">
        {#snippet children(id)}
          <VlanSelect {id} vlans={project.vlans} label="VLAN de {names}" describedby={desc} mixed={vlans.length > 1}
            bind:value={() => vlans[0], (v) => setPortVlan(device, ports, v)} />
        {/snippet}
      </Field>
      {#if vlans.length > 1}<p class="hint">Ces ports n'ont pas tous le même VLAN. En choisir un l'applique à tous.</p>{/if}
    {:else if trunks.length}
      <VlanIdInput bind:value={() => trunks[0].nativeVlan, (v) => trunks.forEach((t) => (t.nativeVlan = v))} text="VLAN natif"
        label="VLAN natif de {names}" help="trunkNative" helpLabel="VLAN natif ({names})" describedby={desc} />
      {#if one}<LinkPicker owner={trunks[0]} {project} selfId={device.id} what="à {names}" />{/if}
      {#if !sameTrunks}<p class="hint">Réglages différents : VLAN natif de {trunks[0].iface} affiché, VLAN du plan cochés s'ils passent sur tous ces ports. Un VLAN absent du plan est montré dès qu'un port l'a. Un changement s'applique à tous.</p>{/if}
      <VlanChecks ids={trunks[0].allowedVlans} also={trunks.slice(1).map((t) => t.allowedVlans)} vlans={project.vlans}
        legend="VLANs autorisés sur {names}" help="trunkAllowed" />
    {:else if device.kind === 'router' && mode === 'trunk'}
      <p class="hint">Une sous-interface par VLAN, sur ce seul port.</p>
      <div class="actions"><button type="button" class="small go" onclick={() => ongoto('roas')}>Régler les sous-interfaces</button></div>
    {:else if row}
      <IfaceFields x={row} of="de {names}" to="à {names}" {project} selfId={device.id} describedby={desc} nat={device.kind === 'router'} example="10.0.0.1/30" />
    {:else if mode === 'routed'}
      <p class="hint">Chaque port routé a sa propre adresse : choisis un seul port pour la saisir.</p>
    {/if}
    <FieldAlerts {list} id="{uid}-alerts" />
  </div>
</div>

<style>
  .head { display: flex; align-items: start; justify-content: space-between; gap: 0.75rem; }
  .head button { flex: none; }
  .usage { margin-bottom: 0.4rem; }
  .entry { border-bottom: none; }
</style>
