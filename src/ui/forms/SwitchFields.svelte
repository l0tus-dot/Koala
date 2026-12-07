<script lang="ts">
  import HelpTip from '../HelpTip.svelte';
  import Field from './Field.svelte';
  import Section from './Section.svelte';
  import type { Project, SwitchDevice } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { fieldAlerts, removeVlanUsages } from '../state.svelte';
  import AccessPorts from './AccessPorts.svelte';
  import AclFields from './AclFields.svelte';
  import { isLayer3 } from '../../catalog/models';
  import DhcpPools from './DhcpPools.svelte';
  import L3Fields from './L3Fields.svelte';
  import RipFields from './RipFields.svelte';
  import StaticRoutes from './StaticRoutes.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import { addSorted, describedBy } from './helpers';
  import { isVlanId } from '../../model/vlan';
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
  /** VLAN supprimé du plan : retiré de ses usages (même nettoyage que le plan du projet). */
  function removeVlan(id: number) {
    removeVlanUsages(project, id);
  }

  function toggleMgmt(on: boolean) {
    if (on) sw.mgmt = { vlanId: sw.vlanIds.find(isVlanId) ?? 1, ip: '', defaultGateway: '' };
    else delete sw.mgmt;
  }

  function togglePark(on: boolean) {
    if (on) sw.parkUnused = { vlanId: 999, name: 'Inutilises' };
    else delete sw.parkUnused;
  }
</script>

<Section key="vlans" title="VLANs">
  {#if project.mode === 'single'}
    <VlanQuickAdd {project} legend="VLANs" hiddenLegend onadded={(id) => addSorted(sw.vlanIds, id)} onremoved={removeVlan} />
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
  <legend class="visually-hidden">Administration à distance</legend>
  <div class="checks">
    <span class="check"><label><input type="checkbox" checked={!!sw.mgmt} onchange={(e) => toggleMgmt(e.currentTarget.checked)} />
      Donner une adresse IP au switch (interface VLAN)</label></span>
  </div>
  {#if sw.mgmt}
    {@const desc = describedBy(mgmtList, `${uid}-mgmt`)}
    {@const mgmt = sw.mgmt}
    <div class="entry">
      <Field label="VLAN d'administration">
        {#snippet children(id)}<VlanSelect {id} bind:value={mgmt.vlanId} vlans={project.vlans} describedby={desc} />{/snippet}
      </Field>
      <Field label="Adresse IP/CIDR">
        {#snippet children(id)}<input {id} type="text" spellcheck="false" autocapitalize="off" aria-describedby={desc} bind:value={mgmt.ip} placeholder="192.168.10.2/24" />{/snippet}
      </Field>
      <Field label="Passerelle par défaut" help="mgmtGateway">
        {#snippet children(id)}<input {id} type="text" spellcheck="false" autocapitalize="off" aria-describedby={desc} bind:value={mgmt.defaultGateway} placeholder="192.168.10.1" />{/snippet}
      </Field>
      <FieldAlerts list={mgmtList} id="{uid}-mgmt" />
    </div>
  {/if}
</fieldset>
</Section>

<Section key="park" title="Ports inutilisés">
<fieldset>
  <legend class="visually-hidden">Ports inutilisés</legend>
  <div class="checks">
    <span class="check"><label><input type="checkbox" checked={!!sw.parkUnused} onchange={(e) => togglePark(e.currentTarget.checked)} />
      Ranger les ports inutilisés dans un VLAN et les éteindre</label>
      <HelpTip help="parkEnable" label="Ranger les ports inutilisés" /></span>
  </div>
  {#if sw.parkUnused}
    {@const desc = describedBy(parkList, `${uid}-park`)}
    {@const park = sw.parkUnused}
    <div class="entry">
      <VlanIdInput bind:value={park.vlanId} text="VLAN des ports inutilisés" describedby={desc} />
      <Field label="Nom de ce VLAN">
        {#snippet children(id)}<input {id} type="text" spellcheck="false" autocapitalize="off" aria-describedby={desc} bind:value={park.name} />{/snippet}
      </Field>
      <FieldAlerts list={parkList} id="{uid}-park" />
    </div>
  {/if}
</fieldset>
</Section>

{#if isLayer3(sw.model)}
  <L3Fields {sw} {project} {all} />
  {#if sw.l3}
    <StaticRoutes holder={sw.l3} deviceId={sw.id} prefix="l3." {all} />
    <RipFields holder={sw.l3} d={sw} prefix="l3." {project} {all} />
    <DhcpPools holder={sw.l3} deviceId={sw.id} prefix="l3." preferred={sw.l3.svis.map((s) => s.vlanId)} {project} {all} />
  {/if}
{/if}
<AclFields d={sw} {project} {all} />

<style>
  .spaced { padding: 0 0.7rem 0.6rem; }
</style>
