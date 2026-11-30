<script lang="ts">
  import Section from './Section.svelte';
  import type { Project, SwitchDevice } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { fieldAlerts } from '../state.svelte';
  import AccessPorts from './AccessPorts.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import { addSorted, describedBy } from './helpers';
  import TrunkPorts from './TrunkPorts.svelte';
  import VlanChecks from './VlanChecks.svelte';
  import VlanIdInput from './VlanIdInput.svelte';
  import VlanQuickAdd from './VlanQuickAdd.svelte';
  import VlanSelect from './VlanSelect.svelte';

  let { sw, project, all }: { sw: SwitchDevice; project: Project; all: Alert[] } = $props();
  const uid = $props.id();
  const vlanList = $derived(fieldAlerts(all, sw.id, 'vlanIds'));
  const mgmtList = $derived(fieldAlerts(all, sw.id, 'mgmt', true));
  const parkList = $derived(fieldAlerts(all, sw.id, 'parkUnused', true));

  /** VLAN supprimé du plan : il n'est plus créé sur ce switch. */
  function removeVlan(id: number) {
    const i = sw.vlanIds.indexOf(id);
    if (i >= 0) sw.vlanIds.splice(i, 1);
  }

  function toggleMgmt(on: boolean) {
    if (on) sw.mgmt = { vlanId: sw.vlanIds[0] ?? 1, ip: '', defaultGateway: '' };
    else delete sw.mgmt;
  }

  function togglePark(on: boolean) {
    if (on) sw.parkUnused = { vlanId: 999, name: 'Inutilises' };
    else delete sw.parkUnused;
  }
</script>

<Section key="vlans" title="VLANs">
  {#if project.mode === 'single'}
    <VlanQuickAdd {project} legend="VLANs" onadded={(id) => addSorted(sw.vlanIds, id)} onremoved={removeVlan} />
  {/if}
  <div class="spaced">
    <VlanChecks ids={sw.vlanIds} vlans={project.vlans} legend="VLANs créés sur ce switch"
      describedby={describedBy(vlanList, `${uid}-vlans`)} />
    <FieldAlerts list={vlanList} id="{uid}-vlans" />
  </div>
</Section>

<AccessPorts {sw} {project} {all} />
<TrunkPorts {sw} {project} {all} />

<Section key="mgmt" title="Administration à distance">
<fieldset>
  <legend>Administration à distance</legend>
  <div class="checks">
    <label><input type="checkbox" checked={!!sw.mgmt} onchange={(e) => toggleMgmt(e.currentTarget.checked)} />
      Donner une adresse IP au switch (interface VLAN)</label>
  </div>
  {#if sw.mgmt}
    {@const desc = describedBy(mgmtList, `${uid}-mgmt`)}
    <div class="entry">
      <label>VLAN d'administration <VlanSelect bind:value={sw.mgmt.vlanId} vlans={project.vlans} describedby={desc} /></label>
      <label>Adresse IP/CIDR <input type="text" aria-describedby={desc} bind:value={sw.mgmt.ip} placeholder="192.168.10.2/24" /></label>
      <label>Passerelle par défaut <input type="text" aria-describedby={desc} bind:value={sw.mgmt.defaultGateway} placeholder="192.168.10.1" /></label>
      <FieldAlerts list={mgmtList} id="{uid}-mgmt" />
    </div>
  {/if}
</fieldset>
</Section>

<Section key="park" title="Ports inutilisés">
<fieldset>
  <legend>Ports inutilisés</legend>
  <div class="checks">
    <label><input type="checkbox" checked={!!sw.parkUnused} onchange={(e) => togglePark(e.currentTarget.checked)} />
      Ranger les ports inutilisés dans un VLAN et les éteindre</label>
  </div>
  {#if sw.parkUnused}
    {@const desc = describedBy(parkList, `${uid}-park`)}
    <div class="entry">
      <VlanIdInput bind:value={sw.parkUnused.vlanId} text="VLAN des ports inutilisés" describedby={desc} />
      <label>Nom de ce VLAN <input type="text" aria-describedby={desc} bind:value={sw.parkUnused.name} /></label>
      <FieldAlerts list={parkList} id="{uid}-park" />
    </div>
  {/if}
</fieldset>
</Section>

<style>
  .spaced { padding: 0 0.7rem 0.6rem; }
</style>
