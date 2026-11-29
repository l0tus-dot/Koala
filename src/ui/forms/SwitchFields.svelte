<script lang="ts">
  import type { Project, SwitchDevice } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { fieldAlerts } from '../state.svelte';
  import AccessPorts from './AccessPorts.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import TrunkPorts from './TrunkPorts.svelte';
  import VlanChecks from './VlanChecks.svelte';
  import VlanQuickAdd from './VlanQuickAdd.svelte';

  let { sw, project, all }: { sw: SwitchDevice; project: Project; all: Alert[] } = $props();

  function addToSwitch(id: number) {
    if (!sw.vlanIds.includes(id)) {
      sw.vlanIds.push(id);
      sw.vlanIds.sort((a, b) => a - b);
    }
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

{#if project.mode === 'single'}
  <VlanQuickAdd {project} legend="VLANs" onadded={addToSwitch} />
{/if}

<div class="spaced"><VlanChecks ids={sw.vlanIds} vlans={project.vlans} legend="VLANs créés sur ce switch" /></div>

<AccessPorts {sw} {project} {all} />
<TrunkPorts {sw} {project} {all} />

<fieldset>
  <legend>Administration à distance</legend>
  <div class="checks">
    <label><input type="checkbox" checked={!!sw.mgmt} onchange={(e) => toggleMgmt(e.currentTarget.checked)} />
      Donner une adresse IP au switch (interface VLAN)</label>
  </div>
  {#if sw.mgmt}
    <div class="entry">
      <label>VLAN d'administration
        <select bind:value={sw.mgmt.vlanId}>
          {#if !project.vlans.some((v) => v.id === sw.mgmt!.vlanId)}
            <option value={sw.mgmt.vlanId}>{sw.mgmt.vlanId} (absent du plan)</option>
          {/if}
          {#each project.vlans as v (v.id)}
            <option value={v.id}>{v.name ? `${v.id} – ${v.name}` : v.id}</option>
          {/each}
        </select>
      </label>
      <label>Adresse IP/CIDR <input type="text" bind:value={sw.mgmt.ip} placeholder="192.168.10.2/24" /></label>
      <label>Passerelle par défaut <input type="text" bind:value={sw.mgmt.defaultGateway} placeholder="192.168.10.1" /></label>
      <FieldAlerts list={fieldAlerts(all, sw.id, 'mgmt', true)} />
    </div>
  {/if}
</fieldset>

<fieldset>
  <legend>Ports inutilisés</legend>
  <div class="checks">
    <label><input type="checkbox" checked={!!sw.parkUnused} onchange={(e) => togglePark(e.currentTarget.checked)} />
      Ranger les ports inutilisés dans un VLAN et les éteindre</label>
  </div>
  {#if sw.parkUnused}
    <div class="entry">
      <label>VLAN des ports inutilisés <input type="number" min="1" max="4094" bind:value={sw.parkUnused.vlanId} /></label>
      <label>Nom de ce VLAN <input type="text" bind:value={sw.parkUnused.name} /></label>
    </div>
  {/if}
</fieldset>

<style>
  .spaced { margin-bottom: 0.8rem; }
</style>
